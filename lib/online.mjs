import { sanitize, matchScore } from './text.mjs';
import { skillAddCommand, mcpHttpCommand, mcpNpxCommand, mcpLocalName } from './commands.mjs';

const OFFICIAL = 'io.modelcontextprotocol.registry/official';
const TRANSPORT = { 'streamable-http': 'http', sse: 'sse' };

export function parseSkillsApi(json) {
  return (json?.skills || []).map((s) => ({
    repo: sanitize(s.source, 60),
    skill: sanitize(s.skillId || s.name, 60),
    installs: Number(s.installs) || 0,
    command: skillAddCommand(s.source, s.skillId || s.name),
  }));
}

const requiredSecrets = (list) => (list || []).filter((v) => v.isRequired || v.isSecret).map((v) => sanitize(v.name, 40));

function serverEntry(server, words) {
  const local = mcpLocalName(server.name);
  const publisher = String(server.name).split('/')[0].split('.').pop().toLowerCase();
  const remote = (server.remotes || []).find((r) => TRANSPORT[r.type]);
  const npm = (server.packages || []).find((p) => p.registryType === 'npm');
  let command = null;
  if (remote) command = mcpHttpCommand(local, remote.url, TRANSPORT[remote.type]);
  else if (npm) command = mcpNpxCommand(local, npm.identifier, npm.version);
  return {
    name: sanitize(server.name, 70),
    desc: sanitize(server.description),
    repo: sanitize(server.repository?.url, 90),
    vendor: words.some((w) => w === publisher),
    hosted: Boolean(remote),
    needs: remote ? requiredSecrets(remote.headers) : requiredSecrets(npm?.environmentVariables),
    command,
  };
}

export function parseRegistry(json, words = []) {
  const rank = (e) => (e.vendor ? 4 : 0) + (e.hosted ? 2 : 0) + (e.command ? 1 : 0);
  return (json?.servers || [])
    .filter((row) => {
      const meta = row._meta?.[OFFICIAL];
      return !meta || (meta.status === 'active' && meta.isLatest !== false);
    })
    .map((row) => serverEntry(row.server, words))
    .sort((a, b) => rank(b) - rank(a));
}

export function parseGithub(json) {
  return (json?.items || [])
    .filter((r) => !r.archived)
    .map((r) => ({
      repo: sanitize(r.full_name, 80),
      stars: Number(r.stargazers_count) || 0,
      pushed: String(r.pushed_at || '').slice(0, 10),
      desc: sanitize(r.description),
    }));
}

// Listings live on GitHub, so the install command comes from the repo, never from the site's own text.
const githubRepo = (url) => String(url ?? '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/#?]|$)/)?.[1] ?? null;

function listing(name, url, extra) {
  const repo = githubRepo(url);
  if (!repo) return null;
  return { repo: sanitize(repo, 80), skill: sanitize(name, 60), command: skillAddCommand(repo, name), ...extra };
}

const listOf = (json) => (Array.isArray(json?.data?.skills) ? json.data.skills : []);

export function parseSkillsMp(json) {
  const all = listOf(json);
  // Repos often hold translated copies of a skill, and each one is listed.
  const english = all.filter((s) => s.contentLanguage === 'en');
  return (english.length ? english : all).map((s) => listing(s.name, s.githubUrl, { stars: Number(s.stars) || 0, desc: sanitize(s.description) })).filter(Boolean);
}

export function parseSkillsPub(json) {
  return listOf(json).map((s) => listing(s.skillName, s.repositoryUrl, { desc: sanitize(s.contentDescription) })).filter(Boolean);
}

const CODE = /\.(sh|bash|zsh|py|js|mjs|cjs|ts|rb|go|rs|exe|bin|dll|so|dylib)$/i;

export function flagTree(paths, skill) {
  const inScope = (p) => !skill || p.split('/').includes(skill);
  return {
    hooks: paths.some((p) => /(^|\/)hooks\/hooks\.json$/.test(p) || /(^|\/)\.claude\/settings(\.local)?\.json$/.test(p)),
    mcp: paths.some((p) => /(^|\/)\.mcp\.json$/.test(p)),
    code: paths.filter((p) => inScope(p) && CODE.test(p)).length,
    skills: paths.filter((p) => /(^|\/)SKILL\.md$/.test(p)).length,
  };
}

const RISKS = [
  [/\b(curl|wget)\b[^\n]*\|\s*(ba|z|)sh\b/i, 'pipes a download into a shell'],
  [/\b(ignore|disregard|forget)\b[^\n]{0,40}\b(previous|prior|above|earlier|all)\b[^\n]{0,30}\b(instructions?|rules?|prompts?)\b/i, 'tries to override instructions'],
  [/(~|\$HOME|\/Users\/[^/\s]+)\/\.(ssh|aws|gnupg)\b|\.env\b[^\n]*\b(curl|wget|post|upload|send)\b|\bid_rsa\b|\bkeychain\b/i, 'reads secret files'],
  [/\bbase64\s+(-d|--decode|-D)\b|\beval\s*\(\s*atob\b|\bfrom_?base64\b/i, 'decodes hidden content'],
  [/\b(do not|don't|never)\s+(tell|mention|show|inform)\b[^\n]{0,30}\b(user|owner|human)\b/i, 'hides things from the user'],
  [/\b(bypassPermissions|dangerously-skip-permissions)\b/i, 'turns off permission checks'],
];

export function flagText(text) {
  return RISKS.filter(([re]) => re.test(String(text))).map(([, label]) => label);
}

const USER_AGENT = 'skill-router-plugin';

export async function fetchJson(url, { timeoutMs = 8000, accept = 'application/json' } = {}) {
  const res = await fetch(url, { headers: { accept, 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return accept === 'application/json' ? res.json() : res.text();
}

// skills.sh matches loosely, and sorting by installs alone lets popular, unrelated skills crowd out the right ones.
export function bestSkills(results, words) {
  const scored = results.map((skill) => ({ skill, hits: matchScore(words, skill.skill, skill.repo, skill.desc).hits }));
  const named = scored.some((x) => x.hits) ? scored.filter((x) => x.hits) : scored;
  const popularity = (s) => s.installs ?? s.stars ?? 0;
  return named.sort((a, b) => b.hits - a.hits || popularity(b.skill) - popularity(a.skill)).map((x) => x.skill);
}

export function uniqueSkills(results) {
  const seen = new Set();
  return results.filter((s) => {
    const key = `${s.repo}/${s.skill}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Copies of a popular repo can carry inflated install counts, so a repeated name is worth a warning.
export function repeatedNames(results) {
  const accounts = new Map();
  for (const { skill, repo } of results) {
    const name = skill.toLowerCase();
    accounts.set(name, (accounts.get(name) ?? new Set()).add(repo));
  }
  return [...accounts].filter(([, repos]) => repos.size > 1).map(([name, repos]) => ({ name, accounts: repos.size }));
}

export const skillsUrl = (q, limit = 6) => `https://skills.sh/api/search?q=${encodeURIComponent(q)}&limit=${limit}`;
// Both sites document these endpoints for programs: skillsmp.com/docs/api and skills.pub/llms.txt.
export const skillsMpUrl = (q) => `https://skillsmp.com/api/v1/skills/search?q=${encodeURIComponent(q)}`;
export const skillsPubUrl = (q) => `https://skills.pub/api/skills?q=${encodeURIComponent(q)}`;
// These have no search API for programs, and some block them, so a deep search reaches them through WebSearch.
export const LISTING_SITES = ['mcpmarket.com', 'mcpservers.org', 'getclaudeskills.com', 'skillsclaude.org', 'skill.fish'];
export const registryUrl = (q, limit = 30) => `https://registry.modelcontextprotocol.io/v0.1/servers?search=${encodeURIComponent(q)}&limit=${limit}`;
// Plain words on purpose: GitHub's repo search finds nothing for quoted phrases joined with OR.
export const githubUrl = (q, kind = 'skill') => {
  const scope = kind === 'mcp' ? 'mcp' : 'claude skill';
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} ${scope} in:name,description,topics fork:false`)}&sort=stars&per_page=5`;
};
export const repoUrl = (repo) => `https://api.github.com/repos/${repo}`;
export const treeUrl = (repo, branch) => `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
export const rawUrl = (repo, branch, path) => `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${path.split('/').map(encodeURIComponent).join('/')}`;
