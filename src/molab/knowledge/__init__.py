"""``molab.knowledge`` — path-identity knowledge, and the verbs that write it.

A document is a markdown file under ``knowledges/``: YAML frontmatter names
the class (``class: Finding``), the rest is the narrative. Path is identity::

    from molab.knowledge import Knowledge, Note

    wiki = Knowledge("/data/group/wiki")
    for hit in wiki.search("glass transition").hits:
        print(hit.entry.path, hit.entry.title)

    note = Note("/data/group/wiki/cooling")
    note.write("# Cooling\n")
    Note("/data/group/wiki/cooling.md")

The subclasses are ``Note``, ``Goal``, ``Literature``, ``Report``, ``Finding``,
``Plan``, ``Roadmap``, ``Todo``, ``Milestone``, ``Observation``,
``Hypothesis``, ``Decision``, and ``Manuscript`` (a LaTeX paper,
``knowledges/<name>.tex``). Each answers one question (the first line
of its docstring). A Plan is the question, scope and constraints; the
Roadmap, Todo and Milestone that cite it hold its stage order, its work items
and its acceptance criteria. Failure analysis is a Report; harvest of a
scientific outcome is a Finding.

A path, or a **host plus a name**: ``Note(experiment, "Tg Cooling")`` derives
``<experiment>/knowledges/tg-cooling.md`` (and the host's own disk) without
touching disk. ``.path`` is that file. The base class does not construct a
subclass, and it has no ``folder`` or ``parse`` method.

What lives here: the Knowledge handle, the document classes, ``SourceRef``, typed
edges, BM25F retrieval, named wiki sources, and the read-only Zotero importer.
Construct the document you mean: ``Note(host, name)``,
``Finding(host, name, sources=...)``. ``Finding.harvest(run, ...)`` writes one.
A sourced document's ``inputs`` are the asset ids it cites. ``read_cited``
reads the value at a span, and ``read`` returns the narrative.
``GeneratedParts(run).list()`` reads the image assets that attempt registered.
``ZoteroLibrary(path).items()`` reads a library as Literature fields.
``KnowledgeSourceStore(root).search(query)`` and
``SourceRef.normalize(sources, default_host=...)`` stay.
A new document's ``knowledge.created`` history is recorded by
:func:`molab.knowledge.write.write_knowledge`.

**Dependency direction.** ``molab.knowledge`` depends on ``molab.workspace`` —
a document's host is a workspace ``Folder``, and ``harvest`` takes a ``Run`` —
and that dependency is one-way. Every ``molab.workspace`` import lives
**inside a function body** or in an ``if TYPE_CHECKING:`` block (which never
executes), because ``molab/__init__.py`` eagerly loads ``molab.workspace``: a
module-level back-import would make this package import a cycle. A host that
cannot supply a git history or an id simply observes nothing.
"""

from .concept import Knowledge
from .concepts import (
    Decision,
    Finding,
    Goal,
    Hypothesis,
    Literature,
    LiteratureFields,
    Manuscript,
    Milestone,
    Note,
    Observation,
    Plan,
    Report,
    Roadmap,
    Todo,
)
from .edges import Edge, EdgeRole
from .errors import KnowledgeNotFoundError
from .knowledge_item import SourceKind, SourceRef
from .parts import GeneratedPart, GeneratedParts
from .search import (
    SearchHit,
    SearchResult,
)
from .sources import (
    KnowledgeScope,
    KnowledgeSourceStore,
    SourcedHit,
    SourceNotFoundError,
    WikiSource,
)

__all__ = [
    "Decision",
    "Edge",
    "EdgeRole",
    "Finding",
    "GeneratedPart",
    "GeneratedParts",
    "Goal",
    "Hypothesis",
    "Knowledge",
    "KnowledgeNotFoundError",
    "KnowledgeScope",
    "KnowledgeSourceStore",
    "Literature",
    "LiteratureFields",
    "Manuscript",
    "Milestone",
    "Note",
    "Observation",
    "Plan",
    "Report",
    "Roadmap",
    "SearchHit",
    "SearchResult",
    "SourceKind",
    "SourceNotFoundError",
    "SourceRef",
    "SourcedHit",
    "Todo",
    "WikiSource",
]
