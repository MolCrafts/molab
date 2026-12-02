import { makeStyles, mergeClasses, Text, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useId } from "react";

const useStyles = makeStyles({
  section: { display: "grid", gap: tokens.spacingVerticalS, marginBottom: tokens.spacingVerticalM },
});

export interface NodeInspectorSectionProps {
  title: string;
  children: ReactNode;
  className?: string;
}

export const NodeInspectorSection = ({
  title,
  children,
  className,
}: NodeInspectorSectionProps): JSX.Element => {
  const titleId = useId();

  const styles = useStyles();
  return (
    <section aria-labelledby={titleId} className={mergeClasses(styles.section, className)}>
      <Text as="h3" weight="semibold" id={titleId}>
        {title}
      </Text>
      {children}
    </section>
  );
};
