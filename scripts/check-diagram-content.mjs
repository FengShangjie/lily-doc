#!/usr/bin/env node
/**
 * lily-doc deterministic diagram content quality auditor (zero external deps).
 *
 * Manages business/engineering content quality on the lily-doc side before passing
 * JSON models to lily-tech-diagram for visual rendering.
 *
 * Covers all 18 diagram types + 3-stage DDD chain reconciliation:
 *   Stage 1: event-storming  -> Stage 2: domain-model / domain-landscape -> Stage 3: context-map
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CORE_TYPES = [
  'event-storming',
  'domain-model',
  'context-map',
  'c4',
  'sequence',
  'class',
  'activity',
  'state',
  'usecase',
  'gantt',
  'roadmap',
  'er',
  'flowchart',
  'dfd',
  'network-topology',
];

export const ALL_TYPES = [
  ...CORE_TYPES,
  'architecture-panorama',
  'domain-landscape',
  'overview',
];

const OVERVIEW_ROLES = new Set([
  'elements',
  'supply',
  'technology',
  'hub',
  'scenarios',
  'value',
  'governance',
]);

const SHELL_LOCATION_RE = /^(?:chat|conversation|user|prompt|input|spec|doc|docs|requirement|requirements|对话|聊天|用户输入|用户需求|需求|需求描述|口述|说明|讨论|草稿)$/i;

const EVENT_TECH_CRUD_RE = /(?:缓存已?失效|索引已?(?:刷新|同步|更新|重建)|消息已?(?:重试|重发|投递|消费)|表已?(?:更新|插入|删除|写入|修改)|数据已?(?:保存|入库|落库|写入|同步)|记录已?(?:插入|更新|保存|写入)|日志已?(?:写入|记录)|接口已?调用|CacheInvalidat|IndexSync|IndexRefresh|MessageRetr|RecordInserted|TableUpdated|RowSaved|DbUpdated)/i;

const EVENT_STATE_RE = /(?:^待(?!遇)[\u4e00-\u9fa5]{1,8}$|处理中$|进行中$|审核中$|等待中$|草稿$|^(?:PENDING|PROCESSING|DRAFT|WAITING|IN_PROGRESS)$)/i;
const EVENT_PROCESS_NOISE_RE = /(?:已开始$|已启动$|已结束$|处理已开始$|流程已开始$|流程已结束$|Started$|Ended$)/i;

const EVENT_IMPERATIVE_PREFIX_RE = /^(?:创建|新增|添加|修改|更新|编辑|删除|查询|获取|查看|提交|发起|执行|处理|校验|检查|审核|扣减|发送|推送)/;
const EVENT_PAST_MARKERS_RE = /(?:已|完成|成功|失败|拒绝|确认|通过|驳回|取消|关闭|超时|触发|达成|生效|作废|终止|退回|到期|异常|Created|Updated|Deleted|Submitted|Approved|Rejected|Paid|Confirmed|Cancelled|Closed|Completed|Failed|Expired|Triggered)$/i;

const QUERY_MUTATION_PREFIX_RE = /^(?:创建|新增|修改|更新|删除|提交|审批|扣减|支付|取消|作废|发布|下架)/;

// Case-sensitive for uppercase tech abbreviations (DTO/VO/DO/PO) to avoid false positives on Order/Product/Approval.
const DOMAIN_TECH_EN_RE = /(?:(?:^|[\s_-])(?:DTO|VO|DO|PO|DAO|Req|Resp)$|[a-z0-9](?:DTO|VO|DO|PO|DAO|Req|Resp)$|(?:Request|Response|Mapper|Repository|Controller|ServiceImpl|Table|Page|Form)$|^tb_|_tb$)/;
const DOMAIN_TECH_ZH_RE = /(?:请求参数|响应对象|入参|出参|数据表$|物理表$|页面$|表单$|控制器|接口契约)/;

const CONTEXT_TECH_RE = /(?:^(?:MySQL|PostgreSQL|Postgres|Oracle|MongoDB|Redis|Memcached|Kafka|RabbitMQ|RocketMQ|NATS|Elasticsearch|OpenSearch|BigQuery|ClickHouse|TiDB|Nginx|Docker|Kubernetes|K8s)$|(?:数据库|缓存|消息队列|前端页面|管理后台表)$|_db$|DB$)/i;

const PANORAMA_TECH_RE = /^(?:MySQL|PostgreSQL|Redis|Kafka|RabbitMQ|NATS|Elasticsearch|MongoDB|Nginx|Docker|Kubernetes|K8s|Spring Boot|React|Vue|JVM|Linux)$/i;

const FLOW_VAGUE_DECISION_RE = /^(?:校验|检查|判断|处理|条件|决策|分支|验证|核对|check|validate|verify|decision)$/i;
const FLOW_BLACKBOX_MECH_RE = /^(?:幂等校验|幂等处理|缓存处理|缓存更新|一致性处理|数据一致性|异步同步|重试补偿|异常兜底)$/;
const FLOW_EXCEPTION_SEMANTIC_RE = /(?:失败|异常|拒绝|驳回|取消|超时|重试|降级|回滚|补偿|死信|人工|无效|非法|不足|冲突|重复|拦截|error|fail|reject|timeout|retry|fallback|cancel|abort)/i;

const STATE_UI_LEAK_RE = /(?:Loading|加载中|骨架屏|弹窗|抽屉|按钮禁用|高亮|展开态|折叠态|悬停|hover|tooltip|modal|drawer|spinner)/i;

const C4_BG_MIDDLEWARE_RE = /(?:Cloudflare|ALB|MySQL|Redis|NATS|nuts|Elasticsearch|\bES\b|BigQuery|Bucketeer|lily-growth-svc)/i;
const C4_VAGUE_EDGE_RE = /^(?:uses|use|call|calls|调用|使用|访问|依赖|连接)$/i;
const CONTEXT_VAGUE_EDGE_RE = /^(?:uses|use|call|calls|调用|依赖|关联|集成|交互|同步)$/i;

const DFD_CONTROL_PREFIX_RE = /^(?:如果|若|当.+时|判断|校验是否|是否|if\s|when\s)/i;
const USECASE_UI_LEAK_RE = /(?:^点击.+按钮|打开弹窗|关闭弹窗|刷新页面|勾选复选框|输入文本框|点击提交|切换Tab|click\s+button|open\s+modal)/i;
const EXACT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

export function detectDiagramType(model) {
  if (!record(model)) return 'unknown';
  if (model.type === 'architecture-panorama' || ['architecture-panorama', 'capability-map'].includes(model.kind)) {
    return 'architecture-panorama';
  }
  if (model.type === 'domain-landscape') return 'domain-landscape';
  if (
    model.type === 'enterprise-overview' ||
    model.type === 'overview' ||
    model.kind === 'enterprise-overview' ||
    (Array.isArray(model.regions) && model.regions.some((r) => OVERVIEW_ROLES.has(r?.role)))
  ) {
    return 'overview';
  }
  if (typeof model.type === 'string' && CORE_TYPES.includes(model.type)) return model.type;
  return 'unknown';
}

function looksLikeLocalFilePath(location) {
  if (!location || /^https?:\/\//i.test(location) || /^mailto:/i.test(location)) return false;
  const cleaned = location.replace(/#L?\d+(?:-L?\d+)?$/i, '').replace(/:\d+(?::\d+)?$/, '');
  return cleaned.includes('/') && /\.[a-z0-9]{1,8}$/i.test(cleaned);
}

function collectPanoramaItems(model) {
  const items = [];
  const visitGroups = (groups, prefix) => {
    if (!Array.isArray(groups)) return;
    for (const [gi, g] of groups.entries()) {
      if (!record(g)) continue;
      if (Array.isArray(g.items)) {
        for (const [ii, item] of g.items.entries()) {
          if (record(item)) items.push({ item, path: `${prefix}[${gi}].items[${ii}]` });
        }
      }
    }
  };
  if (Array.isArray(model.layers)) {
    for (const [li, layer] of model.layers.entries()) {
      if (record(layer)) visitGroups(layer.groups, `layers[${li}].groups`);
    }
  }
  if (record(model.sidebar)) {
    visitGroups(model.sidebar.groups, 'sidebar.groups');
  }
  return items;
}

function countElements(model, type) {
  if (type === 'architecture-panorama') return collectPanoramaItems(model).length;
  if (type === 'domain-landscape') {
    return (model.contexts ?? []).reduce((sum, c) => sum + (c?.model?.nodes?.length ?? 0), 0);
  }
  if (type === 'overview') {
    return (model.regions ?? []).reduce((sum, r) => sum + (r?.items?.length ?? 0), 0);
  }
  return Array.isArray(model.nodes) ? model.nodes.length : 0;
}

function normalizeName(value) {
  return str(value)
    .toLowerCase()
    .replace(/(?:限界上下文|上下文|核心域|支撑域|通用域|业务域|子域|领域|模块|context|domain|module|bounded)/gi, '')
    .replace(/[\s_.:·/-]+/g, '');
}

function namesMatch(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  return na === nb || (na.length >= 2 && nb.length >= 2 && (na.includes(nb) || nb.includes(na)));
}

export function auditContent(model, { rootDir } = {}) {
  const errors = [];
  const warnings = [];
  const addError = (code, path, message, suggestion) =>
    errors.push({ code, severity: 'error', path, message, suggestion });
  const addWarning = (code, path, message, suggestion) =>
    warnings.push({ code, severity: 'warning', path, message, suggestion });

  if (!record(model)) {
    addError('INVALID_MODEL', '$', '输入模型必须是 JSON 对象', '提供合法的图 JSON 事实模型');
    return { ok: false, type: 'unknown', summary: { errors: 1, warnings: 0, nodes: 0, edges: 0, groups: 0 }, errors, warnings };
  }

  const type = detectDiagramType(model);
  if (type === 'unknown') {
    addError('UNKNOWN_DIAGRAM_TYPE', '$.type', `未识别的图型：${String(model.type ?? model.kind ?? '')}`, `请使用 lily-tech-diagram 支持的 18 种图型之一`);
    return { ok: false, type, summary: { errors: errors.length, warnings: 0, nodes: 0, edges: 0, groups: 0 }, errors, warnings };
  }

  const elementCount = countElements(model, type);
  const sources = record(model.sources) ? model.sources : {};
  const sourceEntries = Object.entries(sources);

  // 1. Common source / evidence quality checks
  if (sourceEntries.length === 1 && elementCount >= 3) {
    const [sid, src] = sourceEntries[0];
    const loc = str(src?.location);
    if (SHELL_LOCATION_RE.test(loc)) {
      addError(
        'SHELL_SOURCE',
        `sources.${sid}.location`,
        `全图 ${elementCount} 个元素共用单一空壳来源 location="${loc}"，缺少真实代码/文档锚点`,
        '将 sources 细化为具体文件路径/行号、配置或 PRD/设计章节（如 docs/order-prd.md#§4.1 或 src/OrderService.java）'
      );
    }
  }

  if (rootDir) {
    for (const [sid, src] of sourceEntries) {
      const loc = str(src?.location);
      if (looksLikeLocalFilePath(loc)) {
        const cleanPath = loc.replace(/#L?\d+(?:-L?\d+)?$/i, '').replace(/:\d+(?::\d+)?$/, '');
        const full = isAbsolute(cleanPath) ? cleanPath : resolve(rootDir, cleanPath);
        if (!existsSync(full)) {
          addWarning(
            'SOURCE_FILE_MISSING',
            `sources.${sid}.location`,
            `来源文件在目标工作区不存在：${cleanPath}`,
            '核实文件路径是否拼写错误或引用了未核查的假路径'
          );
        }
      }
    }
  }

  const nodes = Array.isArray(model.nodes) ? model.nodes : [];
  const edges = Array.isArray(model.edges) ? model.edges : [];
  const groups = Array.isArray(model.groups) ? model.groups : [];
  const notes = Array.isArray(model.notes) ? model.notes : [];
  const fragments = Array.isArray(model.fragments) ? model.fragments : [];
  const nodeById = new Map(nodes.map((n) => [n?.id, n]));

  // 1b. Engine-aligned evidence & assumption checks for the 15 standard diagram types
  // (keeps check-diagram-content.mjs in sync with lily-tech-diagram/scripts/model.mjs)
  const isGalleryType = type === 'architecture-panorama' || type === 'domain-landscape' || type === 'overview';
  if (!isGalleryType) {
    const checkEvidenceAndAssumption = (list, listName) => {
      for (const [i, item] of list.entries()) {
        if (!record(item)) continue;
        const p = `${listName}[${i}]`;
        const ev = item.evidence;
        if (
          !Array.isArray(ev) ||
          ev.length === 0 ||
          ev.some((id) => typeof id !== 'string' || !Object.hasOwn(sources, id))
        ) {
          addError(
            'EVIDENCE_MISSING_OR_INVALID',
            `${p}.evidence`,
            `${p}（${str(item.id || item.label || i)}）缺少有效 evidence 数组或引用了未在 sources 中登记的来源 ID`,
            `为 ${p} 补充非空 evidence: ["<sourceId>"]，且所有 ID 必须在顶层 sources 中已定义（lily-tech-diagram 渲染引擎对 nodes/edges/groups/notes/fragments 均强校验 evidence）`
          );
        }
        if (item.assumption === true && model.allowAssumptions !== true) {
          addError(
            'ASSUMPTION_UNDECLARED',
            `${p}.assumption`,
            `${p} 标注了 assumption=true，但顶层未显式声明 allowAssumptions: true`,
            '在顶层 JSON 增加 "allowAssumptions": true，或改用已核实事实'
          );
        }
      }
    };
    checkEvidenceAndAssumption(nodes, 'nodes');
    checkEvidenceAndAssumption(edges, 'edges');
    checkEvidenceAndAssumption(groups, 'groups');
    checkEvidenceAndAssumption(notes, 'notes');
    checkEvidenceAndAssumption(fragments, 'fragments');

    const VALID_NOTE_KINDS = new Set([
      'note',
      'attention',
      'focus',
      'risk',
      'constraint',
      'assumption',
      'unknown',
      'conclusion',
      'action',
    ]);
    for (const [i, n] of notes.entries()) {
      if (!record(n)) continue;
      const p = `notes[${i}]`;
      if (!VALID_NOTE_KINDS.has(n.kind)) {
        addError(
          'INVALID_NOTE_KIND',
          `${p}.kind`,
          `notes[${i}] 使用了 lily-tech-diagram 不支持的提示类型 "${String(n.kind ?? '')}"`,
          'notes[].kind 仅允许：note | attention | focus | risk | constraint | assumption | unknown | conclusion | action（禁用 info / rule 等自造值）'
        );
      } else if (n.kind === 'risk' && (!str(n.trigger) || !str(n.impact))) {
        addError(
          'RISK_NOTE_INCOMPLETE',
          p,
          `notes[${i}] 为 risk 类型但缺少 trigger 或 impact 说明`,
          'risk 提示必须同时提供非空 trigger（触发条件）与 impact（影响）'
        );
      }
    }
  }

  // 2. Type-specific content quality rules across all 18 types
  if (type === 'event-storming') {
    for (const [i, n] of nodes.entries()) {
      const label = str(n?.label);
      const p = `nodes[${i}]`;
      if (n?.kind === 'event') {
        if (EVENT_TECH_CRUD_RE.test(label)) {
          addError(
            'EVENT_TECH_OR_CRUD_NOISE',
            `${p}.label`,
            `领域事件「${label}」属于 CRUD 落库或技术副作用（如清缓存/刷索引/重试），不是业务领域事件`,
            '移除技术噪音（移入一致性/缓存机制图），改写为业务方可理解的过去式业务事实'
          );
        } else if (EVENT_STATE_RE.test(label)) {
          addError(
            'EVENT_STATE_NOT_FACT',
            `${p}.label`,
            `「${label}」是静态业务状态而非已发生的领域事件`,
            '状态归入 state 状态图；事件应改写为导致该状态的过去式业务事实（如「订单已创建」）'
          );
        } else if (EVENT_PROCESS_NOISE_RE.test(label)) {
          addWarning(
            'EVENT_PROCESS_NOISE',
            `${p}.label`,
            `「${label}」疑似“已开始/已结束”过程噪音，缺少明确业务结果`,
            '领域事件应表达有业务意义的成果事实（如「支付已成功」「审核已通过」），剔除过程噪音'
          );
        } else if (EVENT_IMPERATIVE_PREFIX_RE.test(label) && !EVENT_PAST_MARKERS_RE.test(label)) {
          addWarning(
            'EVENT_TENSE_MISMATCH',
            `${p}.label`,
            `领域事件「${label}」看起来像动宾命令，缺少过去式/完成态表述`,
            '事件请使用“名词+已+动词”完成式（如「订单已创建」「审核已驳回」）'
          );
        }
      } else if (n?.kind === 'command') {
        if (/已[\u4e00-\u9fa5]{1,6}$/.test(label)) {
          addWarning(
            'EVENT_TENSE_MISMATCH',
            `${p}.label`,
            `命令「${label}」使用了过去式表述，疑似与领域事件混淆`,
            '命令请使用现在时动宾结构（如「创建订单」「驳回审核」）'
          );
        }
      } else if (n?.kind === 'query') {
        if (QUERY_MUTATION_PREFIX_RE.test(label)) {
          addWarning(
            'EVENT_QUERY_MUTATION',
            `${p}.label`,
            `查询节点「${label}」包含写操作动词`,
            '若会改变业务状态请改为 command 并配对相应事件；只读请使用查询/查看/检索等动宾命名'
          );
        }
      }
    }
  }

  if (type === 'domain-model') {
    const aggCounts = new Map();
    let voCount = 0;
    for (const [i, n] of nodes.entries()) {
      const p = `nodes[${i}]`;
      const label = str(n?.label);
      const eng = str(n?.english);
      if (n?.group) aggCounts.set(n.group, (aggCounts.get(n.group) ?? 0) + 1);
      if (n?.kind === 'value-object') voCount++;
      if ((eng && DOMAIN_TECH_EN_RE.test(eng)) || DOMAIN_TECH_ZH_RE.test(label)) {
        addError(
          'DOMAIN_TECH_POLLUTION',
          p,
          `领域对象「${eng ? `${eng} / ` : ''}${label}」包含 DTO/表结构/页面/技术组件后缀，不是纯粹领域概念`,
          '改为业务统一语言概念；接口 DTO 放契约表，物理表放 ER/DDL'
        );
      }
    }
    for (const [gid, count] of aggCounts.entries()) {
      if (count > 7) {
        addWarning(
          'DOMAIN_GOD_AGGREGATE',
          `groups.${gid}`,
          `聚合「${gid}」包含 ${count} 个对象（> 7），疑似“上帝聚合”`,
          '按强一致业务不变量复核边界，将无须同事务强一致或高并发冲突的对象拆为独立聚合并用 ID 引用'
        );
      }
    }
    if (nodes.length >= 4 && voCount === 0) {
      addWarning(
        'DOMAIN_NO_VALUE_OBJECT',
        'nodes',
        `领域模型包含 ${nodes.length} 个对象但有 0 个值对象（value-object）`,
        '检查是否遗漏金额、尺寸、地址、区间、编码等无独立 ID 且不可变的业务值对象'
      );
    }
    for (const [i, e] of edges.entries()) {
      const fromNode = nodeById.get(e?.from);
      const toNode = nodeById.get(e?.to);
      if (
        e?.kind === 'id-reference' &&
        fromNode &&
        toNode &&
        fromNode.group !== toNode.group &&
        toNode.kind !== 'root'
      ) {
        addError(
          'DOMAIN_CROSS_AGG_NON_ROOT',
          `edges[${i}]`,
          `跨聚合 ID 引用「${e.id}」指向非聚合根对象「${toNode.id}（${toNode.kind}）」`,
          'DDD 要求跨聚合只能引用对方聚合根（root），以保护聚合封装与不变量边界'
        );
      }
    }
  }

  if (type === 'domain-landscape') {
    let totalNodes = 0;
    let totalVos = 0;
    for (const [ci, ctx] of (model.contexts ?? []).entries()) {
      const m = ctx?.model;
      if (!record(m)) continue;
      const cNodes = Array.isArray(m.nodes) ? m.nodes : [];
      totalNodes += cNodes.length;
      const aggCounts = new Map();
      for (const [ni, n] of cNodes.entries()) {
        const label = str(n?.label);
        const eng = str(n?.english);
        if (n?.group) aggCounts.set(n.group, (aggCounts.get(n.group) ?? 0) + 1);
        if (n?.kind === 'value-object') totalVos++;
        if ((eng && DOMAIN_TECH_EN_RE.test(eng)) || DOMAIN_TECH_ZH_RE.test(label)) {
          addError(
            'DOMAIN_TECH_POLLUTION',
            `contexts[${ci}].model.nodes[${ni}]`,
            `多域模型对象「${eng ? `${eng} / ` : ''}${label}」含非领域技术/表后缀`,
            '替换为真实业务领域对象名'
          );
        }
      }
      for (const [gid, count] of aggCounts.entries()) {
        if (count > 7) {
          addWarning(
            'DOMAIN_GOD_AGGREGATE',
            `contexts[${ci}].model.groups.${gid}`,
            `上下文「${ctx.id}」中聚合「${gid}」包含 ${count} 个对象（> 7）`,
            '按业务不变量复核聚合粒度'
          );
        }
      }
    }
    if (totalNodes >= 4 && totalVos === 0) {
      addWarning(
        'DOMAIN_NO_VALUE_OBJECT',
        'contexts',
        `多领域全景含 ${totalNodes} 个对象但无任何值对象（value-object）`,
        '检查是否需要提炼跨处复用的不可变业务值对象'
      );
    }
  }

  if (type === 'context-map') {
    for (const [i, n] of nodes.entries()) {
      const label = str(n?.label);
      const eng = str(n?.english);
      if (CONTEXT_TECH_RE.test(label) || (eng && CONTEXT_TECH_RE.test(eng))) {
        addError(
          'CONTEXT_TECH_COMPONENT',
          `nodes[${i}]`,
          `上下文「${label}」实为数据库/中间件/页面等技术组件，不是限界上下文`,
          '限界上下文应按业务领域语言与职责边界命名（如「订单上下文」「搜索上下文」）'
        );
      }
    }
    for (const [i, e] of edges.entries()) {
      const label = str(e?.label);
      if (!label || CONTEXT_VAGUE_EDGE_RE.test(label)) {
        addWarning(
          'CONTEXT_VAGUE_INTEGRATION',
          `edges[${i}].label`,
          `上下文集成边「${e?.id ?? i}」标签过泛（"${label}"）`,
          '写清实际集成契约或业务数据交互语义（如「订阅订单已支付事件」「查询商品规格契约」）'
        );
      }
    }
  }

  if (type === 'architecture-panorama') {
    for (const { item, path } of collectPanoramaItems(model)) {
      const label = str(item.label);
      if (PANORAMA_TECH_RE.test(label)) {
        addError(
          'PANORAMA_TECH_STACK_MIX',
          `${path}.label`,
          `业务架构全景能力项「${label}」为底层技术栈名，混入了技术部署视图`,
          '业务架构图仅放业务模块与能力；技术栈与中间件调用请画在 C4 Container 基础组件调用图'
        );
      }
    }
  }

  if (type === 'overview') {
    if (!sourceEntries.length) {
      addWarning('OVERVIEW_MISSING_EVIDENCE', 'sources', '总览模型缺少 sources 字典', '补充可核对的来源依据');
    }
    for (const [ri, reg] of (model.regions ?? []).entries()) {
      if (reg?.role === 'value' && Array.isArray(reg.items)) {
        for (const [ii, it] of reg.items.entries()) {
          const text = `${str(it?.label)} ${str(it?.description)}`;
          if (/(?:已提升|实测提升|已降低)\s*\d+%/.test(text) && !(it?.evidence?.length)) {
            addWarning(
              'OVERVIEW_UNVERIFIED_VALUE',
              `regions[${ri}].items[${ii}]`,
              `价值项「${str(it?.label)}」含定量实测表述但无独立证据引用`,
              '未实测目标应标注为设计目标，实测结果需附真实数据来源'
            );
          }
        }
      }
    }
  }

  if (type === 'c4') {
    for (const [i, n] of nodes.entries()) {
      const combined = `${str(n?.label)} ${str(n?.technology)}`;
      if (C4_BG_MIDDLEWARE_RE.test(combined)) {
        const ev = Array.isArray(n?.evidence) ? n.evidence : [];
        const onlyBackground =
          ev.length > 0 &&
          ev.every((sid) => {
            const loc = str(sources[sid]?.location);
            return /lily-company-context|公司背景|背景文档/i.test(loc) || SHELL_LOCATION_RE.test(loc);
          });
        if (onlyBackground) {
          addWarning(
            'C4_UNVERIFIED_BG_MIDDLEWARE',
            `nodes[${i}]`,
            `C4 节点「${str(n?.label)}」引用了公司背景中间件，但仅挂在背景文档或泛化来源下`,
            '请从项目代码/配置/已确认需求核实本方案确实调用该组件，未核实不得惯性画入'
          );
        }
      }
    }
    for (const [i, e] of edges.entries()) {
      const label = str(e?.label);
      if (!label || C4_VAGUE_EDGE_RE.test(label)) {
        addWarning(
          'C4_VAGUE_EDGE',
          `edges[${i}].label`,
          `C4 关系「${e?.id ?? i}」标签过泛（"${label}"）`,
          '说明具体调用意图（如「提交订单写入」「按 SKU 查询库存」）'
        );
      }
    }
  }

  if (type === 'network-topology') {
    if (groups.length === 1 && /^(?:default|network|默认|网络)$/i.test(str(groups[0]?.label))) {
      addWarning(
        'NETWORK_MISSING_SECURITY_ZONE',
        'groups[0].label',
        `网络拓扑仅有一个泛化安全域「${str(groups[0]?.label)}」`,
        '按真实安全边界划分区域（如公网入口/DMZ/应用VPC/数据子网）'
      );
    }
  }

  if (type === 'sequence') {
    const fragments = Array.isArray(model.fragments) ? model.fragments : [];
    const hasFailureSignal =
      fragments.length > 0 ||
      edges.some((e) => FLOW_EXCEPTION_SEMANTIC_RE.test(`${str(e?.label)} ${str(e?.condition)}`));
    if (edges.length >= 4 && !hasFailureSignal) {
      addWarning(
        'SEQ_MISSING_FAILURE_BRANCH',
        'edges',
        `时序图含 ${edges.length} 条消息但缺少 alt/opt 片段及异常/超时/失败恢复路径`,
        '复核是否遗漏关键异常分支、超时处理或补偿返回（若确为无分支纯同步链路可忽略）'
      );
    }
  }

  if (type === 'flowchart' || type === 'activity') {
    let hasDecision = false;
    let hasExceptionSemantic = false;
    for (const [i, n] of nodes.entries()) {
      const label = str(n?.label);
      if (n?.kind === 'decision') {
        hasDecision = true;
        if (FLOW_VAGUE_DECISION_RE.test(label)) {
          addError(
            'FLOW_VAGUE_DECISION',
            `nodes[${i}].label`,
            `判断节点「${label}」过于空泛，未写明判断的具体条件或问题`,
            '写清具体判断语义（如「库存是否充足？」「幂等键当前状态？」），并确保出边互斥穷尽'
          );
        }
      }
      if (n?.kind === 'process' && FLOW_BLACKBOX_MECH_RE.test(label) && nodes.length <= 8) {
        addWarning(
          'FLOW_BLACKBOX_MECHANISM',
          `nodes[${i}].label`,
          `节点「${label}」疑似将关键工程机制压缩为单个黑盒框`,
          '关键机制图须展开原子判重/并发处理中/失败重试/失效顺序或降级补偿步骤'
        );
      }
      if (FLOW_EXCEPTION_SEMANTIC_RE.test(label)) hasExceptionSemantic = true;
    }
    for (const e of edges) {
      if (FLOW_EXCEPTION_SEMANTIC_RE.test(str(e?.label))) hasExceptionSemantic = true;
    }
    if (nodes.length >= 6 && !hasDecision && !hasExceptionSemantic) {
      addWarning(
        'FLOW_MISSING_EXCEPTION_PATH',
        'nodes',
        `流程含 ${nodes.length} 个节点但仅呈现单一路线，无判断分支或失败/异常恢复路径`,
        '对照《流程路径与分支核对表》核实是否漏画校验失败、驳回、超时或补偿分支'
      );
    }
    if (type === 'activity' && nodes.length >= 4 && groups.length <= 1) {
      addWarning(
        'ACTIVITY_SINGLE_LANE',
        'groups',
        `活动图仅有 ${groups.length} 条泳道，未体现多角色/系统职责交接`,
        '单主体流程优先改用 flowchart；多角色协同请按真实角色/系统拆分泳道'
      );
    }
  }

  if (type === 'state') {
    for (const [i, n] of nodes.entries()) {
      const label = str(n?.label);
      if (n?.kind === 'state' && STATE_UI_LEAK_RE.test(label)) {
        addError(
          'STATE_UI_LEAK',
          `nodes[${i}].label`,
          `状态节点「${label}」属于前端 UI 交互态而非业务对象状态`,
          '状态图只建模业务对象生命周期（如草稿/待审核/已发布/已下架），页面 Loading 态归入交互说明'
        );
      }
    }
  }

  if (type === 'class') {
    for (const [i, n] of nodes.entries()) {
      const methods = Array.isArray(n?.methods) ? n.methods : [];
      const gettersSetters = methods.filter((m) => /^\s*[+\-#~]?\s*(?:get|set)[A-Z]/.test(String(m)));
      if (gettersSetters.length >= 4) {
        addWarning(
          'CLASS_CRUD_DUMPS',
          `nodes[${i}].methods`,
          `类「${str(n?.label)}」列出了 ${gettersSetters.length} 个 getter/setter 样板方法`,
          '类图聚焦核心领域行为与扩展点接口，精简样板 getter/setter'
        );
      }
    }
  }

  if (type === 'er') {
    if (nodes.length >= 3 && edges.length === 0) {
      addWarning(
        'ER_NO_RELATION_MULTI_TABLE',
        'edges',
        `ER 图包含 ${nodes.length} 张表但没有任何外键关系连线`,
        '核对表间主外键关系与两端基数，避免画成孤立字段清单'
      );
    }
  }

  if (type === 'dfd') {
    for (const [i, e] of edges.entries()) {
      const label = str(e?.label);
      if (DFD_CONTROL_PREFIX_RE.test(label)) {
        addWarning(
          'DFD_CONTROL_WORD_ON_FLOW',
          `edges[${i}].label`,
          `DFD 数据流「${label}」使用了控制流判断语，不符合数据流命名`,
          'DFD 边标签应为流动的数据名称（如「埋点原始事件」「清洗后索引文档」）；控制分支请画 flowchart'
        );
      }
    }
  }

  if (type === 'usecase') {
    for (const [i, n] of nodes.entries()) {
      const label = str(n?.label);
      if (n?.kind === 'usecase' && USECASE_UI_LEAK_RE.test(label)) {
        addError(
          'USECASE_UI_BUTTON_LEAK',
          `nodes[${i}].label`,
          `用例「${label}」描述的是 UI 控件点击操作，而非业务能力目标`,
          '改写为角色完成的业务目标（如「审核并发布文章」「导出询盘报表」）'
        );
      }
    }
  }

  if (type === 'roadmap') {
    const periods = Array.isArray(model.periods) ? model.periods : [];
    if (periods.length > 0 && periods.every((p) => EXACT_DATE_RE.test(str(p)))) {
      addWarning(
        'ROADMAP_EXACT_DATE_LEAK',
        'periods',
        '路线图时段精确到了单日（YYYY-MM-DD）',
        'Roadmap 用于粗粒度阶段/季度/月规划；精确日期与任务依赖请改用 gantt 甘特图'
      );
    }
  }

  if (type === 'gantt') {
    const tasks = nodes.filter((n) => n?.kind === 'task');
    const hasNoDepNote = (model.notes ?? []).some((n) => /无依赖|独立并行/.test(str(n?.text)));
    if (tasks.length >= 4 && edges.length === 0 && !hasNoDepNote) {
      addWarning(
        'GANTT_MISSING_DEPENDENCY',
        'edges',
        `甘特图含 ${tasks.length} 个任务但无依赖关系且未在 notes 中声明无依赖`,
        '补全真实 FS/SS/FF/SF 依赖，或在 notes 中显式说明各任务独立并行无前置依赖'
      );
    }
  }

  return {
    ok: errors.length === 0,
    type,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
      nodes: elementCount,
      edges: edges.length,
      groups: groups.length,
    },
    errors,
    warnings,
  };
}

export function auditDddChain({ events = null, domainModels = [], contextMap = null, rootDir } = {}) {
  const errors = [];
  const warnings = [];
  const stageReports = {};

  if (!events) {
    errors.push({
      code: 'DDD_CHAIN_MISSING_EVENTS',
      severity: 'error',
      path: 'events',
      message: 'DDD 三步联动校验缺少 Step 1 领域事件图（event-storming）',
      suggestion: '先完成领域事件拆分，再推导领域模型与限界上下文',
    });
  } else {
    const rep = auditContent(events, { rootDir });
    stageReports.events = rep.summary;
    if (rep.type !== 'event-storming') {
      errors.push({
        code: 'DDD_CHAIN_WRONG_STAGE_TYPE',
        severity: 'error',
        path: 'events.type',
        message: `Step 1 应为 event-storming，实际为 ${rep.type}`,
        suggestion: '传入领域事件图 JSON',
      });
    }
    errors.push(...rep.errors.map((f) => ({ ...f, path: `events.${f.path}` })));
    warnings.push(...rep.warnings.map((f) => ({ ...f, path: `events.${f.path}` })));
  }

  const modelsList = Array.isArray(domainModels) ? domainModels : [];
  if (!modelsList.length) {
    errors.push({
      code: 'DDD_CHAIN_MISSING_MODELS',
      severity: 'error',
      path: 'domainModels',
      message: 'DDD 三步联动校验缺少 Step 2 领域模型图（domain-model / domain-landscape）',
      suggestion: '在领域事件完成后推导至少一张领域模型图',
    });
  }

  stageReports.domainModels = [];
  const modelContextNames = [];
  const modelAggregateNames = [];

  for (const [mi, dm] of modelsList.entries()) {
    const rep = auditContent(dm, { rootDir });
    stageReports.domainModels.push({ index: mi, type: rep.type, ...rep.summary });
    if (rep.type !== 'domain-model' && rep.type !== 'domain-landscape') {
      errors.push({
        code: 'DDD_CHAIN_WRONG_STAGE_TYPE',
        severity: 'error',
        path: `domainModels[${mi}].type`,
        message: `Step 2 应为 domain-model 或 domain-landscape，实际为 ${rep.type}`,
        suggestion: '传入领域模型 JSON',
      });
    }
    errors.push(...rep.errors.map((f) => ({ ...f, path: `domainModels[${mi}].${f.path}` })));
    warnings.push(...rep.warnings.map((f) => ({ ...f, path: `domainModels[${mi}].${f.path}` })));

    if (rep.type === 'domain-model') {
      if (str(dm.context)) modelContextNames.push(str(dm.context));
      for (const g of dm.groups ?? []) {
        if (str(g?.label)) modelAggregateNames.push(str(g.label));
        if (str(g?.id)) modelAggregateNames.push(str(g.id));
      }
      for (const n of dm.nodes ?? []) {
        if (n?.kind === 'root') {
          if (str(n.label)) modelAggregateNames.push(str(n.label));
          if (str(n.english)) modelAggregateNames.push(str(n.english));
        }
      }
    } else if (rep.type === 'domain-landscape') {
      for (const c of dm.contexts ?? []) {
        if (str(c?.id)) modelContextNames.push(str(c.id));
        if (str(c?.label)) modelContextNames.push(str(c.label));
        if (str(c?.english)) modelContextNames.push(str(c.english));
        for (const g of c?.model?.groups ?? []) {
          if (str(g?.label)) modelAggregateNames.push(str(g.label));
        }
      }
    }
  }

  // Stage 1 -> Stage 2 coverage: every event domain group should map to a modeled context or aggregate
  if (events && modelsList.length) {
    const allModelTokens = [...modelContextNames, ...modelAggregateNames];
    for (const g of events.groups ?? []) {
      const candidates = [str(g?.id), str(g?.label)].filter(Boolean);
      const matched = candidates.some((c) => allModelTokens.some((t) => namesMatch(c, t)));
      if (!matched) {
        warnings.push({
          code: 'DDD_CHAIN_EVENT_GROUP_UNMODELED',
          severity: 'warning',
          path: `events.groups.${g?.id ?? 'unknown'}`,
          message: `领域事件分组「${str(g?.label) || str(g?.id)}」未在领域模型的上下文或聚合根中找到对应落点`,
          suggestion: '核对是否遗漏该业务域的领域模型划分，或在文档中说明该域本期不建模原因',
        });
      }
    }
  }

  // Stage 2 -> Stage 3 coverage: every modeled context should appear in context-map
  if (contextMap) {
    const rep = auditContent(contextMap, { rootDir });
    stageReports.contextMap = rep.summary;
    if (rep.type !== 'context-map') {
      errors.push({
        code: 'DDD_CHAIN_WRONG_STAGE_TYPE',
        severity: 'error',
        path: 'contextMap.type',
        message: `Step 3 应为 context-map，实际为 ${rep.type}`,
        suggestion: '传入限界上下文图 JSON',
      });
    }
    errors.push(...rep.errors.map((f) => ({ ...f, path: `contextMap.${f.path}` })));
    warnings.push(...rep.warnings.map((f) => ({ ...f, path: `contextMap.${f.path}` })));

    const cmTokens = [];
    for (const n of contextMap.nodes ?? []) {
      if (str(n?.id)) cmTokens.push(str(n.id));
      if (str(n?.label)) cmTokens.push(str(n.label));
      if (str(n?.english)) cmTokens.push(str(n.english));
    }

    const uniqueContexts = [...new Set(modelContextNames)];
    for (const ctxName of uniqueContexts) {
      if (!cmTokens.some((t) => namesMatch(ctxName, t))) {
        warnings.push({
          code: 'DDD_CHAIN_MODEL_CONTEXT_MISSING_IN_MAP',
          severity: 'warning',
          path: 'contextMap.nodes',
          message: `领域模型上下文「${ctxName}」未出现在限界上下文图（context-map）中`,
          suggestion: '确保所有已建模的领域上下文都在 Step 3 限界上下文图中体现归属与集成模式',
        });
      }
    }
  }

  return {
    ok: errors.length === 0,
    stageReports,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
    },
    errors,
    warnings,
  };
}

function usage() {
  console.log(
    'check-diagram-content.mjs — lily-doc 全 18 种图型内容质检与 DDD 三步联动对账\n\n' +
      '单图质检:\n' +
      '  node scripts/check-diagram-content.mjs INPUT.json [--root PROJECT_DIR] [--strict]\n\n' +
      'DDD 三步递进联动校验 (领域事件 -> 领域模型 -> 限界上下文):\n' +
      '  node scripts/check-diagram-content.mjs --ddd-chain --events E.json --models M1.json[,M2.json] [--context-map C.json] [--root PROJECT_DIR] [--strict]\n'
  );
}

async function readJson(filePath) {
  const raw = await readFile(resolve(filePath), 'utf8');
  return JSON.parse(raw);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (!args.length || args.includes('--help') || args.includes('-h')) {
      usage();
      process.exit(0);
    }

    let strict = false;
    let rootDir;
    let dddChain = false;
    let eventsFile;
    let modelFiles = [];
    let contextMapFile;
    const positionals = [];

    while (args.length) {
      const arg = args.shift();
      if (arg === '--strict') strict = true;
      else if (arg === '--ddd-chain') dddChain = true;
      else if (arg === '--root') rootDir = args.shift();
      else if (arg === '--events') eventsFile = args.shift();
      else if (arg === '--models') {
        const val = args.shift();
        if (val) modelFiles.push(...val.split(',').map((s) => s.trim()).filter(Boolean));
      } else if (arg === '--context-map') contextMapFile = args.shift();
      else if (arg === '--json') continue;
      else if (arg.startsWith('--')) throw new Error(`未知参数：${arg}`);
      else positionals.push(arg);
    }

    let result;
    if (dddChain) {
      const events = eventsFile ? await readJson(eventsFile) : null;
      const domainModels = [];
      for (const f of modelFiles) domainModels.push(await readJson(f));
      const contextMap = contextMapFile ? await readJson(contextMapFile) : null;
      result = auditDddChain({ events, domainModels, contextMap, rootDir });
    } else {
      if (positionals.length !== 1) throw new Error('单图质检需要且仅需要一个 INPUT.json 路径');
      const model = await readJson(positionals[0]);
      result = auditContent(model, { rootDir });
    }

    const passed = result.ok && (!strict || result.warnings.length === 0);
    console.log(JSON.stringify({ ...result, strict, passed }, null, 2));
    if (!passed) process.exitCode = 1;
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exitCode = 1;
  }
}
