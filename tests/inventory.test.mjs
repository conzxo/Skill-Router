import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installedSkills, readInventory } from '../lib/inventory.mjs';

let dir;

function skillAt(...parts) {
  mkdirSync(join(...parts), { recursive: true });
  writeFileSync(join(...parts, 'SKILL.md'), '---\nname: x\n---\n');
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'sr-inv-'));
  const cache = join(dir, 'cache');
  const plugins = {};
  const enabled = {};
  for (const name of ['plain', 'listed', 'folder', 'catalog', 'single', 'off', 'empty']) {
    plugins[`${name}@m`] = [{ scope: 'user', installPath: join(cache, name), version: '1.0.0' }];
    enabled[`${name}@m`] = name !== 'off';
    mkdirSync(join(cache, name, '.claude-plugin'), { recursive: true });
  }
  mkdirSync(join(dir, 'plugins', 'marketplaces', 'm', '.claude-plugin'), { recursive: true });
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ enabledPlugins: enabled }));
  writeFileSync(join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));

  skillAt(cache, 'plain', 'skills', 'one');
  skillAt(cache, 'plain', 'skills', 'deprecated', 'old');
  skillAt(cache, 'plain', 'extensions', 'more', 'skills', 'extra');
  skillAt(cache, 'off', 'skills', 'one');

  skillAt(cache, 'listed', 'skills', 'engineering', 'kept');
  skillAt(cache, 'listed', 'skills', 'misc', 'dropped');
  writeFileSync(join(cache, 'listed', '.claude-plugin', 'plugin.json'), JSON.stringify({ skills: ['./skills/engineering/kept'] }));

  skillAt(cache, 'folder', '.claude', 'skills', 'inner');
  writeFileSync(join(cache, 'folder', '.claude-plugin', 'plugin.json'), JSON.stringify({ skills: './.claude/skills/' }));

  skillAt(cache, 'catalog', 'skills', 'chosen');
  skillAt(cache, 'catalog', 'skills', 'unchosen');
  writeFileSync(join(dir, 'plugins', 'marketplaces', 'm', '.claude-plugin', 'marketplace.json'), JSON.stringify({
    plugins: [{ name: 'catalog', strict: false, skills: ['./skills/chosen'] }],
  }));

  writeFileSync(join(cache, 'single', 'SKILL.md'), '---\nname: x\n---\n');

  skillAt(dir, 'skills', 'real');
  skillAt(dir, 'elsewhere', 'linked');
  symlinkSync(join(dir, 'elsewhere', 'linked'), join(dir, 'skills', 'linked'));
  mkdirSync(join(dir, 'skills', 'not-a-skill'), { recursive: true });
  skillAt(dir, 'skills', 'synced', 'bucket-a', 'docs');
  skillAt(dir, 'skills', 'synced', 'bucket-b', 'docs');
  skillAt(dir, 'skills', 'synced', '.bucket-hidden', 'hidden');
  mkdirSync(join(dir, 'commands', 'spartan'), { recursive: true });
  writeFileSync(join(dir, 'commands', 'spartan', 'build.md'), 'x');
});
after(() => rmSync(dir, { recursive: true, force: true }));

const has = (name) => readInventory(dir).isInstalled(name);

test('a skill in a plugin\'s skills folder counts', () => {
  assert.equal(has('plain:one'), true);
});
test('a skill a plugin ships but does not load does not count', () => {
  assert.equal(has('plain:old'), false);
  assert.equal(has('plain:deprecated'), false);
  assert.equal(has('plain:extra'), false);
});
test('a skill from a disabled plugin does not count', () => {
  assert.equal(has('off:one'), false);
});
test('a skill from an unknown plugin does not count', () => {
  assert.equal(has('nope:anything'), false);
});
test('a skill the plugin no longer has does not count', () => {
  assert.equal(has('plain:gone'), false);
});
test('a manifest listing its skills counts only those', () => {
  assert.equal(has('listed:kept'), true);
  assert.equal(has('listed:dropped'), false);
});
test('a manifest naming another folder counts that folder', () => {
  assert.equal(has('folder:inner'), true);
});
test('a catalog entry listing skills counts only those', () => {
  assert.equal(has('catalog:chosen'), true);
  assert.equal(has('catalog:unchosen'), false);
});
test('a repo that is one skill is named after the plugin', () => {
  assert.equal(has('single:single'), true);
});
test('a user skill needs its SKILL.md', () => {
  assert.equal(has('real'), true);
  assert.equal(has('not-a-skill'), false);
  assert.equal(has('synced'), false);
});
test('a user skill can be a symlink, as `npx skills add` makes it', () => {
  assert.equal(has('linked'), true);
});
test('skills the app syncs count once and hidden folders do not', () => {
  assert.equal(has('anthropic-skills:docs'), true);
  assert.equal(has('anthropic-skills:hidden'), false);
  assert.equal(installedSkills(dir).filter((s) => s.name === 'anthropic-skills:docs').length, 1);
});
test('built-in skills always count', () => {
  assert.equal(has('simplify'), true);
});
test('spartan commands are checked on disk', () => {
  assert.equal(has('spartan:build'), true);
  assert.equal(has('spartan:nope'), false);
});
test('the router always counts itself', () => {
  assert.equal(has('skill-router:find'), true);
});
test('every listed skill points at its file', () => {
  const entry = installedSkills(dir).find((s) => s.name === 'listed:kept');
  assert.equal(entry.path, join(dir, 'cache', 'listed', 'skills', 'engineering', 'kept', 'SKILL.md'));
});
test('missing config files do not throw', () => {
  const inv = readInventory(join(dir, 'does-not-exist'));
  assert.equal(inv.isInstalled('plain:one'), false);
});
