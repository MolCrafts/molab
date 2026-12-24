import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowDownloadRegular,
  CheckmarkRegular,
  MoreHorizontalRegular,
  OrganizationRegular,
  SaveRegular,
} from "@fluentui/react-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { knowledgeApi } from "@/api";
import { KNOWLEDGE_MAP_VIEW } from "@/app/entities/paths";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { RendererSnapshot } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { usePrompt } from "@/components/PromptDialog";
import { toast } from "@/components/ui/toast";
import { ui } from "@/lib/ui-tokens";

import { HostPickerDialog } from "../HostPickerDialog";
import { isProjectDocument } from "../knowledge-map";
import { listHostOptions } from "../knowledgeDocTree";
import { knowledgeKeys } from "../queries";
import { useKnowledgeDocs } from "../useKnowledgeDocs";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  button: {
    color: tokens.colorBrandForeground1,
  },
  menuPopover: {
    width: ui.column.description,
  },
  menuItem: {
    justifyContent: "space-between",
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  docActionsMenuItem: {
    color: tokens.colorStatusDangerForeground1,
  },
});

// A Note's lifecycle (molab.knowledge.concepts.NoteStatus): `active` is the reviewed one.
const STATUS_WORDS = ["proposed", "active", "retired"] as const;

export interface DocActionsProps {
  relPath: string;
  cls: string;
  name: string;
  hostPath: string;
  status: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  /** After a rename / move / delete: where the page should go ("" = the landing). */
  onRelocated: (path: string) => void;
  snapshot: RendererSnapshot;
  writable: boolean;
}

export const DocActions = ({
  relPath,
  cls,
  name,
  hostPath,
  status,
  dirty,
  saving,
  onSave,
  onRelocated,
  snapshot,
  writable,
}: DocActionsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const nav = useNavigationState(snapshot);
  const project = snapshot.projects.find((project) => isProjectDocument(relPath, project.path));
  const { renameDoc, moveDoc, deleteDoc } = useKnowledgeDocs();
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [moving, setMoving] = useState(false);

  const setStatus = useMutation({
    // `status` is a Note field: read the fields and their digest, replace them whole.
    mutationFn: async (next: string) => {
      const current = await knowledgeApi.getDocFields(relPath);
      await knowledgeApi.replaceDocFields(relPath, {
        fields: { ...current.fields, status: next },
        ifMatch: current.digest,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: knowledgeKeys.lists() }),
    onError: (err) => toast(err instanceof Error ? err.message : "Couldn't set the status."),
  });

  const guard = async (run: () => Promise<void>, done: string): Promise<void> => {
    try {
      await run();
      toast(done);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  };

  const rename = async (): Promise<void> => {
    const next = await prompt({
      title: "Rename document",
      label: "New name",
      defaultValue: name,
      confirmLabel: "Rename",
    });
    if (!next || next === name) return;
    await guard(async () => {
      await renameDoc(relPath, next);
      onRelocated("");
    }, "Document renamed.");
  };

  const remove = async (): Promise<void> => {
    const ok = await confirm({
      title: `Delete document “${name}”?`,
      description:
        "The file is removed from the workspace. Documents that cite it keep a broken link.",
      confirmLabel: "Delete document",
      destructive: true,
    });
    if (!ok) return;
    await guard(async () => {
      await deleteDoc(relPath);
      onRelocated("");
    }, "Document deleted.");
  };

  return (
    <div className={layoutStyles.row}>
      {dirty ? (
        <Tooltip content={saving ? "Saving…" : "Save"} relationship="label">
          <Button
            disabled={saving}
            className={layoutStyles.button}
            onClick={onSave}
            appearance="subtle"
            size="small"
            aria-label={saving ? "Saving…" : "Save"}
            icon={<SaveRegular aria-hidden />}
            aria-keyshortcuts="⌘S"
          />
        </Tooltip>
      ) : null}
      {project && (
        <Tooltip content="Open Knowledge Map" relationship="label">
          <Button
            onClick={() =>
              nav.setSelection({
                objectType: "project",
                objectId: project.id,
                projectView: KNOWLEDGE_MAP_VIEW,
                focus: relPath,
              })
            }
            appearance="subtle"
            size="small"
            aria-label="Open Knowledge Map"
            icon={<OrganizationRegular aria-hidden />}
          />
        </Tooltip>
      )}
      <Tooltip content="Export" relationship="label">
        <Button
          appearance="subtle"
          size="small"
          as="a"
          href={knowledgeApi.docExportUrl(relPath)}
          download
          aria-label="Export"
          icon={<ArrowDownloadRegular aria-hidden />}
        />
      </Tooltip>
      <Menu>
        <Tooltip content="More actions" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              aria-label="More actions"
              icon={<MoreHorizontalRegular aria-hidden />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            <MenuItem disabled={!writable} onClick={() => void rename()}>
              Rename…
            </MenuItem>
            <MenuItem disabled={!writable} onClick={() => setMoving(true)}>
              Move to…
            </MenuItem>
            {cls === "Note" ? (
              <>
                <MenuDivider />
                {STATUS_WORDS.map((word) => (
                  <MenuItem
                    key={word}
                    disabled={!writable}
                    className={layoutStyles.menuItem}
                    onClick={() => setStatus.mutate(word)}
                  >
                    {word.charAt(0).toUpperCase() + word.slice(1)}
                    {status === word ? (
                      <CheckmarkRegular aria-hidden className={layoutStyles.icon} />
                    ) : null}
                  </MenuItem>
                ))}
              </>
            ) : null}
            <MenuDivider />
            <MenuItem
              onClick={() => {
                void navigator.clipboard.writeText(relPath);
                toast("Copied path");
              }}
            >
              Copy path
            </MenuItem>
            <MenuItem
              disabled={!writable}
              className={layoutStyles.docActionsMenuItem}
              onClick={() => void remove()}
            >
              Delete…
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      {promptDialog}
      {confirmDialog}
      <HostPickerDialog
        open={moving}
        onOpenChange={setMoving}
        options={listHostOptions(snapshot, hostPath)}
        onPick={(target) => {
          setMoving(false);
          void guard(async () => {
            await moveDoc(relPath, target);
            onRelocated("");
          }, "Document moved.");
        }}
      />
    </div>
  );
};
