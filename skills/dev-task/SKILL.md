---
name: dev-task
description: "Takes a development task from request to checked result in any project: understand it, build it, test it, then have a separate reviewer use the real interface to judge whether it works, looks right, is easy to use and shows no noise (data users don't need). Use this whenever the user hands over something to build, change or fix in a project - 'add', 'implement', 'make', 'fix this bug', 'redo this page', a ticket, a spec or a screenshot with a complaint - even if they don't ask for testing. Not for questions, research, plans or review-only requests."
argument-hint: "[task]"
---

# Dev task

Take the task to a result the user can accept without testing it themselves.
You build. A separate `ui-reviewer` agent judges, because whoever built a screen
knows what it is meant to say and stops seeing what it actually says.

Task: $ARGUMENTS

(If that line is empty, the task is the user's latest request.)

If the task is to fix findings from an earlier review, those findings are the starting
list: reproduce each one, and give the same list to the reviewer in step 5.

## 1. Understand

Read the project's own rules first: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`,
and the README's run and test sections. `AGENTS.md` is often not loaded
automatically, so open it. Project rules beat this skill wherever they differ,
except for the stop before publishing in step 6.

Then look at the code the task touches and the screen as it is today. For a
visible change, capture "before" screenshots now; they can't be taken later.

Write 3-7 acceptance criteria. Each one is something a person could observe:
"Filtering by date keeps the chosen sort order", not "the filter hook is updated".
Include what happens with no data and when something fails, if that can occur.

Ask the user only when two readings would produce different products. Otherwise
take the sensible reading and state it in the report.

**Size the process to the task:**

| Task | What to do |
|---|---|
| Wording, colour, one-line fix | Build, run the nearest test, look at it yourself. Skip the reviewer. |
| Any other change people will see | All steps |
| Nothing visible (API, job, library) | All steps, but exercise the real endpoint, command or output instead of sending a UI reviewer |

## 2. Set up

Check `git status` before editing. Uncommitted work you didn't make belongs to
someone else: leave it alone, and never stage, stash or revert it. If the folder
is dirty or other sessions use it, work in a separate git worktree on a new
branch. If the task depends on that uncommitted work, stay in the folder and
touch only the files you need. Without git, note which files you change.

Start from the code that is actually deployed, not from whatever the folder has
checked out: fetch, compare, and base the branch on the deployed one.

Run the relevant tests once now, so you can tell old failures from yours.

## 3. Build

- For a bug, reproduce it with a failing test first, then fix the cause rather
  than the reported example. For a feature, write the test of the expected
  behaviour first. If the project has no tests, don't introduce a framework
  unasked; prove the behaviour by running it.
- Reuse the project's components, styles and wording patterns. A new variant of
  something that already exists is a defect even when it looks good.
- Build what was asked. Put other ideas in the report.
- For everything you add to a screen, know what the user does with it. If you
  can't say, leave it out.

## 4. Check it yourself

Run the targeted tests, lint, type check and build, and whatever QA skill or
command the project requires. Start the app and walk the main path once, so the
reviewer isn't spent on something that doesn't load. Read
[references/running-the-app.md](references/running-the-app.md) for starting the app,
realistic data, logins and stale servers.

For an overview in one go (screenshots by size and theme, console errors, failed
requests, overflow, contrast, raw values):

```sh
node "${CLAUDE_SKILL_DIR}/scripts/ui-sweep.mjs" --out <scratch-dir> <full-url> [<full-url> ...]
```

## 5. Independent review

Start the `ui-reviewer` agent. If that type isn't available, start a
general-purpose agent and tell it to follow `${CLAUDE_SKILL_DIR}/references/review-rubric.md`
and to change no project files. If you can't start agents at all, do the review
yourself with the rubric and say in the report that it wasn't independent.

Give it:
- the user's request in their own words, and the acceptance criteria
- the running URL (or how to reach the bot, app or command), the pages affected, and how to sign in as each kind of user the change affects
- who the users are, if the project says
- "before" screenshots, if you took them
- product decisions already made, so it doesn't argue with them again: check
  `docs/ui-decisions.md`, the project rules and your memory
- the skill folder `${CLAUDE_SKILL_DIR}`, the project folder and a scratch folder for its files
- whether the data is real, seeded or mocked

Leave out how you built it, what you were unsure about and what you expect it to
find. That would anchor it to your view.

It returns **blocking** findings, **minor** ones and at most three **ideas**.

- Reproduce a blocking finding before fixing it. If it is wrong, say why in the
  report; don't drop it silently.
- Fix blocking findings, plus minor ones that are cheap and clearly inside the task.
- Don't build the ideas. They change the product, so the user chooses.
- Don't fix what was already broken before this task, unless the task depends on it.
  Pass it on in the report, so it isn't lost and the change stays easy to check.
- Rerun the affected tests, then send the fixes back to the **same** reviewer.
  It re-checks those findings and looks for anything the fix broke.
- Stop after three rounds. If something still blocks, report that plainly.

Afterwards check `git status`: the reviewer should have left no changes.

## 6. Hand over

Stop the servers you started and remove your temporary files. Commit to the
task's branch if the project uses git and its rules allow it, including only
your files.

**Don't push, merge, deploy or publish until the user has seen the report and
agreed**, even where the project's habit is to push after each change. The
exception is a user who said to ship it in this request.

Report briefly, in the user's language, outcome first:

1. **Result:** done, done with limits, or not done, in one or two sentences on what
   people can now do.
2. **Checked:** each criterion with how it was confirmed. Name mocked data and
   anything you couldn't test. Never report a check you didn't run.
3. **Found and fixed** during the review, if anything.
4. **Screenshots:** full paths to the two or three that matter.
5. **Already broken before:** serious problems the reviewer met that aren't part of this
   task, offered as a follow-up. Leave out if none.
6. **Ideas:** up to three, each with what the user gains. Leave out if none.
7. **Next:** where the change is, and the one decision you need from the user.

When the user rejects an idea or settles a design question, offer to record it in
`docs/ui-decisions.md` so later reviews don't raise it again.
