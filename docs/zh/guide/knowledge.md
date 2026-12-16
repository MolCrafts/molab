# 知识与交叉引用

一个 project 的知识不是一堆彼此独立的文档，而是它下面 **experiment 知识的索引**
—— 写在各 experiment 之下的 finding、report、observation 与 note —— 由属于这些
experiment 的 **计划**（`Plan`）与 **总结**（`Report` / `Finding`）粘合起来。工作区
记录算过什么、为什么算；知识记录这些结果*意味着什么*。

没有第二套笔记数据库，也没有中心索引：文件系统就是数据库。一份文档就是一个
markdown 文件，它的路径就是它的身份。

## 文档落在哪里

内置知识落成 `knowledges/` 容器下的 **一个 markdown 文件**。project 的索引与它的
experiment 并列；每个 experiment 的结论落在该 experiment 之下：

```text
lab/projects/polymer-cg/
├── knowledges/tg-index.md                   ← project 对自己 experiment 的索引
└── experiments/solvation-sweep/
    └── knowledges/tg-result.md              ← 某个 experiment 的结论
```

`.md` 是 molab 落盘的形态。`.mdx` 文件在读取时被接受，但落盘永远是 `.md` —— `.mdx`
只在读取一侧被承认。

所有非叙事的内容都在文件的 YAML frontmatter 里，最重要的是标出该文档属于哪个知识
类的 **`class`** 字段：

```yaml
---
class: Finding
tags: [thermal]
---
```

## 构造与定位一份文档

构造要给出一个 **宿主**（host）与一个 **名字**（name）；宿主是 workspace 的
`Folder`，类据此自行推导落点：

```python
from molab.knowledge import Note
from molab.workspace import Workspace

ws = Workspace("./lab", name="Lab")
ws.materialize()
experiment = ws.add_project("polymer-cg").add_experiment("solvation-sweep")

note = Note(experiment, "Analysis Notes")  # 只绑定路径，不碰磁盘
note.write("# Analysis Notes\n\nQuench at 10 K/ns.\n")
```

`Note(experiment, "Analysis Notes").path` 是
`<experiment>/knowledges/analysis-notes.md`，`write` 就是把字节写到那里。绑定名字
时不会碰磁盘，直到第一次 `write` 才落盘。

构造一律使用**具体类**。`Knowledge(host, name)` 会抛出 `TypeError`：基类不是文档，
也不会去构造子类。

**路径就是同一个构造函数。** 已经在磁盘上的文件 —— 来自检索、来自 `ls`、来自另一份
文档里的链接 —— 知道它是笔记就写 `Note(path)`。已经落盘的有出处文档写
`Finding(path)`，不必再传 sources。基类不会读 `class:` 再返回另一种类型。

```python
from molab.knowledge import Note

doc = Note(experiment.resolve() / "knowledges" / "analysis-notes.md")
assert type(doc) is Note
assert doc.read().startswith("# Analysis Notes")
assert Note(experiment, "Analysis Notes").path == doc.path
```

## 文档类

一份文档只属于一个类，一个类只回答一个问题。回答两个问题的文档应当拆成两份。如果一句话
既能归到这个类、又能归到那个类，错的是定义，不是作者。每个类都落成一个文件；`class:`
frontmatter 标出是哪一个：

| 类 | 它回答的唯一问题 | 字段（`FIELDS`） | 绝不包含 |
|---|---|---|---|
| `Goal` | Agent 要交付什么结果，怎样验证达成？ | 无 | 客户端会话状态 |
| `Plan` | 我们在问什么，范围多大，受哪些约束？ | 无 | 阶段、工作项、验收标准（Roadmap、Todo、Milestone）；待检验的断言（Hypothesis） |
| `Roadmap` | 工作按什么顺序做？ | `stages`：每项 `id`、`title`、可选的 `experiment`、`depends_on`（id 不重复，依赖都是已有阶段，无环） | 工作项、验收标准 |
| `Todo` | 还剩哪些工作？ | `items`：每项 `id`、`title`、`status` `open` \| `done` \| `blocked`（默认 `open`）、可选的 `stage`（id 不重复） | 阶段顺序 |
| `Milestone` | 工作什么时候算验收通过？ | `criterion`（必填）、`status` `open` \| `met` \| `missed`（默认 `open`）、可选的所关闭的 `stage`、可选的 `checks` 及其 `measurements` | 达成它的工作本身 |
| `Hypothesis` | 我们断言什么会成立？ | `verdict`：`open` \| `supported` \| `refuted` \| `unsettled`（默认 `open`） | 证据本身（那是 Finding） |
| `Observation` | 在做任何解释之前，观察到了什么、给定了什么？ | 无 | 结论（Finding） |
| `Finding` | 证据确立了什么？ | 无 | 选择、计划 |
| `Report` | 我们要告诉读者什么？它只做汇编，不提出新的断言。 | 无 | 别处没有陈述过的结果 |
| `Literature` | 一份已发表的文献说了什么？ | `LiteratureFields`：书目字段；`pdf_path` 指向原地的 PDF，`pdf_asset_id` 指向已登记的 asset | |
| `Decision` | 选了什么、由谁选、为什么？ | `status`：`made`（默认）\| `open`（等人来定） | 观察到的事实（Observation）、结果（Finding） |
| `Manuscript` | 我们投出去的是什么？一篇 LaTeX 论文。 | 无 | 没有 Finding 陈述过的结果；自己的一份参考文献 |
| `Note` | 以上都不是：对推理不作任何断言的自由文本。 | `status`（默认 `active`） | |

知识列表（GET `/api/knowledge`）和知识图谱（GET `/api/knowledge/graph`）使用相同的文档摘要。Note、Decision 和 Milestone 提供 `status`，Hypothesis 提供 `verdict`，Todo 的 `items` 分别统计 `open`、`done` 和 `blocked` 的数量。不适用的字段为 null。

`Report` 由它的目的（告诉读者）界定，而不是由篇幅界定：一个结果写得再长，也仍然是 `Finding`。

`class:` 缺失或不是任何类名的文件不是文档：它不会被列出、检索或打开，`molab check tree` 会报告它
（`knowledge.class`）。

### Goal 记录可跨 agent 使用的验收约定

新 Project 自带一份 Markdown Goal。启动持续目标之前，先写清结果、验收条件、验证方法和约束。
在 Goal 中简述各项验收的状态和阻塞，直接链接可取回的证据，例如项目 `work/` 中已纳入版本管理的结果文件、run、asset 或已有的 Finding。
Codex 的会话状态和 token 预算由 Codex 管理。 [Codex Goals 官方指南](https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex)

可以直接编辑 Markdown 正文，也可在工作区根目录执行
`molab knowledge write NAME TEXT --class Goal --on projects/PROJECT`。
SDK 使用 `write_knowledge(project, name=..., of=Goal, ...)`。Goal 使用 Markdown，可在没有来源文档时创建。

### Manuscript 是 LaTeX

`Manuscript` 是唯一存成 `knowledges/<slug>.tex` 的类，`.tex` 也只存它（两种错配都由
`knowledge.class` 报告）。文件本身就能编译：记录写在开头一段 `%%` 注释行里，sources
是整行注释，TeX 都会跳过。

每个 `\cite` 的 key 就是一个 `Literature` 文档的文件名，在该稿件所在层级或其上层（项目，
再到工作区根）查找。这就是它的 `cites` 边，所以该 Literature 的反向链接里有这篇稿件。
找不到对应 Literature 的 key 是 `molab check tree` 错误（`knowledge.citation`）。参考文献不单独
存文件：`molab knowledge bib DOC --out references.bib` 由这些文档生成（有 venue 的是
`@article`，否则 `@misc`），有缺失就拒绝生成；`GET /api/knowledge/doc/bib?path=…` 是同一个
操作，网页预览就用它编译稿件。注释行里的 markdown 链接才是边，LaTeX 其余位置的链接不是。

key 跟着它指向的 Literature 走：重命名该文档或用 `molab knowledge write … --replaces` 替换它，
每篇引用它的 Manuscript 里的 key 都会被改写，和改写 markdown 链接一样。移动文档不改名，key
也不变；若移到稿件不查找的层级（更下层或旁支），key 就解析不到，由 `knowledge.citation` 报出。

`molab init` 会把旧版 molab 写下的知识改成这些类，且不丢任何值：已退役的 `Delegation` 变成 `Plan`；
类没有声明的 frontmatter 键（委派记录、`holds_under`、Todo 的 `gaps`）挪到正文末尾 `## Moved fields`
下的一个 YAML 代码块里。指向某次尝试记录文件（`runs/<run>/executions/<x>/execution.json`）的链接改写为
该 execution 的 `molab:` 引用 —— `Report` 和 `Finding` 正是靠它落在字节上。已声明的键若取值被类拒绝，
则原样留下，由 `molab check tree` 报告。

除各类自己的字段外，每份文档的 frontmatter 都带同一组键：`class`、`name`、`created_by`、
`created_at`、`tags`。类没有声明的键，或被字段拒绝的取值（超出词表的 `verdict`），写入时会被
拒绝，`molab check tree` 也会报告（`knowledge.fields`）；它绝不会被默认值悄悄替换。类的字段是一个
pydantic 模型，子类扩展父类的模型。

除 `Note` 与 `Literature` 之外，每个类在构造时都至少需要一个 `SourceRef` —— 它们是有出处
的文档。来源是 `molab:` 引用（保留实体的种类）、http(s) URL 或 DOI（`reference`），或文件路径。
`molab knowledge write --source` 与 `POST /api/knowledge/doc` 的 `sources` 都接受纯字符串；
一个都不给时，有出处的类以其宿主为来源。

`Report` 与 `Finding` 必须落在已登记的字节上：至少链接一个 `molab:` 资产、run 或 execution。
不满足的写入会被拒绝（HTTP 上为 422），手写的则由 `molab check tree` 报告（`knowledge.unanchored`）。

这是一条通则的一例：一次写入被拒绝，当且仅当 `molab check tree` 会对它留下的文档报错。除了没有锚点的
`Report` 或 `Finding`，还有类不接受的 frontmatter（`knowledge.fields`）、指向 `localhost` 或回环
地址的链接（`knowledge.ephemeral_link`）、带编号的名字如 `notes-v2`（`knowledge.versioned_name`），
以及 markdown 文档里代码之外的页面标记 —— `<!doctype`、`<html>`、`<head>`、`<body>`、`<iframe>`、
`<script>` 或 `<style>`（`knowledge.html_page`；要做成页面的是 `.html` 文档）。什么都不会写入；
HTTP 上为 422，消息写明每条规则和出问题的文本。唯一一条要读多份文档的规则 `knowledge.stage`（见下）
由 `molab check tree` 和会话结束时的检查报告，但不拒绝写入，所以可以先写 Todo、后写 Roadmap。移动或重命名文档时，指向它的文档照样会被改链，
即使那份文档本身已经违反某条规则。

`Plan` 提出问题、划定范围和约束。它的阶段顺序是一份 `Roadmap`，工作项是一份 `Todo`，每条验收
标准是一份 `Milestone`；它们都引用这份 Plan（任何指向 Plan 文件的链接）。`Todo` 条目或 `Milestone`
写的阶段，必须出现在引用同一份 Plan 的某个 `Roadmap` 上（`knowledge.stage`）；不引用任何 Plan 的文档
不做这项检查。Milestone 的 `stage` 可以不写：复现检查点不关闭任何阶段。Plan 要检验的断言是
`Hypothesis` 文档。

### 定了的状态要有证据

判据是一个数的 Milestone，把它写成 check，算术由 molab 来做：

```yaml
checks:
  - id: ffv            # 在这份 Milestone 内唯一
    span: /ffv         # 这个数在已登记的 JSON 文件里的位置
    expected: 0.29
    tolerance: 0.01    # 绝对容差；`relative: true` 时按 `expected` 缩放
    compare: within    # 或 at_most / at_least
    critical: true     # 非关键 check 不通过，不会让 Milestone 变成 missed
```

`molab knowledge evaluate DOC --measure ffv=molab:asset/<id>` 从该资产读出这个位置的值，把值连同
资产的引用和内容摘要记到 `measurements` 下，链接这份资产，并写入状态：关键 check 全部通过为 `met`，
有已测的关键 check 不通过为 `missed`，还有没测的则保持 `open`。字节必须是 run 自己的：由 molab
自己运行的 attempt 登记，所在的 run 被 molab 跑成功过，并且之后没有被 `molab asset replace` 换掉。
导入的文件、adopt 进来的 attempt 的文件、从未成功过的 run 的文件都不能用来测量。手填的 `met` 或 `missed`
必须与旁边的测量一致，否则写入被拒绝（`knowledge.fields`）；对不一致的文档，`evaluate` 会重新测量并覆盖它。

下面这些规则要读的不止一份文档，所以由 `molab check tree` 报告，不拒绝写入：

| 规则 | 报告什么 |
|---|---|
| `knowledge.milestone_evidence` | 测量所引用的资产不存在、不再是其 run 自己的（即 `evaluate` 所要求的）、读取之后被改过，或该位置的值与记录不同；没有 check 的 `met` / `missed` Milestone 既不链接 `Finding`、也没有 `Finding` 链接它 |
| `knowledge.stage_order` | 一份 `met` 的 Milestone 关闭了某个阶段，而它所依赖阶段的 Milestone 还不是 `met` |
| `knowledge.verdict_evidence` | `supported` 的 Hypothesis 没有 `Finding` 以 `supports` 链接它，或 `refuted` 的没有以 `contradicts` 链接它 |
| `knowledge.dangling_ref` | `Report` 或 `Finding` 链接的 `molab:` 引用什么都不指向 |
| `knowledge.source_text`（警告） | 被 Plan 链接的 `Literature` 没有指向 PDF（`pdf_asset_id` / `pdf_path`），或指向的 PDF 不存在 |
| `experiment.mixed_workflow`（警告） | 同一个实验的 run 由不同版本的 workflow 执行（按每个 run 最近一次记录了 `workflow_hash` 的成功 attempt），于是代码本身成了它们之间的差别之一 |
| `experiment.adopted_results`（警告） | 最近一次成功 attempt 是 adopt 进来的 run：它们的结果是交给 molab 的文件，不是 molab 看着产生的 |

### 控制流在链接和字段里

没有哪个类是为某种控制结构单独设的。推理过程从带类型的链接和类的字段里读出来：

| 控制流 | 知识怎么表达 |
|---|---|
| 条件 / 判断 | 一份 `Hypothesis` 和它的 `verdict` |
| 支持或反对的证据 | 从 `Finding` 指向 `Hypothesis`、角色为 `supports` 或 `contradicts` 的链接 |
| 通过 / 无法判断 | `verdict: unsettled` |
| 迭代 | 原地重写那份文档，或用 `replaces` 写一份继任文档（旧的被删除、读它的文档改链；git 保留它） |
| 依赖 | `derived_from`（产生这些字节的 run、被修订的文档） |
| 提及 | `cites`（文献来源）、`references`（其他任何对象） |

### 文档关系

在正文末尾用连续的列表记录关系，每行只写一个链接。例如，一份 Finding
可以支持某个 Hypothesis，并指向产生证据的运行。

```markdown
在[第二次试验](trial.md)中也观察到了这一效应。

- [@supports 局部输运](local-transport.md)
- [@derived_from 运行 1](molab:experiment/E1/run/R1)
```

角色只有 `derived_from`、`supports`、`contradicts`、`cites` 和 `references`。
列表里不带角色的链接和正文中的链接都表示 `references`。如果正文链接带有角色标记，
`molab check tree` 会报告文件名和行号。列表后可以留空行。

`Concept.narrative()` 返回列表前的正文。`Concept.relations()` 按顺序返回各条关系的标签、
角色、原始目标和解析后的目标。`GET /api/knowledge/note` 返回供显示的 `narrative`、
以工作区相对路径或引用表示目标的 `relations`，以及供全文编辑的 `body`。

## 导入文献

`molab knowledge import literature` 写出 `Literature` 记录。来源给一个：`--pdf` 或
`--zotero`。

`--pdf` 导入一篇文献，文件成为项目 asset。`--action` 说明源文件怎么处理：`copy`（默认）
保留，`move` 移走。

```bash
molab knowledge import literature petravic-delhommelle-2003 \
  --project nacl-nemd --pdf paper.pdf --action copy \
  --title "..." --author "Petravic, Janka" --author "Delhommelle, Jérôme" \
  --year 2003 --doi 10.1063/1.1562612 --venue "J. Chem. Phys." \
  --volume 118 --issue 16 --pages 7477-7485
```

字节在 asset 的 payload 里，记录用 `pdf_asset_id` 指向这个 asset。重复运行会合并给出的
字段。如果同一个 workspace 已经存有相同字节，就复用已有的 asset，执行 `move` 也会保留源文件。
同名但字节不同的文件会被拒绝。`--from FILE` 写正文，省略此选项会保留已有正文。

`--zotero` 导入本地 Zotero 库，每个条目一份文档，落在 workspace，或 `--project` 指定的项目。
库只读，PDF 只记原路径（`pdf_path`）。

```bash
molab knowledge import literature --zotero ~/Zotero
```

## 交叉引用才是粘合机制

文档的正文就是它的叙事，而正文里的 markdown 链接**就是**知识图。它们由 `.ref`
写下，入参是另一份 **Knowledge** —— 一个文档对象，或定位到它的磁盘路径：

```python
from molab.knowledge import Finding, SourceRef

finding = Finding(experiment, "Tg Result", sources=[SourceRef(kind="run", ref="run-0001")])
finding.write("# Tg Result\n\nTg rose with cooling rate.\n")

note.ref(finding)  # 用对象……
note.ref(finding.path)  # ……或用路径 —— 两种写法写出同一条边
```

`.ref` **绝不**接受 project / experiment / run 的坐标：不是 `Folder`、不是 run id、
不是 params。那些都不是知识，`.ref` 一律以 `TypeError` 拒绝。要指向记录某个 run
的那份文档，就 `.ref` 那份文档：

```python
run_record = Note(experiment.resolve() / "knowledges" / "run-0001.md")
note.ref(run_record)
```

边可以从树上重算 —— 什么都不存两份，也没有单独的 Backlink 类型：

```python
for edge in note.links():
    print(edge.role, edge.target)  # 例如 references …/knowledges/tg-result.md
```

`append_link(doc, target, role=…)` 是 `.ref` 底下唯一的写边函数。它也接受活的实体：
project、experiment、run 或资产按其 `molab:` 引用链接，裸路径按原样链接。
`write_knowledge` 的 `cite=[(target, role)]` 与 `POST /api/knowledge/doc` 的 `cites`
（`{target, role}` 列表，target 是 workspace 相对的文档路径或 `molab:` 引用，role 省略时为
`cites`）都经由它。一个什么也指不到的引用会拒绝整个写入（HTTP 上为 422），什么都不落盘。

## 写进工作区

一个动词把知识写进 workspace 树，宿主是 `Folder`：

- `write_knowledge(host, *, name, of, sources, created_by, text, cite=(), title="")`
  —— 写一份 `of` 类的文档，按 `name` 幂等。

`Note.mount(host, name, *, body="")` 是这个动词用于 `Note` 的写法：重复调用绝不截断已有的正文。

`Finding.harvest`（`Observation`、`Report` 上是同一个方法）把一个终态 Run 的结果
收获成它 experiment 之下的知识：

```python
from molab.knowledge import Finding

finding = Finding.harvest(
    run,
    narrative="Tg rose with cooling rate.",
    created_by="lin",
)
```

只有**终态** Run（`succeeded` / `failed` / `cancelled` / `interrupted`）才能收获，
且 `narrative` 必须非空 —— 收获是解释，不是归档。原始记录已经在 Run 的 `index.md`
和它登记的 asset 里。`created_by` 是必填的关键字参数。

正文的散文就是这段解释。写出时会为每条出处追加一行链接，不复制状态、参数、错误或结果值。
收获引用最近一次 attempt 登记的每个 asset（`molab:asset/<id>`）。
`results` 里的值若能在这些文件里对上唯一一个点，出处的 span 就是这个点
（JSON 字段 `/loss`，或序列 `loss@10000`）。没有登记 asset、对不上、或对上不止一个点，
都会拒绝，并且什么都不写。下一次运行的 `inputs` 就是文档的 `inputs`。
`read_cited` 读取 span 上的值，`read` 返回正文。工作流不导入知识。

```python
follow = experiment.add_run(inputs=finding.inputs)
finding.read_cited("/loss")  # 0.08，span 上的值
```

`GeneratedParts(run).list()` 只列出某次 attempt 登记的图片 asset（媒体类型
`image/*`，或带 `part` 标签）。它不写第二份文档。叙事要用这张图时，在收获里引用
那个 asset。

```console
$ molab knowledge parts <run-id> --path .
```

## 分层

`molab.knowledge` 依赖 `molab.workspace` —— 一份文档需要一个宿主 folder 才知道自己
落在哪 —— 且这条依赖是单向的：`molab.workspace` 不认识 knowledge。

## 检索组 wiki

知识不必住在工作区里。一个实验室 wiki 就是一个文档目录：把它注册成命名 source，
按关键词检索：

```console
$ molab knowledge init /data/group/wiki --title "Lab notes"
$ molab knowledge sources add lab-wiki /data/group/wiki
$ molab knowledge search "cooling rate for Tg"
$ molab knowledge read lab-wiki:tg-index
```

检索是作用在 title / tags / path / body 上的 **BM25F**，多个 source 的结果用倒数
排名融合（reciprocal rank fusion）合并。中文会切成 unigram 与相邻的 bigram —— 没有
分词器、没有词典、没有 embedding。这是关键词排序，不是 RAG。

在 Python 里，已注册的 source 打开成一个树句柄，其 `walk()` 枚举它的文档，
`search(...)` 对它们排序：

```python
from molab.knowledge.sources import KnowledgeSourceStore

wiki = KnowledgeSourceStore().open("lab-wiki")
for doc in wiki.walk():
    print(type(doc).__name__, doc.path)
for hit in wiki.search("cooling").hits:
    print(hit.entry.title)
```

`qualify_run_id` 永久保留，用来把遗留的裸 run id 限定成引用。不是工作区的 source，其注册根本身就是容器。如果某个 wiki 的文档放在
`<wiki>/knowledges/` 下，要把该目录重新注册为 source 根：
`molab knowledge sources remove <name>`，然后
`molab knowledge sources add <name> <wiki>/knowledges`。

## 当前文档

知识文档是 `<host>/knowledges/<slug>.md`。旧的目录形态和 `references/` 布局不再导入。

## 版本

文档的版本就是它的 git 历史。每个改变了文件内容的提交是一个版本，从 `v1`（最早）编号到
`vN`（最新）；重命名和移动会被跟踪，移动过的文档保留原有版本。每个版本带有提交的
`Molab-Event`（`knowledge.created`、`knowledge.rewritten` 等；手工提交没有）和 agent。
工作文件与 `vN` 不同时，它是未提交的工作副本，而不是一个版本。

```console
$ molab knowledge versions projects/p/knowledges/report.md
$ molab knowledge versions projects/p/knowledges/report.md --diff 1   # v1 与工作副本的差异
$ molab knowledge read projects/p/knowledges/report.md --version 1
```

服务端提供同样的读取：`GET /api/history/document` 列出版本（带 `version=N` 时返回它与工作副本的
diff），`GET /api/knowledge/note?version=N` 以与实时读取相同的形状返回该版本。文档页标题处可以切换版本，
旧版本以只读方式打开。以 `molab:asset/<id>` 引用的图显示资产的当前字节，而不是该版本当时的字节。
版本需要带 git 的本地工作区；没有时文档照常可读，只是没有版本。

## 类字段

文档的字段在每次写入时都按它的类校验（`molab knowledge write --fields JSON`、
`POST /api/knowledge/doc` 的 `fields`，以及下面的命令）。字段可以整体替换，CLI 与 HTTP
都调用同一个 `replace_fields`：

- `molab knowledge fields DOC` 以 JSON 打印 `{relPath, cls, fields, digest}`；
  `GET /api/knowledge/doc/fields?path=…` 返回同样的内容。
- `molab knowledge fields DOC --set JSON [--if-match DIGEST]` 替换字段（`--set` 也接受
  JSON 文件路径；省略的键会被删除），与 `PATCH /api/knowledge/doc/fields?path=…` 携带
  `{fields, ifMatch, body?}` 相同。摘要过期会被拒绝（HTTP 为 409），未声明的键或被拒绝的值
  同样会被拒绝（422）；CLI 以类给出的错误信息退出 1，且什么都不写。每次替换是一条
  `knowledge.fields_replaced` 历史提交。

评审者把一份 Note 设为 active：
`molab knowledge fields knowledges/<slug>.md --set '{"status": "active"}'`。

## 下一步

- 知识所落的工作区，见 [工作区模型](../concept/workspace.md)。
- 记录与资产的具体 Python API，见 [工作区 API](workspace-api.md)。
- 可复用数据与溯源，见 [资产与可复现性](../concept/assets-and-reproducibility.md)。
