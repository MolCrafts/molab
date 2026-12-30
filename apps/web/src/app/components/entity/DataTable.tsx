import {
  Menu,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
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
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  tableRow: {
    height: ui.row.table,
    transitionTimingFunction: tokens.curveEasyEase,
    transitionDuration: tokens.durationNormal,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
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
  afterNumeric: resultTableLayout.afterNumeric,
  tableCell: {
    paddingInline: tokens.spacingHorizontalS,
  },
  dataTableTableCell: {
    ...resultTableLayout.numeric,
  },
  menuPopover: {
    width: ui.column.wide,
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
      maxWidth: ui.measure.field,
      overflow: "hidden",
    },
  },
  tableHeader: {
    position: "sticky",
    top: "0",
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground3,
  },
  dataTableTableHeader: {
    zIndex: ui.layer.sticky,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
  },
  dataTableTableRow3: {
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  tableHeaderCell: {
    height: ui.row.regular,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    paddingInline: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightRegular,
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

/** Left-aligned text would touch the numbers of a right-aligned column before it. */
const startsApart = <T,>(columns: readonly DataTableColumn<T>[], index: number): boolean =>
  columns[index]?.align !== "right" && columns[index - 1]?.align === "right";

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
        {columns.map((col, index) => (
          <TableCell
            key={col.key}
            className={mergeClasses(
              layoutStyles.tableCell,
              col.flexible ? layoutStyles.description : layoutStyles.compact,
              col.align === "right" ? layoutStyles.dataTableTableCell : "",
              startsApart(columns, index) && layoutStyles.afterNumeric,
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
      <Table size="small" className={layoutStyles.table}>
        <TableHeader
          className={mergeClasses(layoutStyles.tableHeader, layoutStyles.dataTableTableHeader)}
        >
          <TableRow className={layoutStyles.dataTableTableRow3}>
            {columns.map((col, index) => (
              <TableHeaderCell
                button={{
                  className: col.align === "right" ? layoutStyles.numericHeading : undefined,
                }}
                key={col.key}
                className={mergeClasses(
                  layoutStyles.tableHeaderCell,
                  col.flexible ? layoutStyles.description : layoutStyles.compact,
                  col.align === "right" ? layoutStyles.dataTableTableCell : "",
                  startsApart(columns, index) && layoutStyles.afterNumeric,
                )}
              >
                {col.header}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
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
