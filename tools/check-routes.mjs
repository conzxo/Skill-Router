#!/usr/bin/env node
// Maintainer check, for after skills are installed or removed. It starts a real session, reads its first event (sent before any
// model call) and kills it, so it costs no tokens. It reports three things:
//   new and unmapped   real skills data/routes.json doesn't know about: map them or give a reason in notRouted
//   mapped but missing routes pointing at a skill this install doesn't have
//   scan differs       real skills the disk scan misses, or scanned skills the session doesn't load (the scan's rule is wrong)
// --write-snapshot also refreshes tests/fixtures/install-snapshot.json.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { installedSkills, readInventory } from '../lib/inventory.mjs';
import { mappedNames, routeTargets } from '../lib/card.mjs';

const initEvent = () => new Promise((resolve, reject) => {
  const child = spawn('claude', ['-p', 'hi', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--max-turns', '1'], {
    cwd: tmpdir(), stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, SKILL_ROUTER_NO_UPDATE: '1' },
  });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event.type === 'system' && event.subtype === 'init') {
      child.kill();
      lines.close();
      resolve(event);
    }
  });
  child.on('error', reject);
  child.on('exit', () => reject(new Error('claude exited before its init event')));
});

const init = await initEvent();
const real = new Set(init.skills);
const routes = JSON.parse(readFileSync(fileURLToPath(new URL('../data/routes.json', import.meta.url)), 'utf8'));
const mapped = mappedNames(routes);
const has = readInventory().isInstalled;
const scanned = new Set(installedSkills().map((s) => s.name));

const report = (title, names) => process.stdout.write(`${title} (${names.length})${names.length ? `:\n  ${names.join('\n  ')}` : ''}\n`);
process.stdout.write(`${real.size} skills in a real session, ${scanned.size} scanned from disk.\n`);
report('new and unmapped', [...real].filter((n) => !mapped.has(n)));
report('mapped but missing', [...routeTargets(routes)].filter((n) => !has(n)));
report('in the session, not in the scan', [...real].filter((n) => !scanned.has(n) && !has(n)));
report('in the scan, not in the session', [...scanned].filter((n) => !real.has(n)));

if (process.argv[2] === '--write-snapshot') {
  const path = fileURLToPath(new URL('../tests/fixtures/install-snapshot.json', import.meta.url));
  const old = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, `${JSON.stringify({ ...old, skills: init.skills, commands: init.slash_commands }, null, 2)}\n`);
  process.stdout.write('Snapshot refreshed.\n');
}
process.exit(0);
