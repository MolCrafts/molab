import { Button, makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard primitives — section / chart vocabulary for entity Overviews.
// Shared by Project / Experiment / Run so hierarchy pages share one surface
// language (canvas shell + mono section headers + hairline borders). Pure
// presentation only.
// ─────────────────────────────────────────────────────────────────────────────

import { CheckmarkRegular, CopyRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useState } from "react";

const useLayoutStyles = makeStyles({
  button: {
    width: ui.row.compact,
    color: tokens.colorNeutralForeground2,
  },
  copyButtonButton: {
    color: tokens.colorStatusSuccessForeground1,
  },
  icon: {
    width: ui.glyph.tiny,
    height: ui.glyph.tiny,
  },
  dashboardCanvasContent: {
    marginInline: "auto",
    width: "100%",
    maxWidth: "none",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
  },
  row: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
});

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
}

/** Compact, reusable copy control for dense scientific data surfaces. */
export const CopyButton = ({ value, label = "value", className }: CopyButtonProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [copied, setCopied] = useState(false);

  const handleCopy = async (): Promise<void> => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), ui.timing.copied);
  };

  const Icon = copied ? CheckmarkRegular : CopyRegular;
  return (
    <Tooltip content={copied ? `${label} copied` : `Copy ${label}`} relationship="label">
      <Button
        className={mergeClasses(
          layoutStyles.button,
          copied && layoutStyles.copyButtonButton,
          className,
        )}
        onClick={(event) => {
          event.stopPropagation();
          void handleCopy();
        }}
        appearance="subtle"
        size="small"
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        icon={<Icon className={layoutStyles.icon} aria-hidden />}
      />
    </Tooltip>
  );
};

/**
 * Padded, max-width canvas — Overview posture and inventory tabs share this air.
 */
export const DashboardCanvas = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={mergeClasses(layoutStyles.dashboardCanvasContent, className)}>{children}</div>
  );
};
