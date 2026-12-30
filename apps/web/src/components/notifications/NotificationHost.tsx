/** Bottom-right notifications above the status bar (L13-8). */
import { Button, makeStyles, shorthands, Tooltip, tokens } from "@fluentui/react-components";
import { CheckmarkCircleRegular, DismissRegular, InfoRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

import { dismissNotification, type Notification, useNotifications } from "./notificationStore";

const useLayoutStyles = makeStyles({
  leadIcon: {
    marginTop: tokens.spacingVerticalXXS,
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flex: "none",
    color: tokens.colorStatusSuccessForeground1,
  },
  leadIcon2: {
    marginTop: tokens.spacingVerticalXXS,
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  notifications: {
    pointerEvents: "none",
    position: "fixed",
    right: tokens.spacingHorizontalM,
    bottom: tokens.spacingVerticalXXXL,
    zIndex: ui.layer.notification,
    display: "flex",
    width: ui.measure.form,
    maxWidth: `calc(100% - ${ui.row.regular})`,
    maxHeight: `calc(${ui.viewport.height} - ${ui.column.short})`,
    overflowY: "auto",
    "& > *": { pointerEvents: "auto", flexShrink: 0 },
    flexDirection: "column",
    gap: tokens.spacingHorizontalS,
  },
  content: {
    pointerEvents: "auto",
    borderRadius: tokens.borderRadiusLarge,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingBlock: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalM,
    boxShadow: tokens.shadow16,
  },
  row: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
  },
  p: {
    minWidth: "0",
    flex: "1",
    overflowWrap: "break-word",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  notificationHostRow: {
    display: "flex",
    justifyContent: "flex-end",
    paddingTop: tokens.spacingVerticalS,
  },
});

const Lead = ({ kind }: { kind: Notification["kind"] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return kind === "success" ? (
    <CheckmarkCircleRegular className={layoutStyles.leadIcon} aria-hidden />
  ) : (
    <InfoRegular className={layoutStyles.leadIcon2} aria-hidden />
  );
};

export const NotificationHost = (): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const notifications = useNotifications();
  if (notifications.length === 0) return null;
  return (
    <section aria-label="Notifications" className={layoutStyles.notifications}>
      {notifications.map((item) =>
        item.kind === "error" ? (
          <ErrorBar
            key={item.id}
            sentence={item.message}
            dismiss={() => dismissNotification(item.id)}
            detail={item.detail}
          />
        ) : (
          <div key={item.id} role="status" className={layoutStyles.content}>
            <div className={layoutStyles.row}>
              <Lead kind={item.kind} />
              <p className={layoutStyles.p}>{item.message}</p>
              <Tooltip content="Dismiss notification" relationship="label">
                <Button
                  onClick={() => dismissNotification(item.id)}
                  appearance="subtle"
                  size="small"
                  aria-label="Dismiss notification"
                  icon={<DismissRegular aria-hidden />}
                />
              </Tooltip>
            </div>
            {item.action ? (
              <div className={layoutStyles.notificationHostRow}>
                <Button
                  type="button"
                  onClick={() => {
                    dismissNotification(item.id);
                    item.action?.onClick();
                  }}
                  appearance="secondary"
                >
                  {item.action.label}
                </Button>
              </div>
            ) : null}
          </div>
        ),
      )}
    </section>
  );
};
