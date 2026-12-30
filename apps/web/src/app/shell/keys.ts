/** Display the binding registered by the command on the user's keyboard. */
export function shortcut(binding: string, platform = globalThis.navigator?.platform ?? ""): string {
  const apple = /mac|iphone|ipad/i.test(platform);
  const names: Record<string, string> = {
    mod: apple ? "Command" : "Ctrl",
    alt: apple ? "Option" : "Alt",
    shift: "Shift",
    bracketleft: "[",
    bracketright: "]",
  };
  return binding
    .split("+")
    .map((key) => names[key] ?? key.toUpperCase())
    .join("+");
}

export const SHORTCUTS = {
  goTo: () => shortcut("mod+k"),
  commands: () => shortcut("mod+shift+p"),
  regions: () => "F6",
  sideBar: () => shortcut("alt+b"),
  panel: () => shortcut("alt+j"),
  closeEditor: () => shortcut("alt+w"),
} as const;
