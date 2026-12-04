#!/usr/bin/env node
// Prints the routing card at session start. It must never block or break a session.
import { readFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { dataDir, pluginRoot } from '../lib/paths.mjs';
import { readInventory } from '../lib/inventory.mjs';
import { buildCard } from '../lib/card.mjs';
import { takeNotice, readState, shouldRun } from '../lib/update.mjs';

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return {};
  }
}

function startUpdater(dir) {
  if (process.env.SKILL_ROUTER_NO_UPDATE) return;
  mkdirSync(dir, { recursive: true });
  if (!shouldRun(readState(dir))) return;
  const child = spawn(process.execPath, [join(pluginRoot, 'bin', 'update.mjs')], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

function card(input) {
  const dir = dataDir();
  const notice = input.source === 'startup' ? takeNotice(dir) : '';
  if (input.source === 'startup') startUpdater(dir);
  const map = JSON.parse(readFileSync(join(pluginRoot, 'data', 'routes.json'), 'utf8'));
  return buildCard(map, readInventory().isInstalled, { notice });
}

let additionalContext = '';
try {
  additionalContext = card(readInput());
} catch (err) {
  process.stderr.write(`skill-router: ${err.message}\n`);
}
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }));
