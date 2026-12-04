import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const hooks = JSON.parse(readFileSync(`${root}hooks/hooks.json`, 'utf8')).hooks;
const nudge = JSON.parse(readFileSync(`${root}hooks/nudge.json`, 'utf8'));
const [promptHandler] = hooks.UserPromptSubmit[0].hooks;

// The real command from hooks.json, fed what Claude Code sends: compact JSON on stdin, logged from a real session on 2026-11-06.
const runPromptHook = (input) => spawnSync('sh', ['-c', promptHandler.command], {
  input, encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_ROOT: root.slice(0, -1) },
});
const prompted = (prompt) => runPromptHook(JSON.stringify({ session_id: 's', cwd: '/tmp', hook_event_name: 'UserPromptSubmit', prompt }));

test('the reminder comes from a plain file and adds no node start-up', () => {
  assert.match(promptHandler.command, /cat .*hooks\/nudge\.json"$/);
  assert.doesNotMatch(promptHandler.command, /\bnode\b/);
  assert.equal(hooks.UserPromptSubmit.length, 1);
});

test("a person's prompt gets the reminder", () => {
  const r = prompted('fix the failing test');
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), nudge);
});

// The review of 2026-11-06: 5 of the first 8 firings in a session were on these.
test('a background-task notification gets no reminder and no error', () => {
  const r = prompted('<task-notification>\n<task-id>b8eol5dqo</task-id>\n<status>completed</status>\n</task-notification>');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('a prompt that only quotes a notification still gets the reminder', () => {
  for (const text of ['what does <task-notification> mean?', '"prompt":"<task-notification>']) {
    assert.deepEqual(JSON.parse(prompted(text).stdout), nudge, text);
  }
});

test("input the hook can't read still gets the reminder", () => {
  for (const input of ['', 'not json']) {
    assert.deepEqual(JSON.parse(runPromptHook(input).stdout), nudge, JSON.stringify(input));
  }
});

test('the reminder is valid hook output', () => {
  assert.equal(nudge.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
});

test('the reminder stays small, because it is added to every prompt', () => {
  assert.ok(nudge.hookSpecificOutput.additionalContext.length <= 480, `${nudge.hookSpecificOutput.additionalContext.length} characters`);
});

// The proofs' two failures, in the model's own words: "a simple static page" and "this isn't a coding task".
test('the reminder answers the reasons sessions gave for skipping the card', () => {
  const text = nudge.hookSpecificOutput.additionalContext;
  assert.match(text, /simple/);
  assert.match(text, /coding/);
  assert.match(text, /skill-router:find/);
});

test('the reminder leaves quick questions alone, so search does not run on every prompt', () => {
  assert.match(nudge.hookSpecificOutput.additionalContext, /quick factual question/);
});

test('the search pre-approval is limited to the search script', () => {
  const handlers = hooks.PreToolUse.flatMap((group) => group.hooks);
  const allow = handlers.filter((h) => h.command.includes('allow-find'));
  assert.equal(allow.length, 1);
  assert.equal(allow[0].if, 'Bash(node *find.mjs*)');
});

test('the install guard covers every way to install', () => {
  const guarded = hooks.PreToolUse.flatMap((group) => group.hooks).filter((h) => h.command.includes('ask-install')).map((h) => h.if);
  for (const words of ['skills add', 'skills@latest add', 'claude plugin install', 'claude plugin marketplace add', 'claude mcp add']) {
    assert.ok(guarded.some((rule) => rule.includes(words)), words);
  }
});

test('cat prints the reminder exactly', () => {
  const r = spawnSync('cat', [`${root}hooks/nudge.json`], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(r.stdout), nudge);
});

test('the reminder sends a feature the user is unsure about to find before any answer', () => {
  assert.match(nudge.hookSpecificOutput.additionalContext, /unsure it's possible[^.]*skill-router:find[^.]*before answering/);
});

test('the reminder sends work no line covers to route', () => {
  assert.match(nudge.hookSpecificOutput.additionalContext, /No line fits[^.]*skill-router:route/);
});
