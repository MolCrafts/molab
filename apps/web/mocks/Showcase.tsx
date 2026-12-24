import {
  Badge,
  Body1,
  Caption1,
  Card,
  FluentProvider,
  Link,
  makeStyles,
  SearchBox,
  Tab,
  TabList,
  Title1,
  tokens,
} from "@fluentui/react-components";
import { OpenRegular } from "@fluentui/react-icons";
import { useState } from "react";
import {
  experimentPath,
  knowledgePath,
  projectPath,
  runPath,
  SECTION_PATH,
} from "@/app/entities/paths";
import { RUN_TABS } from "@/app/renderers/run/runTabs";
import { latestStatus } from "@/app/status/vocabulary";
import { useDocumentTheme } from "@/lib/document-theme";
import { useWorkbenchTheme } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";
import {
  getAllAssets,
  getAllProjects,
  getExperimentsByProject,
  getRun,
  getRunsByExperiment,
} from "./db";
import { DISTIL_PROJECT } from "./db/distilMaceLesData";
import { previewFiles } from "./db/previewFiles";
import { showcaseDocuments } from "./handlers/feature_showcase";

const projects = getAllProjects();
const experiments = projects.flatMap((p) => getExperimentsByProject(p.id));
const runs = experiments.flatMap((e) => getRunsByExperiment(e.id));
const docs = showcaseDocuments();
const assets = getAllAssets();
const baseline = experimentPath("protein-folding", "exp-001");
const review = projectPath(DISTIL_PROJECT.id);
const stopped = runs.find((r) => latestStatus(r.executions ?? []) === "stopped");
const interrupted = runs.find(
  (r) => latestStatus(r.executions ?? []) === "interrupted" && r.projectId === DISTIL_PROJECT.id,
);
if (!stopped || !interrupted) throw Error("Missing historical examples");
function runLink(id: string, tab = "overview") {
  const run = getRun(id);
  if (!run) throw Error(`Missing showcase run ${id}`);
  return runPath(run.projectId, run.experimentId, id, tab);
}
type Entry = [name: string, description: string, href: string];
const groups: Record<string, Entry[]> = {
  重点场景: [
    ["Dashboard", "工作区概览、状态分布、活动图和时间筛选", "/"],
    ["Project", "项目概览、异常处理、运行时间线", review],
    ["Metrics", "多图联动、保存视图和指标读取器", `${review}/metrics`],
    ["Workflow", "节点、连线、任务详情和编辑器", `${baseline}/workflow`],
    ["Runs", "筛选、排序、对比和批量操作", "/runs"],
    ["Run details", "已完成任务、参数、输出和执行历史", runLink("run-001")],
    ["Retry", "第一次失败，第二次正在运行", runLink("run-002", "attempts")],
    ["Failure", "错误信息、日志和重试操作", runLink("run-003")],
    ["Cancelled", "已取消的任务", runLink("run-004")],
    ["Queued", "队列等待和调度信息", runLink("md-012")],
    ["Finalizing", "执行结束，正在收集结果", runLink("md-011")],
    ["Not started", "尚未创建执行记录", runLink("run-201")],
    ["Interrupted", "执行中断，查看原因和后续操作", runLink(interrupted.id)],
    ["Stopped", "提前停止，查看指标与历史尝试", runLink(stopped.id, "metrics")],
    ["Knowledge", "知识图谱、搜索、文档编辑和版本", "/knowledge"],
    ["Assets", "资产来源、版本和引用", "/assets"],
    ["Files", "文件树、预览、上传和下载", "/workspace"],
    ["Appearance", "深浅主题、字号与布局", "/settings/appearance"],
    ["Sharing", "共享项目、成员与邀请", "/shared"],
    ["Publish", "选择参数、预览并模拟发布", "/publish"],
    ["Plugin", "第三方插件设置", "/settings/plugin.example.about"],
  ],
  边界与异常: [
    [
      "大列表",
      "256 个未提交任务，中文与长名称",
      "/projects/review/experiments/review-grid/runs?mock=grid",
    ],
    ["空项目", "从第一个实验开始", "/projects/review?mock=empty-project"],
    ["空实验", "未绑定工作流", "/projects/nve-drift/experiments/exp-planned/workflow"],
    ["空搜索", "无匹配结果和清除筛选", "/runs?q=zzz"],
    ["慢加载", "首次读取运行列表延迟 6 秒", "/runs?mock=slow"],
    ["离线", "持续模拟运行索引不可用", "/?mock=offline"],
    [
      "失败后恢复",
      "首次加载失败，点击 Refresh projects 重试",
      "/projects/protein-folding/experiments?mock=project-error",
    ],
    ["创建冲突", "新建项目第一次提交返回 409，重试成功", "/projects?mock=conflict"],
    [
      "提交失败",
      "打开 Resume 对话框并提交，模拟调度器拒绝",
      `${runLink(interrupted.id)}?new=resume&mock=submit-error`,
    ],
    ["登录", "模拟账户 admin / admin", "/?mock=login"],
    ["找不到资产", "不存在的资产及返回路径", "/assets/missing-example"],
  ],
  工作区: Object.entries(SECTION_PATH).map(([name, url]) => [name, "Workspace", url]),
  项目: projects.flatMap((p) =>
    (["overview", "metrics", "experiments", "knowledge", "assets"] as const).map(
      (view): Entry => [p.name, view, projectPath(p.id, view)],
    ),
  ),
  实验: experiments.flatMap((e) =>
    (["overview", "metrics", "runs", "parameters", "workflow", "knowledge", "assets"] as const).map(
      (view): Entry => [e.name, view, experimentPath(e.projectId, e.id, view)],
    ),
  ),
  运行: runs.flatMap((r) =>
    RUN_TABS.map(
      (view): Entry => [
        r.name || r.id,
        `${latestStatus(r.executions ?? [])} · ${view} · ${r.id}`,
        runLink(r.id, view),
      ],
    ),
  ),
  文件: previewFiles.map(({ path, kind }) => [
    path,
    kind,
    `/workspace?file=${encodeURIComponent(path)}&fileKind=${kind}`,
  ]),
  知识: docs.map((d) => [d.name, d.cls, knowledgePath(d.relPath)]),
  资产: assets.map((a) => [a.title || a.id, a.kind, `/assets/${encodeURIComponent(a.id)}`]),
};
const useStyles = makeStyles({
  page: {
    maxWidth: ui.measure.workspace,
    marginInline: "auto",
    padding: tokens.spacingHorizontalXXL,
    display: "grid",
    gap: tokens.spacingVerticalL,
    gridTemplateColumns: "minmax(0,1fr)",
  },
  tabs: { overflowX: "auto" },
  grid: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fill,minmax(min(100%, ${ui.measure.tile}),1fr))`,
    gap: tokens.spacingHorizontalL,
  },
  link: {
    display: "flex",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
    overflowWrap: "anywhere",
  },
  detail: { color: tokens.colorNeutralForeground2, overflowWrap: "anywhere" },
  row: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: tokens.spacingHorizontalM },
});
export default function Showcase() {
  const styles = useStyles();
  const theme = useWorkbenchTheme();
  useDocumentTheme(theme);
  const [group, setGroup] = useState("重点场景");
  const [query, setQuery] = useState("");
  const items = groups[group].filter((entry) =>
    entry.join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <FluentProvider theme={theme}>
      <main className={styles.page} lang="zh-CN">
        <div className={styles.row}>
          <Title1 as="h1">Molab 界面预览</Title1>
          <Badge appearance="tint">MSW</Badge>
        </div>
        <Body1>
          {projects.length} 个项目 · {experiments.length} 个实验 · {runs.length} 个运行 ·{" "}
          {docs.length} 篇知识文档 · {assets.length} 项资产
        </Body1>
        <Body1>
          点击名称在新标签页中打开。数据只在当前页面生效，刷新后重置。异常场景独立运行。
        </Body1>
        <TabList
          className={styles.tabs}
          selectedValue={group}
          onTabSelect={(_, data) => {
            setGroup(String(data.value));
            setQuery("");
          }}
        >
          {Object.keys(groups).map((name) => (
            <Tab value={name} key={name}>
              {name}
            </Tab>
          ))}
        </TabList>
        <div className={styles.row}>
          <SearchBox
            aria-label="搜索当前分类"
            placeholder="搜索当前分类"
            value={query}
            onChange={(_, data) => setQuery(data.value)}
          />
          <Caption1 role="status">{items.length} 个入口</Caption1>
        </div>
        <div className={styles.grid}>
          {items.map(([name, detail, url]) => (
            <Card key={url} appearance="outline">
              <Link
                className={styles.link}
                href={url}
                target="_blank"
                rel="noopener"
                aria-label={`${name} · ${detail}`}
              >
                {name}
                <OpenRegular aria-hidden />
              </Link>
              <Body1 className={styles.detail}>{detail}</Body1>
            </Card>
          ))}
        </div>
      </main>
    </FluentProvider>
  );
}
