import { withRsbuildConfig } from "@rstest/adapter-rsbuild";
import { defineConfig } from "@rstest/core";

export default defineConfig({
  projects: [
    {
      name: "node",
      extends: withRsbuildConfig(),
      globals: true,
      exclude: ["**/node_modules/**", "**/dist/**", "**/tmp/**", "browser/**", "**/*.dom.test.tsx"],
      testEnvironment: "node",
    },
    {
      name: "components",
      extends: withRsbuildConfig(),
      globals: true,
      include: ["src/**/*.dom.test.tsx"],
      testEnvironment: "jsdom",
    },
  ],
});
