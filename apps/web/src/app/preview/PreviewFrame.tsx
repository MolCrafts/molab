/**
 * The Preview's chrome (L12, Figma `L12-*`): what it is · ↗ open · ⋯ · ✕, one
 * context line, the body (Level 2 verdict, Level 3 evidence, one figure or a
 * short key list), the state's primary action + Logs, and the key hints. Every
 * kind renders into this one frame; nothing else draws Preview chrome.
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
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowUpRightRegular,
  CopyRegular,
  DismissRegular,
  MoreHorizontalRegular,
  OpenRegular,
} from "@fluentui/react-icons";
import type { ComponentType, JSX, ReactNode } from "react";
import { ShortcutHint } from "@/app/shell/ShortcutHint";
import { toast } from "@/components/ui/toast";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  header: {
    display: "flex",
    height: ui.row.large,
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalL,
  },
  row: {
    display: "flex",
    flex: "none",
    alignItems: "center",
  },
  h2: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  previewFrameH2: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  previewFrameH22: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  menuPopover: {
    width: ui.measure.small,
  },
  previewFrameIcon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  previewFrameRow: {
    display: "flex",
    minWidth: "0",
    flex: "none",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
    paddingBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    width: ui.glyph.regular,
    flex: "none",
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  content: {
    flex: "none",
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  overlay: {
    position: "absolute",
    width: ui.marker.hairline,
    height: ui.marker.hairline,
    padding: "0",
    margin: ui.offset.visuallyHidden,
    overflow: "hidden",
    clipPath: `inset(${ui.ratio.half})`,
    whiteSpace: "nowrap",
    ...shorthands.borderWidth("0"),
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
    overflowY: "auto",
    padding: tokens.spacingHorizontalL,
  },
  previewFrameRow2: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalXXL,
  },
  footer: {
    display: "flex",
    height: ui.row.small,
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  previewKVRow: {
    display: "flex",
    height: ui.row.dense,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  text: {
    width: ui.column.value,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  caption: {
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  previewLinkLabel: {
    display: "block",
    maxWidth: "100%",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "left",
    color: tokens.colorBrandForegroundLink,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      textDecorationLine: "underline",
      outlineStyle: "solid",
    },
  },
});

export interface PreviewCopy {
  label: string;
  value: string;
}

export interface PreviewFrameProps {
  /** Status glyph for a stateful thing, else the kind's icon. */
  lead: ReactNode;
  title: string;
  /** Run identities and file names read as code. */
  mono?: boolean;
  context?: string;
  /** Read aloud when the Preview changes target: title + verdict. */
  announcement?: string;
  /** The state's primary action, then Logs. */
  actions?: ReactNode;
  /** Extra ⋯ items for this kind (Add to selection …), above the copies. */
  menuItems?: ReactNode;
  copies?: readonly PreviewCopy[];
  onOpen: () => void;
  onOpenInBackground?: () => void;
  onClose: () => void;
  children?: ReactNode;
}

const copyValue = (copy: PreviewCopy): void => {
  void navigator.clipboard
    .writeText(copy.value)
    .then(() => toast.success(`${copy.label} copied`))
    .catch((reason) => toast.error(`Could not copy ${copy.label.toLowerCase()}.`, String(reason)));
};

export const KindIcon = ({
  icon: Icon,
}: {
  icon: ComponentType<{ className?: string }>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <Icon className={layoutStyles.icon} aria-hidden />;
};

export const PreviewFrame = ({
  lead,
  title,
  mono = false,
  context,
  announcement,
  actions,
  menuItems,
  copies = [],
  onOpen,
  onOpenInBackground,
  onClose,
  children,
}: PreviewFrameProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.column}>
      <header className={layoutStyles.header}>
        <span className={layoutStyles.row}>{lead}</span>
        <h2
          className={mergeClasses(
            layoutStyles.h2,
            mono ? layoutStyles.previewFrameH2 : layoutStyles.previewFrameH22,
          )}
          title={title}
        >
          {title}
        </h2>
        <Tooltip content="Open" relationship="label">
          <Button
            onClick={onOpen}
            appearance="subtle"
            size="small"
            aria-label="Open"
            icon={<ArrowUpRightRegular aria-hidden />}
            aria-keyshortcuts="↵"
          />
        </Tooltip>
        <Menu>
          <Tooltip content="More actions" relationship="label">
            <MenuTrigger disableButtonEnhancement>
              <Button
                appearance="subtle"
                size="small"
                aria-label="More actions"
                icon={<MoreHorizontalRegular aria-hidden />}
              />
            </MenuTrigger>
          </Tooltip>
          <MenuPopover className={layoutStyles.menuPopover}>
            <MenuList>
              {onOpenInBackground ? (
                <MenuItem onClick={onOpenInBackground}>
                  <OpenRegular className={layoutStyles.previewFrameIcon} aria-hidden />
                  Open in background
                </MenuItem>
              ) : null}
              {menuItems}
              {copies.length > 0 ? <MenuDivider /> : null}
              {copies.map((copy) => (
                <MenuItem key={copy.label} onClick={() => copyValue(copy)}>
                  <CopyRegular className={layoutStyles.previewFrameIcon} aria-hidden />
                  Copy {copy.label.toLowerCase()}
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Tooltip content="Close Preview" relationship="label">
          <Button
            onClick={onClose}
            appearance="subtle"
            size="small"
            aria-label="Close Preview"
            icon={<DismissRegular aria-hidden />}
            aria-keyshortcuts="Esc"
          />
        </Tooltip>
      </header>
      {context ? (
        <p className={layoutStyles.previewFrameRow}>
          {/* Under the title, past the glyph column. */}
          <span className={layoutStyles.detail} aria-hidden />
          <span className={layoutStyles.label}>{context}</span>
        </p>
      ) : (
        <div className={layoutStyles.content} />
      )}
      <div className={layoutStyles.overlay} aria-live="polite">
        {announcement ?? title}
      </div>
      <div className={layoutStyles.scrollArea}>
        {children}
        {actions ? <div className={layoutStyles.previewFrameRow2}>{actions}</div> : null}
      </div>
      {/* Keys only (retrofit R11: icon OR text); each key's word is its tooltip. */}
      <footer className={layoutStyles.footer}>
        {(
          [
            ["↵", "Open"],
            ["Esc", "Close"],
            ["↑↓", "Move"],
          ] as const
        ).map(([key, word]) => (
          <span key={key} role="img" aria-label={`${word}: ${key}`} title={word}>
            <ShortcutHint shortcut={key} />
          </span>
        ))}
      </footer>
    </div>
  );
};

/** One row of a Preview key list: 92px key column, value as code by default. */
export const PreviewKV = ({
  label,
  children,
  mono = true,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.previewKVRow}>
      <span className={layoutStyles.text}>{label}</span>
      <span className={mergeClasses(layoutStyles.label, mono && layoutStyles.previewFrameH2)}>
        {children}
      </span>
    </div>
  );
};

/** Level 3 sub-heading inside the body, aligned to the text column. */
export const PreviewSubhead = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <p className={layoutStyles.caption}>{children}</p>;
};

/** A link inside a Preview re-targets the Preview (upstream task, produced-by run…). */
export const PreviewLink = ({
  children,
  onClick,
  mono = true,
}: {
  children: ReactNode;
  onClick: () => void;
  mono?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Button
      appearance="transparent"
      type="button"
      className={mergeClasses(layoutStyles.previewLinkLabel, mono && layoutStyles.previewFrameH2)}
      onClick={onClick}
    >
      {children}
    </Button>
  );
};
