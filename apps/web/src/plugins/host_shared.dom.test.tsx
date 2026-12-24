import {
  Button,
  FluentProvider,
  useThemeClassName,
  webDarkTheme,
} from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { pluginExternals } from "@molcrafts/molab-plugin/externals";
import { describe, expect, it } from "@rstest/core";
import { render } from "@testing-library/react";
import { pluginHostModules as modules } from "./host_shared";

/** A plugin's control, built from the host's Fluent module. */
function PluginAction({ hostTheme }: { hostTheme: string }) {
  const fluent = modules["@fluentui/react-components"];
  const theme = fluent.useThemeClassName();
  return (
    <fluent.Button icon={<AddRegular />} disabled={!theme || theme !== hostTheme}>
      Add measurement
    </fluent.Button>
  );
}
function HostSlot() {
  return <PluginAction hostTheme={useThemeClassName()} />;
}

describe("C1.4 C2.1 plugin UI", () => {
  it("uses the host's Fluent exports and reads the enclosing provider", () => {
    const fluent = modules["@fluentui/react-components"];
    expect(Object.keys(modules).sort()).toEqual(Object.keys(pluginExternals).sort());
    expect(fluent.Button).toBe(Button);
    expect(pluginExternals).not.toHaveProperty("@fluentui/react-icons");

    const view = render(
      <FluentProvider theme={webDarkTheme}>
        <HostSlot />
      </FluentProvider>,
    );
    expect(view.getByRole("button", { name: "Add measurement" }).hasAttribute("disabled")).toBe(
      false,
    );
  });
});
