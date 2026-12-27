import { Button, Tooltip } from "@fluentui/react-components";
import { ArrowDownloadRegular } from "@fluentui/react-icons";
import type { JSX } from "react";

/** An icon link that downloads `href`; disabled while there is nothing to download. */
export const DownloadAction = ({
  label,
  href,
}: {
  label: string;
  href: string | null;
}): JSX.Element => (
  <Tooltip content={label} relationship="label">
    {href ? (
      <Button
        size="small"
        appearance="subtle"
        icon={<ArrowDownloadRegular />}
        as="a"
        href={href}
        download
      />
    ) : (
      <Button size="small" appearance="subtle" icon={<ArrowDownloadRegular />} disabled />
    )}
  </Tooltip>
);
