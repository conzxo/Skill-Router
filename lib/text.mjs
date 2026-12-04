const FILLER = new Set(`a an and are as at be but by can could do does for from get give go good have help how i if in into is it
its let like make me more my need of on or our out over please should so some that the their them there these this to
up us use using want we what when where which who why will with would you your find search look looking best new
add install setup set skill skills plugin plugins tool tools mcp server servers connector connectors claude code agent
agents`.split(/\s+/));

export function keywords(query) {
  const words = String(query).toLowerCase().split(/[^a-z0-9.+#-]+/).map((w) => w.replace(/^[.-]+|[.-]+$/g, ''));
  return [...new Set(words.filter((w) => w.length > 1 && !FILLER.has(w)))];
}

// Everything found online is shown to the model, so it can't carry markup, shell syntax or control characters.
export function sanitize(text, max = 110) {
  const clean = String(text ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[`<>$]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

const wordPattern = (keyword) => {
  const stem = keyword.length > 3 ? keyword.replace(/s$/, '') : keyword;
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}(s|es)?($|[^a-z0-9])`, 'i');
};

export function matchScore(words, name, ...rest) {
  let hits = 0;
  let score = 0;
  for (const w of words) {
    const re = wordPattern(w);
    const inName = re.test(name);
    const inRest = rest.some((t) => re.test(t || ''));
    if (inName || inRest) hits += 1;
    score += (inName ? 3 : 0) + (inRest ? 1 : 0);
  }
  return { hits, score };
}

export function rank(items, words, fields, needed = Math.max(1, Math.ceil(words.length / 2))) {
  return items
    .map((item) => ({ item, ...matchScore(words, ...fields(item)) }))
    .filter((x) => x.hits >= needed)
    .sort((a, b) => b.hits - a.hits || b.score - a.score)
    .map((x) => x.item);
}
