import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";
/**
 * A knowledge page's git versions (L10): the switcher in the header's class
 * line, the banner over an old version, and that version's diff against the
 * working copy. Versions come from `GET /history/document` (the same read as
 * `molab knowledge versions`); an old version itself is `GET /knowledge/note?version=N`.
 */

import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { CheckmarkRegular, ChevronDownRegular, HistoryRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import type { DocumentHistory } from "@/api/generated/models/DocumentHistory";
import { occurrences } from "@/lib/occurrences";

import {
  diffLineTone,
  latestVersion,
  versionAgent,
  versionEvent,
  versionSwitcherLabel,
  versionToOpen,
} from "../knowledgeVersions";
import { useKnowledgeVersionDiffQuery } from "../queries";

const useLayoutStyles = makeStyles({
  added: {
    backgroundColor: tokens.colorStatusSuccessBackground1,
    color: tokens.colorStatusSuccessForeground1,
  },
  removed: {
    backgroundColor: tokens.colorStatusDangerBackground1,
    color: tokens.colorStatusDangerForeground1,
  },
  hunk: { color: tokens.colorNeutralForeground2 },
  context: {},
  row: {
    display: "inline-flex",
    height: ui.row.compact,
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
    "&:disabled": {
      pointerEvents: "none",
      opacity: ui.opacity.muted,
    },
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  menuPopover: {
    width: ui.measure.tile,
  },
  menuItem: {
    justifyContent: "space-between",
  },
  column: {
    display: "flex",
    minWidth: "0",
    flexDirection: "column",
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    fontVariantNumeric: "tabular-nums",
  },
  text: {
    color: tokens.colorNeutralForeground2,
  },
  versionSwitcherCaption: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  versionBannerColumn: {
    marginBottom: tokens.spacingVerticalXXL,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorBrandStroke2),
    backgroundColor: tokens.colorBrandBackground2,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
  },
  versionBannerRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
  },
  versionBannerIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flexShrink: "0",
  },
  versionBannerDetail: {
    minWidth: "0",
    flex: "1",
    fontWeight: tokens.fontWeightMedium,
    fontVariantNumeric: "tabular-nums",
  },
  versionDiffText: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
    fontStyle: "italic",
  },
  versionDiffText3: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  pre: {
    overflowX: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  versionDiffDetail: {
    display: "block",
    paddingInline: tokens.spacingHorizontalM,
    whiteSpace: "pre",
  },
});

const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export interface VersionSwitcherProps {
  history: DocumentHistory;
  /** The version the page shows; null is the live file. */
  viewing: number | null;
  /** Why switching is unavailable (unsaved edits), or null. */
  disabledReason: string | null;
  onSelect: (version: number | null) => void;
}

/** "v3 · latest ▾": every version with its date, event and agent; the working copy when uncommitted. */
export const VersionSwitcher = ({
  history,
  viewing,
  disabledReason,
  onSelect,
}: VersionSwitcherProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const label = versionSwitcherLabel(history, viewing);
  const liveIsLatest = !history.uncommitted;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button
          appearance="transparent"
          disabled={disabledReason !== null}
          type="button"
          title={disabledReason ?? "Document versions"}
          aria-label={`Document version: ${label}`}
          className={layoutStyles.row}
        >
          <HistoryRegular aria-hidden className={layoutStyles.icon} />
          {label}
          <ChevronDownRegular aria-hidden className={layoutStyles.icon} />
        </Button>
      </MenuTrigger>
      <MenuPopover className={layoutStyles.menuPopover}>
        <MenuList>
          {history.uncommitted ? (
            <>
              <MenuItem className={layoutStyles.menuItem} onClick={() => onSelect(null)}>
                <span className={layoutStyles.column}>
                  <span>Working copy</span>
                  <span className={layoutStyles.caption}>
                    Uncommitted changes since v{latestVersion(history)}
                  </span>
                </span>
                {viewing === null ? (
                  <CheckmarkRegular aria-hidden className={layoutStyles.icon} />
                ) : null}
              </MenuItem>
              <MenuDivider />
            </>
          ) : null}
          {history.versions.map((version, index) => {
            const shown = versionToOpen(history, version.number);
            const selected = shown === viewing;
            const agent = versionAgent(version);
            return (
              <MenuItem
                key={version.commit}
                className={layoutStyles.menuItem}
                onClick={() => onSelect(shown)}
              >
                <span className={layoutStyles.column}>
                  <span className={layoutStyles.detail}>
                    v{version.number}
                    {index === 0 && liveIsLatest ? " · latest" : ""}
                    <span className={layoutStyles.text}> · {shortDate(version.occurred_at)}</span>
                  </span>
                  <span className={layoutStyles.versionSwitcherCaption} title={version.summary}>
                    {versionEvent(version)}
                    {agent ? ` · ${agent}` : ""}
                    {` · ${version.commit.slice(0, 8)}`}
                  </span>
                </span>
                {selected ? <CheckmarkRegular aria-hidden className={layoutStyles.icon} /> : null}
              </MenuItem>
            );
          })}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
};

export interface VersionBannerProps {
  history: DocumentHistory | null;
  version: number;
  comparing: boolean;
  onCompare: (comparing: boolean) => void;
  onLatest: () => void;
}

/** Over an old version: what it is, the way back, and the comparison with what is live. */
export const VersionBanner = ({
  history,
  version,
  comparing,
  onCompare,
  onLatest,
}: VersionBannerProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const shown = history?.versions.find((item) => item.number === version) ?? null;
  const latest = history ? latestVersion(history) : null;
  const live = history?.uncommitted ? "the working copy" : latest ? `v${latest}` : "the live file";
  return (
    <div role="status" className={layoutStyles.versionBannerColumn}>
      <div className={layoutStyles.versionBannerRow}>
        <HistoryRegular aria-hidden className={layoutStyles.versionBannerIcon} />
        <span className={layoutStyles.versionBannerDetail}>
          Viewing v{version}
          {shown ? ` · ${shortDate(shown.occurred_at)}` : ""} — latest is {live}
        </span>
        <Button
          aria-pressed={comparing}
          onClick={() => onCompare(!comparing)}
          appearance="subtle"
          size="small"
        >
          {comparing ? "Show version" : "Compare with latest"}
        </Button>
        <Button onClick={onLatest} appearance="subtle" size="small">
          Back to latest
        </Button>
      </div>
      <p className={layoutStyles.caption}>
        Read-only. Figures cited as <code>molab:asset/&lt;id&gt;</code> show the asset's current
        bytes, not the bytes at this version.
      </p>
    </div>
  );
};

/** Version *version* against the working copy, as a unified diff of the whole file (record included). */
export const VersionDiff = ({
  relPath,
  version,
}: {
  relPath: string;
  version: number;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const query = useKnowledgeVersionDiffQuery(relPath, version);
  if (query.isPending) {
    return <p className={layoutStyles.versionDiffText}>Reading the diff…</p>;
  }
  if (query.error) {
    return (
      <ErrorBar
        sentence="Could not compare document versions."
        detail={query.error instanceof Error ? query.error.message : "Couldn't read the diff."}
      />
    );
  }
  const diff = query.data.diff ?? "";
  if (diff === "") {
    return <p className={layoutStyles.versionDiffText3}>No changes since v{version}.</p>;
  }
  return (
    <pre className={layoutStyles.pre}>
      {occurrences(diff.split("\n"), String).map(({ value: line, key }) => (
        <span
          key={key}
          className={mergeClasses(layoutStyles.versionDiffDetail, layoutStyles[diffLineTone(line)])}
        >
          {line || " "}
        </span>
      ))}
    </pre>
  );
};
