/**
 * The scene's ground is the page's: the `--color-background` token, read at
 * runtime (it is an oklch value, and the stage takes `#RRGGBB`), and read
 * again when the theme changes.
 */
import { useWorkbenchTheme } from "@/lib/ui-theme";
/** `#RRGGBB` from three 0–255 channels. */
export const hexFromRgb = (red: number, green: number, blue: number): string =>
  `#${[red, green, blue]
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** Any CSS colour as `#RRGGBB`, through a 1×1 canvas; null without a DOM. */
export const cssColourToHex = (colour: string): string | null => {
  if (typeof document === "undefined" || !colour) return null;
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return hexFromRgb(red, green, blue);
};

/** Resolved Fluent colors are already hex values the molecular stage can draw. */
export const useSceneGround = (): string => useWorkbenchTheme().colorNeutralBackground1;
