// Proves a real session loads the installed plugin, for no tokens: it stops the session before the first model request.
// usage: node tools/check-install.mjs [path-to-claude]
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bin = process.argv[2] || 'claude';
const args = ['-p', 'hi', '--output-format', 'stream-json', '--verbose', '--include-hook-events', '--no-session-persistence', '--max-turns', '1'];
const p = spawn(bin, args, { cwd: mkdtempSync(join(tmpdir(), 'sr-check-')), env: { ...process.env, SKILL_ROUTER_NO_UPDATE: '1' }, stdio: ['ignore', 'pipe', 'ignore'] });
const found = { plugin: null, skills: [], card: false, reminder: false };
let buf = '';
const done = () => { p.kill(); console.log(JSON.stringify(found)); process.exit(found.plugin && found.card && found.reminder ? 0 : 1); };
const timer = setTimeout(done, 60000);
p.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'system' && e.subtype === 'init') {
      found.plugin = e.plugins?.find((x) => x.name === 'skill-router') ?? null;
      found.skills = (e.skills || []).filter((s) => s.startsWith('skill-router:'));
    }
    if (e.type === 'system' && e.subtype === 'hook_response') {
      const out = `${e.output || ''}${e.stdout || ''}`;
      if (out.includes('<skill-router>')) found.card = true;
      if (out.includes('skill-router: before any tool call')) found.reminder = true;
    }
    // The first model request is about to be paid for, or was refused: either way, stop here.
    if (e.type === 'assistant' || e.type === 'result' || (found.card && found.reminder && found.plugin)) { clearTimeout(timer); done(); }
  }
});
p.on('close', () => { clearTimeout(timer); done(); });
