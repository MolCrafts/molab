import { FailureMessage } from "@/components/FailureMessage";
/**
 * Settings › Users (L11, admin only): each account is a setting — its name
 * (You for the signed-in one, Disabled when it is), "workspaces" as the
 * description, and the role and Remove under it. Adding is the last setting.
 */

import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  Select,
  Tooltip,
} from "@fluentui/react-components";
import { DeleteRegular } from "@fluentui/react-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { useAuth } from "@/app/auth/AuthContext";
import * as authApi from "@/app/auth/api";
import { authKeys } from "@/app/auth/keys";
import type { AuthRole, AuthUser } from "@/app/auth/types";
import { usePermissions } from "@/app/auth/usePermissions";
import { useConfirm } from "@/components/ConfirmDialog";
import { isSubmitShortcut } from "@/components/dialog/dialogKeys";
import { SettingActions, SettingItem } from "@/components/settings";
import type { SettingEntry } from "./settingsModel";

const ROLES: AuthRole[] = ["admin", "operator", "viewer"];

const AddUser = ({ category }: { category?: string }): JSX.Element => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AuthRole>("operator");
  const [workspaces, setWorkspaces] = useState("*");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: authApi.createUser,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.users() });
      setOpen(false);
      setUsername("");
      setPassword("");
      setRole("operator");
      setWorkspaces("*");
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });
  return (
    <SettingItem
      id="users-add"
      category={category}
      title="Add a user"
      description="A filesystem account for this serve process."
    >
      <Dialog
        open={open}
        onOpenChange={(_, data) => {
          if (!create.isPending) setOpen(data.open);
        }}
      >
        <SettingActions>
          <DialogTrigger disableButtonEnhancement>
            <Button>Add user</Button>
          </DialogTrigger>
        </SettingActions>
        <DialogSurface>
          <form
            onKeyDown={(event) => {
              if (isSubmitShortcut(event.nativeEvent)) {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if (create.isPending || !username.trim() || !password) return;
              setError(null);
              const keys = workspaces
                .split(",")
                .map((key) => key.trim())
                .filter(Boolean);
              create.mutate({
                username: username.trim(),
                password,
                role,
                workspaces: keys.length ? keys : ["*"],
              });
            }}
          >
            <DialogBody>
              <DialogTitle>Add user</DialogTitle>
              <DialogContent>
                <Field label="Username">
                  <Input
                    appearance="underline"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Password">
                  <Input
                    appearance="underline"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Role">
                  <Select
                    appearance="underline"
                    value={role}
                    onChange={(_, data) => setRole(data.value as AuthRole)}
                  >
                    {ROLES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Workspaces" hint="Comma-separated served keys, or * for all.">
                  <Input
                    appearance="underline"
                    value={workspaces}
                    onChange={(event) => setWorkspaces(event.target.value)}
                    placeholder="* or key1,key2"
                  />
                </Field>
                {error && (
                  <FailureMessage title="Could not create the user">{error}</FailureMessage>
                )}
              </DialogContent>
              <DialogActions>
                <Button disabled={create.isPending} onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  appearance="primary"
                  type="submit"
                  disabled={create.isPending || !username.trim() || !password}
                >
                  {create.isPending ? "Adding…" : "Add user"}
                </Button>
              </DialogActions>
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>
    </SettingItem>
  );
};

const UserSetting = ({
  account,
  self,
  category,
  busy,
  onRole,
  onRemove,
}: {
  account: AuthUser;
  self: boolean;
  category?: string;
  busy: boolean;
  onRole: (role: AuthRole) => void;
  onRemove: () => void;
}): JSX.Element => {
  const { confirm, dialog } = useConfirm();
  return (
    <SettingItem
      id={`user-${account.username}`}
      category={category}
      title={account.username}
      tag={self ? <Badge>You</Badge> : account.disabled ? <Badge>Disabled</Badge> : null}
      description={
        <span>
          Workspaces <span>{account.workspaces.join(", ")}</span>
        </span>
      }
    >
      <SettingActions>
        <Field label={`Role of ${account.username}`}>
          <Select
            appearance="underline"
            value={account.role}
            disabled={busy}
            onChange={(_, data) => onRole(data.value as AuthRole)}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </Select>
        </Field>
        <Tooltip content="Remove" relationship="label">
          <Button
            icon={<DeleteRegular />}
            disabled={busy || self}
            onClick={() =>
              void confirm({
                title: `Delete user “${account.username}”?`,
                description: "The account is removed. This cannot be undone.",
                confirmLabel: "Delete user",
                destructive: true,
              }).then((confirmed) => {
                if (confirmed) onRemove();
              })
            }
          />
        </Tooltip>
      </SettingActions>
      {dialog}
    </SettingItem>
  );
};

export const useUserEntries = (): SettingEntry[] => {
  const { user: me } = useAuth();
  const { usersDeniedReason, canManageUsers } = usePermissions();
  const queryClient = useQueryClient();
  const users = useQuery({
    queryKey: authKeys.users(),
    queryFn: authApi.fetchUsers,
    enabled: canManageUsers && me?.role === "admin",
  });
  const invalidate = (): Promise<void> =>
    queryClient.invalidateQueries({ queryKey: authKeys.users() });
  const remove = useMutation({ mutationFn: authApi.deleteUser, onSuccess: invalidate });
  const patch = useMutation({
    mutationFn: ({ username, role }: { username: string; role: AuthRole }) =>
      authApi.patchUser(username, { role }),
    onSuccess: invalidate,
  });

  if (!canManageUsers) {
    const text = usersDeniedReason ?? "You need the admin role to manage users.";
    return [
      {
        id: "users:denied",
        title: "Users",
        description: text,
        render: (category) => (
          <SettingItem key="denied" category={category} title="Users" description={text} />
        ),
      },
    ];
  }

  const userEntry = (account: AuthUser): SettingEntry => ({
    id: `user:${account.username}`,
    title: account.username,
    description: `${account.role} ${account.workspaces.join(" ")}`,
    keywords: ["user", "account"],
    render: (category) => (
      <UserSetting
        key={account.username}
        account={account}
        self={account.username === me?.username}
        category={category}
        busy={patch.isPending || remove.isPending}
        onRole={(role) => void patch.mutateAsync({ username: account.username, role })}
        onRemove={() => void remove.mutateAsync(account.username)}
      />
    ),
  });

  const add: SettingEntry = {
    id: "users:add",
    title: "Add a user",
    description: "A filesystem account for this serve process.",
    render: (category) => <AddUser key="add" category={category} />,
  };
  if (users.isPending || users.isError) {
    const text = users.isPending
      ? "Loading users…"
      : users.error instanceof Error
        ? users.error.message
        : "Could not load users";
    return [
      {
        id: "users:status",
        title: "Users",
        render: (category) => (
          <SettingItem key="status" category={category} title="Users">
            <p role={users.isError ? "alert" : undefined}>{text}</p>
          </SettingItem>
        ),
      },
      add,
    ];
  }
  return [...users.data.map(userEntry), add];
};
