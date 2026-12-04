import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

// A fixed path, so the hook, the updater and the skills agree however the plugin was loaded.
export const dataDir = () => join(configDir(), 'plugins', 'data', 'skill-router');

export const pluginRoot = fileURLToPath(new URL('..', import.meta.url));
