import { makeStyles, tokens } from "@fluentui/react-components";
export const useLayoutStyles = makeStyles({
  sideBar: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground2,
  },
});
