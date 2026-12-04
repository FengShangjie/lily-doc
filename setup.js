#!/usr/bin/env node

/**
 * lily-doc dependency auto-installer (best-effort, idempotent).
 * Called by `lily-skill add ... --skill lily-doc` after copying files; also runnable manually:
 *   node skills/lily-doc/setup.js
 * Skip with `--no-setup` or env LILY_DOC_SKIP_SETUP=1.
 *
 * Installs:
 *   1. Playwright Chromium         — PRD prototype screenshots (proto-shot)
 *   2. Feishu CLI lark-cli         — write docs into Feishu docs / wiki
 *   3. lark-cli bundled skills
 *   4. lily-tech-diagram           — deterministic SVG/PNG technical diagrams (code engine)
 *   5. Meegle CLI (@lark-project/meegle) + skill — Feishu Project requirements/tasks
 *
 * @larksuiteoapi/node-sdk (SDK fallback) and playwright are package deps and come with
 * `npm i -g`; here we only add browser binaries and the external CLIs / skills.
 * Any step may fail without aborting — it just prints a manual command.
 */

const { execSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.env.LILY_DOC_SKIP_SETUP === '1' || process.argv.includes('--no-setup')) {
  console.log('(skipped lily-doc dependency install: --no-setup / LILY_DOC_SKIP_SETUP=1)');
  process.exit(0);
}

function has(cmd) {
  try {
    execSync(process.platform === 'win32' ? `where ${cmd}` : `command -v ${cmd}`, { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

function run(label, cmd) {
  console.log(`  … ${label}`);
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (r.status === 0) { console.log(`  ✓ ${label}`); return true; }
  console.log(`  ⚠ ${label} did not complete; run manually later:\n      ${cmd}`);
  return false;
}

console.log('\n🔧 Installing lily-doc dependencies (skip with --no-setup / LILY_DOC_SKIP_SETUP=1)');

const nodeMajor = parseInt(process.versions.node.split('.')[0], 10);
if (nodeMajor < 22) {
  console.log(`  ⚠ Current Node ${process.versions.node}; lily-tech-diagram needs Node ≥ 22 (Playwright / lark-cli need Node ≥ 18).`);
  console.log('     Switch with nvm and re-run: node skills/lily-doc/setup.js');
}

// 1. Playwright Chromium
try {
  require.resolve('playwright');
  run('Playwright Chromium browser', 'npx --yes playwright install chromium');
} catch {
  console.log('  ⚠ playwright package not found; for prototypes run: npm i playwright && npx playwright install chromium');
}

// 2. Feishu CLI lark-cli
if (has('lark-cli')) console.log('  ✓ lark-cli already installed');
else run('Feishu lark-cli', 'npx --yes @larksuite/cli@latest install');

// 3. lark-cli bundled skills
run('lark-cli skills', 'npx --yes skills add larksuite/cli -y -g');

// 4. lily-tech-diagram skill (deterministic SVG/PNG diagram engine)
const diagramSkillDirs = ['.claude/skills', '.agents/skills', '.cursor/skills']
  .map((d) => path.join(os.homedir(), d, 'lily-tech-diagram'));
const diagramInstalledDir = diagramSkillDirs.find((d) => fs.existsSync(d));
if (diagramInstalledDir) {
  console.log(`  ✓ lily-tech-diagram already installed (${diagramInstalledDir})`);
  if (!fs.existsSync(path.join(diagramInstalledDir, 'node_modules')) && fs.existsSync(path.join(diagramInstalledDir, 'package.json'))) {
    run('lily-tech-diagram npm dependencies', `npm --prefix "${diagramInstalledDir}" ci`);
  }
} else {
  run('lily-tech-diagram skill', 'npx --yes skills add https://github.com/lily-bearing/lily-tech-diagram.git -g -y');
}

// 5. Meegle CLI (Feishu Project) + skill
if (has('meegle')) console.log('  ✓ meegle CLI already installed');
else run('Meegle CLI (@lark-project/meegle) + skill', 'npx --yes @lark-project/meegle@latest install');

console.log('\n✅ lily-doc dependency install finished (see ⚠ above for anything to finish manually).');
console.log('   First-run auth:');
console.log('   - Feishu docs: `lark-cli config init` + `lark-cli auth login --recommend` (browser)');
console.log('   - Feishu Project: `meegle auth status` (login prompted on first install)');
console.log('   - lily-tech-diagram: ensure Node ≥ 22 and run `npm ci` inside the lily-tech-diagram skill directory\n');
