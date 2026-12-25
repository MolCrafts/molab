import { ui } from "@/lib/ui-tokens";
/**
 * MolVis on the run page (L14): the attempt's structure files | the scene |
 * style. One view, no tabs, no toolbar row, no summary line. `RunOutputView`
 * lays the files and style out for a phone itself.
 */

import { MoleculeRegular } from "@fluentui/react-icons";
import type { AttemptFile, RunAttempt, RunViewProps } from "@molcrafts/molab-plugin";
import { useAttemptText } from "@molcrafts/molab-plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { runFileBytesQueryOptions } from "@/app/state/entityQueries";
import type { RunViewStateSpec } from "@/components/run/RunOutputView";
import { RunOutputFiles, RunOutputView } from "@/components/run/RunOutputView";
import { formatBytes } from "@/lib/format-bytes";
import { isBinaryTrajectoryName } from "@/lib/structure-files";
import { MolvisErrorBoundary } from "./MolvisErrorBoundary";
import { defaultMolvisFile, isMolvisZarr, uniqueMolvisFiles, zarrStoreRoot } from "./openable";
import { StylePanel } from "./StylePanel";
import { DEFAULT_STYLE, type MolvisStyle } from "./sceneStyle";
import { type SceneInfo, type SceneSource, TrajectoryViewer } from "./TrajectoryViewer";

const fileIcon = <MoleculeRegular aria-hidden fontSize={ui.icon.small} />;

const readError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The scene's source for *file*, or the state that stands in for it. */
const useSceneSource = (
  file: AttemptFile | null,
  attempt: RunAttempt,
): { source: SceneSource | null; state: RunViewStateSpec | null } => {
  const zarr = file ? isMolvisZarr(file) : false;
  const binary = Boolean(file && !zarr && isBinaryTrajectoryName(file.name));
  const text = useAttemptText(file && !zarr && !binary ? file.relPath : null);
  const bytes = useQuery({
    ...runFileBytesQueryOptions(
      attempt.projectId,
      attempt.experimentId,
      attempt.runId,
      attempt.executionId,
      file?.relPath ?? "",
    ),
    enabled: binary,
  });
  const source = useMemo<SceneSource | null>(() => {
    if (!file) return null;
    if (zarr)
      return attempt.dir
        ? {
            kind: "mrec",
            name: file.name,
            storeRoot: zarrStoreRoot(file.relPath),
            attemptDir: attempt.dir,
          }
        : null;
    if (binary)
      return bytes.data?.byteLength
        ? { kind: "bytes", name: file.name, path: file.relPath, content: bytes.data }
        : null;
    return text.data ? { kind: "text", name: file.name, content: text.data } : null;
  }, [file, zarr, binary, bytes.data, text.data, attempt.dir]);
  if (!file) return { source: null, state: { kind: "empty", title: "Nothing MolVis can open" } };
  if (zarr) {
    if (!attempt.dir) {
      return {
        source: null,
        state: {
          kind: "error",
          sentence: `Cannot open ${file.name}.`,
          detail: "The attempt has no directory.",
        },
      };
    }
    return {
      source,
      state: null,
    };
  }
  if (binary) {
    if (bytes.error) {
      return {
        source: null,
        state: {
          kind: "error",
          sentence: `Cannot read ${file.name}.`,
          detail: readError(bytes.error),
          onRetry: () => void bytes.refetch(),
        },
      };
    }
    if (bytes.data === undefined) return { source: null, state: { kind: "loading" } };
    if (bytes.data.byteLength === 0) {
      return { source: null, state: { kind: "empty", title: `${file.name} is empty` } };
    }
    return {
      source,
      state: null,
    };
  }
  if (text.error) {
    return {
      source: null,
      state: {
        kind: "error",
        sentence: `Cannot read ${file.name}.`,
        detail: text.error,
        onRetry: text.refetch,
      },
    };
  }
  if (text.data === undefined) return { source: null, state: { kind: "loading" } };
  if (text.data.length === 0) {
    return { source: null, state: { kind: "empty", title: `${file.name} is empty` } };
  }
  return { source, state: null };
};

export const MolvisRunView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const openable = useMemo(() => uniqueMolvisFiles(files), [files]);
  const [picked, setPicked] = useState<string | null>(null);
  const [style, setStyle] = useState<MolvisStyle>(DEFAULT_STYLE);
  const [info, setInfo] = useState<SceneInfo | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState(0);

  const file =
    openable.find((candidate) => candidate.relPath === picked) ?? defaultMolvisFile(openable);
  const { source, state } = useSceneSource(file, attempt);

  const pick = (relPath: string): void => {
    setPicked(relPath);
    setInfo(null);
    setFailure(null);
  };
  const retry = (): void => {
    setFailure(null);
    setAttemptKey((key) => key + 1);
  };

  const failedState: RunViewStateSpec | null =
    failure && file
      ? { kind: "error", sentence: `Cannot open ${file.name}.`, detail: failure, onRetry: retry }
      : null;

  const items = openable.map((candidate) => ({
    id: candidate.relPath,
    label: candidate.name,
    meta: isMolvisZarr(candidate) ? undefined : formatBytes(candidate.size),
    icon: fileIcon,
    selected: candidate.relPath === file?.relPath,
  }));

  return (
    <RunOutputView
      files={<RunOutputFiles mode="pick" items={items} onSelect={pick} />}
      style={<StylePanel style={style} info={info} onChange={setStyle} />}
      state={failedState ?? state}
    >
      {source ? (
        <MolvisErrorBoundary key={`${source.name}:${attemptKey}`}>
          <TrajectoryViewer
            key={attemptKey}
            source={source}
            style={style}
            onLoaded={setInfo}
            onFailed={setFailure}
          />
        </MolvisErrorBoundary>
      ) : null}
    </RunOutputView>
  );
};
