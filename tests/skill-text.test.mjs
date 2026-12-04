import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8');

// The review of 2026-11-06: a release the project had a runbook for went to route, then find: about 75 s and 10 KB, nothing found.
test("route sends a task the project's own docs cover to those docs, before any search", () => {
  const text = read('route');
  const docs = text.indexOf("the project's own docs");
  assert.ok(docs > 0, 'route never mentions the docs');
  assert.ok(docs < text.indexOf('invoke `skill-router:find`'), 'the docs must come before the search');
  assert.match(text, /follow those and stop/);
});

test("find looks at the project's own docs before it searches anything", () => {
  const text = read('find');
  const docs = text.indexOf("the project's own docs");
  assert.ok(docs > 0, 'find never mentions the docs');
  assert.ok(docs < text.indexOf('find.mjs" local'), 'the docs must come before the first search');
  assert.match(text, /follow it and stop/);
});

test('the docs never stop a search the user asked for', () => {
  assert.match(read('find'), /Skip this step if the user asked for a search/);
});

test('find does not repeat a local search the map already sent the session to', () => {
  assert.match(read('find'), /Skip this step if you just ran `local`/);
});

test('find never picks a skill local marks explicit-only', () => {
  assert.match(read('find'), /Never pick one marked explicit-only/);
});
