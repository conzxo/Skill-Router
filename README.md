<h1 align="center">Skill Router: The Right Skills for Every Task</h1>

<p align="center">
  <img src="assets/logo.svg" alt="Skill Router logo: one path picked out of three, white on a blue app icon" width="160">
</p>

<p align="center">
  <b>A Claude Code plugin that picks the right few skills for each task, from the very first prompt.</b>
</p>

<p align="center">
  Install as many skills as you like. Claude uses the ones that fit.
</p>

<p align="center">
  [![MIT license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](LICENSE)
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT">(LICENSE)
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-2F6FE0" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/dependencies-none-1B3C9A" alt="No dependencies">
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="#how-skill-router-works">How it works</a> ·
  <a href="#finding-new-skills">Finding new skills</a> ·
  <a href="#commands">Commands</a> ·
  <a href="#tests">Tests</a> ·
  <a href="#faq">FAQ</a>
</p>

---

Have plugins or skills that you don't know how or when to use? Skill Router hand-picks the best skills for any task to
improve the quality of your work.

## Quick start

```bash
claude plugin marketplace add conzxo/skill-router
```
```bash
claude plugin install conzxo@skill-router --scope user
```

Start a new session. You'll see the routing card load, and Claude will reach for the right skills on its own. Node.js is
needed; there's nothing else to install.

## How Skill Router works

- **A routing card at session start.** A short map from task types to the skills that suit them: a bug goes to
  systematic debugging, a feature to coding guidelines and test-first, a landing page to a design skill, and so on. It
  lists only skills you actually have installed.
- **A reminder on every prompt** keeps Claude using the card, so routing doesn't fade after the first few turns.
- **`skill-router:route`** covers task types the card doesn't list (reverse engineering, trading, infrastructure,
  marketing and many more). It looks the task up in the full map, `data/routes.json`, and loads up to 3 skills.
- **Three skills at most per task.** More skills cost more tokens and can disagree with each other.

## Finding new skills

When nothing installed fits, a task needs a service you don't have, or you're not sure something is even possible,
**`skill-router:find`** searches skills.sh, SkillsMP, skills.pub, the MCP registry and GitHub. It shows you each result's
source and a one-line install command.

**Nothing installs by itself.** You run the command, and a hook asks you before any install command goes through.

## Staying up to date

Once a day, Skill Router checks your plugins and user skills for updates. A plugin whose update adds hooks or MCP
servers is switched off until you've reviewed it.

## Commands

```bash
node bin/find.mjs map [topic]          # the routing map, or one topic with what you have installed
node bin/find.mjs local <query>        # installed skills and plugin catalogs, no network
node bin/find.mjs online <query>       # skills.sh, the MCP registry, GitHub
node bin/update.mjs --check            # list available updates without changing anything
node bin/update.mjs --off              # turn the daily updates off (--on to turn them back on)
```

Set `SKILL_ROUTER_NO_UPDATE=1` to keep the updater from starting.

## Tests

```bash
node --test 'tests/*.test.mjs'
```

`node tools/check-install.mjs` proves a real session loads the plugin, at no token cost. `node tools/check-routes.mjs`
checks the map against what's installed.

## FAQ

**What if I don't have the skills the map names?** The card only shows skills you have. For a topic with nothing
installed, `skill-router:find` can suggest some.

**Will it install anything without asking?** No. It recommends; you run the install command, and a hook asks first.

**Can I change the routes?** Yes. The map is plain JSON in `data/routes.json`.

**Can I turn the updates off?** `node bin/update.mjs --off`, or set `SKILL_ROUTER_NO_UPDATE=1`.

## License

MIT
