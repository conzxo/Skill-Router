import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCard, renderLine } from '../lib/card.mjs';

const map = JSON.parse(readFileSync(new URL('../data/routes.json', import.meta.url)));
const all = () => true;

test('a use route lists its skills in order', () => {
  const line = renderLine({ when: 'bug', use: ['a:one', 'b:two'] }, all);
  assert.equal(line, 'bug → a:one, b:two');
});

test('a pick route says pick one and labels each choice', () => {
  const line = renderLine({ when: 'UI', pick: [{ when: 'new page', skill: 'x' }, { when: 'audit', skill: 'y' }] }, all);
  assert.equal(line, 'UI, pick one → new page: x | audit: y');
});

test('use plus pick reads as those skills, then one choice', () => {
  const line = renderLine({ when: 'video', use: ['a'], pick: [{ when: 'orbit', skill: 'x' }, { when: 'loop', skill: 'y' }] }, all);
  assert.equal(line, 'video → a, then one of: orbit: x | loop: y');
});

test('skills that are not installed are left out', () => {
  const has = (n) => n !== 'b:two';
  assert.equal(renderLine({ when: 'bug', use: ['a:one', 'b:two'] }, has), 'bug → a:one');
});

test('a line with nothing installed disappears', () => {
  assert.equal(renderLine({ when: 'bug', use: ['b:two'] }, (n) => n !== 'b:two'), '');
});

test('alternates are shown only when installed', () => {
  const r = { when: 'bug', use: ['a'], alt: [{ when: 'slow', skill: 'b', how: 'first' }] };
  assert.equal(renderLine(r, all), 'bug → a (slow: b first)');
  assert.equal(renderLine(r, (n) => n === 'a'), 'bug → a');
});

test('the real card stays small', () => {
  const card = buildCard(map, all);
  assert.ok(card.length <= 2400, `card is ${card.length} chars`);
});

// The review of 2026-11-06: the line fired for an existing script while its render was already running, "but the routing rule asks for them".
test('the Blender line leaves running or editing an existing script or pipeline to the code line', () => {
  const line = buildCard(map, all).split('\n').find((l) => l.startsWith('Blender'));
  assert.match(line, /edit or run an existing script or pipeline: the code line/);
});

test('the real card names every use case it promises', () => {
  const card = buildCard(map, all);
  for (const needle of [
    'superpowers:systematic-debugging', 'andrej-karpathy-skills:karpathy-guidelines', 'mattpocock-skills:code-review',
    'impeccable:impeccable', 'superseo:page-audit', 'claude-seo:seo-audit', 'core-3d-animation:gsap-scrolltrigger',
    'product-polish', 'turntable', 'skill-router:find', 'skill-router:route',
    'reverse engineering', 'trading', 'ecommerce', 'graphic design', 'image generation',
  ]) assert.ok(card.includes(needle), `missing ${needle}`);
});

test('the card says never to install', () => {
  assert.match(buildCard(map, all), /never install/i);
});

test('an update notice is added at the end', () => {
  const card = buildCard(map, all, { notice: 'Updated: superpowers 6.2.0 → 6.4.2.' });
  assert.ok(card.includes('Updated: superpowers 6.2.0 → 6.4.2.'));
});

test('with nothing installed the card only keeps the router lines', () => {
  const card = buildCard(map, (n) => n.startsWith('skill-router:'));
  assert.ok(!card.includes('superpowers:'), card);
  assert.ok(card.includes('skill-router:find'));
});
