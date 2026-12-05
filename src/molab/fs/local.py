"""LocalFS — wraps pathlib, os, and shutil behind the FileSystem Protocol."""

from __future__ import annotations

import contextlib
import os
import shutil
import stat as stat_module
import tempfile
from collections.abc import Iterable
from pathlib import Path
from typing import IO, Any, Literal, overload

from .base import DirEntry, FileSystem, PathArg, StatResult, select_ls_entries, select_ls_names


def _is_normal_posix(raw: str) -> bool:
    """Whether ``str(pathlib.Path(raw)) == raw`` without building the Path.

    A conservative check: ``False`` sends the path through pathlib, so only
    a false ``True`` could change a result, and the cases it accepts (no
    ``//``, no ``.`` segment, no trailing ``/``) are the ones pathlib leaves
    as they are.
    """
    return (
        os.sep == "/"
        and raw not in ("", ".", "/")
        and not raw.endswith("/")
        and "//" not in raw
        and "/./" not in raw
        and not raw.startswith("./")
        and not raw.endswith("/.")
    )


class LocalFS:
    """Concrete FileSystem backed by the local filesystem via stdlib.

    Accepts ``str`` or any :class:`os.PathLike[str]` (incl. :class:`molab.Path`);
    returns ``str``.  Internally wraps every argument with :class:`pathlib.Path`,
    which accepts ``PathLike`` natively.
    """

    # ── Path operations ──────────────────────────────────────────────────

    @staticmethod
    def join(*parts: PathArg) -> str:
        # ``str(Path(...))`` normalizes; ``os.path.join`` is three times
        # faster and already normal unless the result has an empty, ``.`` or
        # trailing segment. Joins are on every hot path (each Folder path,
        # each attempt record), so the common case skips pathlib.
        raw = os.path.join(*(os.fspath(p) for p in parts))  # noqa: PTH118 - the point
        if _is_normal_posix(raw):
            return raw
        return str(Path(raw))

    @staticmethod
    def dirname(path: PathArg) -> str:
        return str(Path(path).parent)

    @staticmethod
    def basename(path: PathArg) -> str:
        return str(Path(path).name)

    @staticmethod
    def resolve(path: PathArg) -> str:
        return str(Path(path).expanduser().resolve())

    @staticmethod
    def is_absolute(path: PathArg) -> bool:
        return Path(path).is_absolute()

    # ── Existence / type ─────────────────────────────────────────────────

    @staticmethod
    def exists(path: PathArg) -> bool:
        return Path(path).exists()

    @staticmethod
    def is_dir(path: PathArg) -> bool:
        return Path(path).is_dir()

    @staticmethod
    def is_file(path: PathArg) -> bool:
        return Path(path).is_file()

    # ── Directory operations ─────────────────────────────────────────────

    @staticmethod
    def mkdir(path: PathArg, *, parents: bool = True, exist_ok: bool = True) -> None:
        Path(path).mkdir(parents=parents, exist_ok=exist_ok)

    @overload
    @staticmethod
    def ls(
        path: PathArg,
        *,
        a: bool = False,
        A: bool = False,
        l: Literal[True],  # noqa: E741
    ) -> list[DirEntry]: ...

    @overload
    @staticmethod
    def ls(
        path: PathArg,
        *,
        a: bool = False,
        A: bool = False,
        l: Literal[False] = False,  # noqa: E741
    ) -> list[str]: ...

    @staticmethod
    def ls(
        path: PathArg,
        *,
        a: bool = False,
        A: bool = False,
        l: bool = False,  # noqa: E741
    ) -> list[str] | list[DirEntry]:
        """``ls``. Names only unless ``l=True``, which is one ``os.scandir`` pass.

        A raced deletion mid-walk yields an entry with every flag False rather
        than raising — the directory listing as a whole is still valid.
        """
        if not l:
            return select_ls_names(os.listdir(path), a=a, A=A)  # noqa: PTH208
        entries: list[DirEntry] = []
        with os.scandir(path) as it:
            for entry in it:
                try:
                    is_symlink = entry.is_symlink()
                    is_dir = entry.is_dir()
                    is_file = entry.is_file()
                    size = 0
                    mtime = 0.0
                    if is_dir or is_file:
                        st = entry.stat()
                        size = st.st_size
                        mtime = st.st_mtime
                except OSError:
                    entries.append(
                        DirEntry(name=entry.name, is_dir=False, is_file=False, is_symlink=True)
                    )
                    continue
                entries.append(
                    DirEntry(
                        name=entry.name,
                        is_dir=is_dir,
                        is_file=is_file,
                        is_symlink=is_symlink,
                        size=size,
                        mtime=mtime,
                    )
                )
        dot = dotdot = None
        if a:
            dot = _dot_entry(path, ".")
            dotdot = _dot_entry(Path(path).parent, "..")
        return select_ls_entries(entries, a=a, A=A, dot=dot, dotdot=dotdot)

    @staticmethod
    def glob(path: PathArg, pattern: str) -> Iterable[str]:
        for p in Path(path).glob(pattern):
            yield str(p)

    @staticmethod
    def rglob(path: PathArg, pattern: str) -> Iterable[str]:
        for p in Path(path).rglob(pattern):
            yield str(p)

    # ── Read ─────────────────────────────────────────────────────────────

    @staticmethod
    def read_text(path: PathArg, encoding: str = "utf-8") -> str:
        return Path(path).read_text(encoding=encoding)

    @staticmethod
    def read_bytes(path: PathArg) -> bytes:
        return Path(path).read_bytes()

    @staticmethod
    def read_range(path: PathArg, offset: int, length: int) -> bytes:
        if offset < 0 or length < 0:
            raise ValueError(f"read_range needs non-negative offset/length, got {offset}/{length}")
        if length == 0:
            return b""
        with open(path, "rb") as fh:  # noqa: PTH123
            fh.seek(offset)
            return fh.read(length)

    @staticmethod
    def open(path: PathArg, mode: str = "r", encoding: str = "utf-8") -> IO[Any]:
        if "b" in mode:
            return Path(path).open(mode=mode)  # type: ignore[return]
        return Path(path).open(mode=mode, encoding=encoding)  # type: ignore[return]

    # ── Write ────────────────────────────────────────────────────────────

    @staticmethod
    def write_text(path: PathArg, content: str, *, mode: int = 0o600) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")
        os.chmod(p, mode)  # noqa: PTH101

    @staticmethod
    def write_bytes(path: PathArg, content: bytes, *, mode: int = 0o600) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)
        os.chmod(p, mode)  # noqa: PTH101

    # ── Mutations ────────────────────────────────────────────────────────

    @staticmethod
    def mv(src: PathArg, dst: PathArg) -> None:
        os.rename(src, dst)  # noqa: PTH104

    @staticmethod
    def rm(path: PathArg, *, recursive: bool = False) -> None:
        p = Path(path)
        if not p.exists():
            return
        if p.is_dir() and not p.is_symlink():
            if recursive:
                shutil.rmtree(p)
            else:
                p.rmdir()  # an empty directory only, as RemoteFS does
        else:
            p.unlink()

    @staticmethod
    def cp(
        src: PathArg, dst: PathArg, *, recursive: bool = False, dirs_exist_ok: bool = False
    ) -> None:
        if Path(src).is_dir():
            if not recursive:
                raise IsADirectoryError(os.fspath(src))
            shutil.copytree(src, dst, dirs_exist_ok=dirs_exist_ok)
            return
        Path(dst).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    # ── Metadata ─────────────────────────────────────────────────────────

    @staticmethod
    def stat(path: PathArg) -> StatResult:
        # One syscall: the mode bits already carry the type, so the former
        # `p.is_dir()` + `p.is_file()` pair (two more stats) is pure waste —
        # and on a network mount each of those is a round-trip.
        st = os.stat(path)  # noqa: PTH116
        return StatResult(
            size=st.st_size,
            mtime=st.st_mtime,
            is_dir=stat_module.S_ISDIR(st.st_mode),
            is_file=stat_module.S_ISREG(st.st_mode),
        )

    @staticmethod
    def lstat(path: PathArg) -> StatResult:
        # Reports the *link's* own type (S_ISLNK ⇒ neither dir nor file),
        # which is what "lstat" means; the old body followed the link.
        st = os.lstat(path)
        return StatResult(
            size=st.st_size,
            mtime=st.st_mtime,
            is_dir=stat_module.S_ISDIR(st.st_mode),
            is_file=stat_module.S_ISREG(st.st_mode),
        )

    @staticmethod
    def touch(path: PathArg) -> None:
        Path(path).touch()

    @staticmethod
    def chmod(path: PathArg, mode: int) -> None:
        os.chmod(path, mode)  # noqa: PTH101

    @staticmethod
    def getsize(path: PathArg) -> int:
        return os.path.getsize(path)  # noqa: PTH202

    # ── Symlinks ─────────────────────────────────────────────────────────

    @staticmethod
    def ln(src: PathArg, dst: PathArg) -> None:
        Path(dst).symlink_to(src)

    # ── Atomic I/O ───────────────────────────────────────────────────────

    @staticmethod
    def atomic_write_json(path: PathArg, data: object) -> None:
        # ONE canonical byte form + write mechanics for all JSON writers —
        # delegate to the Layer-0 primitive (temp file, chmod 0600, rename).
        from molab.atomicio import atomic_write_json

        atomic_write_json(Path(path), data)

    @staticmethod
    def atomic_write_text(path: PathArg, content: str, *, encoding: str = "utf-8") -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(p.parent), prefix=f".{p.name}.", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding=encoding) as fh:
                fh.write(content)
            os.chmod(tmp, 0o600)  # noqa: PTH101
            os.replace(tmp, p)  # noqa: PTH105
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(tmp)  # noqa: PTH108
            raise


def _dot_entry(path: PathArg, name: str) -> DirEntry:
    st = os.stat(path)  # noqa: PTH116
    return DirEntry(
        name=name,
        is_dir=stat_module.S_ISDIR(st.st_mode),
        is_file=stat_module.S_ISREG(st.st_mode),
        size=st.st_size,
        mtime=st.st_mtime,
    )


# Verify structural conformance at import time — no runtime cost after first import.
_local_fs = LocalFS()
assert isinstance(_local_fs, FileSystem), "LocalFS must satisfy the FileSystem Protocol"
