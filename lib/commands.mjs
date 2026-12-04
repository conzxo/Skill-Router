// Install commands are built only from names that can't hide shell syntax, because the user runs them with one click.
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SKILL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const NPM_NAME = /^(@[A-Za-z0-9][A-Za-z0-9._-]*\/)?[A-Za-z0-9][A-Za-z0-9._-]*$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+_-]*$/;
const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~%/-]*)?$/;

const noDots = (s) => !s.includes('..');

function safeSource(source) {
  return typeof source === 'string' && source.split('/').every((part) => SEGMENT.test(part)) && noDots(source);
}

export function skillAddCommand(source, skill) {
  if (!safeSource(source) || typeof skill !== 'string' || !SKILL_ID.test(skill)) return null;
  // GitHub owners can't contain a dot, so a dot means a website. The CLI fails on a bare domain, so it needs the scheme.
  const isSite = source.split('/')[0].includes('.');
  if (!isSite && !source.includes('/')) return null;
  return `npx skills add ${isSite ? `https://${source}` : source} --skill ${skill} -g -a claude-code -y`;
}

export function pluginInstallCommand(name, marketplace) {
  if (typeof name !== 'string' || !SEGMENT.test(name) || !noDots(name)) return null;
  if (!marketplace) return `claude plugin install ${name}`;
  if (!SEGMENT.test(marketplace) || !noDots(marketplace)) return null;
  return `claude plugin install ${name}@${marketplace}`;
}

export function mcpHttpCommand(name, url, transport = 'http') {
  if (!SEGMENT.test(name) || !SAFE_URL.test(url) || !noDots(url)) return null;
  return `claude mcp add --scope user --transport ${transport} ${name} ${url}`;
}

export function mcpNpxCommand(name, pkg, version) {
  if (!SEGMENT.test(name) || !NPM_NAME.test(pkg) || !VERSION.test(String(version))) return null;
  return `claude mcp add --scope user ${name} -- npx -y ${pkg}@${version}`;
}

const GENERIC = new Set(['mcp', 'server', 'mcp-server', 'api', 'main', 'official']);

export function mcpLocalName(registryName) {
  const [publisher = '', rest = ''] = String(registryName).split('/');
  const last = publisher.split('.').pop();
  const raw = !rest || GENERIC.has(rest.toLowerCase()) ? last : rest;
  return raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
