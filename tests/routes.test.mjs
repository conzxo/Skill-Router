import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { routeTargets, mappedNames } from '../lib/card.mjs';

const map = JSON.parse(readFileSync(new URL('../data/routes.json', import.meta.url)));
// A list of what one machine has installed, made by `tools/check-routes.mjs --write-snapshot`. It stays on that machine,
// so the tests that compare the map with it skip where it's missing.
const snapPath = new URL('./fixtures/install-snapshot.json', import.meta.url);
const snap = existsSync(snapPath) ? JSON.parse(readFileSync(snapPath)) : { skills: [], commands: [], userOnly: [] };
const withSnapshot = { skip: existsSync(snapPath) ? false : 'no install snapshot; run tools/check-routes.mjs --write-snapshot' };
const known = new Set([...snap.skills, ...snap.commands, 'skill-router:route', 'skill-router:find']);
const userOnly = new Set(snap.userOnly);

test('every routed name exists in this install', withSnapshot, () => {
  const unknown = [...routeTargets(map)].filter((n) => !known.has(n));
  assert.deepEqual(unknown, []);
});

test('no route points at a skill only the user can type', withSnapshot, () => {
  const bad = [...routeTargets(map)].filter((n) => userOnly.has(n));
  assert.deepEqual(bad, []);
});

test('explicit-only skills are never route targets', () => {
  const targets = routeTargets(map);
  const bad = Object.keys(map.explicitOnly).filter((n) => targets.has(n));
  assert.deepEqual(bad, []);
});

test('every installed skill is mapped or has a stated reason', withSnapshot, () => {
  const mapped = mappedNames(map);
  const missing = snap.skills.filter((n) => !mapped.has(n));
  assert.deepEqual(missing, []);
});

test('a route never asks for more than 3 skills', () => {
  for (const r of map.routes) assert.ok((r.use || []).length <= 3, r.id);
});

test('every project type the map promises has a route with search terms', () => {
  for (const id of ['reverse-engineering', 'trading', 'ecommerce', 'graphic-design', 'image-generation']) {
    const r = map.routes.find((x) => x.id === id);
    assert.ok(r, `no route ${id}`);
    assert.ok((r.search || []).length >= 2, `${id} needs search terms`);
  }
});

test('the project-only design skill is never a target', () => {
  assert.ok(!routeTargets(map).has('design'));
  assert.ok(map.notRouted.design);
});

test('route ids are unique', () => {
  const ids = map.routes.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});
