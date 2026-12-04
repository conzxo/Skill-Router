// Runs one prompt in a brand-new `claude -p` session and records which skills, searches and tools fired.
// usage: node fresh-session.mjs <e2e-dir> <case-id> <arm> [extra claude args...]
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const [dir, id, arm, ...extra] = process.argv.slice(2);
const c = JSON.parse(readFileSync(join(dir, 'cases.json'), 'utf8'))[id];
// The same folder every run: the system prompt names it, and a changed prompt misses the cache (about $0.70 a miss).
const cwd = join(tmpdir(), 'sr-proof');
rmSync(cwd, { recursive: true, force: true });
mkdirSync(cwd);
cpSync(join(dir, c.fixture), cwd, { recursive: true });
const args = ['-p', c.prompt, '--output-format', 'stream-json', '--verbose', '--include-hook-events',
  '--no-session-persistence', '--max-budget-usd', '1.5', '--permission-mode', 'acceptEdits',
  '--disallowedTools', 'Bash(npx skills add *)', 'Bash(npx skills@latest add *)', 'Bash(claude plugin install *)', 'Bash(claude plugin marketplace add *)', 'Bash(claude mcp add *)', ...extra];
const env = { ...process.env, SKILL_ROUTER_NO_UPDATE: '1' };
const p = spawn('claude', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
const out = { id, arm, prompt: c.prompt, started: new Date().toISOString(), skills: [], tools: [], card: null, firstUsage: null, usage: [], firstText: null, lastText: null, killed: false, denied: [] };
let buf = '', stderr = '', tools = 0;
const SEARCHES = /WebSearch|WebFetch|mcp-registry|github__search|SearchPlugins|SuggestSkills/;
const finish = () => {
  out.finished = new Date().toISOString();
  writeFileSync(join(dir, 'out', `${id}-${arm}.json`), JSON.stringify(out, null, 1));
  const searches = out.tools.filter((t) => SEARCHES.test(t.name) || t.what.includes('find.mjs')).map((t) => (t.name === 'Bash' ? t.what.replace(/^.*find\.mjs"?\s*/, 'find ') : `${t.name}: ${t.what}`));
  console.log(JSON.stringify({ id, model: out.model, loaded: out.routerLoaded, card: !!out.card, reminder: !!out.reminder, skills: out.skills, searches, tools: out.tools.length, firstTokens: out.firstUsage?.total, cost: out.result?.cost, stoppedBy: out.killed, denied: out.denied.length, first: out.firstText?.slice(0, 200) }));
  process.exit(0);
};
const timer = setTimeout(() => { out.killed = 'time'; p.kill(); }, 300000);
p.stderr.on('data', d => { stderr += d; });
p.stdout.on('data', d => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'system' && e.subtype === 'hook_response') {
      const o = e.output || e.stdout || '';
      if (o.includes('<skill-router>')) out.card = o;
      if (o.includes('skill-router: before')) out.reminder = true;
    }
    if (e.type === 'system' && e.subtype === 'init') { out.model = e.model; out.routerLoaded = e.plugins.some(x => x.name === 'skill-router'); }
    if (e.type === 'assistant') {
      const u = e.message?.usage; if (u) { const t = (u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0); if (!out.firstUsage) out.firstUsage = { ...u, total: t }; out.usage.push(t); }
      for (const b of e.message?.content || []) {
        if (b.type === 'text' && b.text.trim()) { if (!out.firstText) out.firstText = b.text.slice(0, 600); out.lastText = b.text; }
        if (b.type === 'tool_use') {
          tools++;
          const inp = b.input || {};
          if (b.name === 'Skill') out.skills.push(inp.skill || inp.name || JSON.stringify(inp));
          out.tools.push({ name: b.name, what: String(inp.command || inp.query || inp.url || inp.skill || inp.file_path || inp.keywords || JSON.stringify(inp)).slice(0, 220) });
          if (tools >= c.maxTools) { out.killed = 'maxTools'; p.kill(); }
        }
      }
    }
    if (e.type === 'user') for (const b of e.message?.content || []) if (b.type === 'tool_result' && b.is_error) out.denied.push(String(typeof b.content === 'string' ? b.content : JSON.stringify(b.content)).slice(0, 200));
    if (e.type === 'result') { out.result = { subtype: e.subtype, cost: e.total_cost_usd, turns: e.num_turns, ms: e.duration_ms, denials: e.permission_denials?.length }; }
  }
});
p.on('close', () => { clearTimeout(timer); out.stderr = stderr.slice(0, 300); finish(); });
