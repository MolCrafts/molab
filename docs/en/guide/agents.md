# Working with Coding Agents

Coding agents such as Claude Code and Codex edit a workspace the way a person does, by writing files. Left alone they tend to put scripts and plots beside experiment records, hand-write records, and record finished cluster jobs by inventing files. molab handles this in two ways. It gives an agent a legal place for each of those jobs, and it checks every write against the same layout law its own writers obey.

## What an agent reads

Every level has an `AGENTS.md`: the workspace, each project, each experiment and each run. molab writes it when it creates the level. molab owns only the block between `<!-- molab:begin -->` and `<!-- molab:end -->`, which it renders from code. Anything you write outside the markers is kept.

Each block says what the level is and which names are legal there, gives the commands for that level, and points down and up. The way down names the child container, its catalog (`.molab/<container>.jsonl`, refreshed by `molab workspace ls .`) and tells the agent to read the child's `AGENTS.md` first. The way up is `../../AGENTS.md`. So an agent that starts at the root guide can walk the whole tree one guide at a time. An attempt has no guide; the run's guide explains how to read `execution.json`, `run.log` and `traceback.txt`. The root guide also carries the layout tree, what each attempt directory is for, the knowledge classes and their fields, the scratch contract, and a "to do this, run that" table.

A block depends only on its level's kind, so it does not change when a child is added. `molab workspace agents sync` rewrites the block at every level. It also appends any missing managed rules to `.gitignore` and writes the validation baseline when there is none. `molab check tree` reports a level whose guide is missing (`agents.missing`) or out of date (`agents.stale`).

The frontmatter of each `index.md` is that level's record and belongs to molab, so an agent may edit only the body.

## Start work from a Project

`molab project create NAME` and `workspace.add_project(name)` both create a
project-level `AGENTS.md`, a Markdown Goal and a
`work/` directory. Start from the project's directory and follow the Goal link
in its guide. `molab workspace agents sync` fills in these files for existing projects and
preserves custom guide text and existing Goal content.

Use the Goal to state the outcome, acceptance criteria, verification and
constraints. In a Codex session, use
`/goal Read knowledges/goal.md and verify each acceptance criterion before completing it`.
With another agent, give that instruction as a normal prompt. Use the project's `work/` for working files. The Goal can link directly to a
versioned result there, a run or a registered asset. Declare input assets with
`molab runs create -p PROJECT -e EXPERIMENT --input ASSET` (repeatable) or
`experiment.ensure_run(params, inputs=asset_ids)`. Use the resulting run ID
when adopting a completed scheduler job. Any editor can update
its Markdown body. A client can pause or resume its session independently of the
shared evidence. [OpenAI's Codex Goals guide](https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex)

The project guide and `work/` are usable with ordinary file tools. If Molab is
available, use it for managed records and run workspace validation before
finishing. The optional hooks accept portable project files under `work/` and
check their surrounding Molab layout.

## Legal paths

| to | use |
|---|---|
| try something quickly | `projects/<p>/experiments/<e>/scratch/` |
| record a job that ran outside molab | `molab runs adopt RUN -p P -e E --product TASK=PATH --log FILE --job FILE --source FILE` |
| read or write a record's narrative | `molab workspace record show` / `molab workspace record write --from FILE` |
| write a knowledge document | `molab knowledge write NAME TEXT --on HOST --class CLASS --source SOURCE --fields JSON --created-by AGENT` |
| preview what a workflow script would run, writing nothing | `molab run SCRIPT --dry-run --json` |
| list a level's children | `molab workspace ls .` |
| inspect a run and every attempt | `molab runs info RUN --json` |
| read why an attempt failed | `molab runs logs RUN --stream traceback` |
| rank runs by a metric | `molab runs compare -e E --where 'metrics.loss < 0.1' --sort metrics.loss --json` |
| print into the run's record | `from molab import print` ([Tracking a Computation](tracking.md)) |
| record training data | `ctx.metrics.scalar(...)` ([Tracking a Computation](tracking.md#metrics)) |

`scratch/` is for quick tests only. Nothing in it is cited and it stays out of git. It is never listed as a child, and `molab check tree` warns about entries older than 14 days. A long job, or anything a result depends on, becomes a run. When that job has already finished outside molab, `molab runs adopt` moves its files into the run's next attempt (`executions/eNN/`: products under `out/<task>/`, scheduler files under `jobs/`, the log as `run.log`, scripts under `source/`) and seals the record with the real start and end times. The record says `observed: false` — molab holds what was handed over, not what it saw run — so no Milestone check is measured from it, and a succeeded job is adopted with the script that ran it (`--source`, or `--from` a `molab.track()` directory). Once an attempt is sealed, a write into its `out/` or `work/` is refused (`execution.sealed`): new output is a new attempt. `--params` creates the run first when it does not exist yet. `molab experiment scratch clean --older-than 7d` empties old scratch entries, and `--dry-run` lists them without deleting anything.

## The check

`molab check` is the one place the rules live. The `molab` command must be on
`PATH` for the hooks and for agents (`uv tool install molcrafts-molab`, or
`uv tool install --editable` from a checkout); a hook that cannot find it lets
the change through unchecked. The hooks in [molcrafts-harness](https://github.com/MolCrafts/molcrafts-harness) hold no rule, no table of tools and no state. Each hook is one command, `molab check hook`: the agent's event goes in on stdin, and what molab prints is the hook's answer.

- before a write or a shell command: a write molab refuses is denied, with the reason and the molab command to use;
- after a shell command: what the command left illegal in the workspace is handed back to the agent at once;
- at a stop: the stop is blocked while a file the session wrote is illegal, at every stop, until the agent has fixed it.

The questions that answer is built from can be asked directly:

- `molab check path PATH --op write|edit --content-file F [--session S] --json`
- `molab check command --command TEXT --cwd DIR [--session S] --json`
- `molab check session S --json`

With `--session`, molab adds each write it allows inside a workspace to that session's write set (`~/.molcrafts/.molab/check/<session>.jsonl`, a cache; `MOLAB_SESSION_DIR` moves it).

`check command` names the files a shell command would write and asks `check path` about each one. The command is not executed. A command the grammar cannot read is allowed. A command can also run a program, and what a program writes is not on the command line. So the hook brackets every shell command that can touch a workspace the session knows (one it wrote in, or the one it runs in): when the command has ended, the levels that changed are validated, and an error about a file that changed while the command ran is the command's. That file joins the session's write set.

`check path` refuses a write that molab owns: a change to a record's frontmatter, a new `index.md` record, a `<kind>.json` or `meta.json` record, an attempt's `execution.json`, logs, `metrics.mlp.jsonl`, `source/`, `jobs/` or `checkpoints/`, anything under `assets/`, or anything under `.molab/` or `.git/`. It also refuses a knowledge document without a known `class:` and a new file or directory at a level where that name is not legal. Every refusal names the molab command to use instead. Some writes are always allowed: `scratch/`, an attempt's `out/` and `work/`, `workflow.py`, `CLAUDE.md`, `.gitignore`, and any `AGENTS.md` outside its molab block. An edit inside that block is refused (`agents.managed`). A solver's own `meta.json` or `run.json` under `out/` or `scratch/` counts as science payload, not as a record. An edit to a stray that already exists is allowed too, because that is old debt, not a new mess.

`check session` holds a session to the files it wrote and to nothing else. It validates the levels those files sit in and reports an error only when it is about one of them: anchored at the file, under a directory the session made, or at a level whose `index.md` record the session wrote when the rule is about that record. A file the session wrote and then removed owes nothing. The rule is "leave what you wrote legal", so an error on a file the session wrote is the session's to fix even if the file had it before; the hook blocks every stop until it is fixed. Errors on any other file are not reported: they change with molab's rules and with other writers, and they belong to `molab check tree`.

`check tree` checks a whole workspace, for a person or a script: `--snapshot NAME` records the current errors, `--since NAME` reports the errors that snapshot did not have, and `--new-only` compares with the workspace baseline (`.molab/validate-baseline.json`). No hook calls it.

The same report is available directly:

```bash
molab check tree                    # everything
molab check tree --update-baseline  # accept today's debt
molab check tree --new-only         # only what the baseline lacks
```

The `check` commands exit 0 whenever molab itself worked. The verdict's `allowed` field decides:

```json
{"in_workspace": true, "allowed": false, "rule": "index.frontmatter",
 "reason": "The frontmatter of index.md is molab's record …",
 "command": "molab workspace record write -p alpha -e sweep --run t=1 --from FILE",
 "path": "projects/alpha/experiments/sweep/runs/t=1/index.md", "issues": []}
```
