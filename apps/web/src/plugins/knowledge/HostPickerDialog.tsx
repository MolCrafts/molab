import {
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Option,
  OptionGroup,
} from "@fluentui/react-components";
import { type JSX, useState } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import type { HostOption } from "./knowledgeDocTree";

const GROUPS = [
  ["workspace", "Workspace"],
  ["project", "Projects"],
  ["experiment", "Experiments"],
  ["run", "Runs"],
] as const;

/** Pick a document host from server-reported paths. */
export const HostPickerDialog = ({
  open,
  onOpenChange,
  options,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: HostOption[];
  onPick: (hostPath: string) => void;
}): JSX.Element => {
  const [query, setQuery] = useState("");
  const visible = options.filter((option) =>
    `${option.kind} ${option.label} ${option.hostPath}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        setQuery("");
        onOpenChange(data.open);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Move document</DialogTitle>
          <DialogContent>
            <Field label="Destination" hint="Choose the host that should own this document.">
              <Combobox
                appearance="underline"
                inlinePopup
                placeholder="Filter hosts…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onOptionSelect={(_, data) => {
                  const host = options.find((option) => option.hostPath === data.optionValue);
                  if (host && !host.disabled) {
                    onPick(host.hostPath);
                    setQuery("");
                    onOpenChange(false);
                  }
                }}
              >
                {GROUPS.map(([kind, label]) => {
                  const hosts = visible.filter((option) => option.kind === kind);
                  return hosts.length ? (
                    <OptionGroup key={kind} label={label}>
                      {hosts.map((option) => (
                        <Option
                          key={option.hostPath}
                          value={option.hostPath}
                          text={option.label}
                          disabled={option.disabled}
                        >
                          {option.label} {option.hostPath}
                        </Option>
                      ))}
                    </OptionGroup>
                  ) : null;
                })}
              </Combobox>
            </Field>
            {!visible.length && (
              <EmptyState
                density="compact"
                title={`No host matches “${query}”.`}
                action={
                  <Button size="small" onClick={() => setQuery("")}>
                    Clear filter
                  </Button>
                }
              />
            )}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
