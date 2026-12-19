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
/**
 * Dark surfaces, two levels: chrome (title bar, explorer, tab strip, status strip) on
 * Background2/3 one step below the content and raised surfaces on Background1. Fluent's
 * default ramp gives the chrome three greys (#1f1f1f, #141414) around a pale #292929
 * content; here the chrome is one #181818 and the content #1f1f1f, separators are quiet
 * and body text is off-white.
 */
const darkNeutrals = {
  colorNeutralBackground1: "#1f1f1f",
  colorNeutralBackground1Hover: "#2a2a2a",
  colorNeutralBackground1Pressed: "#252525",
  colorNeutralBackground1Selected: "#2d2d2d",
  colorNeutralBackground2: "#181818",
  colorNeutralBackground2Hover: "#242424",
  colorNeutralBackground2Pressed: "#1f1f1f",
  colorNeutralBackground2Selected: "#2a2a2a",
  colorNeutralBackground3: "#181818",
  colorNeutralBackground3Hover: "#242424",
  colorNeutralBackground3Pressed: "#1f1f1f",
  colorNeutralBackground3Selected: "#2a2a2a",
  colorNeutralForeground1: "#ececec",
  colorNeutralForeground1Hover: "#ffffff",
  colorNeutralForeground1Pressed: "#ffffff",
  colorNeutralForeground1Selected: "#ffffff",
  colorNeutralForeground2: "#cccccc",
  colorNeutralStroke2: "#333333",
  colorNeutralStroke3: "#2b2b2b",
};

export const dark = {
  ...createDarkTheme(teal),
  ...darkNeutrals,
  colorBrandForeground1: teal[120],
  colorBrandForeground2: teal[130],
  colorBrandForeground2Hover: teal[140],
  colorBrandForeground2Pressed: teal[110],
  colorBrandForegroundLink: teal[120],
  colorBrandForegroundLinkHover: teal[140],
  colorBrandForegroundLinkPressed: teal[110],
  colorBrandForegroundLinkSelected: teal[120],
};
