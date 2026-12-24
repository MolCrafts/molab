"""Edit narrative graph links at the canonical markdown parser's source ranges.

There is no relation store: an occurrence identifies one link in the current
document, and every mutation requires the digest of that document.
"""

from __future__ import annotations

from typing import Literal

from .concept import Concept, RelationLink, append_link
from .edges import EdgeRole, encode_label, validate_role
from .fields import DigestConflictError, digest_of


def relation_links(doc: Concept, body: str | None = None) -> list[RelationLink]:
    """Return the editable occurrences in the trailing relations block."""
    return doc.scan_links(doc.read() if body is None else body).relations


def mutate_relation(
    doc: Concept,
    *,
    action: Literal["add", "replace", "remove"],
    if_match: str,
    occurrence: int | None = None,
    target: str | None = None,
    role: EdgeRole = "references",
    text: str | None = None,
) -> str:
    """Write one relation and return the new digest.

    Removal deletes the whole list item. Role edits replace only the label's role channel,
    preserving its text, original target spelling and surrounding narrative.
    The digest check and the write run under the document's lock, and the
    change is one ``knowledge.relation_changed`` history commit
    (:func:`~molab.knowledge.mutation.mutation`).
    """
    from .mutation import mutation

    with mutation(doc, "knowledge.relation_changed", f"{action} relation of {doc.name}"):
        if digest_of(doc) != if_match:
            raise DigestConflictError(f"{doc.path} changed since it was read")
        validate_role(role)
        if action == "add":
            if not target:
                raise ValueError("add requires a target")
            if target.startswith(("http://", "https://")):
                _validate_web_role(role)
            append_link(doc, target, text=text, role=role)
        else:
            body = doc.read()
            links = relation_links(doc, body)
            if occurrence is None or occurrence < 0 or occurrence >= len(links):
                raise ValueError("relation occurrence no longer exists")
            link = links[occurrence]
            if action == "replace":
                if link.target.startswith(("http://", "https://")):
                    _validate_web_role(role)
                body = (
                    body[: link.label_start]
                    + encode_label(role, link.label)
                    + body[link.label_end :]
                )
            elif action == "remove":
                start = body.rfind("\n", 0, link.start) + 1
                end = body.find("\n", link.end)
                end = len(body) if end < 0 else end
                body = body[:start] + body[end + 1 :]
            else:
                raise ValueError(f"unknown relation action {action!r}")
            doc.write(body)
        return digest_of(doc)


def _validate_web_role(role: EdgeRole) -> None:
    if role not in {"references", "cites", "derived_from"}:
        raise ValueError("web links support references, cites or derived_from")
