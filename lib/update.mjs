import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './inventory.mjs';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const SKILLS_CLI = 'skills@1.7.6';
const SKILLS_TIMEOUT_MS = 20 * 60 * 1000;

function countHooks(config) {
  const events = config?.hooks || config || {};
  let count = 0;
  for (const groups of Object.values(events)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) count += Array.isArray(group?.hooks) ? group.hooks.length : 0;
  }
  return count;
}

const countServers = (config) => Object.keys(config?.mcpServers || config || {}).length;

// A plugin can declare hooks and MCP servers in their usual files or inside its manifest.
export function capabilities(installPath) {
  const manifest = readJson(join(installPath, '.claude-plugin', 'plugin.json'), {});
  const inlineHooks = typeof manifest.hooks === 'object' && manifest.hooks ? countHooks(manifest.hooks) : 0;
  const linkedHooks = typeof manifest.hooks === 'string' ? countHooks(readJson(join(installPath, manifest.hooks), {})) : 0;
  const inlineMcp = typeof manifest.mcpServers === 'object' && manifest.mcpServers ? countServers(manifest.mcpServers) : 0;
  const linkedMcp = typeof manifest.mcpServers === 'string' ? countServers(readJson(join(installPath, manifest.mcpServers), {})) : 0;
  return {
    hooks: countHooks(readJson(join(installPath, 'hooks', 'hooks.json'), {})) + inlineHooks + linkedHooks,
    mcp: countServers(readJson(join(installPath, '.mcp.json'), {})) + inlineMcp + linkedMcp,
  };
}

export function gainedPowers(before, after) {
  const gained = [];
  if (!before.hooks && after.hooks) gained.push('hooks');
  if (!before.mcp && after.mcp) gained.push('MCP servers');
  return gained;
}

export function shouldRun(state, now = Date.now()) {
  if (state.off) return false;
  return !state.lastRunAt || now - state.lastRunAt > DAY_MS;
}

const changed = (a, b) => a.version !== b.version || a.gitCommitSha !== b.gitCommitSha;

function versions(a, b) {
  if (a.version !== b.version) return { from: a.version, to: b.version };
  return { from: `${a.version} (${a.gitCommitSha})`, to: `${b.version} (${b.gitCommitSha})` };
}

// world is { run(cmd, args) → {code, stdout, stderr}, installed() → {id: entry}, enabled() → [id], skillLock() → {name: hash} }.
export function applyUpdates(world) {
  const result = { updated: [], held: [], failed: [], skills: [] };
  world.run('claude', ['plugin', 'marketplace', 'update']);

  for (const id of world.enabled()) {
    const before = world.installed()[id];
    if (!before) continue;
    const res = world.run('claude', ['plugin', 'update', id]);
    if (res.code !== 0) {
      result.failed.push({ id, message: String(res.stderr || res.stdout).trim().slice(0, 200) });
      continue;
    }
    const after = world.installed()[id] || before;
    if (!changed(before, after)) continue;
    // A surprise hook runs on every session, so it never turns on without the user.
    const gained = gainedPowers(capabilities(before.installPath), capabilities(after.installPath));
    if (gained.length) {
      world.run('claude', ['plugin', 'disable', id]);
      result.held.push({ id, ...versions(before, after), gained });
    } else {
      result.updated.push({ id, ...versions(before, after) });
    }
  }

  const lockBefore = world.skillLock();
  const res = world.run('npx', ['--yes', SKILLS_CLI, 'update', '-g', '-y'], { timeoutMs: SKILLS_TIMEOUT_MS });
  if (res.code !== 0) result.failed.push({ id: 'user skills', message: String(res.stderr || res.stdout).trim().slice(0, 200) });
  const lockAfter = world.skillLock();
  result.skills = Object.keys(lockAfter).filter((name) => lockBefore[name] !== lockAfter[name]);
  return result;
}

const short = (id) => id.split('@')[0];

export function formatNotice({ updated, held, failed, skills }) {
  const parts = [];
  if (updated.length) parts.push(`Updated: ${updated.map((u) => `${short(u.id)} ${u.from} → ${u.to}`).join(', ')}.`);
  if (skills.length) parts.push(`Updated ${skills.length} skill${skills.length > 1 ? 's' : ''}: ${skills.join(', ')}.`);
  for (const h of held) parts.push(`Switched off ${short(h.id)} ${h.to}: the update adds ${h.gained.join(' and ')}. Review it, then run: claude plugin enable ${h.id}`);
  if (failed.length) parts.push(`Could not update: ${failed.map((f) => short(f.id)).join(', ')}.`);
  if (!parts.length) return '';
  return `Plugin updates from skill-router, tell the user once: ${parts.join(' ')}`;
}

export function readState(dir) {
  return readJson(join(dir, 'state.json'), {});
}

export function writeState(dir, state) {
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 2));
}

export function takeNotice(dir) {
  const path = join(dir, 'state.json');
  if (!existsSync(path)) return '';
  const state = JSON.parse(readFileSync(path, 'utf8'));
  if (!state.notice) return '';
  const { notice, ...rest } = state;
  writeState(dir, rest);
  return notice;
}
