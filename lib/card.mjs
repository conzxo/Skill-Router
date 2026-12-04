export function renderLine(route, has) {
  const use = (route.use || []).filter(has);
  const pick = (route.pick || []).filter((p) => has(p.skill)).map((p) => `${p.when}: ${p.skill}`);
  const alts = (route.alt || []).filter((a) => has(a.skill)).map((a) => `${a.when}: ${a.skill}${a.how ? ` ${a.how}` : ''}`);
  if (!use.length && !pick.length && !alts.length) return '';

  let head;
  if (use.length && pick.length) head = `${route.when} → ${use.join(', ')}, then one of: ${pick.join(' | ')}`;
  else if (pick.length) head = `${route.when}, pick one → ${pick.join(' | ')}`;
  else if (use.length) head = `${route.when} → ${use.join(', ')}`;
  else return `${route.when} → ${alts.join('; ')}`;

  const parens = [...alts, ...(route.note ? [route.note] : [])];
  return parens.length ? `${head} (${parens.join('; ')})` : head;
}

export function buildCard(map, has, { notice = '' } = {}) {
  const lines = map.routes.filter((r) => r.card).map((r) => renderLine(r, has)).filter(Boolean);
  return ['<skill-router>', map.card.intro, ...lines, ...(notice ? [notice] : []), '</skill-router>'].join('\n');
}

export function routeTargets(map) {
  const names = new Set();
  for (const r of map.routes) {
    for (const n of r.use || []) names.add(n);
    for (const p of r.pick || []) names.add(p.skill);
    for (const a of r.alt || []) names.add(a.skill);
    for (const n of r.more || []) names.add(n);
  }
  return names;
}

export function mappedNames(map) {
  return new Set([...routeTargets(map), ...Object.keys(map.explicitOnly), ...Object.keys(map.notRouted)]);
}
