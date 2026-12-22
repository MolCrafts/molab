import { makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";
/**
 * A structure file's preview: the MolVis stage — the run view's scene (L14),
 * on the page ground, with the frame player when the file has frames.
 *
 * There is no 2D structural formula here. A formula is shown only when it is
 * asked for explicitly (one monomer, one molecule), never guessed from the
 * file; nothing asks for one yet.
 */

import { useMemo, useState } from "react";
import type { FilePreviewContentProps } from "@/plugins/types";
import { MolvisErrorBoundary } from "./MolvisErrorBoundary";
import { DEFAULT_STYLE } from "./sceneStyle";
import { type SceneSource, TrajectoryViewer } from "./TrajectoryViewer";

const useLayoutStyles = makeStyles({
  column: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: ui.column.description,
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

export const StructurePreview = ({
  content,
  name,
  path,
  bytes,
}: FilePreviewContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const source = useMemo<SceneSource>(() => {
    if (bytes) return { kind: "bytes", name, path: path || name, content: bytes };
    return { kind: "text", name, content };
  }, [bytes, content, name, path]);
  const [failure, setFailure] = useState<string | null>(null);
  const [seen, setSeen] = useState(source);
  if (seen !== source) {
    setSeen(source);
    setFailure(null);
  }
  return (
    <div className={layoutStyles.column}>
      {failure ? (
        <ErrorBar sentence={`Could not open ${name}.`} detail={failure} />
      ) : (
        <MolvisErrorBoundary>
          <TrajectoryViewer
            source={source}
            style={DEFAULT_STYLE}
            onLoaded={() => setFailure(null)}
            onFailed={setFailure}
          />
        </MolvisErrorBoundary>
      )}
    </div>
  );
};
