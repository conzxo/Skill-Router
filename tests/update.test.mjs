import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capabilities, gainedPowers, applyUpdates, shouldRun, formatNotice, takeNotice, DAY_MS } from '../lib/update.mjs';

let root;
before(() => { root = mkdtempSync(join(tmpdir(), 'sr-up-')); });
after(() => rmSync(root, { recursive: true, force: true }));

function plugin(name, { hooks = 0, mcp = 0 } = {}) {
  const d = join(root, name);
  mkdirSync(join(d, 'hooks'), { recursive: true });
  if (hooks) writeFileSync(join(d, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: Array.from({ length: hooks }, () => ({ type: 'command', command: 'x' })) }] } }));
  if (mcp) writeFileSync(join(d, '.mcp.json'), JSON.stringify({ mcpServers: Object.fromEntries(Array.from({ length: mcp }, (_, i) => [`s${i}`, {}])) }));
  return d;
}

test('capabilities counts hook commands and MCP servers', () => {
  assert.deepEqual(capabilities(plugin('caps', { hooks: 2, mcp: 1 })), { hooks: 2, mcp: 1 });
  assert.deepEqual(capabilities(plugin('none')), { hooks: 0, mcp: 0 });
  assert.deepEqual(capabilities(join(root, 'missing')), { hooks: 0, mcp: 0 });
});

test('capabilities reads an MCP server map without the wrapper', () => {
  const d = plugin('flat');
  writeFileSync(join(d, '.mcp.json'), JSON.stringify({ one: {}, two: {} }));
  assert.equal(capabilities(d).mcp, 2);
});

test('capabilities also reads hooks and MCP servers declared inside plugin.json', () => {
  const inline = plugin('inline');
  mkdirSync(join(inline, '.claude-plugin'), { recursive: true });
  writeFileSync(join(inline, '.claude-plugin', 'plugin.json'), JSON.stringify({
    hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'x' }] }] },
    mcpServers: { one: {} },
  }));
  assert.deepEqual(capabilities(inline), { hooks: 1, mcp: 1 });

  const linked = plugin('linked');
  mkdirSync(join(linked, '.claude-plugin'), { recursive: true });
  writeFileSync(join(linked, 'other-hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'x' }] }] } }));
  writeFileSync(join(linked, 'servers.json'), JSON.stringify({ mcpServers: { one: {}, two: {} } }));
  writeFileSync(join(linked, '.claude-plugin', 'plugin.json'), JSON.stringify({ hooks: './other-hooks.json', mcpServers: './servers.json' }));
  assert.deepEqual(capabilities(linked), { hooks: 1, mcp: 2 });
});

test('only going from none to some counts as gaining a power', () => {
  assert.deepEqual(gainedPowers({ hooks: 0, mcp: 0 }, { hooks: 1, mcp: 0 }), ['hooks']);
  assert.deepEqual(gainedPowers({ hooks: 0, mcp: 0 }, { hooks: 1, mcp: 2 }), ['hooks', 'MCP servers']);
  assert.deepEqual(gainedPowers({ hooks: 3, mcp: 1 }, { hooks: 9, mcp: 5 }), []);
});

test('the daily job runs once a day and can be switched off', () => {
  const now = 10 * DAY_MS;
  assert.equal(shouldRun({}, now), true);
  assert.equal(shouldRun({ lastRunAt: now - 1000 }, now), false);
  assert.equal(shouldRun({ lastRunAt: now - DAY_MS - 1 }, now), true);
  assert.equal(shouldRun({ off: true }, now), false);
});

// A stand-in for the claude and npx commands: it edits the fake install the way the real commands do.
function fakeWorld({ updates = {}, fail = [], skillChange = null } = {}) {
  const calls = [];
  const installed = {
    'plain@m': { version: '1.0.0', gitCommitSha: 'aaa', installPath: plugin('plain-old') },
    'grows@m': { version: '1.0.0', gitCommitSha: 'bbb', installPath: plugin('grows-old') },
    'broken@m': { version: '1.0.0', gitCommitSha: 'ccc', installPath: plugin('broken-old') },
    'same@m': { version: '2.0.0', gitCommitSha: 'ddd', installPath: plugin('same-old') },
  };
  let lock = { one: 'h1', two: 'h2' };
  const world = {
    calls,
    installed: () => JSON.parse(JSON.stringify(installed)),
    enabled: () => ['plain@m', 'grows@m', 'broken@m', 'same@m'],
    skillLock: () => ({ ...lock }),
    run: (cmd, args, options) => {
      calls.push([cmd, ...args].join(' '));
      if (cmd === 'npx') world.npxOptions = options;
      if (args[0] === 'plugin' && args[1] === 'update') {
        const id = args[2];
        if (fail.includes(id)) return { code: 1, stdout: '', stderr: 'network down' };
        if (updates[id]) installed[id] = { ...installed[id], ...updates[id] };
      }
      if (cmd === 'npx' && skillChange) lock = { ...lock, ...skillChange };
      return { code: 0, stdout: '', stderr: '' };
    },
  };
  return world;
}

test('applyUpdates refreshes catalogs, updates plugins and skills, and reports changes', () => {
  const w = fakeWorld({
    updates: { 'plain@m': { version: '1.1.0', installPath: plugin('plain-new') } },
    skillChange: { two: 'h3' },
  });
  const r = applyUpdates(w);
  assert.equal(w.calls[0], 'claude plugin marketplace update');
  assert.deepEqual(r.updated, [{ id: 'plain@m', from: '1.0.0', to: '1.1.0' }]);
  assert.deepEqual(r.skills, ['two']);
  assert.deepEqual(r.held, []);
  assert.deepEqual(r.failed, []);
  assert.ok(w.calls.some((c) => c.startsWith('npx --yes skills@') && c.includes('update -g -y')));
});

test('a plugin that newly gains hooks is switched off and reported', () => {
  const w = fakeWorld({ updates: { 'grows@m': { version: '1.1.0', installPath: plugin('grows-new', { hooks: 1 }) } } });
  const r = applyUpdates(w);
  assert.deepEqual(r.updated, []);
  assert.deepEqual(r.held, [{ id: 'grows@m', from: '1.0.0', to: '1.1.0', gained: ['hooks'] }]);
  assert.ok(w.calls.includes('claude plugin disable grows@m'));
});

test('one failed update does not stop the others', () => {
  const w = fakeWorld({ fail: ['broken@m'], updates: { 'plain@m': { version: '1.1.0' } } });
  const r = applyUpdates(w);
  assert.deepEqual(r.failed.map((f) => f.id), ['broken@m']);
  assert.deepEqual(r.updated.map((u) => u.id), ['plain@m']);
});

test('an update with the same version but a new commit still counts', () => {
  const w = fakeWorld({ updates: { 'same@m': { gitCommitSha: 'eee' } } });
  const r = applyUpdates(w);
  assert.deepEqual(r.updated, [{ id: 'same@m', from: '2.0.0 (ddd)', to: '2.0.0 (eee)' }]);
});

test('the notice is one short line and quiet when nothing happened', () => {
  assert.equal(formatNotice({ updated: [], held: [], failed: [], skills: [] }), '');
  const n = formatNotice({
    updated: [{ id: 'plain@m', from: '1.0.0', to: '1.1.0' }],
    held: [{ id: 'grows@m', from: '1.0.0', to: '1.1.0', gained: ['hooks'] }],
    failed: [{ id: 'broken@m', message: 'network down' }],
    skills: ['two'],
  });
  assert.match(n, /plain 1\.0\.0 → 1\.1\.0/);
  assert.match(n, /1 skill/);
  assert.match(n, /grows.*hooks.*claude plugin enable grows@m/);
  assert.match(n, /broken/);
});

test('a notice is shown once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sr-note-'));
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ notice: 'hello', lastRunAt: 5 }));
  assert.equal(takeNotice(dir), 'hello');
  assert.equal(takeNotice(dir), '');
  assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).lastRunAt, 5);
  assert.equal(takeNotice(join(dir, 'nope')), '');
  assert.equal(existsSync(join(dir, 'nope')), false);
  rmSync(dir, { recursive: true, force: true });
});

// On 2026-11-05 updating 32 skills ran past the 3-minute limit, and the update was reported as failed.
test('the skills update gets more time than one plugin update, because it clones every repo', () => {
  const w = fakeWorld();
  applyUpdates(w);
  assert.ok(w.npxOptions?.timeoutMs >= 15 * 60 * 1000);
});
