import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('../hooks/ask-install.mjs', import.meta.url));
const run = (input) => spawnSync('node', [hook], { input, encoding: 'utf8' }).stdout;
const decide = (command) => run(JSON.stringify({ tool_input: { command } }));

for (const command of [
  'npx skills add stripe/ai --skill stripe-best-practices -g -a claude-code -y',
  'npx skills@latest add a/b',
  'claude plugin install stripe',
  'claude plugin marketplace add a/b',
  'claude mcp add --scope user n -- npx -y p@1',
  'cd /tmp && npx skills add a/b',
  'for p in a b; do claude plugin install "$p"; done',
]) {
  test(`it asks before: ${command}`, () => {
    assert.equal(JSON.parse(decide(command)).hookSpecificOutput.permissionDecision, 'ask');
  });
}

for (const command of [
  'for d in "$HOME/Downloads" "$HOME/Documents"; do ls "$d"; done',
  'ls -la && find . -maxdepth 2',
  'cat skills/add.md',
]) {
  test(`it stays out of the way of: ${command}`, () => {
    assert.equal(decide(command), '');
  });
}

test("it asks when it can't read the command", () => {
  assert.equal(JSON.parse(run('not json')).hookSpecificOutput.permissionDecision, 'ask');
});
