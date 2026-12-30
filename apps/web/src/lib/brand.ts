import { type BrandVariants, createDarkTheme, createLightTheme } from "@fluentui/react-components";

const teal: BrandVariants = {
  10: "#021213",
  20: "#042124",
  30: "#053235",
  40: "#074548",
  50: "#095457",
  60: "#0a5f62",
  70: "#0b696d",
  80: "#0d7377",
  90: "#16858a",
  100: "#22979a",
  110: "#3aa9aa",
  120: "#5cbab9",
  130: "#79cecb",
  140: "#8ce0db",
  150: "#b1eeea",
  160: "#e0f5f4",
};

export const light = createLightTheme(teal);
export const dark = {
  ...createDarkTheme(teal),
  colorBrandForeground1: teal[120],
  colorBrandForeground2: teal[130],
  colorBrandForeground2Hover: teal[140],
  colorBrandForeground2Pressed: teal[110],
  colorBrandForegroundLink: teal[120],
  colorBrandForegroundLinkHover: teal[140],
  colorBrandForegroundLinkPressed: teal[110],
  colorBrandForegroundLinkSelected: teal[120],
};
