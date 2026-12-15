# History and Data

A molab workspace is a git repository. Each change molab makes ends in a
commit, and the commit message carries the typed fact: what happened, to
which entity, by whom. Git holds the records: each level's `index.md`, each
attempt's `execution.json`, each asset's `asset.json`, task values, logs and
small files.

Git does not hold bulk bytes: imported payloads, trajectories, checkpoints, or
any file over 1 MiB. An asset's record still names those bytes by their
digest, the way a DVC pointer file does. The **data remote** is where the
bytes themselves go, addressed by that digest. Together, git and the data
remote carry a whole workspace to another machine.

## The data remote

The data remote is a directory, either on this machine (a disk, a NAS mount)
or behind a molq destination (`cluster:/path`). Set it once:

```bash
molab history remote /mnt/lab-store          # or: molab history remote hpc:/project/lab-store
molab history remote                         # show it
molab history remote --unset
```

The URL is stored in the workspace record. A collaborator who clones the
workspace therefore knows where its bytes are. It must be absolute, because
it is shared.

The remote is content-addressed (`sha256/<2>/<62>`), so identical bytes are
stored once. A directory asset is stored as one object per file, plus a
manifest that is written last. Every object is written under a temporary name
and then renamed. Every byte fetched back is checked against its digest before
molab puts it where the record says it belongs.

Only managed asset payloads go to the data remote. For an external asset, Git carries the record and each execution host needs access to its absolute path. Other bulk files under an
attempt's `out/` were never cited, and the workflow can produce them again.

## Push, clone, pull

```bash
molab history push origin        # commit, send the data remote the bytes it lacks, then git push
git clone <origin> lab && cd lab
molab history fetch              # bring back every managed payload
molab history pull origin        # later: git pull --ff-only, then fetch
```

A push sends the bytes first and then pushes git, so nobody pulls a record
whose bytes the remote lacks. A pull does it the other way round: records
first, then the bytes those new records name.

To see an old version, check it out with git, then fetch:

```bash
git checkout <rev>
molab history fetch
```

## The one safety rule

**molab never destroys bytes that exist nowhere else.** An asset's payload is
in one of these states:

| State | Meaning | `fetch` |
|---|---|---|
| `ok` | the bytes its record names | nothing to do |
| `missing` | not here | fetched |
| `outdated` | another version, which the data remote also holds (left by a pull or a checkout) | replaced |
| `modified` | changed here, and the data remote does not hold these bytes | kept; `--force` replaces them |

Bytes replaced before they were pushed are lost: molab keeps no local cache
of old versions. Push before you replace an asset whose old version matters.

## Status

```bash
molab history status            # what is out of step
molab history status --json
molab history status --strict   # exit 1 when anything is, for CI
```

`status` reads and never writes. It reports three kinds of problem:

- **Assets** whose payload is not `ok`, or whose bytes the data remote lacks
  (`unpushed`).
- **Stale runs.** These are runs whose last successful attempt consumed input
  bytes that differ from the bytes the input asset holds now. When an attempt
  starts, it pins the digest of each input asset in `execution.json`
  (`inputs`), so replacing an input under the same id shows up here.
- **Changed evidence.** These are sealed attempts whose evidence files were
  rewritten or removed after the seal.

## Diff

```bash
molab history diff HEAD~5            # from HEAD~5 to the working tree
molab history diff v1 v2 --json
```

`diff` reads the records at both versions and reports what happened in molab's
terms. It lists projects, experiments and runs that were added or removed. It
also lists attempts that were added, or whose status changed (`running →
succeeded`), and assets whose bytes were replaced (with both sizes). A record
whose only change is its markdown body is reported as `narrative`.

## Log

```bash
molab history log --entity <id> --event ExecutionSealed
```

`log` lists the facts, newest first.

## Where to read more

- [Workspace format](../reference/workspace-format.md) specifies `data_remote`
  and `Execution.inputs`.
- [Assets](assets.md) covers registering and replacing assets.
