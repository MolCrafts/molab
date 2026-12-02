import {
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Tooltip,
} from "@fluentui/react-components";
import { PersonCircleRegular, SignOutRegular } from "@fluentui/react-icons";
import { useAuth } from "./AuthContext";
export function UserMenu(): JSX.Element | null {
  const { enabled, authenticated, user, logout } = useAuth();

  if (!enabled || !authenticated || !user) {
    return null;
  }

  const account = `Account — ${user.username}`;
  return (
    <Menu positioning="after">
      <MenuTrigger disableButtonEnhancement>
        <Tooltip content={account} relationship="label">
          <Button appearance="subtle" aria-label={account} icon={<PersonCircleRegular />} />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuGroup>
            <MenuGroupHeader>
              {user.username} · {user.role}
            </MenuGroupHeader>
            <MenuDivider />
            <MenuItem icon={<SignOutRegular />} onClick={() => void logout()}>
              Sign out
            </MenuItem>
          </MenuGroup>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
