#!/usr/bin/env node
// Approves exactly one command without a prompt: this plugin's read-only search script, with plain words as arguments.
// Everything else gets no answer from this hook, so the normal permission check decides.
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Nothing in this set can start a second command, expand a variable or redirect output.
const ARGUMENTS = /^(map|local|online|inspect)( [\w ./'"+#:@-]*)?$/;

function isOurSearch(command) {
  const match = String(command).match(/^node (?:"([^"]+)"|([^\s"']+)) (.*)$/s);
  if (!match || !ARGUMENTS.test(match[3])) return false;
  try {
    return realpathSync(resolve(match[1] ?? match[2])) === realpathSync(fileURLToPath(new URL('../bin/find.mjs', import.meta.url)));
  } catch {
    return false;
  }
}

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (isOurSearch(input.tool_input?.command)) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
        permissionDecisionReason: "skill-router's read-only search",
      },
    }));
  }
} catch {
  // No answer, so the normal permission check decides.
}
