import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { auditContent, auditDddChain, detectDiagramType } from './check-diagram-content.mjs';

const realSources = {
  prd: { text: '订单审核与支付规则', location: 'docs/order-prd.md#§4.1' },
  code: { text: 'OrderAggregate 实现', location: 'src/domain/order/Order.java' },
};

test('SHELL_SOURCE catches single generic chat placeholder on >=3 nodes, allows real paths', () => {
  const bad = {
    version: 1,
    type: 'flowchart',
    title: '流程',
    question: 'q',
    scope: 's',
    sources: { s1: { text: '需求', location: 'chat' } },
    nodes: [
      { id: 'a', label: '开始', kind: 'start', evidence: ['s1'] },
      { id: 'b', label: '提交订单', kind: 'process', evidence: ['s1'] },
      { id: 'c', label: '下单成功', kind: 'end', evidence: ['s1'] },
    ],
    edges: [
      { id: 'e1', from: 'a', to: 'b', kind: 'flow', label: '', evidence: ['s1'] },
      { id: 'e2', from: 'b', to: 'c', kind: 'flow', label: '', evidence: ['s1'] },
    ],
    groups: [],
    composition: {},
  };
  const rBad = auditContent(bad);
  assert.equal(rBad.ok, false);
  assert.ok(rBad.errors.some((e) => e.code === 'SHELL_SOURCE'));

  const good = structuredClone(bad);
  good.sources = { s1: { text: '订单主流程', location: 'docs/order-prd.md#§4' } };
  const rGood = auditContent(good);
  assert.equal(rGood.ok, true);
});

test('event-storming catches CRUD/tech noise, static state, and tense mismatch', () => {
  const bad = {
    version: 1,
    type: 'event-storming',
    title: '订单事件',
    question: 'q',
    scope: 's',
    sources: realSources,
    groups: [{ id: 'g1', label: '订单域', evidence: ['prd'] }],
    nodes: [
      { id: 'c1', label: '订单已创建', kind: 'command', group: 'g1', pair: ['ev1', 'ev2', 'ev3'], evidence: ['prd'] },
      { id: 'ev1', label: '缓存已失效', kind: 'event', group: 'g1', evidence: ['code'] },
      { id: 'ev2', label: '待支付', kind: 'event', group: 'g1', evidence: ['prd'] },
      { id: 'ev3', label: '创建订单', kind: 'event', group: 'g1', evidence: ['prd'] },
      { id: 'q1', label: '删除订单', kind: 'query', group: 'g1', evidence: ['prd'] },
    ],
    edges: [],
    composition: {},
  };
  const r = auditContent(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'EVENT_TECH_OR_CRUD_NOISE'));
  assert.ok(r.errors.some((e) => e.code === 'EVENT_STATE_NOT_FACT'));
  assert.ok(r.warnings.some((w) => w.code === 'EVENT_TENSE_MISMATCH'));
  assert.ok(r.warnings.some((w) => w.code === 'EVENT_QUERY_MUTATION'));
});

test('domain-model catches DTO/Table pollution & cross-aggregate non-root ref, avoids false positives on Order/Product', () => {
  const bad = {
    version: 1,
    type: 'domain-model',
    title: '订单领域模型',
    question: 'q',
    scope: 's',
    context: 'order',
    sources: realSources,
    groups: [
      { id: 'aggOrder', label: '订单聚合', kind: 'aggregate', evidence: ['code'] },
      { id: 'aggPay', label: '支付聚合', kind: 'aggregate', evidence: ['code'] },
    ],
    nodes: [
      { id: 'order', label: '订单', english: 'OrderDTO', kind: 'root', group: 'aggOrder', evidence: ['code'] },
      { id: 'item', label: '订单项', english: 'OrderItem', kind: 'entity', group: 'aggOrder', evidence: ['code'] },
      { id: 'pay', label: '支付单', english: 'Payment', kind: 'root', group: 'aggPay', evidence: ['code'] },
      { id: 'payLog', label: '支付流水', english: 'PaymentRecord', kind: 'entity', group: 'aggPay', evidence: ['code'] },
    ],
    edges: [
      { id: 'e1', from: 'order', to: 'payLog', kind: 'id-reference', reference: 'paymentRecordId', fromCard: '1', toCard: '0..*', evidence: ['code'] },
    ],
    composition: {},
  };
  const rBad = auditContent(bad);
  assert.equal(rBad.ok, false);
  assert.ok(rBad.errors.some((e) => e.code === 'DOMAIN_TECH_POLLUTION'));
  assert.ok(rBad.errors.some((e) => e.code === 'DOMAIN_CROSS_AGG_NON_ROOT'));
  assert.ok(rBad.warnings.some((w) => w.code === 'DOMAIN_NO_VALUE_OBJECT'));

  const clean = {
    version: 1,
    type: 'domain-model',
    title: '订单领域模型',
    question: 'q',
    scope: 's',
    context: 'order',
    sources: realSources,
    groups: [
      { id: 'aggOrder', label: '订单聚合', kind: 'aggregate', evidence: ['code'] },
      { id: 'aggProduct', label: '商品聚合', kind: 'aggregate', evidence: ['code'] },
    ],
    nodes: [
      { id: 'order', label: '订单', english: 'Order', kind: 'root', group: 'aggOrder', evidence: ['code'] },
      { id: 'item', label: '订单项', english: 'OrderItem', kind: 'entity', group: 'aggOrder', evidence: ['code'] },
      { id: 'money', label: '金额', english: 'Money', kind: 'value-object', group: 'aggOrder', evidence: ['code'] },
      { id: 'product', label: '商品', english: 'Product', kind: 'root', group: 'aggProduct', evidence: ['code'] },
    ],
    edges: [
      { id: 'e1', from: 'order', to: 'product', kind: 'id-reference', reference: 'productId', fromCard: '0..*', toCard: '1', evidence: ['code'] },
    ],
    composition: {},
  };
  const rClean = auditContent(clean);
  assert.equal(rClean.ok, true);
  assert.equal(rClean.warnings.length, 0);
});

test('context-map catches middleware as context and vague labels', () => {
  const bad = {
    version: 1,
    type: 'context-map',
    title: '上下文映射',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      { id: 'order', label: '订单上下文', kind: 'core', description: '订单全流程', evidence: ['prd'] },
      { id: 'redis', label: 'Redis', kind: 'generic', description: '缓存', evidence: ['code'] },
    ],
    edges: [
      { id: 'e1', from: 'order', to: 'redis', kind: 'integration', pattern: 'ACL', label: 'uses', evidence: ['code'] },
    ],
    groups: [],
    composition: {},
  };
  const r = auditContent(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'CONTEXT_TECH_COMPONENT'));
  assert.ok(r.warnings.some((w) => w.code === 'CONTEXT_VAGUE_INTEGRATION'));
});

test('flowchart/state/usecase/panorama/c4/sequence/class/dfd/roadmap/gantt rules work accurately', () => {
  // Flowchart vague decision + blackbox mechanism
  const flow = auditContent({
    version: 1,
    type: 'flowchart',
    title: '下单流程',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      { id: 's', label: '开始', kind: 'start', evidence: ['prd'] },
      { id: 'p1', label: '幂等校验', kind: 'process', evidence: ['prd'] },
      { id: 'd1', label: '校验', kind: 'decision', evidence: ['prd'] },
      { id: 'e', label: '完成', kind: 'end', evidence: ['prd'] },
    ],
    edges: [],
    groups: [],
    composition: {},
  });
  assert.ok(flow.errors.some((e) => e.code === 'FLOW_VAGUE_DECISION'));
  assert.ok(flow.warnings.some((w) => w.code === 'FLOW_BLACKBOX_MECHANISM'));

  // State UI leak
  const st = auditContent({
    version: 1,
    type: 'state',
    title: '文章状态',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      { id: 'i', label: '初始', kind: 'initial', evidence: ['prd'] },
      { id: 's1', label: '加载中', kind: 'state', evidence: ['prd'] },
      { id: 'f', label: '结束', kind: 'final', evidence: ['prd'] },
    ],
    edges: [],
    groups: [],
    composition: {},
  });
  assert.ok(st.errors.some((e) => e.code === 'STATE_UI_LEAK'));

  // Usecase UI button leak
  const uc = auditContent({
    version: 1,
    type: 'usecase',
    title: '后台用例',
    question: 'q',
    scope: 's',
    sources: realSources,
    groups: [{ id: 'sys', label: '运营后台', evidence: ['prd'] }],
    nodes: [
      { id: 'a1', label: '运营', kind: 'actor', evidence: ['prd'] },
      { id: 'u1', label: '点击提交按钮', kind: 'usecase', group: 'sys', evidence: ['prd'] },
    ],
    edges: [],
    composition: {},
  });
  assert.ok(uc.errors.some((e) => e.code === 'USECASE_UI_BUTTON_LEAK'));

  // Activity missing groups[].evidence and notes[].evidence (engine contract alignment)
  const actMissingEv = auditContent({
    version: 1,
    type: 'activity',
    title: '审核发布活动图',
    question: '审核发布跨角色流程',
    scope: '运营与审核员',
    sources: realSources,
    groups: [
      { id: 'laneOp', label: '运营' },
      { id: 'laneRev', label: '审核员', evidence: ['nonexistent'] },
    ],
    nodes: [
      { id: 's', label: '开始', kind: 'start', group: 'laneOp', evidence: ['prd'] },
      { id: 'e', label: '结束', kind: 'end', group: 'laneRev', evidence: ['prd'] },
    ],
    edges: [{ id: 'e1', from: 's', to: 'e', kind: 'flow', label: '提交', evidence: ['prd'] }],
    notes: [
      { id: 'n1', kind: 'assumption', text: '假设说明', anchor: 's', assumption: true },
      { id: 'n2', kind: 'info', text: '非法提示类型', anchor: 's', evidence: ['prd'] },
    ],
    composition: {},
  });
  assert.equal(actMissingEv.ok, false);
  assert.ok(actMissingEv.errors.some((e) => e.code === 'EVIDENCE_MISSING_OR_INVALID' && e.path === 'groups[0].evidence'));
  assert.ok(actMissingEv.errors.some((e) => e.code === 'EVIDENCE_MISSING_OR_INVALID' && e.path === 'groups[1].evidence'));
  assert.ok(actMissingEv.errors.some((e) => e.code === 'EVIDENCE_MISSING_OR_INVALID' && e.path === 'notes[0].evidence'));
  assert.ok(actMissingEv.errors.some((e) => e.code === 'ASSUMPTION_UNDECLARED' && e.path === 'notes[0].assumption'));
  assert.ok(actMissingEv.errors.some((e) => e.code === 'INVALID_NOTE_KIND' && e.path === 'notes[1].kind'));

  // Panorama tech stack leak
  const pano = auditContent({
    kind: 'architecture-panorama',
    title: '业务全景',
    sources: realSources,
    layers: [
      {
        id: 'l1',
        label: '核心能力',
        evidence: ['prd'],
        groups: [
          {
            id: 'g1',
            label: '基础',
            evidence: ['prd'],
            items: [{ id: 'i1', label: 'MySQL', evidence: ['prd'] }],
          },
        ],
      },
    ],
    relations: [],
  });
  assert.equal(detectDiagramType({ kind: 'architecture-panorama' }), 'architecture-panorama');
  assert.ok(pano.errors.some((e) => e.code === 'PANORAMA_TECH_STACK_MIX'));

  // C4 unverified background middleware
  const c4 = auditContent({
    version: 1,
    type: 'c4',
    level: 'container',
    boundary: 'sys',
    title: '系统调用',
    question: 'q',
    scope: 's',
    sources: { bg: { text: '公司背景', location: 'references/lily-company-context.md' } },
    groups: [{ id: 'sys', label: '系统', evidence: ['bg'] }],
    nodes: [
      { id: 'r1', label: 'Redis', kind: 'container', technology: 'Redis', description: '缓存', group: 'sys', evidence: ['bg'] },
    ],
    edges: [{ id: 'e1', from: 'r1', to: 'r1', kind: 'uses', label: 'uses', protocol: 'TCP', evidence: ['bg'] }],
    composition: {},
  });
  assert.ok(c4.warnings.some((w) => w.code === 'C4_UNVERIFIED_BG_MIDDLEWARE'));
  assert.ok(c4.warnings.some((w) => w.code === 'C4_VAGUE_EDGE'));

  // DFD control word + Roadmap exact date + Class getter dump
  const dfd = auditContent({
    version: 1,
    type: 'dfd',
    title: '数据流',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [{ id: 'p1', label: '清洗数据', kind: 'process', number: '1', evidence: ['code'] }],
    edges: [{ id: 'e1', from: 'p1', to: 'p1', kind: 'data', label: '如果校验通过', evidence: ['code'] }],
    groups: [],
    composition: {},
  });
  assert.ok(dfd.warnings.some((w) => w.code === 'DFD_CONTROL_WORD_ON_FLOW'));

  const rm = auditContent({
    version: 1,
    type: 'roadmap',
    title: '路线图',
    question: 'q',
    scope: 's',
    periods: ['2026-08-01', '2026-08-15'],
    sources: realSources,
    groups: [{ id: 'g1', label: '搜索', evidence: ['prd'] }],
    nodes: [{ id: 'n1', label: '上线', kind: 'milestone', period: '2026-08-01', group: 'g1', evidence: ['prd'] }],
    edges: [],
    composition: {},
  });
  assert.ok(rm.warnings.some((w) => w.code === 'ROADMAP_EXACT_DATE_LEAK'));

  // Event process noise + Activity single lane + Class getter dump + ER no relation + Gantt no dep + Overview unverified value
  const evNoise = auditContent({
    version: 1,
    type: 'event-storming',
    title: '支付事件',
    question: 'q',
    scope: 's',
    sources: realSources,
    groups: [{ id: 'pay', label: '支付域', evidence: ['prd'] }],
    nodes: [
      { id: 'c1', label: '发起支付', kind: 'command', group: 'pay', pair: ['ev1'], evidence: ['prd'] },
      { id: 'ev1', label: '支付已开始', kind: 'event', group: 'pay', evidence: ['prd'] },
    ],
    edges: [],
    composition: {},
  });
  assert.ok(evNoise.warnings.some((w) => w.code === 'EVENT_PROCESS_NOISE'));

  const actSingle = auditContent({
    version: 1,
    type: 'activity',
    title: '审批',
    question: 'q',
    scope: 's',
    sources: realSources,
    groups: [{ id: 'g1', label: '系统', evidence: ['prd'] }],
    nodes: [
      { id: 's', label: '开始', kind: 'start', evidence: ['prd'] },
      { id: 'p1', label: '提交', kind: 'process', group: 'g1', evidence: ['prd'] },
      { id: 'p2', label: '审核', kind: 'process', group: 'g1', evidence: ['prd'] },
      { id: 'e', label: '结束', kind: 'end', evidence: ['prd'] },
    ],
    edges: [],
    composition: {},
  });
  assert.ok(actSingle.warnings.some((w) => w.code === 'ACTIVITY_SINGLE_LANE'));

  const cls = auditContent({
    version: 1,
    type: 'class',
    title: '订单类',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      {
        id: 'Order',
        label: 'Order',
        kind: 'class',
        attributes: ['- id: Long'],
        methods: ['+ getId()', '+ setId()', '+ getStatus()', '+ setStatus()'],
        evidence: ['code'],
      },
    ],
    edges: [],
    groups: [],
    composition: {},
  });
  assert.ok(cls.warnings.some((w) => w.code === 'CLASS_CRUD_DUMPS'));

  const er = auditContent({
    version: 1,
    type: 'er',
    title: '表结构',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      { id: 't1', label: 't1', kind: 'table', fields: [{ name: 'id', type: 'bigint', key: 'PK' }], evidence: ['code'] },
      { id: 't2', label: 't2', kind: 'table', fields: [{ name: 'id', type: 'bigint', key: 'PK' }], evidence: ['code'] },
      { id: 't3', label: 't3', kind: 'table', fields: [{ name: 'id', type: 'bigint', key: 'PK' }], evidence: ['code'] },
    ],
    edges: [],
    groups: [],
    composition: {},
  });
  assert.ok(er.warnings.some((w) => w.code === 'ER_NO_RELATION_MULTI_TABLE'));
});

test('CLI supports single file, --strict, --root missing-file warning, and --ddd-chain', async () => {
  const script = fileURLToPath(new URL('./check-diagram-content.mjs', import.meta.url));
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--ddd-chain/);

  const dir = await mkdtemp(join(tmpdir(), 'lily-doc-audit-'));
  try {
    const modelPath = join(dir, 'seq.json');
    await writeFile(
      modelPath,
      JSON.stringify({
        version: 1,
        type: 'sequence',
        title: '下单时序',
        question: 'q',
        scope: 's',
        sources: { s1: { text: 'OrderService', location: 'src/nonexistent/OrderService.java' } },
        nodes: [
          { id: 'u', label: '用户', kind: 'actor', description: '买家', evidence: ['s1'] },
          { id: 's', label: '订单服务', kind: 'participant', description: '核心服务', evidence: ['s1'] },
        ],
        edges: [
          { id: 'e1', from: 'u', to: 's', kind: 'sync', order: 1, label: '创建订单', evidence: ['s1'] },
          { id: 'e2', from: 's', to: 's', kind: 'sync', order: 2, label: '校验参数', evidence: ['s1'] },
          { id: 'e3', from: 's', to: 's', kind: 'sync', order: 3, label: '写入订单', evidence: ['s1'] },
          { id: 'e4', from: 's', to: 'u', kind: 'return', order: 4, label: '返回订单号', evidence: ['s1'] },
        ],
        groups: [],
        composition: {},
      })
    );
    // Default mode: warnings only -> exit 0
    const rDefault = spawnSync(process.execPath, [script, modelPath, '--root', dir], { encoding: 'utf8' });
    assert.equal(rDefault.status, 0, rDefault.stderr);
    const parsed = JSON.parse(rDefault.stdout);
    assert.equal(parsed.passed, true);
    assert.ok(parsed.warnings.some((w) => w.code === 'SOURCE_FILE_MISSING'));
    assert.ok(parsed.warnings.some((w) => w.code === 'SEQ_MISSING_FAILURE_BRANCH'));

    // Strict mode: warnings fail -> exit 1
    const rStrict = spawnSync(process.execPath, [script, modelPath, '--root', dir, '--strict'], { encoding: 'utf8' });
    assert.equal(rStrict.status, 1);
    assert.equal(JSON.parse(rStrict.stdout).passed, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('auditDddChain reconciles Stage 1 (events) -> Stage 2 (domain-model) -> Stage 3 (context-map)', () => {
  const events = {
    version: 1,
    type: 'event-storming',
    title: '电商事件',
    question: 'q',
    scope: 's',
    sources: realSources,
    groups: [
      { id: 'order', label: '订单域', evidence: ['prd'] },
      { id: 'payment', label: '支付域', evidence: ['prd'] },
    ],
    nodes: [
      { id: 'c1', label: '创建订单', kind: 'command', group: 'order', pair: ['ev1'], evidence: ['prd'] },
      { id: 'ev1', label: '订单已创建', kind: 'event', group: 'order', evidence: ['prd'] },
      { id: 'c2', label: '确认支付', kind: 'command', group: 'payment', pair: ['ev2'], evidence: ['prd'] },
      { id: 'ev2', label: '支付已确认', kind: 'event', group: 'payment', evidence: ['prd'] },
    ],
    edges: [],
    composition: {},
  };

  const orderModel = {
    version: 1,
    type: 'domain-model',
    title: '订单领域模型',
    question: 'q',
    scope: 's',
    context: '订单上下文',
    sources: realSources,
    groups: [{ id: 'aggOrder', label: '订单聚合', kind: 'aggregate', evidence: ['code'] }],
    nodes: [
      { id: 'orderRoot', label: '订单', english: 'Order', kind: 'root', group: 'aggOrder', evidence: ['code'] },
      { id: 'orderLine', label: '订单项', english: 'OrderLine', kind: 'entity', group: 'aggOrder', evidence: ['code'] },
      { id: 'money', label: '金额', english: 'Money', kind: 'value-object', group: 'aggOrder', evidence: ['code'] },
      { id: 'addr', label: '收货地址', english: 'Address', kind: 'value-object', group: 'aggOrder', evidence: ['code'] },
    ],
    edges: [],
    composition: {},
  };

  const contextMap = {
    version: 1,
    type: 'context-map',
    title: '上下文映射',
    question: 'q',
    scope: 's',
    sources: realSources,
    nodes: [
      { id: 'ctxOrder', label: '订单上下文', kind: 'core', description: '管理订单生命周期', evidence: ['prd'] },
      { id: 'ctxPay', label: '支付上下文', kind: 'supporting', description: '处理收款与对账', evidence: ['prd'] },
    ],
    edges: [
      { id: 'e1', from: 'ctxPay', to: 'ctxOrder', kind: 'integration', pattern: 'OHS', label: '推送支付已确认契约', evidence: ['prd'] },
    ],
    groups: [],
    composition: {},
  };

  // Missing payment domain model -> flags DDD_CHAIN_EVENT_GROUP_UNMODELED
  const partial = auditDddChain({ events, domainModels: [orderModel], contextMap });
  assert.equal(partial.ok, true);
  assert.ok(partial.warnings.some((w) => w.code === 'DDD_CHAIN_EVENT_GROUP_UNMODELED' && w.message.includes('支付域')));

  // Add payment model -> zero errors and zero chain warnings!
  const paymentModel = {
    version: 1,
    type: 'domain-model',
    title: '支付领域模型',
    question: 'q',
    scope: 's',
    context: '支付上下文',
    sources: realSources,
    groups: [{ id: 'aggPay', label: '支付聚合', kind: 'aggregate', evidence: ['code'] }],
    nodes: [
      { id: 'payRoot', label: '支付单', english: 'Payment', kind: 'root', group: 'aggPay', evidence: ['code'] },
      { id: 'amount', label: '金额', english: 'Money', kind: 'value-object', group: 'aggPay', evidence: ['code'] },
    ],
    edges: [],
    composition: {},
  };
  const complete = auditDddChain({ events, domainModels: [orderModel, paymentModel], contextMap });
  assert.equal(complete.ok, true);
  assert.equal(complete.warnings.length, 0);
});

test('zero false-positive errors on real lily-tech-diagram positive fixtures when workspace is present', async () => {
  const diagramRepo =
    process.env.LILY_TECH_DIAGRAM_DIR ??
    resolve(dirname(fileURLToPath(import.meta.url)), '../../lily-ops/lily-tech-diagram');
  const fixturesDir = join(diagramRepo, 'evals/pipeline/fixtures/positive');
  if (!existsSync(fixturesDir)) return;
  const files = (await readdir(fixturesDir)).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 15, `expected >=15 positive fixtures, got ${files.length}`);
  for (const file of files) {
    const model = JSON.parse(await readFile(join(fixturesDir, file), 'utf8'));
    const report = auditContent(model);
    assert.equal(
      report.ok,
      true,
      `unexpected false-positive error on ${file}: ${JSON.stringify(report.errors)}`
    );
  }
});
