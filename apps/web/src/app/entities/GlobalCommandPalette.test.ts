import { describe, expect, it } from "@rstest/core";
import { shortcut } from "@/app/shell/keys";

describe("shortcut", () => {
  it("reads registry keybindings as the keys on the keyboard", () => {
    expect(shortcut("alt+b", "Linux")).toBe("Alt+B");
    expect(shortcut("alt+bracketleft", "Linux")).toBe("Alt+[");
    expect(shortcut("shift+f6", "Linux")).toBe("Shift+F6");
    expect(shortcut("mod+shift+p", "MacIntel")).toBe("Command+Shift+P");
  });
});
