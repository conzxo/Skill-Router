#!/usr/bin/env node
// npx github:conzxo/Skill-Router              installs the plugin for Claude Code
// npx github:conzxo/Skill-Router --uninstall  removes it
// It only runs Claude Code's own plugin commands, and prints each one first, so nothing happens out of sight.
import { spawnSync } from 'node:child_process';

const REPO = 'conzxo/Skill-Router';
const STEPS = {
  install: [['plugin', 'install', 'skill-router', '--marketplace', REPO, '--scope', 'user']],
  uninstall: [
    ['plugin', 'uninstall', 'skill-router@skill-router', '--scope', 'user'],
    ['plugin', 'marketplace', 'remove', 'skill-router'],
  ],
};

const args = process.argv.slice(2);
const action = args.length === 0 ? 'install' : args.length === 1 && args[0] === '--uninstall' ? 'uninstall' : null;
if (!action) {
  console.error(`Usage: npx github:${REPO} [--uninstall]`);
  process.exit(2);
}

if (spawnSync('claude', ['--version'], { stdio: 'ignore' }).error) {
  console.error('Skill Router is a Claude Code plugin, and the `claude` command was not found. Install Claude Code first: https://claude.com/claude-code');
  process.exit(1);
}

for (const step of STEPS[action]) {
  console.log(`> claude ${step.join(' ')}`);
  const r = spawnSync('claude', step, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

console.log(action === 'install'
  ? 'Skill Router is installed. Start a new Claude Code session to see the routing card.'
  : 'Skill Router is removed.');
