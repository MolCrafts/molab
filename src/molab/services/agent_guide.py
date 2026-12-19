"""``molab workspace agents sync`` — each level's guide for coding agents, rendered from code.

Every level (the workspace, each project, experiment and run) has an
``AGENTS.md``; an agent reads the one where it stands and follows it down
(format spec §5, :mod:`.level_guide`). molab owns one marked block of each
file, between :data:`BEGIN_MARKER` and :data:`END_MARKER`, and rewrites only
that block; everything outside it is the user's. The block is rendered from the same constants the writers and the
validator use — the naming law, the declared attempt directories and their
purposes, the knowledge classes — so it cannot describe a layout molab
does not write. The "to do X, run Y" table lists only commands that exist;
a test resolves each one in the CLI.

:func:`sync_agent_files` is the whole sync, and it is idempotent: the block,
the missing managed ``.gitignore`` rules, and the
validation baseline when there is none (D91).
"""

from __future__ import annotations

from functools import cache
from typing import TYPE_CHECKING, Final

from pydantic import BaseModel, ConfigDict

if TYPE_CHECKING:
    from molab.fs import FileSystem
    from molab.workspace import Project, Workspace
    from molab.workspace.folder import Folder

__all__ = [
    "AGENT_COMMANDS",
    "AGENT_CONTEXT",
    "AGENT_PYTHON",
    "BEGIN_MARKER",
    "END_MARKER",
    "AgentSyncResult",
    "managed_block",
    "render_agent_guide",
    "render_guide_at",
    "render_level_guide",
    "splice_block",
    "sync_agent_files",
    "sync_level_files",
    "sync_project_files",
]

BEGIN_MARKER: Final = "<!-- molab:begin -->"
END_MARKER: Final = "<!-- molab:end -->"

_GOAL_TEMPLATE: Final = """# Project goal

## Outcome

<!-- Describe the result to deliver. Fill this in before starting a goal session. -->

## Acceptance criteria

<!-- List observable conditions that must all be satisfied. -->

## Verification

<!-- Name the checks to run or the evidence to inspect for each criterion. -->

## Constraints

<!-- Record scope, limits and requirements to preserve. -->

## Evidence and blockers

<!-- For each criterion, summarize its status and link the evidence directly. Record missing inputs. -->
"""

#: ``(what you want to do, the molab command that does it)``. Every command
#: here resolves in the ``molab`` CLI (pinned by a test).
AGENT_COMMANDS: Final[tuple[tuple[str, str], ...]] = (
    ("See a record", "molab workspace record show [-p P] [-e E] [--run R] --frontmatter"),
    ("Create a project", "molab project create NAME"),
    ("Create an experiment", "molab experiment create NAME -p PROJECT"),
    ("Create a run", "molab runs create -e EXPERIMENT --params '{...}' [--input ASSET]"),
    ("A run and every attempt, as JSON", "molab runs info RUN --json"),
    ("Read an attempt's log or traceback", "molab runs logs RUN [--stream traceback]"),
    (
        "Delete a run (cancel an active attempt first)",
        "molab runs delete RUN [-e EXPERIMENT] [--with-assets] --yes",
    ),
    (
        "Compare runs by parameters and metrics",
        "molab runs compare [-e EXPERIMENT] [--where EXPR] [--sort KEY] [--json]",
    ),
    (
        "Preview what a workflow script would run, writing nothing",
        "molab run workflow.py --dry-run --json",
    ),
    ("Execute a workflow", "molab run workflow.py"),
    (
        "Record a job that ran outside molab",
        "molab runs adopt RUN -p PROJECT -e EXPERIMENT --product TASK=PATH --log FILE "
        "--job FILE --source FILE [--params '{...}'] [--mode MODE]",
    ),
    (
        "Write the narrative of a record",
        "molab workspace record write [-p P] [-e E] [--run R] --from FILE",
    ),
    (
        "Write a knowledge document",
        "molab knowledge write NAME TEXT --on HOST --class CLASS --source SOURCE --fields JSON --created-by AGENT",
    ),
    (
        "Settle a Milestone from a run's registered numbers",
        "molab knowledge evaluate DOC --measure CHECK=molab:asset/ID",
    ),
    (
        "Write a Manuscript's bibliography from the Literature it cites",
        "molab knowledge bib DOC [--out FILE]",
    ),
    (
        "Preview a knowledge document as a reader sees it (or export one HTML file)",
        "molab knowledge serve DOC [--export FILE]",
    ),
    ("Import external data", "molab asset import TITLE PATH --project PROJECT"),
    (
        "Replace an asset's bytes and keep its id",
        "molab asset replace SPEC PATH",
    ),
    ("Empty old scratch entries", "molab experiment scratch clean --older-than 7d"),
    ("Ask whether a write is legal", "molab check path PATH --op write --json"),
    (
        "Ask whether a shell command's writes are legal",
        "molab check command --command COMMAND --cwd DIR --json",
    ),
    ("Compare the workspace with its baseline", "molab check tree --new-only"),
)

#: ``(what you want to do, the Python line that does it)``, rendered in the
#: same table after :data:`AGENT_COMMANDS`. Every name imported here exists
#: at the top level of ``molab`` (pinned by a test). Computation is offered
#: only as a workflow (``molab run``); ``molab.track()`` stays an API for code
#: molab does not run, not a path the guide steers agents to.
AGENT_PYTHON: Final[tuple[tuple[str, str], ...]] = (
    # D92: copied into the current execution's stdout.log / stderr.log.
    ("Print into the run's record", "from molab import print"),
)

#: ``(what you want to do, the call that does it)`` on the ``ctx`` molab hands
#: the code — ``run.start()``'s or a workflow task's — rendered after
#: :data:`AGENT_PYTHON`. Every call resolves on both contexts (pinned by a test).
AGENT_CONTEXT: Final[tuple[tuple[str, str], ...]] = (
    ("Keep a live molplot figure", "ctx.figure(name, spec)"),
    # D93: written live into executions/eNN/metrics.mlp.jsonl.
    ("Record training data", "ctx.metrics.scalar(...)"),
)


class AgentSyncResult(BaseModel):
    """What one :func:`sync_agent_files` changed."""

    model_config = ConfigDict(frozen=True)

    agents_written: bool
    ignore_rules_added: tuple[str, ...] = ()
    baseline_written: bool = False
    levels_updated: int = 0


def _md(text: str) -> str:
    """An RST-flavoured docstring line as markdown (double backticks -> single)."""
    return text.replace("``", "`")


def _layout() -> str:
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.entity_record import INDEX_FILENAME
    from molab.workspace.execution_dirs import list_execution_dirs
    from molab.workspace.execution_fields import EXECUTION_RECORD_FILENAME
    from molab.workspace.naming import (
        AGENT_GUIDE_FILENAME,
        ASSET_CONTAINER,
        EXECUTION_CONTAINER,
        EXPERIMENT_CONTAINER,
        PROJECT_CONTAINER,
        PROJECT_WORK_CONTAINER,
        RUN_CONTAINER,
        SCRATCH_CONTAINER,
        VALUE_CONTAINER,
        WORKFLOW_LIB_CONTAINER,
        WORKFLOW_SCRIPT_FILENAME,
        execution_slug,
    )

    rows: list[tuple[str, str]] = [
        ("./", ""),
        (f"├── {INDEX_FILENAME}", "workspace record + narrative; start here"),
        (f"├── {AGENT_GUIDE_FILENAME}", "this guide"),
        (
            f"├── {KNOWLEDGE_CONTAINER}/<slug>.md|.html",
            "knowledge documents (also at every level below)",
        ),
        (f"└── {PROJECT_CONTAINER}/<project>/", "directory name = slug of the project name"),
        (f"    ├── {INDEX_FILENAME}", "project record"),
        (f"    ├── {AGENT_GUIDE_FILENAME}", "project guide"),
        (f"    ├── {KNOWLEDGE_CONTAINER}/goal.md", "default project goal"),
        (f"    ├── {PROJECT_WORK_CONTAINER}/", "working scripts and intermediate files"),
        (f"    ├── {ASSET_CONTAINER}/<title>/", "imported files (molab asset import)"),
        (f"    └── {EXPERIMENT_CONTAINER}/<experiment>/", ""),
        (f"        ├── {INDEX_FILENAME}", "experiment record"),
        (f"        ├── {WORKFLOW_SCRIPT_FILENAME}", "the experiment's workflow script"),
        (
            f"        ├── {WORKFLOW_LIB_CONTAINER}/",
            "the workflow's own modules, once one file is too big",
        ),
        (
            f"        ├── {ASSET_CONTAINER}/<run>--<title>/",
            "a run's final products (ctx.register). New bytes keep the id: molab asset replace",
        ),
        (f"        ├── {SCRATCH_CONTAINER}/", "quick tests only; disposable, gitignored"),
        (f"        └── {RUN_CONTAINER}/<key=value_…>/", "directory name = the run's parameters"),
        (f"            ├── {INDEX_FILENAME}", "run record (parameters) + attempt list"),
        (
            f"            ├── {VALUE_CONTAINER}/<sha256>.json|.pkl",
            "every task input/output, stored once (molab's; journals cite them by ref)",
        ),
        (f"            └── {EXECUTION_CONTAINER}/{execution_slug(1)}/", "one attempt"),
        (f"                ├── {EXECUTION_RECORD_FILENAME}", "the attempt record (molab's)"),
        ("                ├── run.log, traceback.txt", "the attempt's log and failure"),
    ]
    dirs = list_execution_dirs()
    for position, directory in enumerate(dirs):
        branch = "└──" if position == len(dirs) - 1 else "├──"
        rows.append((f"                {branch} {directory.name}/", _md(directory.purpose)))
    width = max(len(left) for left, _ in rows) + 2
    lines = [f"{left:<{width}}{note}".rstrip() if note else left for left, note in rows]
    return "\n".join(lines)


def _knowledge_classes() -> str:
    from molab.knowledge.concepts import _PRODUCTS

    lines = ["| class | what it is | its fields |", "|---|---|---|"]
    for name, klass in _PRODUCTS.items():
        doc = (klass.__doc__ or "").strip().splitlines()
        model = klass.FIELDS
        fields = ", ".join(f"`{key}`" for key in model.model_fields) if model else "none"
        lines.append(f"| `{name}` | {_md(doc[0]) if doc else ''} | {fields} |")
    return "\n".join(lines)


def _commands() -> str:
    lines = ["| to | run |", "|---|---|"]
    rows = AGENT_COMMANDS + AGENT_PYTHON + AGENT_CONTEXT
    lines.extend(f"| {task} | `{command}` |" for task, command in rows)
    return "\n".join(lines)


def render_agent_guide(ws: Workspace) -> str:
    """The managed block of the workspace's ``AGENTS.md``, markers included."""
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.naming import (
        SCRATCH_CONTAINER,
        WORKFLOW_LIB_CONTAINER,
        WORKFLOW_SCRIPT_FILENAME,
    )

    from .level_guide import level_sections

    name = ws.metadata.name
    sections = [
        BEGIN_MARKER,
        f"## molab workspace: {name}",
        "",
        "molab writes this block (`molab workspace agents sync`) and rewrites it; keep your own "
        "notes outside the markers. The optional molcrafts-harness hooks call "
        "`molab check` before writes and when a session ends.",
        "",
        "### Tools",
        "",
        "Prefer the MolCrafts tool that owns the step: molpy for structure, force "
        "fields and trajectories, molplot for figures, molvis for molecules, molq for "
        "jobs, and molab for this workspace. Reading, searching, editing, git, "
        "interpreters, package managers, and tests stay available. When a MolCrafts "
        "API for a step is missing, report that gap and continue the rest of the task.",
        "",
        "### Project goals",
        "",
        "When working on a project, read its `AGENTS.md` and follow its Goal link. "
        "The Goal records the outcome, acceptance criteria, checks and constraints. "
        "Link each criterion directly to evidence that travels with the project. "
        "A client with native goals can use the same document as its session objective.",
        "",
        "### Find your way",
        "",
        "Start at `./index.md`. The tree is the index: a level's children are the "
        "directories of its container (`projects/`, `experiments/`, `runs/`, "
        "`executions/`), each with its own `index.md` record and its own `AGENTS.md`; "
        "read that guide when you enter a level. A level's knowledge "
        f"documents are under its `{KNOWLEDGE_CONTAINER}/`. An experiment's workflow "
        "code is its `workflow.py` (or `workflow.ir.json`).",
        "",
        "### The frontmatter is molab's",
        "",
        "The frontmatter of each `index.md` is that level's record. molab writes it; "
        "edit only the body below the closing "
        "`---` (or use `molab workspace record write`). Never write `index.md` to create a "
        "record, a `<kind>.json` / `meta.json` record, or anything an attempt owns "
        "(`execution.json`, logs, `metrics.mlp.jsonl`, `source/`, `jobs/`, `checkpoints/`); "
        "use the command in the table below.",
        "",
        level_sections("workspace"),
        "",
        "### Layout",
        "",
        "```text",
        _layout(),
        "```",
        "",
        "Anything else at a level is a stray, and `molab check tree` reports it.",
        "",
        f"### `{SCRATCH_CONTAINER}/`",
        "",
        f"Each experiment may have a `{SCRATCH_CONTAINER}/` for tests whose output nothing "
        "uses: a smoke run, a timing benchmark, a throwaway plot. A test may go through the "
        "scheduler like any job (sbatch, molq). Nothing in it is cited and it is not in git.",
        "",
        "What decides is the use of the output, not its length or how it was submitted. A job "
        "whose output a later step or a document uses (production MD, a dataset, a training, "
        "an evaluation) is a run from the moment it is submitted: execute it through molab, or "
        "open a live run for it with `molab.track()`. Record a finished outside job with "
        "`molab runs adopt`. molab's UI and the agents that read the workspace see only runs "
        "and documents, so work left in scratch is invisible to them. "
        "`molab experiment scratch clean` empties old entries.",
        "",
        "### Keep the workspace tidy",
        "",
        "- Build every plot with molplot spec builders and keep it with `ctx.figure(name, spec)`. "
        "View it live in MolPlot. Never save image files or hand-write chart JSON.",
        "- Register only final products with `ctx.register`: structures, force fields, "
        "solver inputs. Logs and per-task evidence stay in the attempt's `out/`; "
        "molab refuses a log.",
        "- A run's product has one slot, `assets/<run>--<title>/`. Re-running replaces it "
        "and keeps its `molab:asset/<id>`, so a citation always names the current bytes.",
        "- One subject is one document. Rewrite it under the same name; never add `-v2`. "
        "Delete a document that is wrong or superseded; git keeps the old text.",
        "- A Report cites the `molab:asset/<id>` of each product it describes, so molab's "
        "viewers render it. Never link a `localhost` server.",
        f"- When `{WORKFLOW_SCRIPT_FILENAME}` grows past a few hundred lines, move its tasks "
        f"into modules under `{WORKFLOW_LIB_CONTAINER}/`.",
        "- Create an experiment when its work starts, not in advance.",
        "",
        "### Knowledge documents",
        "",
        f"A document is `<level>/{KNOWLEDGE_CONTAINER}/<slug>.md` (YAML frontmatter + markdown) "
        'or `<slug>.html` (the record as JSON in `<script id="molab-record">`, a body of '
        "`<molab-markdown>` blocks and `<molab-…>` elements); its record names one class "
        "(`class:`). The table is the set. Write them with `molab knowledge write` "
        "(`--format html` for the HTML form). A `Manuscript` is `<slug>.tex`: LaTeX that "
        "compiles as it stands, its record in a leading `%%` comment block and its sources "
        "as `% - [@role label](target)` comment lines; each `\\cite{key}` names a "
        "`Literature` document (its file name) in that level or one above, and "
        "`molab knowledge bib DOC` writes the bibliography from them.",
        "",
        _knowledge_classes(),
        "",
        "Any other frontmatter key is refused. A `Roadmap`, `Todo` or `Milestone` cites "
        "the `Plan` it belongs to; a stage a `Todo` item or a `Milestone` names must be "
        "on a `Roadmap` that cites the same `Plan`.",
        "",
        "### To do this, run that",
        "",
        _commands(),
        "",
        "If the stop check blocks completion, fix the files it names and try again.",
        END_MARKER,
    ]
    return "\n".join(sections) + "\n"


def managed_block(text: str) -> str:
    """The managed block of *text*, markers included; ``""`` when it has none."""
    start = text.find(BEGIN_MARKER)
    end = text.find(END_MARKER, start + len(BEGIN_MARKER)) if start >= 0 else -1
    if start < 0 or end < 0:
        return ""
    return text[start : end + len(END_MARKER)] + "\n"


def splice_block(text: str, block: str) -> str:
    """*text* with its managed block replaced by *block* (appended when absent).

    Everything outside the markers is kept byte for byte.
    """
    start = text.find(BEGIN_MARKER)
    end = text.find(END_MARKER, start + len(BEGIN_MARKER)) if start >= 0 else -1
    if start >= 0 and end >= 0:
        tail = text[end + len(END_MARKER) :]
        if tail.startswith("\n"):
            tail = tail[1:]
        elif tail.startswith("\r\n"):
            tail = tail[2:]
        return f"{text[:start]}{block}{tail}"
    if not text:
        return block
    separator = "" if text.endswith("\n\n") else ("\n" if text.endswith("\n") else "\n\n")
    return f"{text}{separator}{block}"


def _read_guide(fs: FileSystem, path: str) -> str:
    try:
        with fs.open(path, "rb") as handle:
            return handle.read().decode("utf-8")
    except FileNotFoundError:
        return ""


def _sync_guide(fs: FileSystem, directory: str, block: str) -> bool:
    from molab.workspace.naming import AGENT_GUIDE_FILENAME

    agents = fs.join(directory, AGENT_GUIDE_FILENAME)
    current = _read_guide(fs, agents)
    updated = splice_block(current, block)
    if updated == current:
        return False
    fs.atomic_write_text(agents, updated)
    return True


def _project_guide(goal_path: str, work: str) -> str:
    from .level_guide import level_sections

    return f"""{BEGIN_MARKER}
## molab project

{level_sections("project")}

### Working in this project

- Read [the project Goal]({goal_path}) and [the project index](index.md). If the
  Goal is still a template, follow the user's task. Fill in a Goal for work that
  needs a persistent objective and verifiable acceptance criteria.
- In Codex, you can start with `/goal Read {goal_path}, deliver its outcome
  within its constraints, and verify each acceptance criterion`. Other agents
  can follow the same document from an ordinary prompt. Use the client to
  manage any session budget, pause or resume.
- Edit the Goal with any text editor and preserve record frontmatter. For
  each criterion, summarize its status and link directly to retrievable
  evidence, such as a versioned file in the project's `{work}/`, an existing
  run or an asset. Record any missing inputs.
{END_MARKER}
"""


def _project_goal(fs: FileSystem, directory: str) -> tuple[str, bool]:
    """Choose an available Goal name without replacing a pre-existing document."""
    from molab.knowledge.frontmatter import split_frontmatter
    from molab.knowledge.naming import knowledge_stem

    names = set(fs.ls(directory, A=True)) if fs.is_dir(directory) else set()
    reserved = {knowledge_stem(name).casefold() for name in names}
    for number in range(len(reserved) + 1):
        name = "goal" if number == 0 else "project-goal"
        if number > 1:
            name = f"{name}-{number}"
        if name not in reserved:
            return name, True
        filename = f"{name}.md"
        path = fs.join(directory, filename)
        if filename in names and fs.is_file(path):
            meta, _ = split_frontmatter(fs.read_text(path), path=path)
            if meta.get("class") == "Goal":
                return name, False
    raise AssertionError("no available project Goal name")


def sync_project_files(project: Project) -> bool:
    """Seed a portable project guide and Goal, preserving existing project content."""
    from molab.knowledge import Goal
    from molab.knowledge.mutation import mutation
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.knowledge.write import write_knowledge
    from molab.workspace.entity_record import record_lock
    from molab.workspace.naming import (
        AGENT_GUIDE_FILENAME,
        PROJECT_WORK_CONTAINER,
    )

    fs = project.fs
    directory = str(project.resolve())
    with record_lock(fs, fs.join(directory, AGENT_GUIDE_FILENAME), directory):
        goal, missing = _project_goal(fs, fs.join(directory, KNOWLEDGE_CONTAINER))
        work = fs.join(directory, PROJECT_WORK_CONTAINER)
        work_missing = not fs.is_dir(work)
        if work_missing:
            fs.mkdir(work, parents=True, exist_ok=True)
        goal_path = f"{KNOWLEDGE_CONTAINER}/{goal}.md"
        agents = _sync_guide(fs, directory, _project_guide(goal_path, PROJECT_WORK_CONTAINER))
        if missing:
            doc = Goal(fs.join(directory, goal_path), fs=fs)
            with mutation(doc, "knowledge.created", f"scaffold {goal}") as change:
                if not doc.exists():
                    write_knowledge(
                        project, name=goal, of=Goal, created_by="molab", text=_GOAL_TEMPLATE
                    )
                if agents:
                    change.touched.append(fs.join(directory, AGENT_GUIDE_FILENAME))
    return missing or work_missing or agents


def render_level_guide(level: Folder) -> str:
    """The managed block of *level*'s ``AGENTS.md``, markers included."""
    from molab.workspace import Experiment, Project, Workspace

    if isinstance(level, Workspace):
        return render_agent_guide(level)
    kind = (
        "project"
        if isinstance(level, Project)
        else "experiment"
        if isinstance(level, Experiment)
        else "run"
    )
    return render_guide_at(level.fs, str(level.resolve()), kind)


def render_guide_at(fs: FileSystem, directory: str, kind: str) -> str:
    """The managed block for the *kind* level at *directory* (not the workspace).

    Only a project's block reads the disk (the name of its Goal); the others
    depend on the kind alone.
    """
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.naming import PROJECT_WORK_CONTAINER

    if kind == "project":
        goal, _ = _project_goal(fs, fs.join(directory, KNOWLEDGE_CONTAINER))
        return _project_guide(f"{KNOWLEDGE_CONTAINER}/{goal}.md", PROJECT_WORK_CONTAINER)
    return _leaf_guide(kind)


@cache
def _leaf_guide(kind: str) -> str:
    from .level_guide import level_sections

    return f"{BEGIN_MARKER}\n## molab {kind}\n\n{level_sections(kind)}\n{END_MARKER}\n"


def sync_level_files(level: Folder) -> bool:
    """Bring one level's guide (a project's: its whole scaffold) up to date.

    The writer the workspace calls when it creates a level
    (``molab.workspace.scaffold``). Returns whether anything was written.
    """
    from molab.workspace import Project
    from molab.workspace.entity_record import record_lock
    from molab.workspace.naming import AGENT_GUIDE_FILENAME

    if isinstance(level, Project):
        return sync_project_files(level)
    fs = level.fs
    directory = str(level.resolve())
    with record_lock(fs, fs.join(directory, AGENT_GUIDE_FILENAME), directory):
        return _sync_guide(fs, directory, render_level_guide(level))


def sync_agent_files(ws: Workspace) -> AgentSyncResult:
    """Bring the agent files of *ws* and every level below it up to date.

    * ``AGENTS.md`` at every level: the managed block rendered by
      :func:`render_level_guide`, everything outside the markers preserved;
      a project's Goal and ``work/`` when missing.
    * ``.gitignore``: the managed rules it lacks are appended.
    * ``.molab/validate-baseline.json``: written when absent, so ``molab
      validate --new-only`` holds agents to what they add, not to old debt.

    Git ignore rules and the validation baseline apply to local workspaces.
    """
    from molab.workspace.fs_local import LocalFS
    from molab.workspace.history import GitHistory

    from .workspace_check import baseline_path, write_baseline

    root = str(ws.resolve())
    agents_written = sync_level_files(ws)
    levels_updated = 0
    for project in ws.projects():
        levels_updated += sync_project_files(project)
        for experiment in project.list_experiments():
            levels_updated += sync_level_files(experiment)
            levels_updated += sum(sync_level_files(run) for run in experiment.list_runs())
    added = ()
    baseline_written = False
    if isinstance(ws.fs, LocalFS):
        added = GitHistory(root).ensure_ignore_rules()
        if not baseline_path(ws).exists():
            write_baseline(ws)
            baseline_written = True
    return AgentSyncResult(
        agents_written=agents_written,
        ignore_rules_added=added,
        baseline_written=baseline_written,
        levels_updated=levels_updated,
    )
