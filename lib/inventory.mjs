import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { configDir } from './paths.mjs';

// Ship inside Claude Code, so there is no file on disk to look for.
const BUILT_IN = new Set([
  'artifact-capabilities', 'artifact-diagramming', 'batch', 'code-review', 'dataviz', 'debug', 'design-sync', 'doctor',
  'fewer-permission-prompts', 'loop', 'plugin-authoring', 'run', 'run-skill-generator', 'schedule', 'simplify', 'slides',
  'update-config', 'verify',
]);

export function readJson(path, fallback = {}) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export function enabledPlugins(dir = configDir()) {
  const installed = readJson(join(dir, 'plugins', 'installed_plugins.json')).plugins || {};
  const enabled = readJson(join(dir, 'settings.json')).enabledPlugins || {};
  return Object.keys(installed)
    .filter((id) => enabled[id])
    .map((id) => {
      const entries = installed[id] || [];
      const entry = entries.find((e) => e.scope === 'user') || entries[0] || {};
      return { id, name: id.split('@')[0], ...entry };
    });
}

// Names only: a skill installed by `npx skills add` is a symlink, which withFileTypes wouldn't call a directory.
const folders = (path) => {
  try {
    return readdirSync(path).filter((name) => !name.startsWith('.'));
  } catch {
    return [];
  }
};

// Claude Code's rule: the manifest's `skills`, else the catalog entry's, else `skills/`. A path holding a SKILL.md is one
// skill, any other is a folder of them. So a plugin repo's deprecated/ or in-progress/ folders are not loaded.
function pluginSkills(plugin, dir) {
  if (!plugin.installPath) return [];
  const manifest = readJson(join(plugin.installPath, '.claude-plugin', 'plugin.json'));
  const catalog = readJson(join(dir, 'plugins', 'marketplaces', plugin.id.split('@')[1] || '', '.claude-plugin', 'marketplace.json'));
  const entry = (catalog.plugins || []).find((p) => p.name === plugin.name) || {};
  const found = [];
  const add = (skill, path) => found.push({ name: `${plugin.name}:${skill}`, path });
  for (const declared of [manifest.skills ?? entry.skills ?? 'skills'].flat()) {
    if (typeof declared !== 'string') continue;
    const root = join(plugin.installPath, declared);
    if (existsSync(join(root, 'SKILL.md'))) add(basename(root), join(root, 'SKILL.md'));
    else for (const skill of folders(root)) if (existsSync(join(root, skill, 'SKILL.md'))) add(skill, join(root, skill, 'SKILL.md'));
  }
  // A repo that is itself one skill.
  if (!found.length && existsSync(join(plugin.installPath, 'SKILL.md'))) add(plugin.name, join(plugin.installPath, 'SKILL.md'));
  return found;
}

// Every skill this install loads, as { name, path }. Skills the Claude app syncs are the same in each of its folders.
export function installedSkills(dir = configDir()) {
  const user = folders(join(dir, 'skills'))
    .filter((name) => existsSync(join(dir, 'skills', name, 'SKILL.md')))
    .map((name) => ({ name, path: join(dir, 'skills', name, 'SKILL.md') }));
  const synced = new Map();
  for (const bucket of folders(join(dir, 'skills', 'synced'))) {
    for (const name of folders(join(dir, 'skills', 'synced', bucket))) {
      const path = join(dir, 'skills', 'synced', bucket, name, 'SKILL.md');
      if (existsSync(path)) synced.set(name, { name: `anthropic-skills:${name}`, path });
    }
  }
  return [...user, ...synced.values(), ...enabledPlugins(dir).flatMap((plugin) => pluginSkills(plugin, dir))];
}

export function readInventory(dir = configDir()) {
  const skills = new Set(installedSkills(dir).map((s) => s.name));
  // User commands: commands/spartan.md is `spartan`, commands/spartan/build.md is `spartan:build`.
  const isCommand = (name) => existsSync(join(dir, 'commands', `${name.replace(':', '/')}.md`));
  return { isInstalled: (name) => name.startsWith('skill-router:') || BUILT_IN.has(name) || skills.has(name) || isCommand(name) };
}
