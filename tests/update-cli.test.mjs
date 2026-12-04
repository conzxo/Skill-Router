import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const updater = fileURLToPath(new URL('../bin/update.mjs', import.meta.url));
const hook = fileURLToPath(new URL('../hooks/session-start.mjs', import.meta.url));
let root;
let config;
let data;
let calls;

// Stand-ins for the real commands. `claude plugin update` rewrites the install record the way the real one does.
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const [, , ...args] = process.argv;
fs.appendFileSync(process.env.FAKE_CALLS, 'claude ' + args.join(' ') + '\\n');
if (args[0] === 'plugin' && args[1] === 'update' && args[2] === 'plain@m') {
  const p = process.env.FAKE_INSTALLED;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j.plugins['plain@m'][0].version = '1.1.0';
  fs.writeFileSync(p, JSON.stringify(j));
}
`;
const FAKE_NPX = `#!/usr/bin/env node
require('fs').appendFileSync(process.env.FAKE_CALLS, 'npx ' + process.argv.slice(2).join(' ') + '\\n');
`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sr-upcli-'));
  config = join(root, 'config');
  data = join(config, 'plugins', 'data', 'skill-router');
  calls = join(root, 'calls.log');
  const bin = join(root, 'bin');
  mkdirSync(bin);
  mkdirSync(join(config, 'plugins'), { recursive: true });
  writeFileSync(join(bin, 'claude'), FAKE_CLAUDE);
  writeFileSync(join(bin, 'npx'), FAKE_NPX);
  chmodSync(join(bin, 'claude'), 0o755);
  chmodSync(join(bin, 'npx'), 0o755);
  writeFileSync(calls, '');
  writeFileSync(join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { 'plain@m': true, 'off@m': false } }));
  writeFileSync(join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({
    plugins: {
      'plain@m': [{ scope: 'user', installPath: join(root, 'plain'), version: '1.0.0' }],
      'off@m': [{ scope: 'user', installPath: join(root, 'off'), version: '1.0.0' }],
    },
  }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const env = () => ({
  ...process.env,
  HOME: root,
  CLAUDE_CONFIG_DIR: config,
  PATH: `${join(root, 'bin')}:${process.env.PATH}`,
  FAKE_CALLS: calls,
  FAKE_INSTALLED: join(config, 'plugins', 'installed_plugins.json'),
});
const run = (...args) => spawnSync(process.execPath, [updater, ...args], { encoding: 'utf8', env: env() });
const state = () => JSON.parse(readFileSync(join(data, 'state.json'), 'utf8'));
const log = () => readFileSync(calls, 'utf8');

test('--now updates enabled plugins and skills, and leaves a notice', () => {
  const r = run('--now');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /plain 1\.0\.0 → 1\.1\.0/);
  assert.match(log(), /claude plugin marketplace update/);
  assert.match(log(), /claude plugin update plain@m/);
  assert.match(log(), /npx --yes skills@\S+ update -g -y/);
  assert.match(state().notice, /plain 1\.0\.0 → 1\.1\.0/);
  assert.equal(existsSync(join(data, 'update.lock')), false);
});

test('a disabled plugin is left alone', () => {
  run('--now');
  assert.ok(!log().includes('off@m'));
});

test('the job does nothing when it ran recently', () => {
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, 'state.json'), JSON.stringify({ lastRunAt: Date.now() }));
  run();
  assert.equal(log(), '');
});

test('the job runs when it is due', () => {
  run();
  assert.match(log(), /claude plugin update plain@m/);
  assert.ok(state().lastRunAt > 0);
});

test('the job does nothing when another run holds the lock', () => {
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, 'update.lock'), '');
  run();
  assert.equal(log(), '');
});

test('--off stops the job, even when due, and --on starts it again', () => {
  run('--off');
  run();
  assert.equal(log(), '');
  run('--on');
  run();
  assert.match(log(), /claude plugin update plain@m/);
});

test('--status reports the switch and the last run', () => {
  run('--off');
  const out = JSON.parse(run('--status').stdout);
  assert.equal(out.off, true);
  assert.equal(out.lastRunAt, null);
});

function catalog(plugins) {
  const root = join(config, 'plugins', 'marketplaces', 'm', '.claude-plugin');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'marketplace.json'), JSON.stringify({ plugins }));
}
const directoryAt = (version) => writeFileSync(join(config, 'plugins', 'plugin-directory-cache-v2.json'), JSON.stringify({
  listings: [{ id: 'a', name: 'Plain', release: { version } }],
  entryNames: { a: 'plain' },
}));

test('--check refreshes the catalogs, updates no plugin, and lists newer versions', () => {
  directoryAt('2.0.0');
  const out = run('--check').stdout;
  assert.match(out, /plain: 1\.0\.0 → 2\.0\.0/);
  assert.match(log(), /claude plugin marketplace update/);
  assert.ok(!log().includes('plugin update'));
  assert.ok(!log().includes('npx'));
});

test('--check takes the newest version any catalog knows', () => {
  catalog([{ name: 'plain', version: '1.0.0' }]);
  directoryAt('1.10.0');
  assert.match(run('--check').stdout, /plain: 1\.0\.0 → 1\.10\.0/);
});

test('--check reads the version inside a catalog repo when the catalog has none', () => {
  catalog([{ name: 'plain', source: './plugins/plain' }]);
  const inner = join(config, 'plugins', 'marketplaces', 'm', 'plugins', 'plain', '.claude-plugin');
  mkdirSync(inner, { recursive: true });
  writeFileSync(join(inner, 'plugin.json'), JSON.stringify({ version: '3.0.0' }));
  assert.match(run('--check').stdout, /plain: 1\.0\.0 → 3\.0\.0/);
});

test('--check does not call an older version an update', () => {
  catalog([{ name: 'plain', version: '0.9.0' }]);
  assert.match(run('--check').stdout, /No newer versions/);
});

test('--status writes nothing', () => {
  run('--status');
  assert.equal(existsSync(data), false);
});

test('the session hook starts the job in the background when it is due', async () => {
  const r = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ source: 'startup' }), encoding: 'utf8', env: { ...env(), SKILL_ROUTER_NO_UPDATE: '' },
  });
  assert.equal(r.status, 0);
  for (let i = 0; i < 50 && !log().includes('npx '); i += 1) await new Promise((done) => setTimeout(done, 100));
  assert.match(log(), /claude plugin update plain@m/);
});

test('the session hook leaves the job alone on a resume', async () => {
  spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ source: 'resume' }), encoding: 'utf8', env: { ...env(), SKILL_ROUTER_NO_UPDATE: '' },
  });
  await new Promise((done) => setTimeout(done, 400));
  assert.equal(log(), '');
});
