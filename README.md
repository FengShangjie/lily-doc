# lily-doc

面向产品与研发团队的 AI 文档生成与评审 Skill：支持生成和修订 **PRD、后端技术方案、前端技术方案、架构评审文档、技术调研方案、测试用例、月报、检查清单（Checklist）** 与通用文档，支持飞书直写同步、全 18 种图型内容提取建模与静态内容质检（配合 `lily-tech-diagram` 渲染引擎）及显式请求的 Meegle 需求/任务管理。

## 核心能力

- **8 套标准化模板**：
  - `templates/lily-doc-prd.md` — 产品需求文档（PRD）
  - `templates/lily-doc-backend.md` — 后端技术方案（四大金刚 + 完整接口契约 + DDL + 关键机制图）
  - `templates/lily-doc-frontend.md` — 前端技术方案（先文字规则再 UI 原型 + 小窗口与长字段兼容）
  - `templates/lily-doc-architecture.md` — 架构设计与评审文档（业务架构 + 基础组件调用 + DDD 建模）
  - `templates/lily-doc-research.md` — 技术调研方案
  - `templates/lily-doc-test.md` — 测试用例
  - `templates/lily-doc-monthly.md` — 月报（对齐飞书原生 Callout 模板）
  - `templates/lily-doc-checklist.md` — 检查清单（P0/P1/P2 分级、放行门槛与止损回滚）
- **内容建模与画图职责解耦**：
  - `lily-doc` 统一管理全部 18 种图的内容提取方法（含 **DDD 严格三步递进**：① 领域事件拆分 → ② 由领域事件推导聚合根/实体/值对象 → ③ 由事件 + 模型收敛限界上下文），详见 `references/diagram-modeling.md`；
  - 内置零依赖内容质检脚本 `scripts/check-diagram-content.mjs`（支持单图全 18 图型检查与 `--ddd-chain` 三步跨图覆盖对账）；
  - 视觉布局与 SVG/PNG 渲染交由 `lily-tech-diagram` 执行。

## 安装方式

### 通过 `lily-cli` 一键安装（推荐）

```bash
lily-cli skills install lily-doc
```

如需搭配画图引擎使用：

```bash
lily-cli skills install lily-tech-diagram
```

飞书 CLI 与首次登录说明见 [FEISHU_SETUP.md](FEISHU_SETUP.md)。

## 本地校验与测试

```bash
# 运行内容质检单元测试
node --test scripts/check-diagram-content.test.mjs

# 校验单图 JSON 内容质量
node scripts/check-diagram-content.mjs <diagram.json> [--root <project-dir>] [--strict]

# 校验 DDD 三步联动覆盖一致性
node scripts/check-diagram-content.mjs --ddd-chain \
  --events <events.json> \
  --models <model1.json>[,<model2.json>] \
  [--context-map <context-map.json>]

# 本地试打包（遵循 .skillignore）
python3 scripts/pack_skills_registry.py --source . --output ./dist-skills --skill-name lily-doc --source-repo FengShangjie/lily-doc
```
