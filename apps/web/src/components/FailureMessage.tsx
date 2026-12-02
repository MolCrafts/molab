import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  makeStyles,
  Tooltip,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";

const useStyles = makeStyles({
  bar: {
    gridTemplateColumns: "auto minmax(0, 1fr) auto auto",
    gridTemplateRows: "auto",
    minWidth: 0,
    paddingInlineEnd: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXXS,
  },
  sentence: { whiteSpace: "normal", overflowWrap: "anywhere" },
  contents: { display: "contents" },
  header: { gridArea: "secondaryActions" },
  dismiss: { paddingInlineEnd: 0 },
  panel: {
    gridColumn: "2 / -1",
    gridRow: 2,
    minWidth: 0,
    margin: 0,
    marginTop: tokens.spacingVerticalXS,
  },
  detailText: {
    maxHeight: `calc(8 * ${tokens.lineHeightBase200})`,
    overflowY: "auto",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    userSelect: "text",
    display: "grid",
    gap: tokens.spacingVerticalXS,
    ...typographyStyles.body1,
  },
  technical: {
    ...typographyStyles.caption1,
    fontFamily: tokens.fontFamilyMonospace,
    whiteSpace: "pre-wrap",
  },
});

export function FailureMessage({
  title,
  explanation,
  children,
  onDismiss,
}: {
  title: string;
  explanation?: string | null;
  children?: string | null;
  onDismiss?: () => void;
}) {
  const styles = useStyles();
  return (
    <MessageBar intent="error" layout="singleline" role="alert" className={styles.bar}>
      <MessageBarBody className={styles.sentence}>
        {/[.!?]$/.test(title) ? title : `${title}.`}
      </MessageBarBody>
      <Accordion collapsible className={styles.contents}>
        <AccordionItem value="details" className={styles.contents}>
          <AccordionHeader size="small" expandIconPosition="end" className={styles.header}>
            Details
          </AccordionHeader>
          {onDismiss && (
            <MessageBarActions
              containerAction={{
                className: styles.dismiss,
                children: (
                  <Tooltip content="Dismiss" relationship="label">
                    <Button
                      appearance="transparent"
                      icon={<DismissRegular />}
                      aria-label="Dismiss"
                      onClick={onDismiss}
                    />
                  </Tooltip>
                ),
              }}
            />
          )}
          <AccordionPanel className={styles.panel}>
            <section aria-label="Error details" className={styles.detailText}>
              {explanation && <div>{explanation}</div>}
              {children && <div className={styles.technical}>{children}</div>}
            </section>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
    </MessageBar>
  );
}
