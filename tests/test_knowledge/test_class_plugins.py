"""Knowledge classes added by packages through the ``molab.knowledge_classes`` entry points."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from molab.knowledge import concepts
from molab.knowledge.concepts import Note, _register_plugin_classes, class_of


class SafetyNoteForTest(Note):
    """A plugin class: same machinery as a built-in Note."""


class _Entry(SimpleNamespace):
    def load(self):
        if isinstance(self.target, Exception):
            raise self.target
        return self.target


class _EntryPoints(list):
    def select(self, *, group):
        return [entry for entry in self if entry.group == group]


@pytest.fixture
def plugin_entries(monkeypatch):
    saved = dict(concepts._PRODUCTS)
    entries = _EntryPoints()
    monkeypatch.setattr("importlib.metadata.entry_points", lambda: entries)
    yield entries
    concepts._PRODUCTS.clear()
    concepts._PRODUCTS.update(saved)


def _entry(target, value="pkg:obj"):
    return _Entry(group=concepts.KNOWLEDGE_CLASS_PLUGINS, value=value, target=target)


def test_a_plugin_class_is_named_by_its_documents(plugin_entries):
    plugin_entries.append(_entry(SafetyNoteForTest))
    _register_plugin_classes()
    assert class_of({"class": "SafetyNoteForTest"}) is SafetyNoteForTest
    assert concepts._product("SafetyNoteForTest") is SafetyNoteForTest


def test_bad_plugins_are_skipped_and_builtins_stay(plugin_entries, caplog):
    class Plan(Note):  # reuses a built-in name
        pass

    plugin_entries.extend([_entry(ImportError("boom")), _entry(object), _entry(Plan)])
    _register_plugin_classes()
    assert concepts._PRODUCTS["Plan"] is concepts.Plan
    assert "object" not in concepts._PRODUCTS
    messages = " ".join(record.getMessage() for record in caplog.records)
    assert "failed to load" in messages
    assert "not a Concept subclass" in messages
    assert "reuses the built-in class name Plan" in messages
