import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../bin/install.mjs', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
let root;
let bin;
let calls;

// A stand-in for `claude` that logs its arguments, and fails when FAKE_FAIL names the subcommand.
const FAKE_CLAUDE = `#!/usr/bin/env node
const args = process.argv.slice(2);
require('fs').appendFileSync(process.env.FAKE_CALLS, args.join(' ') + '\\n');
if (process.env.FAKE_FAIL && args.join(' ').startsWith(process.env.FAKE_FAIL)) process.exit(3);
`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sr-install-'));
  bin = join(root, 'bin');
  calls = join(root, 'calls.log');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), FAKE_CLAUDE);
  chmodSync(join(bin, 'claude'), 0o755);
  writeFileSync(calls, '');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

// node itself stays reachable; the only `claude` on PATH is the fake one (or none).
const run = (args = [], { withClaude = true, fail } = {}) => spawnSync(process.execPath, [installer, ...args], {
  encoding: 'utf8',
  env: {
    PATH: [withClaude ? bin : null, dirname(process.execPath)].filter(Boolean).join(':'),
    FAKE_CALLS: calls,
    ...(fail ? { FAKE_FAIL: fail } : {}),
  },
});
const logged = () => readFileSync(calls, 'utf8').split('\n').filter((l) => l.startsWith('plugin'));

test('package.json gives npx one bin, the installer, and ships only it', () => {
  assert.deepEqual(Object.values(pkg.bin), ['bin/install.mjs']);
  assert.deepEqual(pkg.files, ['bin/install.mjs']);
});

test('installs the plugin for the user from the GitHub marketplace in one command', () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(logged(), ['plugin install skill-router --marketplace conzxo/Skill-Router --scope user']);
  assert.match(r.stdout, /claude plugin install skill-router --marketplace conzxo\/Skill-Router --scope user/);
  assert.match(r.stdout, /Start a new Claude Code session/);
});

test('--uninstall removes the plugin, then the marketplace', () => {
  const r = run(['--uninstall']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(logged(), [
    'plugin uninstall skill-router@skill-router --scope user',
    'plugin marketplace remove skill-router',
  ]);
});

test('without Claude Code on PATH it says so and changes nothing', () => {
  const r = run([], { withClaude: false });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Claude Code/);
  assert.deepEqual(logged(), []);
});

test('a failing step stops the run with its exit code', () => {
  const r = run(['--uninstall'], { fail: 'plugin uninstall' });
  assert.equal(r.status, 3);
  assert.deepEqual(logged(), ['plugin uninstall skill-router@skill-router --scope user']);
});

test('an unknown option prints usage and changes nothing', () => {
  const r = run(['--agent', 'codex']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage/);
  assert.deepEqual(logged(), []);
});
