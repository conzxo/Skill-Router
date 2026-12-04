import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTranscript } from '../tools/read-session.mjs';

const said = (block, stop = 'tool_use', extra = {}) => ({
  type: 'assistant',
  message: {
    model: 'claude-sonnet-5-5',
    stop_reason: stop,
    usage: { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 50 },
    content: [block],
  },
  ...extra,
});
const tool = (name, input, extra) => said({ type: 'tool_use', name, input }, 'tool_use', extra);
const hook = (hookEvent, text) => ({ type: 'attachment', attachment: { type: 'hook_additional_context', hookEvent, content: [text] } });
const transcript = (...lines) => lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n');

test('it records the skills and searches that fired', () => {
  const r = readTranscript(transcript(
    tool('Skill', { skill: 'skill-router:find' }),
    tool('Bash', { command: 'node "/x/skill-router/bin/find.mjs" online stripe' }),
    tool('Bash', { command: 'ls' }),
    tool('mcp__mcp-registry__search_mcp_registry', { keywords: ['stripe'] }),
    tool('WebSearch', { query: 'stripe skill' }),
    tool('Read', { file_path: '/x/a.py' }),
  ));
  assert.deepEqual(r.skills, ['skill-router:find']);
  assert.deepEqual(r.searches.map((s) => s.name), ['Bash', 'mcp__mcp-registry__search_mcp_registry', 'WebSearch']);
  assert.equal(r.tools.length, 6);
  assert.equal(r.tools[5].what, '/x/a.py');
});

test("a subagent's calls are left out", () => {
  const r = readTranscript(transcript(
    tool('Skill', { skill: 'from-a-subagent' }, { isSidechain: true }),
    tool('Skill', { skill: 'from-the-session' }),
  ));
  assert.deepEqual(r.skills, ['from-the-session']);
});

test('the card and reminder count only when a hook delivered them', () => {
  const quoted = { type: 'user', message: { role: 'user', content: 'what is <skill-router>? and skill-router: anyway' } };
  assert.deepEqual(
    (({ card, reminder }) => ({ card, reminder }))(readTranscript(transcript(quoted))),
    { card: false, reminder: false },
  );
  const r = readTranscript(transcript(
    hook('SessionStart', '<skill-router>\nThe rule'),
    hook('UserPromptSubmit', 'skill-router: before any tool call'),
  ));
  assert.equal(r.card, true);
  assert.equal(r.reminder, true);
});

test("another hook quoting the card doesn't count as the card arriving", () => {
  // context-mode's session memory can hold the card's text, so a session working on the router can look like it got it.
  const r = readTranscript(transcript(
    hook('SessionStart', '- {"stdout":"<skill-router>\\nUser\'s routing rule"}'),
    { type: 'attachment', attachment: { type: 'hook_success', hookEvent: 'SessionStart', stdout: '<skill-router>\nThe rule' } },
    hook('UserPromptSubmit', 'memory: skill-router: before any tool call'),
  ));
  assert.equal(r.card, false);
  assert.equal(r.reminder, false);
});

test('the first-request size counts the cache too, and comes from the first reply only', () => {
  const later = said({ type: 'text', text: 'later' });
  later.message.usage = { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000 };
  const r = readTranscript(transcript(said({ type: 'text', text: 'first' }), later));
  assert.equal(r.firstTokens, 152);
  assert.equal(r.model, 'claude-sonnet-5-5');
});

test('it knows when the turn ended', () => {
  const working = said({ type: 'text', text: 'looking' });
  const done = said({ type: 'text', text: 'All done.' }, 'end_turn');
  assert.equal(readTranscript(transcript(working)).ended, false);
  const r = readTranscript(transcript(working, done));
  assert.equal(r.ended, true);
  assert.equal(r.firstText, 'looking');
  assert.equal(r.lastText, 'All done.');
});

test('it reads a transcript still being written, and collects refused tools', () => {
  const r = readTranscript(transcript(
    tool('Bash', { command: 'nc -z localhost 9876' }),
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', is_error: true, content: 'Permission denied by the user' }] } },
    '{"type":"assistant","message":{"cont',
  ));
  assert.equal(r.tools.length, 1);
  assert.deepEqual(r.denied, ['Permission denied by the user']);
});

test('it says where the session ran and whether the skills were listed', () => {
  const r = readTranscript(transcript(
    { type: 'attachment', entrypoint: 'claude-desktop', version: '2.1.317', attachment: { type: 'skill_listing', content: '- skill-router:find: Use when' } },
    { type: 'user', entrypoint: 'cli', version: '9', message: { role: 'user', content: 'hi' } },
  ));
  assert.equal(r.entrypoint, 'claude-desktop');
  assert.equal(r.version, '2.1.317');
  assert.equal(r.listed, true);
  assert.equal(readTranscript(transcript({ type: 'attachment', attachment: { type: 'skill_listing', content: '- other' } })).listed, false);
});
