"""``molab.cli.workspace`` — the command implementations that act on a workspace.

``run`` (with ``--dry-run`` in :mod:`.dry_run`) / ``serve`` register on the
top-level app; ``info`` / ``context`` / ``explore`` / ``monitor`` on the
``workspace`` group; ``sync`` / ``push`` / ``pull`` / ``exec`` / ``shell`` on
the ``target`` group; ``resources`` defines the noun groups. The tree is
assembled in :mod:`molab.cli`; target resolution is :mod:`molab.cli._target`.
"""
