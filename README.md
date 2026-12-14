# dev-task

A [Claude Code](https://claude.com/claude-code) skill that takes a development task
from request to checked result, in any project.

1. Claude understands the task, builds it and tests it.
2. A separate `ui-reviewer` agent, which didn't build it, opens the real interface in a
   browser and judges five things: does it work, does it look right, is it easy to use,
   does it show noise (data users don't need), and could it be better.
3. Claude fixes what the reviewer found, for up to three rounds, and reports back.

It doesn't push, merge or deploy until you have seen the report and agreed.

## Install

You need Node.js 20 or newer, and Chrome, Edge or Playwright's Chromium.

macOS, Linux or Git Bash:

```sh
git clone https://github.com/Yoko-ship/dev-task.git
mkdir -p ~/.claude/skills ~/.claude/agents
cp -r dev-task/skills/dev-task ~/.claude/skills/
cp dev-task/agents/ui-reviewer.md ~/.claude/agents/
npm ci --prefix ~/.claude/skills/dev-task/scripts
```

Windows PowerShell:

```powershell
git clone https://github.com/Yoko-ship/dev-task.git
New-Item -ItemType Directory -Force "$HOME\.claude\skills", "$HOME\.claude\agents" | Out-Null
Copy-Item -Recurse -Force dev-task\skills\dev-task "$HOME\.claude\skills\"
Copy-Item -Force dev-task\agents\ui-reviewer.md "$HOME\.claude\agents\"
npm ci --prefix "$HOME\.claude\skills\dev-task\scripts"
```

## Use

Give Claude a task as usual, such as "add a date filter to the orders page". The skill
is written to start by itself for anything to build, change or fix. To start it
yourself, type `/dev-task` and the task.

The reviewer also works alone: "have ui-reviewer check http://localhost:3000/orders".

A full run uses noticeably more tokens than a plain edit, because a second agent
reviews the result. Tiny changes skip the reviewer.

## What's inside

| Path | Purpose |
|---|---|
| `skills/dev-task/SKILL.md` | The workflow |
| `skills/dev-task/references/` | The review rubric, and how to run an app and get past logins |
| `skills/dev-task/scripts/ui-sweep.mjs` | Screenshots by size and theme, plus console errors, failed requests, overflow, contrast and raw values |
| `skills/dev-task/scripts/save-login.mjs` | Saves a test account's session for pages behind a sign-in |
| `agents/ui-reviewer.md` | The reviewer: it reports and never fixes |

## Test

```sh
npm ci --prefix skills/dev-task/scripts
node --test skills/dev-task/tests/ui-sweep.test.mjs
```
