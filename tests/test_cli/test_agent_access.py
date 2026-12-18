"""What an agent relies on: one way to name things, JSON on stdout, errors on stderr.

* A run is named by its id, its ``molab:`` ref or its directory, on its own.
* Every read command takes ``--json`` and prints one JSON document on stdout.
* A failure exits non-zero and writes ``Error:`` to stderr, so stdout stays parseable.
* ``runs logs`` reads an attempt's log or traceback without knowing the layout.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

import molab.cli
from molab.workspace import Workspace
from molab.workspace.refs import ref_of


@pytest.fixture
def lab(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "lab", name="lab")
    ws.materialize()
    experiment = ws.add_project("md").add_experiment("tg")
    ok = experiment.add_run(params={"T": 300})
    with ok.start() as ctx:
        ctx.log("run").append("step 0 ok")
        ctx.mark_succeeded()
    bad = experiment.add_run(params={"T": 400})
    with bad.start() as ctx:  # as the engine records a failed task
        ctx.mark_failed(
            "diverged at step 7",
            traceback_text="Traceback (most recent call last):\nRuntimeError: diverged at step 7\n",
        )
    return ws


def _cli(ws: Workspace, *args: str):
    return CliRunner().invoke(molab.cli.app, [*args, "-ws", str(ws.root)])


def _run(ws: Workspace, T: int):
    runs = ws.get_project("md").get_experiment("tg").list_runs()
    return next(r for r in runs if r.parameters["T"] == T)


class TestNamingARun:
    @pytest.mark.parametrize("form", ["id", "ref", "directory"])
    def test_a_run_needs_no_project_or_experiment(
        self, lab: Workspace, form: str, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        run = _run(lab, 300)
        spec = {
            "id": run.id,
            "ref": str(ref_of(run)),
            "directory": str(run.path),
        }[form]
        if form == "directory":
            monkeypatch.chdir(Path(str(lab.root)))
            spec = str(Path(str(run.path)).relative_to(Path(str(lab.root))))

        result = _cli(lab, "runs", "info", spec, "--json")

        assert result.exit_code == 0, result.output
        assert json.loads(result.stdout)["id"] == run.id

    def test_an_unknown_run_is_an_error_on_stderr(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "info", "no-such-run", "--json")

        assert result.exit_code == 1
        assert result.stdout == ""
        assert "Error:" in result.stderr

    def test_an_unknown_experiment_names_the_ones_that_exist(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "list", "-p", "md", "-e", "nope")

        assert result.exit_code == 1
        assert "Experiments: tg" in result.stderr

    def test_an_experiment_is_found_without_its_project(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "list", "-e", "tg", "--json")

        assert result.exit_code == 0, result.output
        assert len(json.loads(result.stdout)) == 2

    def test_compare_finds_an_experiment_without_its_project(self, lab: Workspace) -> None:
        lab.add_project("ml").add_experiment("fit").add_run(params={"T": 1})

        result = _cli(lab, "runs", "compare", "-e", "tg", "--json")

        assert result.exit_code == 0, result.output
        runs = json.loads(result.stdout)["runs"]
        assert sorted(run["parameters"]["T"] for run in runs) == [300, 400]


class TestJson:
    @pytest.mark.parametrize(
        "command",
        [
            ["project", "list"],
            ["project", "info", "md"],
            ["experiment", "list"],
            ["runs", "list"],
            ["asset", "list"],
            ["workspace", "info"],
            ["workspace", "ls"],
            ["knowledge", "list"],
            ["target", "list"],
        ],
    )
    def test_every_read_command_prints_one_json_document(
        self, lab: Workspace, command: list[str]
    ) -> None:
        result = _cli(lab, *command, "--json")

        assert result.exit_code == 0, result.output
        json.loads(result.stdout)

    def test_a_run_lists_each_attempt_with_its_path_and_error(self, lab: Workspace) -> None:
        run = _run(lab, 400)

        data = json.loads(_cli(lab, "runs", "info", run.id, "--json").stdout)

        (attempt,) = data["attempts"]
        assert data["status"] == "failed"
        assert attempt["path"].endswith("/executions/e01")
        assert attempt["error"]["message"] == "diverged at step 7"


class TestResolve:
    def test_resolve_and_undo_show_on_info_and_list(self, lab: Workspace) -> None:
        run = _run(lab, 400)

        before = json.loads(_cli(lab, "runs", "info", run.id, "--json").stdout)
        resolved = _cli(lab, "runs", "resolve", run.id, "--by", "ada", "--json")
        listed = json.loads(_cli(lab, "runs", "list", "-e", "tg", "--json").stdout)
        undone = _cli(lab, "runs", "resolve", run.id, "--undo", "--json")

        assert (before["display_status"], before["attention"]) == ("failed", "open")
        assert before["superseded_by"] is None
        assert resolved.exit_code == 0, resolved.output
        body = json.loads(resolved.stdout)
        assert body["attention"] == "resolved"
        assert body["resolution"]["resolved_by"] == "ada"
        rows = {row["id"]: row for row in listed}
        assert rows[run.id]["attention"] == "resolved"
        assert rows[_run(lab, 300).id]["attention"] is None
        assert json.loads(undone.stdout)["attention"] == "open"

    def test_a_run_that_needs_nothing_is_an_error(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "resolve", _run(lab, 300).id)

        assert result.exit_code == 1
        assert "succeeded" in result.stderr


class TestLogs:
    def test_the_traceback_of_a_failed_attempt(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "logs", _run(lab, 400).id, "--stream", "traceback")

        assert result.exit_code == 0, result.output
        assert "RuntimeError: diverged at step 7" in result.stdout

    def test_the_run_log_tail(self, lab: Workspace) -> None:
        result = _cli(lab, "runs", "logs", _run(lab, 300).id, "-n", "5")

        assert result.exit_code == 0, result.output
        assert "step 0 ok" in result.stdout
        assert len(result.stdout.strip().splitlines()) <= 5

    def test_a_missing_log_or_attempt_is_an_error(self, lab: Workspace) -> None:
        run = _run(lab, 300)
        assert _cli(lab, "runs", "logs", run.id, "--stream", "traceback").exit_code == 1
        missing = _cli(lab, "runs", "logs", run.id, "-x", "e09")
        assert missing.exit_code == 1
        assert "Attempts: e01" in missing.stderr
        assert _cli(lab, "runs", "logs", run.id, "--stream", "nope").exit_code == 1


def test_no_command_spells_the_workspace_as_path() -> None:
    """``-ws`` names the workspace everywhere; ``--path`` and ``-p`` never do."""
    import typer

    def walk(command, path):
        if hasattr(command, "commands"):
            for name, sub in command.commands.items():
                yield from walk(sub, [*path, name])
        else:
            yield path, command

    offenders = []
    for path, command in walk(typer.main.get_command(molab.cli.app), []):
        for param in command.params:
            if "--path" in getattr(param, "opts", ()):
                offenders.append(" ".join(path))
            if "-p" in getattr(param, "opts", ()) and "--project" not in param.opts:
                offenders.append(f"{' '.join(path)} (-p is {param.opts})")
    allowed = {"serve (-p is ['--port', '-p'])", "knowledge serve (-p is ['--port', '-p'])"}
    allowed |= {
        "run (-p is ['--partition', '-p'])",
        "target exec (-p is ['--partition', '-p'])",
        "execute (-p is ['--profile', '-p'])",
    }
    assert set(offenders) <= allowed, sorted(set(offenders) - allowed)


def test_the_cli_reference_lists_every_command() -> None:
    """``docs/en/reference/cli.md`` is the command list an agent reads; it cannot drift."""
    import typer

    def walk(command, path):
        if hasattr(command, "commands"):
            for name, sub in command.commands.items():
                yield from walk(sub, [*path, name])
        elif not command.hidden:
            yield " ".join(path)

    reference = (Path(__file__).parents[2] / "docs/en/reference/cli.md").read_text(encoding="utf-8")
    listed = {line.split("`")[1] for line in reference.splitlines() if line.startswith("| `molab ")}
    names = {" ".join(entry.split()[1:]).split(" [")[0] for entry in listed}
    commands = set(walk(typer.main.get_command(molab.cli.app), []))
    missing = {c for c in commands if not any(n == c or n.startswith(c + " ") for n in names)}
    assert not missing, sorted(missing)


def test_link_verify_and_delete_keep_external_bytes(lab: Workspace, tmp_path: Path) -> None:
    path = tmp_path / "external"
    path.write_text("sample")
    result = _cli(lab, "asset", "link", "raw", str(path), "-p", "md")
    assert result.exit_code == 0, result.output
    asset_id = result.stdout.strip().split("\t")[-1]
    info = json.loads(_cli(lab, "asset", "info", asset_id, "--json").stdout)
    assert info["origin"] == {"kind": "external", "location": str(path)}
    assert info["drift"] == "ok"
    assert json.loads(_cli(lab, "asset", "verify", asset_id, "--json").stdout)["status"] == "ok"
    path.write_text("new bytes")
    failed = _cli(lab, "asset", "verify", asset_id)
    assert failed.exit_code == 1 and info["digest"] in "".join(failed.stderr.split())
    assert _cli(lab, "asset", "delete", asset_id).exit_code == 0
    assert path.read_text() == "new bytes"
    assert not lab.project("md").assets.list()
