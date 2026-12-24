/** Beside a document: when it was made and changed, its tags, and the documents next to it. */

import { Link, makeStyles, tokens } from "@fluentui/react-components";
import {
  ArrowLeftRegular,
  ArrowRightRegular,
  CalendarAddRegular,
  CalendarEditRegular,
} from "@fluentui/react-icons";
import type { JSX } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { Fact, FactList, PaneSection } from "@/app/components/entity/view";
import { formatDateTime } from "@/lib/format";
import { DocTags } from "./DocTags";

const useStyles = makeStyles({
  aside: { display: "grid", rowGap: tokens.spacingVerticalXL },
  link: { overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" },
});

export const DocAside = ({
  relPath,
  createdAt,
  updatedAt,
  tags,
  writable,
  prev,
  next,
  onOpen,
}: {
  relPath: string;
  createdAt: string | null;
  updatedAt: string | null;
  tags: readonly string[];
  writable: boolean;
  prev: NoteSummary | null;
  next: NoteSummary | null;
  onOpen: (path: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const link = (note: NoteSummary): JSX.Element => (
    <Link as="button" className={styles.link} onClick={() => onOpen(note.relPath)}>
      {note.title || note.name}
    </Link>
  );
  return (
    <div className={styles.aside}>
      <PaneSection title="About">
        <FactList>
          <Fact icon={CalendarAddRegular} label="Created">
            {formatDateTime(createdAt)}
          </Fact>
          <Fact icon={CalendarEditRegular} label="Updated">
            {formatDateTime(updatedAt)}
          </Fact>
          <DocTags relPath={relPath} tags={tags} writable={writable} />
        </FactList>
      </PaneSection>
      {(prev || next) && (
        <PaneSection title="Nearby">
          <FactList>
            {prev && (
              <Fact icon={ArrowLeftRegular} label="Previous">
                {link(prev)}
              </Fact>
            )}
            {next && (
              <Fact icon={ArrowRightRegular} label="Next">
                {link(next)}
              </Fact>
            )}
          </FactList>
        </PaneSection>
      )}
    </div>
  );
};
