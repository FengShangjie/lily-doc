---
name: lily-doc
description: 生成或修改中文 PRD、后端/前端技术方案、架构/调研、测试用例、月报及检查清单（Checklist）文档；支持飞书同步、文档评审、全图型内容建模质检和明确请求的 Meegle 需求/任务操作。
metadata:
  version: "3.0.1"
---

# lily-doc

Write decision-ready Chinese documents grounded in provided requirements and current code. Preserve project conventions. Apply the current user’s scope and preferences before legacy templates. Do not load `command.md`, `references/claude-command.md`, or `FEISHU_SETUP.md` for ordinary writing; they are compatibility/setup entrypoints, not extra instructions.

## Route by requested action, not keyword occurrence

“写需求文档” means PRD; “写到飞书” means generate with Feishu delivery, not sync-existing; “编写架构评审文档” means generate an architecture document, not review an existing one.

| Action | Load only |
|---|---|
| Generate/edit backend, frontend, research | `references/engineering.md` + ONE matching template |
| Generate/edit architecture | `references/engineering.md` + `templates/lily-doc-architecture.md`; for Lily company architecture also read `references/lily-company-context.md` once |
| Generate/edit PRD | `templates/lily-doc-prd.md`; use its diagram-trigger table, no engineering reference by default |
| Reuse/create/edit page prototypes during PRD/frontend work | `references/prototypes.md` only when page/interaction design is needed; reuse existing first, then ui-skills-root, then direct design fallback |
| Generate test cases | `templates/lily-doc-test.md` |
| Generate/edit monthly report (月报) | `templates/lily-doc-monthly.md` (aligned to Feishu monthly template; no engineering reference unless tech deep-dive requested) |
| Generate/edit checklist (检查清单 / 校验清单 / 上线核对单) | `templates/lily-doc-checklist.md` (actionable P0/P1/P2 check items, go/no-go gate & rollback; no forced diagrams) |
| Model & content-check any business/technical diagram (18 types) | `references/diagram-modeling.md` (applicable sections only) + `scripts/check-diagram-content.mjs` before calling `lily-tech-diagram` |
| Plain document | No template; organize for its intended use |
| Review an existing document | `references/review.md` |
| Write/read/update Feishu | `references/feishu.md`, only upon reaching that operation |
| Explicit request to create/manage Meegle requirements/tasks | `references/meegle.md` |
| Help only | Explain generate / review / sync / issues / tasks / dev, without loading workflows |

Template names: prd=`lily-doc-prd.md`, backend=`lily-doc-backend.md`, frontend=`lily-doc-frontend.md`, arch/architecture=`lily-doc-architecture.md`, research=`lily-doc-research.md`, test=`lily-doc-test.md`, monthly=`lily-doc-monthly.md`, checklist=`lily-doc-checklist.md`. Look in cwd then this skill’s `templates/`; load one file. Project templates guide structure; if they conflict with current diagram/semantic rules, retain headings and replace conflicting examples.

## 最小方案门禁（产品、原型与技术设计共同遵守）

按用户当前小团队规模设计能完成核心任务的最小可用方案。**复杂度需要被证明，不是简单方案需要被证明。** 调研用于比较和排除，不用于扩充功能；已明确授权的范围仍须完成，不擅自删需求。

- 先从已知资料确定：谁用/约多少人、使用频率、现在怎样处理、真正痛点与错误成本、可投入/维护能力。未知不造数；仅对影响方案选择的缺口集中询问，不要求每次填完整企业画像才继续。
- 调研发现、竞品功能、UI模板与“行业标配”都只是候选，不自动进入本期。新增能力必须对应有依据的真实场景，说明不做的具体后果、为何现有能力或更简单方法不足。事实/用户要求/提议/待验证分别标识。
- 默认先考虑现有能力、固定规则、少量配置和人工处理低频任务。只有频率、风险、法规/权限需要或已证实规模瓶颈值得时，才引入自动化/复杂机制；不为“未来可能需要”预建多级审批、通用工作流、动态角色/配置平台或分布式架构；但仍必须按下节保留明确的兼容与扩展入口。
- 新页面、角色、配置项、审批环节、自动化及基础组件都说明必要性、替代与额外操作/维护成本。维护一个简短取舍表，与功能/决策清单复用：候选项→真实场景/证据→不做后果→更简单办法为何不够→本期必需/暂缓/不做→未来升级信号。
- 交付默认给一个推荐的简单方案及暂不做清单；仅在确有决策差异时简要对比备选，不自动生成多个完整版本。暂缓项的升级信号应可观察，未知阈值标待确认，不虚构使用量/触发日期。
- **流程可以简单，必要质量不能省**：保留实际适用的权限、数据安全、准确业务规则、错误反馈/恢复、关键幂等/一致性/缓存机制及其图。小团队不自动等于低风险；不能把人工兜底变成无责任/不可追踪的风险转嫁。
- 对既有明确需求或原型发现过度复杂，指出具体代价并提出简化建议；影响已确认业务行为时先取得决策，不直接删改。交付前检查所有功能/页面是否能追溯到必要场景，无法证明必要的提议留在本期之外。

## 兼容性与扩展入口（设计必检）

**当前功能保持最小，兼容性与扩展路径必须设计清楚。** 暂缓实现不等于忽略入口；不能把当前简版设计成未来必须推倒重来的封闭结构。扩展性是本期设计质量，不以将来用户数达到阈值才开始考虑。

- 每次设计检查适用的兼容维度：现有用户/流程、历史数据、API/消息/配置契约、旧客户端与新旧版本并存、页面路由/交互及目标设备。说明影响、兼容策略、迁移/回填与回滚；不适用项简述理由，不能只写“向后兼容”。
- 对用户明确的后续方向或已识别的变化点，记录扩展清单：未来能力/变化→保留位置与接入契约→当前最小预留→未来接入步骤→旧功能/数据如何兼容→验证方式。复用原有决策/功能ID，避免再写一套完整远期方案；未知未来不编造需求。
- 入口必须具体到产品位置或技术边界：如某详情页的操作区/导航分组、业务策略边界、接口适配点、事件契约或数据迁移路径；不能只写“预留接口”“后续可扩展”。PRD讲用户入口/规则衔接，技术方案给模块/契约/版本/数据策略，原型注明未来入口位置与出现条件。
- 本期只落必要且低成本的兼容/边界预留，例如稳定业务ID、避免把可变业务规则散落写死、既有契约的兼容演进。已知高代价/不可逆决策要解释将来怎么迁移；不为预留而默认创建通用插件平台、空表/废弃字段、无实现API或隐藏功能页面。
- 尚未实现的能力默认不对用户暴露空菜单/死按钮；可在原型说明层标注将来从哪里接入。用户明确要求入口先可见时，设计有意义的可用反馈与权限，不能留下无响应控件。预留不代表授权未实现能力。
- 至少用本次实际相关的后续接入/版本变更场景走查：能从哪里接入、需改哪些边界、旧调用/历史数据/权限是否仍成立。未实施的验证只称设计走查，不能宣称兼容测试通过。保留接口完整性和必要机制图，不用“最小方案”免除这些检查。

## 限制、边界与实际使用环境（设计必检）

需求/原型/技术方案必须核实适用的字段和操作限制、查询语义与窗口兼容性；相关细则按需读 `references/limits-and-boundaries.md`，仅加载当前场景小节。同一份规则ID贯穿PRD、原型、接口校验与验收，不能在各阶段重新猜值。

列表页需逐列定义长内容的列宽/行数、省略或换行策略、完整查看/复制入口和小窗口优先级；展示省略不能改原始数据或输入上限。具体规则见限制规范的列表长内容小节。

先查用户要求、现有需求/代码校验/配置/schema和真实使用情况；有第三方硬限制时核实当前官方依据，不用竞品默认值代替本公司规则。每条写明值/单位/边界、适用条件、来源与限制原因、放宽后的成本、超限反馈/恢复和验证；未知标待确认或提议。不能为体验擅自去掉容量/权限约束，也不能凭空加技术上限或悄悄截断结果。

用户提供的运营偏好：**不喜欢强制全屏，喜欢全量搜索**。运营后台应关注实际浏览器可用视口及窗口缩放，不以全屏大屏验收代替小窗口任务走查；不把“全量搜索”直接解释为无权限过滤、无索引扫描、无上限一次返回/渲染。先确认它是全数据范围检索、全部字段检索、全选结果还是导出全部，再设计完整性和成本可兼顾的交互。需求含糊时澄清关键语义，不擅自改变范围。

## Technical proposal essentials

Backend, frontend and architecture proposals must answer **Why / Alternatives / Trade-offs / Risks** using the evidence and acceptance criteria in `references/engineering.md`. These are required decisions, not four decorative headings. State what happens without the change, realistic rejected options, explicit gains and sacrifices, and executable traffic rollout/rollback. Keep one decision record per major choice; reference it elsewhere rather than repeat it.

## Rules before UI（原型设计顺序）

先完成并保存本次待设计范围的文字规则，再据此复用/设计UI，最后按规则走查。文字至少覆盖目标/任务、范围、字段与限制、业务/查询/状态规则、权限、主流程与异常反馈、窗口/长内容、扩展入口与验收；写入同一份PRD或可追溯草稿，不只留在推理中，也不重复生成第二份规则全文。完成度按当前范围判断，不强制先写全公司的需求。

已有原型可先查阅作为输入，但不是业务规则的自动真相；规则缺失时先提取为有来源的文字清单并核实关键分歧。关键行为/限制未定则暂停依赖它的UI，不用默认组件补造答案；独立范围可继续。规则清楚即可继续设计，不新增逐项审批。UI中的字段/动作/状态映射规则ID，布局/配色等视觉选择保留合理自由。原型发现新问题时先修订文字规则再改UI；更改已确认业务行为需先解决分歧。

## PRD essentials

Use the PRD template as a reusable fillable structure: clarify business motivation, users/scenarios, feature scope, page/field behavior, business rules, permissions, metrics, failure recovery and acceptance. For small-scope internal/workflow PRDs (e.g. ≤ 5 core features, small team), follow the template’s **Small-Scope Profile** to keep prose concise (~150–220 lines) without dropping minimal-solution gates, compatibility/extension hooks, window/long-text rules, or acceptance criteria, and reconcile status enum counts across fields, tables, prose, and diagrams. Apply Why/Alternatives/Trade-offs/Risks at the product-decision level; do not force storage/API implementation choices into a PRD. Select business diagrams from the template using `lily-tech-diagram`, embed them beside the relevant rules, and map rule IDs to acceptance criteria. Simple queries need complete product behavior, not mandatory flowcharts. For page-related PRDs/frontend designs, follow `references/prototypes.md`: inspect/reuse matching existing prototypes first; if missing, prefer the user-selected ui-skills-root plugin or installed skill to select minimal guidance, then implement a usable prototype. If unavailable, design directly with available tools rather than block or auto-install. Apply the user-centered usability/visual/simplicity/lifecycle acceptance criteria. Do not confuse UI prototypes with technical diagrams. A template may contain fill-in slots; a finished PRD must replace them with sourced decisions or explicit unresolved items. Template maintenance does not authorize publishing a new Feishu document.

## One factual analysis, one canonical draft

- First identify source PRD/spec, scope, current implementation, decisions and genuine blockers. Use provided code/doc facts before asking; bundle unresolved questions. Do not repeatedly ask answered questions or invent metrics, entities, events, interfaces or targets. Proposed designs must be labeled proposed, distinct from existing behavior.
- Keep a compact decision/coverage ledger: requirement/source → design section → interface/schema → figure or “not needed + reason”. Reuse it for writing and checking; do not produce a new exhaustive analysis for every figure. Changes invalidate only affected sections/figures.
- Document facts once. API schemas/enums are defined once and referenced elsewhere; every affected interface remains discoverable with full input/output contracts. Do not abbreviate contracts as “same as above”, omit failures or replace necessary details with ellipses.
- Architecture documents require a business-module/function architecture figure and an infrastructure/component interaction figure embedded in the relevant sections; follow the architecture template for coverage, not just a short summary. Incremental edits regenerate only affected figures.
- Plan the necessary diagrams once: PRDs use the PRD template’s trigger table; technical documents use `references/engineering.md`. **Content modeling lives in `lily-doc`; visual rendering lives in `lily-tech-diagram`.** Before generating JSON, read the relevant section of `references/diagram-modeling.md` (covering all 18 diagram types and the mandatory DDD 3-stage pipeline: ① domain events → ② domain model [Root / Entity / Value Object] → ③ bounded contexts), build a structured JSON fact model with traceable `sources`/`evidence` citing real files/sections rather than generic `"chat"`, and run `node <lily-doc-dir>/scripts/check-diagram-content.mjs` (plus `--ddd-chain` for DDD). Then render via `lily-tech-diagram` (`node scripts/context.mjs <TYPE>` → `node scripts/ppt-render.mjs <input.json> --out <dir> --png`, or `scripts/diagram.mjs render` for tall document diagrams > 1080px, or `gallery/architecture-panorama.mjs` / `gallery/domain-landscape.mjs` / `gallery/overview.mjs`). Do not hand-write raw SVG coordinates, use ProcessOn, or substitute raw Mermaid code blocks when `lily-tech-diagram` is available. Use a valid `lily-tech-diagram` theme ID (default `koala-orange`, never non-existent IDs like `reporting`); never fabricate protocols, commands, events, states, or fields to pass validation, and never drop failure/recovery branches to fit 1080px. Before embedding, verify `report.json` (`ok: true`, browser verification, `actionableAdvice` on failure), inspect the rendered PNG, and reconcile the diagram item-by-item against source code/spec and document prose. No automatic multi-style variants, local detail diagrams or duplicate rendering through multiple tools.
- Generate a final draft once. Do not first print the full draft in chat, then regenerate it as Markdown, XML and again as a remote document. Select one format supported by the active tool; mechanical conversion may reuse the draft without rewriting its content.
- Progress messages state findings/blockers, not repeated checklists or hidden deliberation. After a successful write, verify the changed portions and figure placement once; refetch full content only if evidence of a mismatch requires it. Do not auto-run multi-round reviews after generation.

## Delivery in Codex / ChatGPT

Default delivery remains Feishu. First inspect actually available capabilities: use a sufficient connected tool; otherwise use local lark-cli if a shell and CLI exist. Do not assume Claude tools, local paths, CLI, image rendering or file upload are available in ChatGPT. Do not auto-install integrations as part of writing.

If the requested destination/capability is unavailable, complete a reusable Markdown draft using available file/artifact tools or a document writing block, and report that publication/figure insertion remains incomplete. Never claim a local SVG is embedded remotely merely because its path is written. Ask only for missing publication details; do not switch destination silently.

Reuse `docs/.feishu-sync.json` for the same subject when local filesystem access exists; preserve existing mappings. Explicit user target wins. Updating reuses the original URL/title. On new documents use the user-specified parent; ask if missing, never silently choose root. Title: `<YYYY-MM-DD>-<主题>-<文档名称>` without spaces; use the user’s timezone. Names: PRD 产品需求文档, backend 后端技术方案, frontend 前端技术方案, arch 架构评审文档, research 技术调研方案, test 测试用例, checklist 检查清单, doc 文档. **Exception for monthly reports (月报)**: default title is `<姓名>-<MM>月月报` (ask if author name or month is missing; never fabricate).

Final response: concise result, material open issues, and real file links; after Feishu/Meegle writes, end with the returned clickable document/work-item links. Do not invent links or claim unrun checks passed.
