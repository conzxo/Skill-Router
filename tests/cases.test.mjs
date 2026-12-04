import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = new URL('../tools/e2e/', import.meta.url);
const cases = JSON.parse(readFileSync(new URL('cases.json', dir)));
const hasPython = spawnSync('python3', ['--version']).status === 0;

test('every proof case has a prompt, a tool limit and a fixture folder that exists', () => {
  for (const [id, c] of Object.entries(cases)) {
    assert.ok(c.prompt?.trim(), `${id}: prompt`);
    assert.ok(Number.isInteger(c.maxTools) && c.maxTools > 0, `${id}: maxTools`);
    assert.ok(existsSync(new URL(`${c.fixture}/`, dir)), `${id}: fixture ${c.fixture}`);
  }
});

test('the feature case asks for new behavior in a module that has tests', () => {
  const c = cases.feature;
  assert.ok(c, 'a feature case');
  const files = readdirSync(new URL(`${c.fixture}/`, dir));
  assert.ok(files.some((f) => /^test_.*\.py$/.test(f)), 'a test file');
  assert.ok(files.some((f) => /^(?!test_).*\.py$/.test(f)), 'a module to change');
  // Words that point at another line of the card would test that line instead.
  assert.doesNotMatch(c.prompt, /fail|bug|broken|fix|crash|not sure|possible|page|UI|Blender/i);
});

// A failing test in the fixture would turn the feature request into a bug fix.
test('the feature fixture starts with its tests passing', { skip: !hasPython && 'python3 not found' }, () => {
  const cwd = fileURLToPath(new URL(`${cases.feature.fixture}/`, dir));
  // No __pycache__: the harness copies this folder into every run.
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  const run = spawnSync('python3', ['-m', 'unittest', '-q'], { cwd, env, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});
