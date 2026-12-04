# Engineering document workflow

Load this only for technical documents. Select scope from the linked PRD/spec and current implementation; if a PRD is unavailable, an explicit user specification may serve as the source. Use CodeGraph for repository structure when configured. Distinguish existing / changed / proposed designs. Resolve critical unknowns before committing the affected design; unrelated sections may proceed.

## Complexity must fit current scale

Apply the main skill’s minimum-solution gate. Implement the confirmed scope with the simplest adequate design; reuse existing services/authorization/storage before adding new components. Research findings and company background are options, not mandatory adoption. Compare fixed rules/manual low-frequency handling/modest configuration where feasible before proposing generalized platforms, workflow engines, extra services or new middleware. Justify additions with a real need, operational burden and observable upgrade trigger; do not silently remove already-confirmed requirements. Preserve required contracts, security, recovery and the user’s critical mechanism diagrams—simplicity reduces unnecessary scope, not correctness.

## Compatibility and concrete extension seams — required design check

Implement the main skill’s compatibility/extension gate even for a small initial solution. Record relevant existing behavior, historical data, API/event/config versions, old clients, rolling coexistence and rollback compatibility. For each identified future change, name the module/strategy/adapter/contract/navigation seam, minimal provision now, later integration steps, migration and how existing callers/data/authorization remain valid. Do not claim unknown future needs are solved by a universal abstraction.

Use concrete version/default/unknown-enum/nullable-field behavior where contracts evolve; schema expansion, backfill and destructive changes need a safe transition plan when applicable. Avoid hardcoding volatile business dimensions in scattered UI/logic or coupling module ownership solely to the first use case. Reuse existing abstractions before introducing a new one; no default empty endpoints/tables, generic engine or plugin framework. Explain high-cost or irreversible choices and their migration path.

Walk through an actual relevant extension/version change against the proposed boundary. Distinguish design walkthrough from executed compatibility tests. Compatibility provisions and actual low-cost extension seams are legitimate current work, not speculative product features to reject under the minimum-solution gate. Keep one compact extension/compatibility table, referenced across sections.

## 四大金刚：后端、前端、架构方案的必备决策

不以篇幅、图数量或“已考虑风险”等套话代替以下内容。小改动可以用一张简短决策表完整回答；大方案按关键决策展开，但同一事实只定义一次、其余章节引用。

| 原则 | 必须说清楚 | 交付检查 |
|---|---|---|
| **Why 为什么做** | 当前业务场景与痛点、证据及影响对象；不解决会带来的业务/体验/运维后果；为什么现在做、目标和非目标 | 能从痛点追溯到所选设计与验收；没有依据的损失/目标数字标为待确认或估算，不能虚构 |
| **Alternatives 替代方案** | 对关键选择比较真实可行的备选，含维持现状/最小改动（可行时）；适配业务约束、收益/成本、复杂度、上线与迁移代价；逐项说明为什么未选 | 不是只列技术名或“方案A复杂/方案B更好”；给来源、已知事实/验证结果或待验证项。未实际调研不能写“经调研已证明”；没有可行替代时解释约束，不凑固定数量 |
| **Trade-offs 权衡取舍** | 选中方案换来了什么、明确牺牲了什么；谁承担代价、在何种负载/故障/时间窗口下成立；如何约束/监控代价、什么条件触发重新评估 | 不能只写优点。诸如“一致性换可用性”必须落到具体数据、允许延迟/不一致窗口、用户影响及补偿，不把CAP口号当工程设计或自动套用 |
| **Risks 风险防范** | 风险/触发场景/影响/检测/预防/兜底；上线顺序、切流入口与方式、灰度对象/比例或阶段/观察窗口、放量与停止判据；失败后回滚触发/执行步骤/验证与数据处置 | 不能仅写“灰度发布，异常回滚”。阈值无依据时明确提议/待确认；说明责任角色但不编造负责人。代码/配置/数据/缓存/索引/消息的回退兼容与不可逆边界分别按涉及时覆盖 |

推荐关键决策表：决策ID｜问题与约束(Why)｜备选/证据/未选理由(Alternatives)｜选择/收益/牺牲/适用边界(Trade-offs)｜上线/监控/回退与剩余风险(Risks)。复杂切流/补偿路径可画入对应机制图，不另按每个原则机械增图。

落地到不同方案：
- 架构：边界/服务拆分、数据与基础组件、演进路线的真实备选；迁移/切流、双版本并存和回退数据处理。
- 后端：协议/存储/同步/缓存/事务方案；幂等与一致性代价、schema与消息兼容、灰度及回滚/补偿。
- 前端：交互/渲染/状态/组件选型；包体/首屏/维护成本与兼容性代价、特性开关/分流、资源缓存和前后端版本兼容、回滚与验证。

最终自检和显式评审均检查这四项；缺重大业务依据或无法说明关键风险的恢复路径，应明确未决/阻塞，不能用分数或漂亮图掩盖。只对缺失内容补齐，不因此重写已确认全文或启动多轮评审。

## Coverage and diagram plan

Create one compact coverage ledger, then a minimal sufficient set of figures. “Minimal” means no repeated figures, not omitted engineering mechanisms. There is no fixed figure cap. Complete technical facts before drawing that figure; there is no requirement to finish every figure before writing any section. Each figure belongs next to the section it explains.

| Subject / trigger | Required representation |
|---|---|
| Full architecture document | Analyze business modules/functions first; embed one complete business architecture figure (use `architecture-panorama` for layered capability/module overview with `relations: []`, or `c4` when verified module/system interaction links are required) AND one infrastructure/component interaction figure (`c4` container/deployment or `network-topology`; verify technology/protocol instead of fabricating placeholders) in their respective sections. Follow the architecture template. Do not substitute a technology list or a sequence diagram. Use company context only as optional sourced background, not mandatory adoption or evidence of every call. Incremental edits update affected figures only. |
| Backend or architecture design involving commands/business workflows | **One overall sequence diagram** (`sequence`), covering commands and their interactions across actor, application/service, domain/aggregate, database and actually involved external systems. Show command labels on messages, real sync/async behavior, transaction/commit boundary (via `opt`/labeled fragment or `notes`, since `sequence` fragments only allow `alt`/`loop`/`opt`/`par`), significant alt/opt/par branches and return/failure. Never invent a bus, handler or inter-command call merely to draw an interaction. No per-command sequence variants. |
| Only simple list/detail/read interface changes, no critical mechanism | Complete API design in tables/JSON; **no mandatory diagram, including no forced overall sequence diagram**. If part of a larger workflow, its real interaction may appear in the overall sequence without a separate query figure. |
| New/changed business behavior or event design | Semantic event inventory + one grouped domain-event figure (`event-storming`), using the event rules below. If there are no sourced business events, record that conclusion and omit the event figure; never invent events just to fill a template. |
| Domain model affected or full modeling requested | One complete model figure for the agreed design scope (`domain-model` with `composition.domainLabels: "names-only"` for a single bounded context with non-nested aggregates; `gallery/domain-landscape.mjs` for multi-context landscapes, or `context-map` + per-scope model if landscape constraints conflict). No extra local detail diagrams. Model fields live in contracts/DDL, not model cards. |
| Context boundaries/integration ownership changed | Context map (`context-map`) showing confirmed boundaries and relationships, not a diagram automatically created for every change. |
| Business state transitions changed | State diagram(s) (`state`) showing relevant initial/terminal states, guards and command/event triggers; group related lifecycles in one figure when readable. |
| Table structures/relations changed | Accurate DDL/migration and model mapping. ER figure (`er`) when relationships or a material schema change need explanation; a simple isolated column addition need not generate another diagram. |
| **Idempotency** involved (write/retry/callback/consume) | **Mechanism diagram required** (`flowchart` / `activity` / `sequence`): key and scope, atomic claim/uniqueness, concurrent duplicate, processing/completed/failed outcome, response reuse, persistence/commit boundary, failure retry and retention/expiry behavior as applicable. A box named “幂等校验” is insufficient. |
| **Data consistency** across DB/cache/index/message/external writes | **Mechanism diagram required** (`sequence` / `flowchart` / `activity`): source of truth, transaction/commit boundary, sync or async propagation, ordering/versioning, partial failure, retry/compensation/reconciliation and recovery. Use the actual chosen mechanism, not a fixed outbox/CDC recipe. |
| **Cache** present or changed | **Mechanism diagram required** (`flowchart` / `sequence`): read hit/miss, load/backfill, write and invalidation order, TTL/version/refresh if applicable, concurrent stale refill, cache unavailability and fallback; state which are not applicable and why. No automatic two-level cache or “never expire” recipe. |
| Critical compensation/reconciliation/async delivery | Diagram (`flowchart` / `sequence` / `activity`) of trigger, processing, duplicates/failure, retry/dead-letter or recovery; combine with the relevant consistency figure if all paths remain clear. |

One figure may satisfy several rows only if the mechanisms and failure paths are explicitly visible and the coverage ledger maps each requirement to it. If merging crowds the figure, use separate mechanism figures; these explain distinct questions, not local domain-model details. Do not impose Command/Strategy patterns based on command count or branch count; choose patterns only for demonstrated design needs. Simple filtering/sorting belongs in API contracts, not forced flowcharts.

### Executing diagram modeling (`lily-doc`) and rendering (`lily-tech-diagram`) accurately

Content modeling & quality gates are owned by `lily-doc` (`references/diagram-modeling.md` + `scripts/check-diagram-content.mjs`); visual layout & SVG/PNG rendering are owned by `lily-tech-diagram`:

1. **Ground facts & enforce modeling order**: read the relevant section of `references/diagram-modeling.md` (covering all 18 types). For DDD, strictly follow **Step 1 领域事件拆分 (`event-storming`) → Step 2 由领域事件推导领域模型 (`domain-model` / `domain-landscape`：聚合根 Root / 实体 Entity / 值对象 VO 与业务不变量) → Step 3 由领域事件与领域模型收敛限界上下文 (`context-map`)** before ER/DDL mapping. Extract `sources` from actual code files/symbols, configs, or confirmed PRD/spec sections (never attach one generic `"chat"` source to every node), and never copy unverified components from `lily-company-context.md` as existing calls.
2. **Run `lily-doc` content audit before rendering**: after authoring the JSON fact model, run `node <lily-doc-dir>/scripts/check-diagram-content.mjs <input.json>` (and `--ddd-chain --events ... --models ... [--context-map ...]` when producing the DDD trio). Resolve all `error` findings and review `warning` advisories before rendering.
3. **Never fabricate facts to satisfy schema validation**: do not invent unknown protocols, technologies, cardinalities, commands, events, fake terminal states, or English class names. Clarify unknowns first, downgrade to the fitting abstraction level (e.g. `c4` `context` when container protocols are unverified), or document standalone events/edge cases in the event/spec table and diagram `notes`.
4. **Render via `lily-tech-diagram`**: run `node scripts/context.mjs <TYPE> [--style <STYLE>]` once per type (default `koala-orange`; never pass invalid style IDs like `reporting`), validate with `node scripts/diagram.mjs validate <input.json>`, and render via `node scripts/ppt-render.mjs <input.json> --out <dir> --png` (or `gallery/architecture-panorama.mjs` / `gallery/domain-landscape.mjs` / `gallery/overview.mjs`). When a complex document figure (such as an overall sequence or multi-branch mechanism diagram) legitimately exceeds the 1920×1080 PPT height cap, do **not** drop failure/recovery paths to squeeze into 1080px—render with `node scripts/diagram.mjs render <input.json> --out <path> --png` (or split into cohesive mechanism figures) and set `composition.showMascot: false` if a dense canvas rejects mascot placement.
5. **Dual check before embedding (Visual + Three-Way Content Reconciliation)**: confirm `report.json` (`ok: true`, browser DOM verification passed; read `actionableAdvice` on failure) and visually inspect the rendered PNG, then reconcile **source code/spec ↔ document prose/tables (APIs, states, events, components, DDL) ↔ diagram JSON/PNG** item by item. Never deliver `candidate.svg` or hand-written SVG coordinates as a verified artifact.

## Event semantics before event layout

Use `lily-tech-diagram`’s `references/ddd-diagrams.md` and `node scripts/context.mjs event-storming` together with these semantic rules: domain event = a past business fact with a source, owner and meaningful business outcome; command = an intention that may be rejected; query = a read that need not produce an event; state value ≠ event; retry/cache invalidation/index refresh is usually technical handling. Model proposed business facts explicitly as proposed rather than as facts already observed. A domain fact does not imply an MQ topic.

Maintain one event inventory: ID | business name | source evidence/proposed status | owner/context | trigger(type/name) | precondition/result | downstream reaction(if confirmed). Command→event may be zero/one/many. A timer, external fact or policy can trigger behavior; do not fabricate a user command to force a pair. Do not claim contexts were established solely by clustering event nouns: validate business vocabulary, rule/transaction ownership and existing code boundaries.

The final “领域事件图/事件风暴图” uses `lily-tech-diagram` `type: "event-storming"` (with `composition.eventColorMode: "domain-role"` or theme default): one canvas, groups by domain, command/event/query cards with no edges, arrows, or time axis. Note: current `event-storming` schema requires every `command` to pair with ≥1 `event` and every `event` to be paired by a `command`; if standalone timer/external-triggered events or zero-event commands exist, record them in the event inventory table and diagram `notes` rather than fabricating fake commands/events. It summarizes modeling; it is not proof that an Event Storming workshop took place. The **overall sequence diagram** separately explains command interactions and ordering. Technical handling is explained in mechanism/sequence diagrams, not mixed into the business-event sticky notes.

## Limits and real usage environments

For relevant fields/search/batch/export/window requirements, read only the applicable sections of `limits-and-boundaries.md`. Reuse sourced rule IDs and exact units/bounds/conditional required/default/null semantics; reconcile client/server/schema constraints rather than assume they agree. Explain why a limit exists, its business or capacity basis, the cost of relaxing it, and user-visible over-limit handling. Never remove controls or invent limits without evidence/proposal status. Server-side validation remains authoritative.

“全量搜索” needs confirmed scope vs match semantics vs all-selection/export. All permitted records being searchable does not imply an unbounded response/DOM/full scan, nor permission bypass. Choose justified indexing/pagination/cursor or batch options, expose accurate/estimated/truncated result semantics and cancellation/timeouts as relevant. Do not silently cap results and claim completeness. Keep simple query designs diagram-free unless a critical mechanism requires a diagram. Frontend compatibility includes actual non-fullscreen viewports, tables/forms/modals and zoom; desktop fullscreen screenshots alone do not verify it.

## Contracts, data and risk coverage

- Enumerate **all affected interfaces**, including simple list queries. For each: method/path or actual protocol, auth/data scope, complete input/output schema, required/type/nullability/bounds/defaults/enums, relevant request/response JSON and errors. Shared named DTOs can be defined once with explicit references; all nested fields must be resolvable. Existing unchanged envelopes may link to verified contracts.
- List/detail queries: filter operators and combinations, whitelisted sorting and direction, default sort plus stable tie-breaker, pagination type/default/max, total count semantics, null/empty/invalid inputs and permission enforcement. No forced query flowchart.
- Data changes: complete executable CREATE/ALTER for the change, indexes with access-pattern rationale, migration/backfill and rollback. New MySQL tables default to `id/is_deleted/create_time/update_time/created_by/updated_by`, with field/table COMMENT, unless project rules prescribe otherwise. Preserve existing schemas; do not retrofit six fields as an unrelated migration. SQL types follow the actual storage and project.
- Consider only triggered risks: mutable rules (authority/version/rollout), replicated stores (latency/order/rebuild/delete), free input (normalize/ambiguity/fallback), multi-upstream merge (cadence/precedence/missing values), audit/side effects (failure isolation), hot data (contention/refresh/degrade). Record consistency/effectiveness/failure/recovery once per mechanism. Ask only unresolved business/operational decisions, not every checklist question by default.
- State agreed performance/capacity targets and assumptions, exact known component versions, auth/security, observability, necessary tests, deployment/rollback and an estimated schedule. Do not invent benchmark results, versions, signed-off targets or owners.

Before delivery: Why/Alternatives/Trade-offs/Risks are evidence-based and actionable; ledger coverage complete; APIs/fields/events/states/DDL/figures agree; critical mechanism figures cover failures; figures are rendered and legible or verification limits are explicit; no unnecessary query figures or duplicate model fragments. No automatic scoring rounds.
