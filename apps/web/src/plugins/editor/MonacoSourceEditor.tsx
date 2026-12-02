import Editor, { type EditorProps, loader, type Monaco } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useEffect, useMemo, useRef } from "react";
import { useUiTheme, useWorkbenchTheme } from "@/lib/ui-theme";

loader.config({ paths: { vs: "/monaco/vs" } });

/** Monaco uses its own theme registry, including on its worker-backed editing surface. */
export default function MonacoSourceEditor(props: EditorProps) {
  const mounted = useRef<Monaco | null>(null);
  const mode = useUiTheme();
  const theme = useWorkbenchTheme();
  const name = `molab-${mode}`;
  const definition = useMemo<editor.IStandaloneThemeData>(
    () => ({
      base: mode === "dark" ? "vs-dark" : "vs",
      inherit: true,
      rules: [],
      colors: {
        "editor.background": theme.colorNeutralBackground1,
        "editor.foreground": theme.colorNeutralForeground1,
        "editorLineNumber.foreground": theme.colorNeutralForeground3,
        "editorLineNumber.activeForeground": theme.colorBrandForeground1,
        "editor.selectionBackground": theme.colorBrandBackground2,
        "editor.lineHighlightBackground": theme.colorNeutralBackground2,
        focusBorder: theme.colorStrokeFocus2,
      },
    }),
    [theme, mode],
  );
  useEffect(() => {
    mounted.current?.editor.defineTheme(name, definition);
    mounted.current?.editor.setTheme(name);
  }, [name, definition]);
  return (
    <Editor
      {...props}
      beforeMount={(api) => {
        mounted.current = api;
        api.editor.defineTheme(name, definition);
        props.beforeMount?.(api);
      }}
      theme={name}
      options={{
        ...props.options,
        fontSize: parseFloat(theme.fontSizeBase300),
        lineHeight: parseFloat(theme.lineHeightBase300),
      }}
    />
  );
}
