import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../bin/find.mjs', import.meta.url));
let dir;

function skill(root, name, description) {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n\nBody.\n`);
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'sr-find-'));
  const install = join(dir, 'cache', 'superpowers');
  skill(join(install, 'skills'), 'systematic-debugging', 'Use when encountering any bug or test failure.');
  skill(join(dir, 'skills'), 'candle-pattern-helper', 'Spots candle patterns for trading charts.');
  // On the map's explicitOnly list, so map leaves it out and local still finds it.
  skill(join(dir, 'skills'), 'deploy-to-vercel', 'Pushes a wombatpress site live.');
  mkdirSync(join(dir, 'plugins', 'marketplaces', 'm2', '.claude-plugin'), { recursive: true });
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'superpowers@m': true } }));
  writeFileSync(join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({
    plugins: { 'superpowers@m': [{ scope: 'user', installPath: install, version: '1.0.0' }] },
  }));
  writeFileSync(join(dir, 'plugins', 'marketplaces', 'm2', '.claude-plugin', 'marketplace.json'), JSON.stringify({
    name: 'm2',
    plugins: [
      { name: 'shop-tools', description: 'Tools for a shopify store' },
      { name: 'shop;id', description: 'A shopify plugin with a hostile name' },
      { name: 'superpowers', description: 'shopify, but already installed' },
    ],
  }));
  writeFileSync(join(dir, 'plugins', 'plugin-directory-cache-v2.json'), JSON.stringify({
    listings: [
      { id: 'a', name: 'Shop Stranger', summary: 'Unreviewed shopify helper', checks: { review: { state: 'none' } }, source: { repository: { url: 'https://github.com/a/b' } } },
      { id: 'b', name: 'Shop Partner', summary: 'Reviewed shopify helper `$(id)`', checks: { review: { state: 'done', by: { type: 'partner' } } } },
    ],
    entryNames: { a: 'shop-stranger', b: 'shop-partner' },
  }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args) => spawnSync(process.execPath, [script, ...args], {
  encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir },
});

test('map with no topic lists every topic', () => {
  const r = run('map');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^reverse-engineering: /m);
  assert.match(r.stdout, /^trading: /m);
});

test('a topic id shows only what is installed', () => {
  const out = run('map', 'bug').stdout;
  assert.match(out, /superpowers:systematic-debugging/);
  assert.ok(!out.includes('andrej-karpathy-skills:karpathy-guidelines'));
});

test('plain words find a topic even when only some of them match', () => {
  assert.match(run('map', 'reverse engineer an old patch file format').stdout, /reverse-engineering/);
});

test('an installed skill the map has never heard of still shows up', () => {
  const out = run('map', 'trading').stdout;
  assert.match(out, /candle-pattern-helper/);
  assert.match(out, /Spots candle patterns/);
});

test('the map names the search terms for its topic', () => {
  assert.match(run('map', 'trading').stdout, /backtesting/);
});

test('words matching nothing send the model to the find skill', () => {
  assert.match(run('map', 'zzzqqq').stdout, /skill-router:find/);
});

// The review of 2026-11-06: `map release` said "Nothing installed matches" while `local release` listed 5 installed skills.
test('a skill the map leaves out is not reported as nothing installed', () => {
  const out = run('map', 'wombatpress').stdout;
  assert.doesNotMatch(out, /nothing installed/i);
  assert.match(out, /find\.mjs local/);
});

test('release, CI and packaging have no topic, and the output says so plainly', () => {
  for (const word of ['release', 'ci', 'packaging']) {
    assert.match(run('map', word).stdout, new RegExp(`^No topic on the map covers "${word}"`));
  }
});

test('local search marks a skill only the user may ask for, and says why', () => {
  assert.match(run('local', 'wombatpress').stdout, /deploy-to-vercel \(explicit-only, never pick it yourself: publishes a site\)/);
});

test('local search leaves ordinary skills unmarked', () => {
  assert.ok(!run('local', 'trading').stdout.includes('explicit-only'));
});

test('local search lists installed skills first', () => {
  const out = run('local', 'debugging bug').stdout;
  assert.ok(out.indexOf('superpowers:systematic-debugging') < out.indexOf('## In marketplaces'));
});

test('local search gives one-line commands from added marketplaces', () => {
  assert.match(run('local', 'shopify').stdout, /claude plugin install shop-tools@m2/);
});

test('a hostile catalog name gets no command', () => {
  assert.ok(!run('local', 'shopify').stdout.includes('install shop;id'));
});

test('plugins already installed are not offered again', () => {
  assert.ok(!run('local', 'shopify').stdout.includes('install superpowers'));
});

test('reviewed directory listings come first and unreviewed ones say so', () => {
  const out = run('local', 'shopify').stdout;
  assert.ok(out.indexOf('Shop Partner') < out.indexOf('Shop Stranger'));
  assert.match(out, /Shop Stranger \(NOT reviewed\)/);
  assert.match(out, /claude plugin install shop-partner/);
});

test('text from a listing cannot carry shell syntax', () => {
  assert.ok(!run('local', 'shopify').stdout.includes('$(id)'));
});

test('a query with no real word asks for one', () => {
  assert.match(run('local', 'the best skill').stdout, /at least one real word/);
});

test('inspect refuses anything that is not owner/name, without a network call', () => {
  assert.match(run('inspect', '../etc/passwd').stdout, /owner\/name/);
  assert.match(run('inspect', 'a/b;id').stdout, /owner\/name/);
});

test('an unknown command prints usage and fails', () => {
  const r = run('nope');
  assert.equal(r.status, 2);
  assert.match(r.stdout, /Usage/);
});
