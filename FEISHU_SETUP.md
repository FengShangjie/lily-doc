# Feishu setup — lily-doc

lily-doc writes documents **straight into Feishu docs / wiki** and drives **Feishu Project (Meegle)** requirements & tasks. This guide covers the one-time auth; day-to-day, the skill runs the commands for you.

> **Auto-install:** running `lily-skill add lilybearing/lily-skill --skill lily-doc` auto-installs the required tooling:
> **lark-cli** (Feishu CLI) + its skills, **Playwright Chromium** (prototype & diagram rendering), **lily-tech-diagram** (`lily-bearing/lily-tech-diagram` deterministic SVG/PNG engine), and **Meegle CLI** (`@lark-project/meegle`) + its skill.
> Add `--no-setup` to skip. The steps below are only for when auto-install failed or for reference. Tooling needs **Node ≥ 22** for `lily-tech-diagram` (**Node ≥ 18** for `lark-cli`/Playwright; use nvm).

---

## A. Feishu docs / wiki — `lark-cli` (primary)

Official, agent-native; turns content into a native Feishu doc, supports overwrite update and image insert.

### 1. Install (auto-installed; manual fallback)

```bash
npx @larksuite/cli@latest install
npx skills add larksuite/cli -y -g
```

### 2. Configure app + log in (one-time, interactive)

```bash
lark-cli config init             # configure self-built app credentials (opens an auth URL)
lark-cli auth login --recommend  # OAuth login + common scopes
lark-cli auth status             # verify
```

> Credentials are stored in the OS keychain by lark-cli — no manual App Secret handling.

### 3. Docs (folder)

```bash
# create
lark-cli docs +create --content @./.lily-doc.xml --format json          # native XML (default generation)
lark-cli docs +create --doc-format markdown --content @docs/x.md --format json  # from a Markdown file
# overwrite same doc (link unchanged)
lark-cli docs +update --doc <document_id> --command overwrite --content @... --format json
# insert a local image
lark-cli docs +media-insert --doc <document_id> --file docs/proto/home.png
```

Success = `--format json` envelope `ok == true` (not `code == 0`).

### 4. Wiki (enterprise knowledge base)

```bash
lark-cli wiki +space-list --as user --format json                       # pick a space
lark-cli wiki +node-list --space-id <ID> --as user --format json        # then pick a directory (parent node)
lark-cli wiki +node-create --as user --space-id <ID> [--parent-node-token <NODE>] --title "<t>" --format json
lark-cli docs +update --as user --doc <obj_token> --command overwrite --content @... --format json
```

Node link = `https://<host>/wiki/<node_token>`; re-sync overwrites `obj_token`, link unchanged. lily-doc reuses the remembered space/directory silently and only re-asks when you say "switch".

Diagrams: generate deterministic SVG + browser-verified PNG via `lily-tech-diagram` (`node scripts/ppt-render.mjs <input.json> --out <dir> --png`, or `node scripts/diagram.mjs render` for tall document diagrams) and embed the PNG into Feishu via `lark-cli docs +media-insert`. Keep the JSON model and SVG as local source of truth.

---

## B. Feishu Project — Meegle CLI

```bash
npx -y @lark-project/meegle@latest install        # installs CLI + skill + login (headless: --host <host> --device-code)
meegle auth status                                # verify
meegle project search --params '{"keyword":"<project>"}'   # a project is mandatory for every work item
```

lily-doc uses this for: requirements from a PRD (`/lily-doc issues`), dev tasks from a tech doc (`/lily-doc tasks`), and pulling/completing tasks during development (`/lily-doc dev`, WIP ≤ 5).

---

## C. SDK fallback (headless / CI, no lark-cli)

Uses `@larksuiteoapi/node-sdk` with a self-built app's App ID/Secret. Folder target only (wiki needs lark-cli).

1. Create a self-built app at <https://open.feishu.cn/app>; enable `docx:document` + `drive:drive` (wiki also `wiki:wiki`); publish; share the target folder with the app as editable.
2. Env:
   ```bash
   export FEISHU_APP_ID="cli_xxx"
   export FEISHU_APP_SECRET="xxx"
   export FEISHU_FOLDER_TOKEN="fldcnXXX"   # empty → My Space root
   # export FEISHU_DOMAIN="lark"           # international Lark only
   ```
3. Run: `node <lily-skill-repo>/bin/feishu-sync.js docs/<file>.md` (create first time, overwrite after; supports tables/code/images).

All paths share `docs/.feishu-sync.json`; pick one to avoid mapping drift.
