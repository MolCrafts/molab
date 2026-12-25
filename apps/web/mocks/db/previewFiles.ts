import type { FileKind } from "@/app/types";

export const previewFiles: { path: string; kind: FileKind; content: string }[] = [
  {
    path: "analysis/summary.md",
    kind: "markdown",
    content:
      "# 参数扫描 · Parameter sweep\n\n| Replica | Temperature (K) |\n|---|---:|\n| 0 | 250 |\n| 1 | 260 |\n\n- [x] Check units\n- [ ] Review outliers\n",
  },
  {
    path: "analysis/summary.json",
    kind: "json",
    content: JSON.stringify(
      {
        title: "温度扫描",
        completed: true,
        missing: null,
        samples: [0, -1.23, 1.2e-8, 13456789],
        settings: { unit: "K", replicas: 16 },
      },
      null,
      2,
    ),
  },
  { path: "analysis/incomplete.json", kind: "json", content: '{"samples": [1, 2,' },
  {
    path: "analysis/sweep.yaml",
    kind: "yaml",
    content: "grid:\n  temperature: [250, 260, 270]\n  replicas: 16\n  enabled: true\n",
  },
  {
    path: "analysis/mean.py",
    kind: "python",
    content: "from statistics import mean\n\nvalues = [250, 260, 270]\nprint(mean(values))\n",
  },
  { path: "analysis/empty.txt", kind: "text", content: "" },
  {
    path: "analysis/运行记录.log",
    kind: "text",
    content: Array.from(
      { length: 2000 },
      (_, i) => `step=${i} temperature=${(300 + Math.sin(i)).toFixed(3)} K`,
    ).join("\n"),
  },
];
