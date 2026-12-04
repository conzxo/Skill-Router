---
name: route
description: "Use when a task needs a skill and no line of the skill-router card covers it: reverse engineering, trading, ecommerce, graphic design, image generation, docs, infrastructure, backend, testing, security, marketing or any other project type."
allowed_tools:
  - Bash
  - Skill
---

# Route

Looks up the skills for a task type the always-on card doesn't list.

## Steps

1. Run this with 2 to 4 words naming the task, not the whole request:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/bin/find.mjs" map <words>
   ```

   With no words it lists every topic. With a topic's id, such as `map trading`, it shows only that topic.

2. Invoke up to 3 of the skills it names with the Skill tool, best fit first. Then do the task.

3. If nothing it names fits the task, and the project's own docs already cover it (a runbook, a build page, the handbook), follow those and stop: don't search. Otherwise invoke `skill-router:find`.

## Reading the output

| Part | What it is |
|---|---|
| The line under a heading | The main choices. `pick one` means choose one by the label before it. |
| `also installed` | Narrower skills on the same topic. Use one only if it fits better than the main choices. |
| `Also installed and matching` | Skills the map doesn't know about, such as ones installed recently. Judge them by their descriptions. |
| `search terms` | Words for `skill-router:find`, if none of this fits. |

## Gotchas

- **Explicit-only skills stay off your list.** The last lines of the output name them. They send real orders, publish a site or change production data, so use one only when the user asks for it by name.
- **Matching is loose on purpose.** One shared word brings up a topic, so "product page" can also show the video topic. Pick by what the task is, and ignore topics that only share a word.
- **More skills don't mean better results.** Each one costs tokens, and they can disagree. Stop at 3 even when more of them match.
