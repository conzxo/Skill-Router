import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../hooks/session-start.mjs', import.meta.url));
let dir;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'sr-hook-'));
  mkdirSync(join(dir, 'plugins'), { recursive: true });
  const installPath = join(dir, 'cache', 'superpowers');
  mkdirSync(join(installPath, 'skills', 'systematic-debugging'), { recursive: true });
  writeFileSync(join(installPath, 'skills', 'systematic-debugging', 'SKILL.md'), '---\nname: x\n---\n');
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'superpowers@m': true } }));
  writeFileSync(join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'superpowers@m': [{ scope: 'user', installPath, version: '1' }] } }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

const run = (input, env = {}) => spawnSync(process.execPath, [script], {
  input: JSON.stringify(input), encoding: 'utf8',
  env: { ...process.env, CLAUDE_CONFIG_DIR: dir, SKILL_ROUTER_NO_UPDATE: '1', ...env },
});

test('prints the card as SessionStart context and exits cleanly', () => {
  const r = run({ source: 'startup' });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(out.hookSpecificOutput.additionalContext, /superpowers:systematic-debugging/);
});

test('only lists what is installed', () => {
  const out = JSON.parse(run({ source: 'startup' }).stdout);
  assert.ok(!out.hookSpecificOutput.additionalContext.includes('impeccable:impeccable'));
});

test('shows a waiting update notice once', () => {
  const data = join(dir, 'plugins', 'data', 'skill-router');
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, 'state.json'), JSON.stringify({ notice: 'Updated plain 1 → 2.', lastRunAt: Date.now() }));
  assert.match(run({ source: 'startup' }).stdout, /Updated plain 1/);
  assert.ok(!run({ source: 'startup' }).stdout.includes('Updated plain 1'));
});

test('bad stdin never blocks a session', () => {
  const r = spawnSync(process.execPath, [script], { input: 'not json', encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir, SKILL_ROUTER_NO_UPDATE: '1' } });
  assert.equal(r.status, 0);
  assert.ok(JSON.parse(r.stdout).hookSpecificOutput);
});

test('does not start the updater when told not to', () => {
  run({ source: 'startup' });
  const st = join(dir, 'plugins', 'data', 'skill-router', 'update.lock');
  assert.equal(existsSync(st), false);
});

test('finishes fast', () => {
  const t = Date.now();
  run({ source: 'startup' });
  assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`);
});
