// Reads a real session's transcript and shows what the router did in it: whether the card and reminder arrived, and
// which skills and searches fired. Use it for sessions the desktop app started, which tools/fresh-session.mjs can't run.
// usage: node tools/read-session.mjs ~/.claude/projects/<project>/<session>.jsonl
import { readFileSync } from 'node:fs';

const SEARCH_TOOLS = /^(WebSearch|WebFetch|SearchPlugins|SuggestSkills|SearchSkills)$|mcp-registry|github__search/;
const TEXT_LIMIT = 600;

const clip = (text, limit = TEXT_LIMIT) => String(text).slice(0, limit);
const parse = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null; // the file may be mid-write
  }
};
const describe = (input = {}) => clip(input.command || input.query || input.url || input.skill || input.file_path || input.keywords || JSON.stringify(input), 220);
const isSearch = (name, input = {}) => SEARCH_TOOLS.test(name) || (name === 'Bash' && String(input.command).includes('find.mjs'));

export function readTranscript(text) {
  const r = { entrypoint: null, version: null, model: null, card: false, listed: false, reminder: false, firstTokens: null, skills: [], searches: [], tools: [], denied: [], firstText: null, lastText: null, ended: false };
  for (const entry of text.split('\n').map(parse)) {
    if (!entry || entry.isSidechain) continue;
    r.entrypoint ??= entry.entrypoint ?? null;
    r.version ??= entry.version ?? null;
    if (entry.type === 'attachment' && entry.attachment?.type === 'skill_listing' && JSON.stringify(entry.attachment).includes('skill-router:find')) r.listed = true;
    if (entry.type === 'attachment' && entry.attachment?.type === 'hook_additional_context') {
      const { hookEvent, content } = entry.attachment;
      // Must start the hook's text: context-mode's session memory can quote the card, and that isn't the card arriving.
      const delivered = (start) => [content].flat().some((part) => String(part).startsWith(start));
      if (hookEvent === 'SessionStart' && delivered('<skill-router>')) r.card = true;
      if (hookEvent === 'UserPromptSubmit' && delivered('skill-router:')) r.reminder = true;
    }
    if (entry.type === 'user' && Array.isArray(entry.message?.content)) {
      for (const block of entry.message.content) {
        if (block.type === 'tool_result' && block.is_error) r.denied.push(clip(typeof block.content === 'string' ? block.content : JSON.stringify(block.content), 200));
      }
    }
    if (entry.type !== 'assistant') continue;
    const { message } = entry;
    r.model ??= message.model;
    r.ended = message.stop_reason === 'end_turn';
    if (r.firstTokens === null && message.usage) {
      const u = message.usage;
      r.firstTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    }
    for (const block of message.content ?? []) {
      if (block.type === 'text' && block.text.trim()) {
        r.firstText ??= clip(block.text);
        r.lastText = clip(block.text);
      }
      if (block.type !== 'tool_use') continue;
      const call = { name: block.name, what: describe(block.input) };
      r.tools.push(call);
      if (block.name === 'Skill') r.skills.push(block.input?.skill ?? describe(block.input));
      if (isSearch(block.name, block.input)) r.searches.push(call);
    }
  }
  return r;
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node tools/read-session.mjs <transcript.jsonl>');
    process.exit(2);
  }
  console.log(JSON.stringify(readTranscript(readFileSync(file, 'utf8')), null, 1));
}
