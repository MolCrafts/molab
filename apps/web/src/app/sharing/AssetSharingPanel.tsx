import { Button, Field, makeStyles, Select, shorthands, tokens } from "@fluentui/react-components";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { sharingApi } from "@/api/sharing";
import type { Principal, SharedProject } from "@/api/sharing-generated";
import { FailureMessage } from "@/components/FailureMessage";
import { formatBytes } from "@/lib/format-bytes";
import { sharingList } from "./sharingStyles";

const useLayoutStyles = makeStyles({
  sharedFiles: {
    marginBlock: tokens.spacingVerticalXXXL,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
  },
  h2: {
    fontWeight: tokens.fontWeightMedium,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  text: {
    color: tokens.colorNeutralForeground2,
  },
  ul: sharingList,
  li: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
  },
  content: {
    minWidth: "0",
    flex: "1",
  },
  p: {
    overflowWrap: "break-word",
    fontWeight: tokens.fontWeightMedium,
  },
  identifier: {
    wordBreak: "break-all",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  assetSharingPanelCaption: {
    wordBreak: "break-all",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  assetSharingPanelCaption2: {
    marginTop: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  a: {
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground3,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outlineWidth: "1px",
      outlineColor: tokens.colorBrandBackground,
    },
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
  },
  assetSharingPanelCaption3: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  form: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    padding: tokens.spacingHorizontalL,
  },
  fieldset: {
    border: 0,
    padding: 0,
    margin: 0,
    minWidth: 0,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
  },
  legend: {
    marginBottom: tokens.spacingVerticalS,
    fontWeight: tokens.fontWeightMedium,
  },
  assetPublicationFormCaption: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  assetPublicationFormIdentifier: {
    wordBreak: "break-all",
    fontFamily: tokens.fontFamilyMonospace,
  },
});

export function AssetSharingPanel({
  principal,
  project,
}: {
  principal: Principal;
  project: SharedProject;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [offset, setOffset] = useState(0);
  const client = useQueryClient();
  const assets = useQuery({
    queryKey: ["sharing", principal.id, project.id, "assets", offset],
    queryFn: ({ signal }) => sharingApi.assets(project.id, offset, signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const revoke = useMutation({
    gcTime: 0,
    mutationFn: sharingApi.revokeAsset,
    onSuccess: () => client.invalidateQueries({ queryKey: ["sharing", principal.id, project.id] }),
  });
  return (
    <section className={layoutStyles.sharedFiles} aria-label="Shared files">
      <h2 className={layoutStyles.h2}>Shared files</h2>
      <p className={layoutStyles.caption}>
        Each file is a published snapshot. Downloads use your own cluster account and require both
        project access and Linux file permission.
      </p>
      {project.role === "owner" && project.active && project.project && (
        <AssetPublicationForm principal={principal} project={project} />
      )}
      {revoke.isError && (
        <FailureMessage title="Could not revoke access">{revoke.error.message}</FailureMessage>
      )}
      {assets.isError ? (
        <FailureMessage title="Could not load shared assets">{assets.error.message}</FailureMessage>
      ) : assets.isPending ? (
        <p role="status">Loading shared files…</p>
      ) : (
        <>
          {assets.data.items.length === 0 && (
            <p className={layoutStyles.text}>No files have been shared with this view.</p>
          )}
          <ul className={layoutStyles.ul}>
            {assets.data.items.map((asset) => (
              <li key={asset.id} className={layoutStyles.li}>
                <div className={layoutStyles.content}>
                  <p className={layoutStyles.p}>{asset.title}</p>
                  <p className={layoutStyles.caption}>
                    {formatBytes(asset.size)} · {asset.state}
                  </p>
                  <p className={layoutStyles.identifier}>{asset.digest}</p>
                  {project.role === "owner" && (
                    <p className={layoutStyles.assetSharingPanelCaption}>
                      Recipient: {asset.recipient_id}
                    </p>
                  )}
                  {asset.state === "revoking" && (
                    <p className={layoutStyles.assetSharingPanelCaption2} role="status">
                      Molab downloads are blocked. Linux access awaits removal by your user service.
                    </p>
                  )}
                </div>
                {project.role === "viewer" && asset.state === "active" && (
                  <a
                    className={layoutStyles.a}
                    href={`/api/sharing/worker/assets/${encodeURIComponent(asset.id)}/download`}
                    download
                  >
                    Download
                  </a>
                )}
                {project.role === "owner" &&
                  (asset.state === "active" || asset.state === "preparing") && (
                    <Button
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(asset.id)}
                      appearance="outline"
                    >
                      Revoke file access
                    </Button>
                  )}
              </li>
            ))}
          </ul>
          {assets.data.total > 100 && (
            <div className={layoutStyles.row}>
              <Button
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 100))}
                appearance="outline"
              >
                Previous
              </Button>
              <span className={layoutStyles.assetSharingPanelCaption3}>
                {offset + 1}–{offset + assets.data.items.length} of {assets.data.total}
              </span>
              <Button
                disabled={offset + 100 >= assets.data.total}
                onClick={() => setOffset(offset + 100)}
                appearance="outline"
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function AssetPublicationForm({
  principal,
  project,
}: {
  principal: Principal;
  project: SharedProject;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [assetId, setAssetId] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const client = useQueryClient();
  const capabilities = useQuery({
    queryKey: ["sharing", principal.id, "asset-capabilities"],
    queryFn: ({ signal }) => sharingApi.assetCapabilities(signal),
    retry: false,
    gcTime: 0,
  });
  const inventory = useQuery({
    queryKey: ["sharing", principal.id, project.id, "asset-inventory"],
    queryFn: ({ signal }) => sharingApi.assetInventory(project.project?.id ?? "", signal),
    enabled: capabilities.data?.enabled === true && !!project.project,
    retry: false,
    gcTime: 0,
  });
  const members = useQuery({
    queryKey: ["sharing", principal.id, project.id, "members"],
    queryFn: ({ signal }) => sharingApi.members(project.id, signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const selected = inventory.data?.find((asset) => asset.id === assetId);
  const recipients = members.data?.members.filter((member) => !member.revoked_at) ?? [];
  const publish = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      if (!selected || !project.project || !recipientId)
        throw new Error("Choose a file and a recipient.");
      return sharingApi.shareAsset({
        project_id: project.project.id,
        asset_id: selected.id,
        recipient_id: recipientId,
        digest: selected.digest,
      });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["sharing", principal.id, project.id] }),
  });
  if (capabilities.isPending) return <p role="status">Checking file sharing availability…</p>;
  if (capabilities.isError || !capabilities.data.enabled) {
    return (
      <p className={layoutStyles.caption}>
        File publishing requires asset storage configured by your cluster administrator.
      </p>
    );
  }
  return (
    <form
      className={layoutStyles.form}
      onSubmit={(event) => {
        event.preventDefault();
        publish.mutate();
      }}
    >
      <fieldset disabled={publish.isPending} className={layoutStyles.fieldset}>
        <legend className={layoutStyles.legend}>Publish a file to a project viewer</legend>
        <Field label="Registered asset" required>
          <Select
            appearance="underline"
            required
            value={assetId}
            onChange={(event) => {
              setAssetId(event.target.value);
              publish.reset();
            }}
          >
            <option value="">Choose a file</option>
            {inventory.data?.map((asset) => (
              <option key={asset.id} value={asset.id} disabled={asset.kind !== "file"}>
                {asset.title} · {formatBytes(asset.size)}
                {asset.kind === "directory" ? " · package as an archive first" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Recipient" required>
          <Select
            appearance="underline"
            required
            value={recipientId}
            onChange={(event) => {
              setRecipientId(event.target.value);
              publish.reset();
            }}
          >
            <option value="">Choose a viewer who has accepted your invitation</option>
            {recipients.map((member) => (
              <option key={member.principal_id} value={member.principal_id}>
                {member.display_name}
              </option>
            ))}
          </Select>
        </Field>
        {selected && (
          <div className={layoutStyles.assetPublicationFormCaption}>
            <p>
              {selected.title} · {formatBytes(selected.size)} · Read only
            </p>
            <p className={layoutStyles.assetPublicationFormIdentifier}>{selected.digest}</p>
            <p className={layoutStyles.text}>
              Review this file for credentials, private data and sensitive logs before publishing.
            </p>
          </div>
        )}
        {capabilities.data.backend === "group" && (
          <p role="note" className={layoutStyles.assetSharingPanelCaption3}>
            Native Linux access includes every member of sharing group {capabilities.data.group_id}.
          </p>
        )}
        <Button
          type="submit"
          disabled={
            selected?.kind !== "file" ||
            !recipientId ||
            !recipients.some((member) => member.principal_id === recipientId)
          }
        >
          {publish.isPending ? "Publishing file…" : "Publish this snapshot"}
        </Button>
      </fieldset>
      {inventory.isError && (
        <FailureMessage title="Could not load the asset inventory">
          {inventory.error.message}
        </FailureMessage>
      )}
      {members.isError && (
        <FailureMessage title="Could not load project members">
          {members.error.message}
        </FailureMessage>
      )}
      {publish.isError && (
        <FailureMessage title="Could not publish the assets">
          {publish.error.message}
        </FailureMessage>
      )}
      {publish.isSuccess && (
        <p role="status">
          The selected snapshot is shared. Later file changes require a new publication.
        </p>
      )}
    </form>
  );
}
