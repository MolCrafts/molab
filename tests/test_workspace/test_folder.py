"""Tests for ``molab.workspace.folder`` — the abstract ``Folder`` base class.

Covers the ``Folder`` lifecycle (lazy mkdir, atomic ``write_json``, id/kind
validation, ``children`` filtering, metadata round-trip, ``delete`` / ``move_to``)
and the one Folder type table — record ``type`` → class, which this module
owns (``register_entity_class`` / ``class_for_entity_type``) and
``concept_from_dir`` consumes; a record of an unregistered type rebuilds as a
bare ``Folder``.
"""

from __future__ import annotations

import time
from pathlib import Path

import pytest

from molab import frontmatter
from molab.fs import LocalFS
from molab.workspace import Experiment, Project, Run, Workspace
from molab.workspace import folder as folder_mod
from molab.workspace.folder import (
    Folder,
    FolderMoveCollisionError,
    class_for_entity_type,
    concept_from_dir,
    register_entity_class,
)


# ``Folder`` has no business subclasses at this level; this private subclass
# exists only so ``children()`` has something concrete to reconstruct. It is a
# production-shaped registrar too, so it also proves the type table takes a
# class registered from anywhere.
@register_entity_class
class _TestSubFolder(Folder):
    """Minimal Folder subclass used only by the children() filter test."""

    _entity_kind = "test.sub-folder"


class TestFolder:
    def test_construction_is_side_effect_free_then_path_lazily_mkdirs(self, tmp_path: Path) -> None:
        """Construction touches no filesystem; the first ``path()`` mkdirs, and
        a second ``path()`` is an idempotent no-op returning the same Path."""
        folder = Folder(parent=None, name="alpha", kind="test.root", root_path=tmp_path)

        target = tmp_path / "alpha"
        assert not target.exists(), "construction must be side-effect-free"

        first = Path(folder.path)
        assert first == target
        assert first.is_dir()
        assert Path(folder.path) == first  # idempotent

    @pytest.mark.parametrize(
        "name, valid",
        [
            ("ok-1", True),
            ("UPPER", False),  # uppercase rejected
            ("../etc", False),  # path traversal rejected
            ("", False),  # empty rejected
            ("!!!", False),  # all-punctuation slugifies to empty
        ],
    )
    def test_name_is_slugified_and_validated(self, tmp_path: Path, name: str, valid: bool) -> None:
        """``slugify(name)`` must yield an id matching ``_KIND_PATTERN``;
        otherwise ``ValueError`` at construction."""
        if valid:
            Folder(parent=None, name=name, kind="test.root", root_path=tmp_path)
        else:
            with pytest.raises(ValueError):
                Folder(parent=None, name=name, kind="test.root", root_path=tmp_path)

    @pytest.mark.parametrize(
        "kind, valid",
        [
            ("workspace.project", True),
            ("WORKSPACE.foo", False),  # uppercase rejected
            (".leading", False),  # leading dot rejected
            ("../etc", False),  # path traversal rejected
            ("", False),  # empty rejected
            ("foo bar", False),  # invalid char rejected
        ],
    )
    def test_kind_is_validated(self, tmp_path: Path, kind: str, valid: bool) -> None:
        """``kind`` must be dotted lowercase ASCII (``_KIND_PATTERN``)."""
        if valid:
            Folder(parent=None, name="alpha", kind=kind, root_path=tmp_path)
        else:
            with pytest.raises(ValueError):
                Folder(parent=None, name="alpha", kind=kind, root_path=tmp_path)

    def test_construction_shapes_parent_vs_root_path(self, tmp_path: Path) -> None:
        """``parent=None`` + ``root_path=None`` is the unmounted state (legal at
        construction; ``.path`` raises until mounted). ``parent`` + ``root_path``
        both set is a ``ValueError``. Nesting walks parent→child correctly."""
        unmounted = Folder(parent=None, name="alpha", kind="test.root", root_path=None)
        assert unmounted._parent is None
        with pytest.raises(RuntimeError, match="unmounted"):
            Path(unmounted.path)

        other = Folder(parent=None, name="other", kind="test.root", root_path=tmp_path)
        with pytest.raises(ValueError):
            Folder(parent=other, name="beta", kind="test.child", root_path=tmp_path)

        root = Folder(parent=None, name="root", kind="test.root", root_path=tmp_path)
        mid = Folder(parent=root, name="mid", kind="test.mid")
        leaf = Folder(parent=mid, name="leaf", kind="test.leaf")
        assert Path(leaf.path) == Path(root.path) / "mid" / "leaf"

    def test_children_lists_materialized_subfolders_and_filters_by_kind(
        self, tmp_path: Path
    ) -> None:
        """``children()`` lists materialized subfolders and filters by ``kind=``;
        a non-materialized parent returns ``[]`` without a mkdir side effect."""
        fresh = Folder(parent=None, name="fresh", kind="test.root", root_path=tmp_path)
        assert fresh.children() == []
        assert not (tmp_path / "fresh").exists(), "children() must not mkdir"

        parent = Folder(parent=None, name="parent", kind="test.root", root_path=tmp_path)
        for name, kind in (
            ("alpha1", "test.alpha"),
            ("alpha2", "test.alpha"),
            ("beta", "test.beta"),
        ):
            _TestSubFolder(parent=parent, name=name, kind=kind).materialize()

        assert len(parent.children()) == 3
        assert all(isinstance(c, Folder) for c in parent.children())
        assert {c.folder_metadata.name for c in parent.children(kind="test.alpha")} == {
            "alpha1",
            "alpha2",
        }
        assert [c.folder_metadata.name for c in parent.children(kind="test.beta")] == ["beta"]

    def test_save_bumps_updated_at_past_created_at(self, tmp_path: Path) -> None:
        """``save()`` advances ``updated_at`` in the ``index.md`` record (sole concept file)."""
        folder = Folder(parent=None, name="alpha", kind="test.root", root_path=tmp_path)
        folder.materialize()
        record_path = Path(folder.path) / "index.md"
        assert record_path.is_file()
        assert not (Path(folder.path) / "meta.json").exists()

        time.sleep(0.001)  # let the clock tick so the bump is observable
        folder.save()

        raw, _body = frontmatter.split(record_path.read_text())
        assert raw["type"] == "test.root"
        created = str(raw["created_at"])
        updated = str(raw["updated_at"])
        assert updated > created

    def test_delete_removes_directory_tree(self, tmp_path: Path) -> None:
        """``delete()`` removes the directory tree (including nested files)."""
        folder = Folder(parent=None, name="alpha", kind="test.root", root_path=tmp_path)
        folder.materialize()
        folder.write_json("file.json", {})

        captured = Path(folder.path)  # capture before delete (re-path would re-mkdir)
        assert captured.exists()
        folder.delete()
        assert not captured.exists()

    def test_move_to_relocates_and_bumps_updated_at(self, tmp_path: Path) -> None:
        """``move_to(new_parent)`` relocates on disk, reparents, and bumps
        ``updated_at``."""
        parent_a = Folder(parent=None, name="parent_a", kind="test.root", root_path=tmp_path)
        parent_b = Folder(parent=None, name="parent_b", kind="test.root", root_path=tmp_path)

        folder = Folder(parent=parent_a, name="movable", kind="test.child")
        folder.materialize()
        old_path = Path(folder.path)
        before = folder.folder_metadata.updated_at

        time.sleep(0.001)
        folder.move_to(parent_b)

        assert not old_path.exists()
        assert folder.parent is parent_b
        assert Path(folder.path) == Path(parent_b.path) / "movable"
        assert Path(folder.path).exists()
        assert folder.folder_metadata.updated_at > before

    def test_move_to_collision_raises(self, tmp_path: Path) -> None:
        """``move_to`` raises ``FolderMoveCollisionError`` when the target exists."""
        parent_a = Folder(parent=None, name="parent_a", kind="test.root", root_path=tmp_path)
        parent_b = Folder(parent=None, name="parent_b", kind="test.root", root_path=tmp_path)

        folder = Folder(parent=parent_a, name="movable", kind="test.child")
        folder.materialize()
        Path(parent_b.path).joinpath("movable").mkdir(parents=True, exist_ok=True)

        with pytest.raises(FolderMoveCollisionError):
            folder.move_to(parent_b)

    @pytest.mark.parametrize("bad_name", ["a/b.json", ".."])
    def test_write_json_rejects_path_separators_and_traversal(
        self, tmp_path: Path, bad_name: str
    ) -> None:
        """``write_json`` rejects names with path separators or ``.``/``..``."""
        folder = Folder(parent=None, name="alpha", kind="test.root", root_path=tmp_path)
        folder.materialize()
        with pytest.raises(ValueError):
            folder.write_json(bad_name, {})


def _marker_dir(root: Path, name: str, marker: dict[str, object]) -> Path:
    """A directory whose ``index.md`` record names an unregistered type."""
    child = Path(root) / "root" / name
    child.mkdir(parents=True, exist_ok=True)
    (child / "index.md").write_text(frontmatter.dump(marker, ""), encoding="utf-8")
    return child


class TestFolderTypeTable:
    """The record-type axis of the one Folder type table, and its ``concept_from_dir`` read."""

    def test_a_registered_class_is_reachable_and_re_registering_keeps_one_entry(self) -> None:
        register_entity_class(_TestSubFolder)

        assert class_for_entity_type("test.sub-folder") is _TestSubFolder
        assert class_for_entity_type("finding") is None

    def test_concept_from_dir_rebuilds_every_built_in_level(self, tmp_path: Path) -> None:
        """The four tree levels rebuild from their own record type — no
        knowledge registry involved."""
        ws = Workspace(root=tmp_path / "lab")
        ws.materialize()
        proj = ws.add_project("p")
        exp = proj.add_experiment("e")
        run = exp.add_run(id="r")

        assert type(concept_from_dir(ws.resolve(), ws)) is Workspace
        assert type(concept_from_dir(proj.resolve(), ws)) is Project
        assert type(concept_from_dir(exp.resolve(), proj)) is Experiment
        assert type(concept_from_dir(run.resolve(), exp)) is Run

    def test_a_directory_with_no_marker_is_not_a_folder(self, tmp_path: Path) -> None:
        """A plain ``index.md`` with no typed record → ``TypeError``, not a bare Folder."""
        parent = Folder(name="root", kind="test.root", root_path=tmp_path)
        bare = Path(parent.path) / "bare"
        bare.mkdir(parents=True, exist_ok=True)
        (bare / "index.md").write_text("# no marker\n")

        with pytest.raises(TypeError, match="is not a Folder"):
            concept_from_dir(str(bare), parent)

    def test_concept_from_dir_rebuilds_an_unregistered_type_as_plain_folder(
        self, tmp_path: Path
    ) -> None:
        """A record of an unregistered type (an old agent session) rebuilds as a bare ``Folder``."""
        parent = Folder(name="root", kind="test.root", root_path=tmp_path)
        child = _marker_dir(tmp_path, "beta", {"type": "agent.session", "id": "d"})

        rebuilt = concept_from_dir(str(child), parent)
        assert type(rebuilt) is Folder


class TestFolderModuleCut:
    """``folder.py`` owns its type tables and nothing of knowledge's vocabulary."""

    def test_the_duplicated_edge_machinery_is_gone(self) -> None:
        """The canonical markdown-edge pair is ``molab.knowledge``'s, not ours."""
        assert not hasattr(folder_mod, "LinkScan")
        assert not hasattr(folder_mod, "append_link")
        for name in ("links", "out_edges", "typed_out_edges"):
            assert not hasattr(Folder, name), f"Folder.{name} still exists"

    def test_the_meta_json_type_table_is_gone(self) -> None:
        """Its only registrar was the agent layer removed in D86."""
        for name in ("register_folder_type", "class_for_folder_type", "_TYPE_TO_CLS"):
            assert not hasattr(folder_mod, name), f"folder.{name} still exists"
        for name in ("register_folder_type", "class_for_folder_type"):
            assert name not in folder_mod.__all__, f"{name} still in folder.__all__"


class TestFolderChildById:
    """Id lookup is ``_child_by_id``; name lookup stays on ``_find_folder``."""

    def test_child_by_id_and_get_folder_resolve_a_project_uuid(
        self, workspace: Workspace, project: Project
    ) -> None:
        found = workspace._child_by_id(project.id, cls=Project)
        assert found is not None
        assert found.id == project.id
        assert workspace._child_by_id("not-a-project", cls=Project) is None
        assert workspace.get_folder(project.id, cls=Project).id == project.id


class TestFolderFs:
    """``Folder.fs`` is the public read-only disk accessor."""

    def test_a_project_and_a_run_share_the_injected_disk(self, tmp_path: Path) -> None:
        disk = LocalFS()
        ws = Workspace(tmp_path / "lab", name="Lab", fs=disk)
        project = ws.add_project("p")
        run = project.add_experiment("e").add_run(params={"seed": 1})

        assert project.fs is disk
        assert run.fs is disk

    def test_an_unmounted_folder_uses_the_local_filesystem(self, tmp_path: Path) -> None:
        folder = Folder(name="x", kind="t", root_path=tmp_path)

        assert isinstance(folder.fs, LocalFS)
