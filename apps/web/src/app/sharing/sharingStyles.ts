import { tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

export const sharingList = {
  margin: 0,
  padding: 0,
  listStyleType: "none",
  "& > :not(:last-child)": {
    borderBottom: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
  },
} as const;
