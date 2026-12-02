import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { StatusBadge } from "@/components/workbench/StatusBadge";

import type { TaskProduct } from "./taskProducts";

const useLayoutStyles = makeStyles({
  tasksInThisAttempt: {
    flexShrink: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
  },
  h3: {
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor("color-mix(in oklab, var(--colorNeutralStroke2) 70%, transparent)"),
    paddingBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  ul: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
  },
  li: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  dl: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalL,
    rowGap: "4px",
  },
  taskProductListRow: {
    display: "flex",
    minWidth: "0",
    gap: "4px",
  },
  dt: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  taskProductListRow2: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
  },
  taskProductListIdentifier: {
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "4px",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  text: {
    ...shorthands.borderColor(tokens.colorBrandBackground),
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
  },
  taskProductListText: {
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
});

/** Status and per-task scalars for one attempt. The run result lives on Overview. */
export const TaskProductList = ({
  products,
  activePath,
  onOpen,
}: {
  products: readonly TaskProduct[];
  activePath: string | null;
  onOpen: (path: string) => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  if (products.length === 0) return null;
  return (
    <section aria-label="Tasks in this attempt" className={layoutStyles.tasksInThisAttempt}>
      <h3 className={layoutStyles.h3}>Tasks</h3>
      <ul className={layoutStyles.ul}>
        {products.map((product) => (
          <li key={product.taskId} className={layoutStyles.li}>
            <div className={layoutStyles.row}>
              <span className={layoutStyles.identifier}>{product.taskId}</span>
              <StatusBadge status={product.status} />
            </div>
            {product.scalars.length > 0 ? (
              <dl className={layoutStyles.dl}>
                {product.scalars.map((scalar) => (
                  <div key={scalar.key} className={layoutStyles.taskProductListRow}>
                    <dt className={layoutStyles.dt}>{scalar.key}</dt>
                    <dd className={layoutStyles.identifier}>{scalar.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {product.structures.length > 0 ? (
              <div className={layoutStyles.taskProductListRow2}>
                {product.structures.map((structure) => {
                  const active = structure.path === activePath;
                  return (
                    <Button
                      appearance="transparent"
                      key={structure.key}
                      type="button"
                      onClick={() => onOpen(structure.path)}
                      className={mergeClasses(
                        layoutStyles.taskProductListIdentifier,
                        active ? layoutStyles.text : layoutStyles.taskProductListText,
                      )}
                    >
                      {structure.label}
                    </Button>
                  );
                })}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
};
