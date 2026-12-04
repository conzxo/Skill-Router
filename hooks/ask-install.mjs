#!/usr/bin/env node
// A hook's `if` filter also passes any command too complex to parse, such as a for loop. So check it really is an
// install before asking, or the user sees "installs need your yes" over a command that only lists files.
import { readFileSync } from 'node:fs';

const INSTALL = /skills(@\S+)?\s+add\s|claude\s+plugin\s+install\s|claude\s+plugin\s+marketplace\s+add\s|claude\s+mcp\s+add\s/;

function readCommand() {
  try {
    return JSON.parse(readFileSync(0, 'utf8')).tool_input?.command;
  } catch {
    return undefined;
  }
}

const command = readCommand();
// A guard that can't read the command must not wave it through.
if (typeof command !== 'string' || INSTALL.test(command)) {
  process.stdout.write(readFileSync(new URL('./ask-install.json', import.meta.url), 'utf8'));
}
