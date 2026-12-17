import { tokens } from "@fluentui/react-components";

export const sharingList = {
  margin: 0,
  padding: 0,
  listStyleType: "none",
  "& > :not(:last-child)": { borderBottom: `1px solid ${tokens.colorNeutralStroke2}` },
} as const;
