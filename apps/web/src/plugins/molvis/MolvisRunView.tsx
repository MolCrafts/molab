/**
 * MolVis on the run page: one structure or trajectory of the attempt, its
 * toolbar above, its settings at the right, its player below.
 */

import { makeStyles, ToggleButton, Tooltip, tokens } from "@fluentui/react-components";
import {
  ArrowResetRegular,
  CameraRegular,
  FullScreenMaximizeRegular,
  RulerRegular,
} from "@fluentui/react-icons";
import type { AttemptFile, RunAttempt, RunViewProps } from "@molcrafts/molab-plugin";
import { useAttemptText } from "@molcrafts/molab-plugin";
import { useQuery } from "@tanstack/react-query";
import { type RefObject, useContext, useMemo, useRef, useState } from "react";
import {
  BarGroup,
  BarPick,
  IconAction,
  Muted,
  ViewBar,
  WorkFrame,
} from "@/app/components/entity/view";
import { runFileBytesQueryOptions } from "@/app/state/entityQueries";
import { AttemptControl, CompactRun } from "@/components/run/RunOutputView";
import { RunViewState, type RunViewStateSpec } from "@/components/run/RunViewState";
import { toast } from "@/components/ui/toast";
import { downloadUrl } from "@/lib/download";
import { formatInteger } from "@/lib/format";
import { isBinaryTrajectoryName } from "@/lib/structure-files";
import { MolvisErrorBoundary } from "./MolvisErrorBoundary";
import { defaultMolvisFile, isMolvisZarr, uniqueMolvisFiles, zarrStoreRoot } from "./openable";
import { StylePanel } from "./StylePanel";
import { DEFAULT_STYLE, type MolvisStyle } from "./sceneStyle";
import { type SceneInfo, type SceneSource, TrajectoryViewer } from "./TrajectoryViewer";

const useStyles = makeStyles({
  // Its own ground: full screen shows this element alone.
  stage: {
    flexGrow: 1,
    minHeight: 0,
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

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

const baseOf = (name: string): string => name.replace(/\.[^.]+$/, "") || name;

/** What the toolbar does with the scene; disabled until one is loaded. */
const SceneBar = ({
  info,
  name,
  stage,
}: {
  info: SceneInfo | null;
  name: string;
  /** The element Full screen enlarges. */
  stage: RefObject<HTMLDivElement | null>;
}): JSX.Element => {
  const [measuring, setMeasuring] = useState(false);
  const actions = info?.actions;
  const failed = (what: string) => (reason: unknown) => {
    toast.error(`Could not ${what}.`, readError(reason));
  };
  // A scene that loads starts out of Measure, whatever the last one was in.
  const [seen, setSeen] = useState(actions);
  if (seen !== actions) {
    setSeen(actions);
    setMeasuring(false);
  }
  return (
    <>
      {info ? <Muted>{formatInteger(info.atoms)} atoms</Muted> : null}
      <BarGroup>
        <IconAction
          label="Reset view"
          icon={ArrowResetRegular}
          disabled={!actions}
          onClick={actions?.resetView}
        />
        <Tooltip content="Measure" relationship="label">
          <ToggleButton
            size="small"
            appearance="subtle"
            icon={<RulerRegular />}
            checked={measuring}
            disabled={!actions}
            onClick={() => {
              actions?.setMeasuring(!measuring);
              setMeasuring(!measuring);
            }}
          />
        </Tooltip>
        <IconAction
          label="Save picture"
          icon={CameraRegular}
          disabled={!actions}
          onClick={() => {
            actions
              ?.picture()
              .then((url) => downloadUrl(url, `${baseOf(name)}.png`), failed("save the picture"));
          }}
        />
        <IconAction
          label="Full screen"
          icon={FullScreenMaximizeRegular}
          disabled={!actions || !document.fullscreenEnabled}
          onClick={() => {
            stage.current?.requestFullscreen().catch(failed("fill the screen"));
          }}
        />
      </BarGroup>
    </>
  );
};

/** Labels for the Structure pick: names, or paths when two files share one. */
const structureOptions = (files: readonly AttemptFile[]) =>
  files.map((file) => ({
    value: file.relPath,
    label: files.filter((other) => other.name === file.name).length > 1 ? file.relPath : file.name,
  }));

export const MolvisRunView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const styles = useStyles();
  const compact = useContext(CompactRun);
  const picker = useContext(AttemptControl);
  const stage = useRef<HTMLDivElement | null>(null);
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
  const shownState = failedState ?? state;

  return (
    <WorkFrame
      stacked={compact}
      bar={
        compact ? null : (
          <ViewBar
            label="MolVis"
            end={
              file ? (
                <SceneBar info={shownState ? null : info} name={file.name} stage={stage} />
              ) : undefined
            }
          >
            {picker}
            {file ? (
              <BarPick
                label="Structure"
                value={file.relPath}
                options={structureOptions(openable)}
                onChange={pick}
              />
            ) : null}
          </ViewBar>
        )
      }
      right={
        file && !compact ? <StylePanel style={style} info={info} onChange={setStyle} /> : undefined
      }
    >
      <div ref={stage} className={styles.stage}>
        {shownState ? (
          <RunViewState state={shownState} />
        ) : source ? (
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
      </div>
    </WorkFrame>
  );
};
