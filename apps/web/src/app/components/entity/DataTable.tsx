import {
  Menu,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";

import { Fragment, type JSX, type ReactNode } from "react";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { ContextMenuItems } from "@/components/menu/MenuItems";

const useLayoutStyles = makeStyles({
  tableRow: {
    transitionTimingFunction: tokens.curveEasyEase,
    transitionDuration: tokens.durationNormal,
    "&:hover": {
      backgroundColor: "color-mix(in oklab, var(--colorNeutralBackground1Hover) 50%, transparent)",
    },
    "&:focus-visible": {
      backgroundColor: "color-mix(in oklab, var(--colorNeutralBackground1Hover) 50%, transparent)",
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  dataTableTableRow: {
    cursor: "pointer",
  },
  dataTableTableRow2: {
    backgroundColor: tokens.colorBrandBackground2,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackground2,
    },
  },
  numericHeading: resultTableLayout.numericHeading,
  description: resultTableLayout.description,
  compact: resultTableLayout.compact,
  tableCell: {
    height: "1.75rem",
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "0",
  },
  dataTableTableCell: {
    ...resultTableLayout.numeric,
  },
  menuPopover: {
    width: "208px",
  },
  scrollArea: {
    flex: "1",
    overflow: "auto",
  },
  table: {
    ...resultTableLayout.table,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "& td": {
      maxWidth: "288px",
      overflow: "hidden",
    },
  },
  tableHeader: {
    position: "sticky",
    top: "0",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
  },
  dataTableTableHeader: {
    zIndex: "10",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
  },
  dataTableTableRow3: {
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  tableHeaderCell: {
    height: "1.75rem",
    paddingInline: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightMedium,
  },
  tableBody: {
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
      ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 50%, transparent)"),
    },
  },
  dataTableTableCell2: {
    paddingBlock: tokens.spacingVerticalXXXL,
  },
});

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  flexible?: boolean;
  align?: "left" | "right";
  cell: (row: T) => ReactNode;
}

export interface DataTableRowAction<T> {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
  title?: string;
  onSelect: (row: T) => void;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  getRowKey: (row: T) => string;
  /** Open the row (double-click, ↵); without `getRowPreview` a click opens too. */
  onRowActivate?: (row: T) => void;
  /** What a single click / Space / ↑↓ shows in the Preview (L12). */
  getRowPreview?: (row: T) => PreviewTarget | null;
  getRowLabel?: (row: T) => string;
  empty: ReactNode;
  rowClassName?: (row: T) => string;
  rowActions?: (row: T) => DataTableRowAction<T>[];
}

export const DataTable = <T,>({
  columns,
  data,
  getRowKey,
  onRowActivate,
  getRowPreview,
  getRowLabel,
  empty,
  rowClassName,
  rowActions,
}: DataTableProps<T>): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const previewApi = usePreview();
  const renderRow = (row: T): JSX.Element => {
    const actions = rowActions?.(row) ?? [];
    const interactive = Boolean(onRowActivate);
    const target = getRowPreview?.(row) ?? null;
    // Opening the row's page retires the Preview of it.
    const activate = (): void => {
      previewApi.close();
      onRowActivate?.(row);
    };
    const openRow = (): void => {
      if (target) previewApi.open(target);
      else activate();
    };
    const selected = target !== null && previewApi.isPreviewed(target);
    // Single click previews when the row has a target; otherwise it opens.
    const click = (event?: { metaKey: boolean; ctrlKey: boolean }): void => {
      if (target && (event?.metaKey || event?.ctrlKey))
        previewApi.open(target, { background: true });
      else if (target) previewApi.preview(target);
      else activate();
    };
    const rowElement = (
      <TableRow
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? (getRowLabel?.(row) ?? `Open ${getRowKey(row)}`) : undefined}
        aria-selected={target ? selected : undefined}
        className={mergeClasses(
          layoutStyles.tableRow,
          interactive ? layoutStyles.dataTableTableRow : "",
          selected ? layoutStyles.dataTableTableRow2 : "",
          rowClassName?.(row) ?? "",
        )}
        onClick={interactive ? click : undefined}
        onDoubleClick={
          interactive && target
            ? (event) => {
                // A double-click on a control inside the row is that control's.
                const control = (event.target as HTMLElement).closest("button, input, a, label");
                if (control && event.currentTarget.contains(control)) return;
                openRow();
              }
            : undefined
        }
        onKeyDown={
          interactive
            ? (event) => {
                if (event.target !== event.currentTarget) return;
                if (target && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                  // ↑↓ moves through the table and the Preview follows (focus stays here).
                  event.preventDefault();
                  const next =
                    event.key === "ArrowDown"
                      ? event.currentTarget.nextElementSibling
                      : event.currentTarget.previousElementSibling;
                  if (next instanceof HTMLElement) {
                    next.focus();
                    next.click();
                  }
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  openRow();
                  return;
                }
                if (event.key === " ") {
                  event.preventDefault();
                  click();
                }
              }
            : undefined
        }
      >
        {columns.map((col) => (
          <TableCell
            key={col.key}
            className={mergeClasses(
              layoutStyles.tableCell,
              col.flexible ? layoutStyles.description : layoutStyles.compact,
              col.align === "right" ? layoutStyles.dataTableTableCell : "",
            )}
          >
            {col.cell(row)}
          </TableCell>
        ))}
      </TableRow>
    );

    if (actions.length === 0) {
      return <Fragment key={getRowKey(row)}>{rowElement}</Fragment>;
    }

    return (
      <Menu key={getRowKey(row)} openOnContext>
        <MenuTrigger disableButtonEnhancement>{rowElement}</MenuTrigger>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            <ContextMenuItems
              actions={actions.map((action) => ({
                ...action,
                onSelect: () => action.onSelect(row),
              }))}
            />
          </MenuList>
        </MenuPopover>
      </Menu>
    );
  };

  return (
    <div className={layoutStyles.scrollArea}>
      <Table className={layoutStyles.table}>
        <TableHeader
          className={mergeClasses(layoutStyles.tableHeader, layoutStyles.dataTableTableHeader)}
        >
          <TableRow className={layoutStyles.dataTableTableRow3}>
            {columns.map((col) => (
              <TableHeaderCell
                button={{
                  className: col.align === "right" ? layoutStyles.numericHeading : undefined,
                }}
                key={col.key}
                className={mergeClasses(
                  layoutStyles.tableHeaderCell,
                  col.flexible ? layoutStyles.description : layoutStyles.compact,
                  col.align === "right" ? layoutStyles.dataTableTableCell : "",
                )}
              >
                {col.header}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className={layoutStyles.tableBody}>
          {data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className={layoutStyles.dataTableTableCell2}>
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            data.map(renderRow)
          )}
        </TableBody>
      </Table>
    </div>
  );
};
