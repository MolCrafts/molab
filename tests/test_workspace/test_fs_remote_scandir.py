"""The molab adapter consumes paginated public file APIs with an explicit scope."""

from molab.workspace.fs_remote import RemoteFS


def test_adapter_lists_metadata_and_reads_batches(molq_destination):
    client, _, cluster, root = molq_destination
    (root / "some file").write_bytes(b"content")
    (root / "directory").mkdir()
    fs = RemoteFS(client, cluster, str(root))
    entries = {entry.name: entry for entry in fs.ls(root, A=True, l=True)}
    assert entries["some file"].is_file and entries["some file"].size == 7
    assert entries["directory"].is_dir
    result = fs.read_many([str(root / "some file"), str(root / "absent"), str(root / "directory")])
    assert result[str(root / "some file")] == b"content"
    assert isinstance(result[str(root / "absent")], FileNotFoundError)
    assert isinstance(result[str(root / "directory")], IsADirectoryError)


def test_adapter_splits_only_explicit_batch_capacity_errors(molq_destination):
    client, _, cluster, root = molq_destination
    paths = []
    for i in range(4):
        path = root / str(i)
        path.write_bytes(bytes([i]) * 200000)
        paths.append(str(path))
    fs = RemoteFS(client, cluster, str(root))
    assert fs.read_many(paths) == {path: bytes([i]) * 200000 for i, path in enumerate(paths)}


def test_cached_run_and_execution_listing_batches_metadata(molq_destination, tmp_path, monkeypatch):
    from molab.workspace import Workspace
    from molab.workspace.fs_cached import CachedRemoteFS
    from molab.workspace.scope import open_serve_root

    client, _, cluster, root = molq_destination
    local = Workspace(root)
    local.materialize()
    project = local.add_project("p")
    experiment = project.add_experiment("e")
    runs = [experiment.add_run(params={"seed": i}) for i in range(4)]
    for run in runs:
        with run.start() as context:
            context.mark_succeeded()
    fs = CachedRemoteFS(
        RemoteFS(client, cluster, str(project.resolve())), mirror_root=tmp_path / "mirror"
    )
    remote = open_serve_root(str(project.resolve()), fs=fs).list_experiments()[0]
    requested = []
    listed = []
    rpc = client.rpc

    def record(method: str, **params: object):
        if method == "files.read_many":
            requested.extend(params["paths"])
        if method == "files.list":
            listed.append(params["path"])
        return rpc(method, **params)

    monkeypatch.setattr(client, "rpc", record)
    remote_runs = remote.list_runs()
    assert {run.id for run in remote_runs} == {run.id for run in runs}
    asked = set(requested)
    assert {str(run.resolve() / "index.md") for run in runs} <= asked
    assert {str(run.resolve() / "executions") for run in runs} <= asked
    assert {str(run.resolve() / "executions" / "e01" / "execution.json") for run in runs} <= asked
    # The runs container is listed once. Attempt directories are probed in the
    # same read_many, so opening the experiment does not list each one.
    assert len(listed) == 1
    assert listed[0].rstrip("/").endswith("/runs")
    requested.clear()
    listed.clear()
    assert all(len(run.executions) == 1 for run in remote_runs)
    assert listed == []
    assert requested == []
    remote.list_runs()
    # The run index.md stays pinned. The second probe is the executions directory plus
    # e01 and one past it, for every run, and nothing is listed again.
    assert listed == []
    assert len(requested) == len(runs) * 3
    assert all(
        path.rstrip("/").endswith("/executions") or path.endswith("/execution.json")
        for path in requested
    )


def test_semantic_prefetch_batches_entity_metadata_without_payloads(
    molq_destination, tmp_path, monkeypatch
):
    from molab.workspace import Workspace
    from molab.workspace.fs_cached import CachedRemoteFS
    from molab.workspace.fs_prefetch import prefetch_workspace_indices

    client, _, cluster, root = molq_destination
    local = Workspace(root)
    local.materialize()
    for i in range(3):
        project = local.add_project(f"p-{i}")
        experiment = project.add_experiment("experiment")
        run = experiment.add_run(params={"seed": i})
        with run.start() as context:
            context.mark_succeeded()
    (root / "payload.bin").write_bytes(b"x" * 300000)
    requested = []
    rpc = client.rpc

    def record_rpc(method, **params: object):
        if method == "files.read_many":
            requested.append(params["paths"])
        return rpc(method, **params)

    monkeypatch.setattr(client, "rpc", record_rpc)
    fs = CachedRemoteFS(RemoteFS(client, cluster, str(root)), mirror_root=tmp_path / "mirror")
    remote = Workspace(str(root), fs=fs)
    warnings = prefetch_workspace_indices(remote, max_workers=2)
    assert not warnings
    assert any(len(paths) == 3 for paths in requested)
    names = {path.rsplit("/", 1)[-1] for paths in requested for path in paths}
    assert names == {"index.md", "execution.json"}
    assert all(len(paths) <= 128 for paths in requested)


def test_remote_project_creation_and_guide_repair(molq_destination) -> None:
    from molab.knowledge import Goal
    from molab.services.agent_guide import sync_agent_files
    from molab.workspace import Workspace
    from molab.workspace.fs_remote import RemoteFS

    client, _registry, cluster, root = molq_destination
    fs = RemoteFS(client, cluster, str(root))
    ws = Workspace(str(root / "remote"), name="remote", fs=fs)
    ws.materialize()
    project = ws.add_project("p")
    directory = str(project.resolve())
    assert fs.is_dir(fs.join(directory, "work"))
    assert "## Verification" in Goal(project, "goal").read()
    guide = fs.join(directory, "AGENTS.md")
    fs.rm(guide)

    assert sync_agent_files(ws).projects_updated == 1
    assert "(knowledges/goal.md)" in fs.read_text(guide)
    assert sync_agent_files(ws).projects_updated == 0
