#!/usr/bin/env node
// Keeps installed plugins and user skills current. Run with no arguments it is the once-a-day job the session hook starts.
//   update.mjs            run if due
//   update.mjs --now      run now, even if not due
//   update.mjs --check    refresh the catalogs and list the newer versions they know about; no plugin changes
//   update.mjs --status   show the last run
//   update.mjs --off | --on
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { configDir, dataDir } from '../lib/paths.mjs';
import { enabledPlugins, readJson } from '../lib/inventory.mjs';
import { applyUpdates, formatNotice, readState, shouldRun, writeState } from '../lib/update.mjs';

const dir = dataDir();
const lockPath = join(dir, 'update.lock');
const logPath = join(dir, 'update.log');
const STALE_LOCK_MS = 60 * 60 * 1000;
const COMMAND_TIMEOUT_MS = 3 * 60 * 1000;

const log = (line) => appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`);

// The hook may start this with a short PATH, for example from the desktop app.
const env = { ...process.env, PATH: [process.env.PATH, join(homedir(), '.local', 'bin'), '/usr/local/bin', '/opt/homebrew/bin'].filter(Boolean).join(delimiter) };

function run(cmd, args, { timeoutMs = COMMAND_TIMEOUT_MS } = {}) {
  const res = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] });
  const code = res.error ? 1 : res.status ?? 1;
  log(`${cmd} ${args.join(' ')} → ${code}`);
  return { code, stdout: res.stdout || '', stderr: res.error ? res.error.message : res.stderr || '' };
}

const installedById = () => {
  const out = {};
  for (const p of enabledPlugins()) out[p.id] = p;
  return out;
};

const updatable = () => enabledPlugins().filter((p) => p.scope === 'user' && p.installPath).map((p) => p.id);

function skillLock() {
  const lock = readJson(join(homedir(), '.agents', '.skill-lock.json'), {});
  const out = {};
  for (const [name, entry] of Object.entries(lock.skills || {})) out[name] = entry.skillFolderHash || entry.updatedAt || '';
  return out;
}

function takeLock() {
  if (existsSync(lockPath) && Date.now() - statSync(lockPath).mtimeMs > STALE_LOCK_MS) rmSync(lockPath, { force: true });
  try {
    closeSync(openSync(lockPath, 'wx'));
    return true;
  } catch {
    return false;
  }
}

function job(force) {
  const state = readState(dir);
  if (!force && !shouldRun(state)) return;
  mkdirSync(dir, { recursive: true });
  if (!takeLock()) return;
  try {
    writeState(dir, { ...state, lastRunAt: Date.now() });
    const result = applyUpdates({ run, installed: installedById, enabled: updatable, skillLock });
    const notice = formatNotice(result);
    log(`done: ${JSON.stringify(result)}`);
    const latest = readState(dir);
    writeState(dir, { ...latest, lastResult: result, ...(notice ? { notice: [latest.notice, notice].filter(Boolean).join(' ') } : {}) });
    if (force) process.stdout.write(`${notice || 'Everything is up to date.'}\n`);
  } finally {
    rmSync(lockPath, { force: true });
  }
}

const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;

function check() {
  mkdirSync(dir, { recursive: true });
  // Refreshes the catalogs so the list is current. No plugin changes.
  run('claude', ['plugin', 'marketplace', 'update']);
  const directory = readJson(join(configDir(), 'plugins', 'plugin-directory-cache-v2.json'), {});
  const latestByName = new Map();
  const names = directory.entryNames || {};
  for (const l of directory.listings || []) if (l.release?.version) latestByName.set(names[l.id] || l.name, l.release.version);
  const rows = [];
  for (const p of enabledPlugins()) {
    const root = join(configDir(), 'plugins', 'marketplaces', p.id.split('@')[1]);
    const entry = (readJson(join(root, '.claude-plugin', 'marketplace.json'), {}).plugins || []).find((x) => x.name === p.name) || {};
    const inRepo = typeof entry.source === 'string' ? readJson(join(root, entry.source, '.claude-plugin', 'plugin.json'), {}).version : null;
    const current = String(p.version);
    const latest = [entry.version, inRepo, latestByName.get(p.name)].filter(Boolean).reduce((a, b) => (newer(b, a) ? b : a), current);
    if (latest !== current) rows.push(`${p.name}: ${current} → ${latest}`);
  }
  process.stdout.write(rows.length ? `${rows.join('\n')}\n` : 'No newer versions listed. Plugins that track git commits show up only when the update runs.\n');
}

const flag = process.argv[2];
if (flag === '--off' || flag === '--on') {
  mkdirSync(dir, { recursive: true });
  writeState(dir, { ...readState(dir), off: flag === '--off' });
  process.stdout.write(`Daily updates are ${flag === '--off' ? 'off' : 'on'}.\n`);
} else if (flag === '--status') {
  const s = readState(dir);
  process.stdout.write(`${JSON.stringify({ off: Boolean(s.off), lastRunAt: s.lastRunAt ? new Date(s.lastRunAt).toISOString() : null, lastResult: s.lastResult || null, log: existsSync(logPath) ? logPath : null }, null, 2)}\n`);
} else if (flag === '--check') {
  check();
} else {
  job(flag === '--now');
}
