import { Badge } from "@fluentui/react-components";
import { PlugConnectedRegular } from "@fluentui/react-icons";
import type { MolabPluginModule } from "@molcrafts/molab-plugin";

export default {
  id: "example",
  activate(api) {
    api.settings.registerSection({
      id: "about",
      title: "Example plugin",
      render: () => (
        <Badge color="brand" appearance="filled" icon={<PlugConnectedRegular />}>
          Example plugin active
        </Badge>
      ),
    });
  },
} satisfies MolabPluginModule;
