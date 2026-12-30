import mark from "../../../public/favicon.png";
import { ui } from "../../lib/ui-tokens";

export function ProductMark() {
  return <img src={mark} alt="MolAb" title="MolAb" width={ui.icon.large} height={ui.icon.large} />;
}
