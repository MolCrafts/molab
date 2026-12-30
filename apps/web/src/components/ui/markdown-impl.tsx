import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useContext } from "react";
import { MarkdownContent as MarkdownBody } from "@/components/MarkdownContent";
import { isMolabRef, resolveMolabRef } from "@/lib/molab-ref";
import { MolabRefIndexContext } from "@/lib/molab-ref-context";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  text: {
    color: tokens.colorNeutralForeground2,
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: ui.marker.rule,
  },
  a: {
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalXS,
    textDecorationLine: "none",
  },
});

/** A `molab:` link becomes an in-app chip, or muted text when it cannot resolve. */
const MolabRefLink = ({ href, children }: { href: string; children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const index = useContext(MolabRefIndexContext);
  const resolved = index ? resolveMolabRef(href, index) : null;
  if (!resolved) {
    return (
      <span data-molab-ref="unresolved" title={href} className={layoutStyles.text}>
        {children}
      </span>
    );
  }
  return (
    <a href={resolved.path} data-molab-ref={resolved.kind} title={href} className={layoutStyles.a}>
      {children}
    </a>
  );
};

export const MarkdownContent = ({
  text,
  className,
}: {
  text: string;
  className?: string;
}): JSX.Element => (
  <MarkdownBody
    text={text}
    className={className}
    urlTransform={(url) => (isMolabRef(url) ? url : undefined)}
    components={{
      a: ({ children, href }) =>
        isMolabRef(href) ? (
          <MolabRefLink href={href ?? ""}>{children}</MolabRefLink>
        ) : href?.startsWith("/") ? (
          <a href={href}>{children}</a>
        ) : (
          <a href={href} target="_blank" rel="noreferrer">
            {children}
          </a>
        ),
    }}
  />
);
