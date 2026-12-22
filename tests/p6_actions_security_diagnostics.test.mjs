import assert from 'node:assert/strict';

import { EventBus } from '../src/core/eventBus.js';
import { LifecycleManager } from '../src/core/lifecycle.js';
import { RelationStore } from '../src/core/relations.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { BackupService } from '../src/core/backupService.js';
import { RESOURCE_SUBTYPES } from '../src/core/models.js';
import { ResourceService } from '../src/services/resourceService.js';
import { ExtensionAdapterManager } from '../src/adapters/extensionAdapterManager.js';
import { ExtensionService } from '../src/services/extensionService.js';
import { ActionService, PERMISSION_LEVELS } from '../src/services/actionService.js';
import { DiagnosticsCenter } from '../src/diagnostics/diagnosticsCenter.js';
import { ManagementCenterUI } from '../src/ui/managementCenter.js';
import {
  collectEnvironmentInventory,
  attributeErrorToOwner,
  attributeDomNodeOwner,
  analyzePointHitStack,
  auditEnvironmentConflicts,
  NATIVE_CRITICAL_CONTROLS,
} from '../src/diagnostics/conflictSelfCheck.js';

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

async function createP6Harness() {
  const bus = new EventBus();
  const lm = new LifecycleManager(globalThis);
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);
  const bak = new BackupService();
  const resSvc = new ResourceService({ registry: reg, bus });
  const extMgr = new ExtensionAdapterManager();
  const extSvc = new ExtensionService({ registry: reg, adapterManager: extMgr, bus });
  let mockState = { schemaVersion: 3, folders: [{ id: 'f1', name: '常用' }], side: 'right' };

  resSvc.registerDefaultAdapters();
  let activePreset = 'Default';
  const hostCtx = {
    stContext: {
      worldNames: [{ id: 'wb-1', name: '幻想设定' }],
      openWorldInfoEditor: async () => {},
      getPresetManager: () => ({
        getAllPresets: () => ['Default', 'StoryPro'],
        getSelectedPresetName: () => activePreset,
        selectPreset: async (name) => { activePreset = name; },
      }),
      extensionSettings: {
        regex: [{ id: 'rx-1', scriptName: '思考清理', disabled: false }],
        disabledExtensions: [],
      },
      extensions: [{ id: 'third-party/pet', display_name: '桌宠' }],
    },
    doc: null,
  };

  await resSvc.syncAll(hostCtx);
  await extSvc.scanAndSync(hostCtx);

  const actSvc = new ActionService({
    registry: reg,
    resourceService: resSvc,
    backupService: bak,
    bus,
    getStateSnapshot: () => mockState,
  });

  const dockedItems = new Map([
    ['button#fab1', { dockMode: 'reparent', reparentRecord: { originalParent: {}, savedProps: { position: {} } } }],
    ['div#fab2', { dockMode: 'mirror' }],
  ]);

  const diagCenter = new DiagnosticsCenter({
    lifecycle: lm,
    registry: reg,
    resourceService: resSvc,
    extensionService: extSvc,
    actionService: actSvc,
    backupService: bak,
    getDockedItems: () => dockedItems,
    getRuntimeErrors: () => [],
  });

  return {
    bus, lm, rel, reg, bak, resSvc, extMgr, extSvc, actSvc, diagCenter, hostCtx,
    getActivePreset: () => activePreset,
    getMockState: () => mockState,
    setMockState: (s) => { mockState = s; },
  };
}

test('权限分级 L1/L2/L3 校验、动作日志记录与撤销栈', async () => {
  const { actSvc, resSvc, bak, reg, hostCtx, getActivePreset } = await createP6Harness();
  const wb = resSvc.listBySubtype(RESOURCE_SUBTYPES.WORLDBOOK)[0];
  const preset = resSvc.listBySubtype(RESOURCE_SUBTYPES.PRESET).find((p) => p.metadata.title === 'StoryPro');

  // L1 默认允许 + 自动入撤销栈
  const l1Fav = await actSvc.execute({ action: 'favorite', targetId: wb.id, payload: { favorite: true } });
  assert.equal(l1Fav.ok, true);
  assert.equal(l1Fav.level, PERMISSION_LEVELS.L1);
  assert.equal(reg.get(wb.id).state.favorite, true);

  const undone = await actSvc.undoLast();
  assert.equal(undone.ok, true);
  assert.equal(reg.get(wb.id).state.favorite, false);

  // L2 根据接口能力开放（预设切换 + 公开接口调用）
  const l2Switch = await actSvc.execute({ action: 'switch', targetId: preset.id, context: hostCtx });
  assert.equal(l2Switch.ok, true);
  assert.equal(l2Switch.level, PERMISSION_LEVELS.L2);
  assert.equal(getActivePreset(), 'StoryPro');

  // L2 对不支持能力的动作拒绝（世界书不支持 switch）
  const l2Denied = await actSvc.execute({ action: 'switch', targetId: wb.id, context: hostCtx });
  assert.equal(l2Denied.ok, false);
  assert.equal(l2Denied.reason, 'capability-not-supported');

  // L3 未授权或未确认均拒绝
  const l3Deny1 = await actSvc.execute({ action: 'delete', targetId: wb.id, payload: { authorized: true, confirmed: false } });
  assert.equal(l3Deny1.ok, false);
  assert.equal(l3Deny1.reason, 'l3-requires-authorization-and-confirmation');

  // L3 明确授权 + 确认：执行前自动创建配置备份快照，并支持撤销
  let mutated = false;
  const beforeSnaps = bak.listSnapshots().length;
  const l3Ok = await actSvc.execute({
    action: 'modify',
    targetId: wb.id,
    payload: {
      authorized: true,
      confirmed: true,
      authorizedExecutor: async () => { mutated = true; },
    },
    undoFn: async () => { mutated = false; },
  });
  assert.equal(l3Ok.ok, true);
  assert.equal(mutated, true);
  assert.equal(bak.listSnapshots().length, beforeSnaps + 1);

  await actSvc.undoLast();
  assert.equal(mutated, false);

  // 动作日志完整记录成功与失败
  const logs = actSvc.getActionLog(20);
  assert.ok(logs.length >= 6);
  assert.ok(logs.some((l) => l.ok === false && l.reason === 'l3-requires-authorization-and-confirmation'));
});

test('配置备份恢复、校验和防篡改与数据迁移失败自动回滚保护', () => {
  const bak = new BackupService();
  const original = { schemaVersion: 3, side: 'left', folders: [{ id: 'f1', name: 'A' }] };
  const snap = bak.createSnapshot(original, 'user-export');

  assert.equal(bak.validateSnapshot(snap).valid, true);

  // 篡改 payload 后校验和拒绝恢复
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.payload.side = 'right';
  const badRes = bak.restoreSnapshot(tampered);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.reason, 'checksum-mismatch');

  // 正常恢复并在恢复前自动保存一份安全快照
  let current = { schemaVersion: 3, side: 'right', folders: [] };
  const okRes = bak.restoreSnapshot(snap, {
    currentState: current,
    applyFn: (restored) => { current = restored; },
  });
  assert.equal(okRes.ok, true);
  assert.equal(current.side, 'left');
  assert.ok(okRes.preRestoreSnapshot);

  // 数据迁移失败保护：迁移抛错时自动回滚至迁移前完整数据
  const brokenMig = bak.safeMigrate(original, {
    migrateFn: () => { throw new Error('disk-corrupted'); },
  });
  assert.equal(brokenMig.ok, false);
  assert.equal(brokenMig.rolledBack, true);
  assert.deepEqual(brokenMig.data, original);
});

test('诊断中心聚合六大体检域并验证生命周期清理健康度', async () => {
  const { lm, diagCenter, actSvc } = await createP6Harness();
  lm.trackObserver({ disconnect() {} });
  lm.setTimeout(() => {}, 60000);

  // 触发一次失败动作以便验证错误审计统计
  await actSvc.execute({ action: 'delete', targetId: 'x', payload: {} });

  const reportBefore = diagCenter.runFullDiagnostics();
  assert.equal(reportBefore.severity, 'healthy');
  assert.equal(reportBefore.extensionScan.extensionsCount, 1);
  assert.equal(reportBefore.resourceIndex.total, 4);
  assert.equal(reportBefore.domConflicts.count, 0);
  assert.equal(reportBefore.takeoverAndRestore.totalDocked, 2);
  assert.equal(reportBefore.takeoverAndRestore.recoverable, true);
  assert.equal(reportBefore.errorLogs.actionFailureCount, 1);
  assert.equal(reportBefore.lifecycleCleanup.observers, 1);

  // 执行 dispose 后验证监听器与观察器清零
  lm.dispose();
  const reportAfter = diagCenter.runFullDiagnostics();
  assert.equal(reportAfter.lifecycleCleanup.disposed, true);
  assert.equal(reportAfter.lifecycleCleanup.observers, 0);
  assert.equal(reportAfter.lifecycleCleanup.timeouts, 0);
  assert.equal(reportAfter.lifecycleCleanup.cleanupHealthy, true);
});

test('跨扩展与酒馆助手脚本报错归因 + 「指哪查哪」图层冲突探测', () => {
  const inventory = collectEnvironmentInventory({
    stContext: {
      extensions: [
        { id: 'third-party/st-memory-enhancement', display_name: '记忆增强插件', enabled: true },
        { id: 'third-party/live2d-pet', display_name: '动态桌宠', enabled: true },
      ],
      extensionSettings: { disabledExtensions: [] },
    },
    scriptEntries: [
      { id: 'sc-preset-helper', name: '预设美化助手', content: 'document.getElementById("preset-mask-layer")' },
    ],
  });

  // 1. 报错归因：准确区分自身、第三方扩展、酒馆助手具体脚本、油猴脚本与酒馆本体
  const selfErr = attributeErrorToOwner({ filename: '/scripts/extensions/third-party/glass-storage-box/modules/ui.js', message: 'err' }, inventory);
  assert.equal(selfErr.isSelf, true);

  const extErr = attributeErrorToOwner({
    filename: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-memory-enhancement/index.js',
    message: 'Cannot read properties of null',
  }, inventory);
  assert.equal(extErr.kind, 'extension');
  assert.ok(extErr.label.includes('记忆增强插件'));

  const thScriptErr = attributeErrorToOwner({
    filename: 'http://127.0.0.1:8000/scripts/extensions/third-party/JS-Slash-Runner/runner.js',
    stack: 'Error: fail on #preset-mask-layer',
    message: 'fail on #preset-mask-layer',
  }, inventory);
  assert.equal(thScriptErr.kind, 'tavern-script');
  assert.ok(thScriptErr.label.includes('预设美化助手'));

  // 2. 「指哪查哪」图层栈探测：第三方透明浮层遮挡原生预设删除按钮
  const makeMockEl = ({ tagName = 'DIV', id = '', className = '', title = '', isOrb = false, isNative = false, parked = false, disabled = false, style = {} }) => {
    const el = {
      nodeType: 1,
      tagName,
      id,
      className,
      disabled,
      _style: { display: 'block', visibility: 'visible', pointerEvents: 'auto', zIndex: '10', opacity: '1', position: 'fixed', ...style },
      getAttribute(k) {
        if (k === 'title') return title;
        if (k === 'data-st-dock-parked') return parked ? '1' : null;
        if (k === 'disabled') return disabled ? '' : null;
        return null;
      },
      hasAttribute(k) { return this.getAttribute(k) !== null; },
      classList: {
        contains(c) { return className.split(/\s+/).includes(c) || (parked && c === 'st-dock-parked') || (isOrb && c === 'st-dock-orb'); },
      },
      closest(sel) {
        if (isOrb && (sel === '#st-glass-dock-root' || sel === '.st-dock-orb')) return el;
        if (isNative && sel.includes('#top-settings-holder')) return el;
        if (tagName === 'BUTTON' && sel.includes('button')) return el;
        return null;
      },
      contains(other) { return other === el; },
    };
    return el;
  };
  const fakeWin = { getComputedStyle: (n) => n._style };

  const blockerMask = makeMockEl({
    tagName: 'DIV',
    id: 'preset-mask-layer',
    style: { zIndex: '99999', opacity: '0', pointerEvents: 'auto' },
  });
  const nativeDeleteBtn = makeMockEl({
    tagName: 'BUTTON',
    id: 'delete_oai_preset',
    title: '删除预设',
    isNative: true,
    style: { zIndex: '100', cursor: 'pointer' },
  });

  const probeThirdParty = analyzePointHitStack({
    x: 340,
    y: 120,
    elementsAtPoint: [blockerMask, nativeDeleteBtn],
    hostWin: fakeWin,
    inventory,
  });
  assert.equal(probeThirdParty.verdictCode, 'BLOCKED_BY_THIRD_PARTY');
  assert.equal(probeThirdParty.isDockFault, false);
  assert.ok(probeThirdParty.culpritLabel.includes('预设美化助手'));
  assert.ok(probeThirdParty.verdictTitle.includes('不是收纳盒'));

  // 3. 「指哪查哪」图层栈探测：收纳盒自身悬浮球热区压住原生按钮 -> 给出 relocate-orb-safe 一键修复动作
  const dockOrb = makeMockEl({ tagName: 'BUTTON', className: 'st-dock-orb', isOrb: true, style: { zIndex: '99952' } });
  const probeOrb = analyzePointHitStack({
    x: 380,
    y: 28,
    elementsAtPoint: [dockOrb, nativeDeleteBtn],
    hostWin: fakeWin,
    inventory,
  });
  assert.equal(probeOrb.verdictCode, 'BLOCKED_BY_DOCK_ORB');
  assert.equal(probeOrb.isDockFault, true);
  assert.equal(probeOrb.fixAction, 'relocate-orb-safe');

  // 4. 「指哪查哪」图层栈探测：按钮被误标记停泊隐藏 -> 给出 unpark-and-whitelist-target 一键修复动作
  const parkedBtn = makeMockEl({ tagName: 'BUTTON', id: 'delete_oai_preset', title: '删除预设', isNative: true, parked: true, style: { pointerEvents: 'none' } });
  const probeParked = analyzePointHitStack({
    x: 340,
    y: 120,
    elementsAtPoint: [parkedBtn],
    hostWin: fakeWin,
    inventory,
  });
  assert.equal(probeParked.verdictCode, 'PARKED_BY_DOCK');
  assert.equal(probeParked.fixAction, 'unpark-and-whitelist-target');
});

test('环境冲突自动自检：顶栏遮挡、原生误隐藏、全屏透明劫持层、宿主滤镜与外部报错汇总', async () => {
  const inventory = collectEnvironmentInventory({
    stContext: {
      extensions: [{ id: 'third-party/broken-ui-ext', display_name: '故障美化扩展', enabled: true }],
      extensionSettings: { disabledExtensions: [] },
    },
    scriptEntries: [{ name: '全屏遮罩脚本', content: 'ghost-fullscreen-shield' }],
  });
  inventory.containingBlockIssues.push({ target: 'body', traits: ['filter: blur(0px)'] });

  const rightTopBtn = {
    nodeType: 1,
    tagName: 'DIV',
    id: 'persona-management-button',
    className: 'drawer-icon',
    isConnected: true,
    _style: { display: 'flex', visibility: 'visible', opacity: '1', pointerEvents: 'auto' },
    getBoundingClientRect: () => ({ left: 365, top: 8, right: 395, bottom: 38, width: 30, height: 30 }),
    getAttribute: (k) => (k === 'title' ? '用户人设' : null),
  };
  const accidentallyParkedPresetTrash = {
    nodeType: 1,
    tagName: 'BUTTON',
    id: 'delete_oai_preset',
    className: 'menu_button st-dock-parked',
    isConnected: true,
    getAttribute: (k) => (k === 'title' ? '删除当前预设' : (k === 'data-st-dock-parked' ? '1' : null)),
  };
  const popupContainer = {
    id: 'preset_popup',
    querySelectorAll: (sel) => (sel.includes('st-dock-parked') ? [accidentallyParkedPresetTrash] : []),
  };
  const ghostOverlay = {
    nodeType: 1,
    tagName: 'DIV',
    id: 'ghost-fullscreen-shield',
    className: '',
    childElementCount: 0,
    _style: {
      display: 'block',
      visibility: 'visible',
      pointerEvents: 'auto',
      position: 'fixed',
      opacity: '0',
      backgroundColor: 'transparent',
      zIndex: '100000',
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }),
    getAttribute: () => null,
    closest: () => null,
    classList: { contains: () => false },
  };

  const mockDoc = {
    body: { children: [ghostOverlay] },
    getElementById: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.popup') return [popupContainer];
      if (sel === '#persona-management-button') return [rightTopBtn];
      return [];
    },
    elementsFromPoint: () => [rightTopBtn],
  };
  const mockWin = {
    innerWidth: 400,
    innerHeight: 800,
    getComputedStyle: (n) => n._style || { display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto' },
  };

  const audit = auditEnvironmentConflicts({
    doc: mockDoc,
    hostWin: mockWin,
    // 悬浮球热区刚好与右上角按钮 (365..395, 8..38) 重叠
    orbRect: { left: 376, top: 10, right: 400, bottom: 48, width: 24, height: 38 },
    viewport: { vw: 400, vh: 800 },
    isPickMode: true,
    inventory,
    externalErrors: [
      { ownerLabel: '第三方扩展「故障美化扩展 (broken-ui-ext)」', message: 'Uncaught TypeError: x is undefined', count: 2 },
    ],
  });

  const codes = audit.issues.map((i) => i.code);
  assert.ok(codes.includes('ERR_PICK_MODE_STUCK'), '应检出残留拾取模式拦截');
  assert.ok(codes.includes('ERR_NATIVE_ACCIDENTALLY_PARKED'), '应检出原生预设删除按钮被误隐藏');
  assert.ok(codes.includes('ERR_ORB_OCCLUDES_NATIVE_UI'), '应检出悬浮球热区遮挡右上角原生按钮');
  assert.ok(codes.includes('WARN_INVISIBLE_CLICK_BLOCKER'), '应检出第三方脚本残留的全屏透明遮罩并点名脚本');
  assert.ok(codes.includes('WARN_HOST_CSS_CONTAINING_BLOCK'), '应检出宿主 CSS 滤镜包含块特征');
  assert.ok(codes.includes('INFO_THIRD_PARTY_SCRIPT_ERROR'), '应汇总其他扩展自身抛出的报错并点名扩展');

  const ghostIssue = audit.issues.find((i) => i.code === 'WARN_INVISIBLE_CLICK_BLOCKER');
  assert.ok(ghostIssue.ownerLabel.includes('全屏遮罩脚本'));

  // 验证管理中心 diagnostics 页支持内嵌挂载容器输出
  const { reg, resSvc, extSvc, bus } = await (async () => {
    const h = await createP6Harness();
    return h;
  })();
  const hubWithInlineDiag = new ManagementCenterUI({
    doc: null,
    registry: reg,
    resourceService: resSvc,
    extensionService: extSvc,
    bus,
    mountDiagnosticsPanel: () => {},
  });
  hubWithInlineDiag.setPage('diagnostics');
  const html = hubWithInlineDiag.buildHtml();
  assert.ok(html.includes('data-hub-diagnostics-host="1"'), '管理中心诊断页应直接渲染内嵌自检挂载容器');
});

test('预设删除垃圾桶 [data-preset-manager-delete] 与确认弹窗已纳入关键自检列表', () => {
  const selectors = NATIVE_CRITICAL_CONTROLS.map((c) => c.selector);
  assert.ok(selectors.includes('[data-preset-manager-delete]'), '必须包含 SillyTavern 原生 [data-preset-manager-delete]');
  assert.ok(selectors.includes('#dialogue_popup_ok'), '必须包含删除确认弹窗确定按钮 #dialogue_popup_ok');
});

test('v3.0.9 回归：零位移镜像防悬浮球乱飞、inert 隔离防穿透自动放歌、音乐胶囊避开播放子键与动态计数指纹稳定', async () => {
  // 构造轻量无依赖浏览器宿主桩，直接测试 modules/* 真实运行逻辑
  function makeMockEl(tag = 'DIV', opts = {}) {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const classes = new Set((opts.className || '').split(/\s+/).filter(Boolean));
    const styleMap = new Map();
    const prioMap = new Map();
    const children = [];
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: opts.id || '',
      dataset: { ...(opts.dataset || {}) },
      textContent: opts.textContent || '',
      innerText: opts.textContent || '',
      hidden: false,
      inert: false,
      isConnected: opts.isConnected !== false,
      parentElement: opts.parentElement || null,
      parentNode: opts.parentElement || null,
      children,
      childNodes: children,
      _rect: opts.rect || { left: 320, top: 200, right: 368, bottom: 248, width: 48, height: 48 },
      _computed: {
        display: 'flex',
        visibility: 'visible',
        opacity: '1',
        position: 'fixed',
        pointerEvents: 'auto',
        cursor: 'pointer',
        ...(opts.computed || {}),
      },
      get className() { return Array.from(classes).join(' '); },
      set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
      classList: {
        add: (...cs) => cs.forEach((c) => c && classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          const next = force === undefined ? !classes.has(c) : Boolean(force);
          if (next) classes.add(c); else classes.delete(c);
          return next;
        },
        [Symbol.iterator]: () => classes[Symbol.iterator](),
      },
      style: {
        display: '',
        visibility: '',
        opacity: '',
        setProperty(k, v, p = '') { styleMap.set(k, String(v)); prioMap.set(k, String(p || '')); },
        getPropertyValue(k) { return styleMap.get(k) || ''; },
        getPropertyPriority(k) { return prioMap.get(k) || ''; },
        removeProperty(k) { styleMap.delete(k); prioMap.delete(k); },
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') el.id = String(v);
        if (k === 'class') el.className = String(v);
      },
      getAttribute(k) {
        if (k === 'id') return el.id || null;
        if (k === 'class') return el.className || null;
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(k) {
        if (k === 'id') return Boolean(el.id);
        return attrs.has(k);
      },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { return el._rect; },
      appendChild(ch) {
        ch.parentElement = el;
        ch.parentNode = el;
        if (!children.includes(ch)) children.push(ch);
        return ch;
      },
      contains(target) {
        if (target === el) return true;
        return children.some((c) => c === target || (c.contains && c.contains(target)));
      },
      closest(sel) {
        if (sel.includes('#stm-float-capsule') && (el.id === 'stm-float-capsule' || classes.has('stm-float-capsule'))) return el;
        if (sel.includes('[data-stm-clutter-hidden="1"]') && attrs.get('data-stm-clutter-hidden') === '1') return el;
        return null;
      },
      _html: '',
      get innerHTML() { return el._html; },
      set innerHTML(v) { el._html = String(v || ''); },
      querySelector(sel) {
        const hit = el.querySelectorAll(sel)[0] || null;
        if (hit) return hit;
        if (el._html) {
          const stubs = (el._stubs ||= new Map());
          if (!stubs.has(sel)) stubs.set(sel, makeMockEl('DIV'));
          return stubs.get(sel);
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (sel.includes('audio') && ch.tagName === 'AUDIO') out.push(ch);
            else if (sel.includes('button') && (ch.tagName === 'BUTTON' || ch.getAttribute('role') === 'button')) out.push(ch);
            else if (sel === '*') out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      },
      addEventListener() {},
      removeEventListener() {},
      getRootNode() { return globalThis.document; },
    };
    return el;
  }

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const bodyEl = makeMockEl('BODY');
  const headEl = makeMockEl('HEAD');
  const htmlEl = makeMockEl('HTML');
  const mockDocument = {
    readyState: 'complete',
    body: bodyEl,
    head: headEl,
    documentElement: htmlEl,
    hidden: false,
    createElement: (t) => makeMockEl(t),
    createElementNS: (_ns, t) => makeMockEl(t),
    createTextNode: (txt) => ({ nodeType: 3, textContent: txt }),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  const mockWindow = {
    document: mockDocument,
    innerWidth: 390,
    innerHeight: 844,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    getComputedStyle: (n) => n?._computed || { display: 'block', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto' },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener() {},
    removeEventListener() {},
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
  };
  mockWindow.parent = mockWindow;
  globalThis.window = mockWindow;
  globalThis.document = mockDocument;

  try {
    const scanner = await import('../modules/scanner.js');
    const dockEngine = await import('../modules/dockEngine.js');

    // 1. 可拖拽普通悬浮球在默认 auto 模式下必须保持零位移 mirror，绝不自动搬移进网格篡改坐标
    const dragBall = makeMockEl('DIV', {
      id: 'tm-script-ball',
      attrs: { title: '打开脚本管理器' },
      parentElement: bodyEl,
    });
    assert.equal(dockEngine.shouldUseNativeReparent(dragBall, 'div#tm-script-ball'), false, 'auto 模式默认应使用零位移镜像代理');

    // 2. 含 <audio> 或音乐胶囊硬护栏：即便显式请求 reparent 也必须拦截并锁定镜像模式
    const musicCapsule = makeMockEl('DIV', {
      className: 'rd-island60',
      textContent: '她说 林俊杰 词 0:51 5:20 歌词与强调色',
      rect: { left: 95, top: 64, right: 295, bottom: 108, width: 200, height: 44 },
      parentElement: bodyEl,
    });
    const audioChild = makeMockEl('AUDIO');
    // 无文字 SVG 播放三角键（排在第一个 button）+ 歌词切换键
    const svgPlayBtn = makeMockEl('BUTTON', {
      rect: { left: 185, top: 72, right: 213, bottom: 100, width: 28, height: 28 },
    });
    const lyricBtn = makeMockEl('BUTTON', {
      textContent: '词',
      rect: { left: 220, top: 72, right: 248, bottom: 100, width: 28, height: 28 },
    });
    musicCapsule.appendChild(audioChild);
    musicCapsule.appendChild(svgPlayBtn);
    musicCapsule.appendChild(lyricBtn);

    const musicBlockIsland = dockEngine.getNativeReparentBlockReason(musicCapsule, 'div.rd-island60', '', true, 'music', 'reparent');
    const musicBlockBall = dockEngine.getNativeReparentBlockReason(musicCapsule, 'div.rd-island60', '', false, null, 'reparent');
    assert.ok(musicBlockIsland.includes('音乐/音频') && musicBlockBall.includes('音乐/音频'), '无论胶囊态还是暂停圆球态的音乐挂件均必须禁止直移');

    // 3. 点击目标解析必须跳过内部无名播放键与「词」按钮，落回胶囊安全展开区，杜绝点开变放歌
    const clickTarget = dockEngine.resolveClickTarget(musicCapsule);
    assert.notEqual(clickTarget, svgPlayBtn, 'resolveClickTarget 严禁误点音乐胶囊内部的第一个播放小按钮');
    assert.notEqual(clickTarget, lyricBtn, 'resolveClickTarget 严禁误点音乐胶囊内部的歌词小按钮');
    assert.equal(clickTarget, musicCapsule, '无独立展开键的音乐胶囊应将事件派发至胶囊本体');

    const safePt = dockEngine.pickSafeTriggerPoint(clickTarget, musicCapsule);
    const hitPlay = safePt.cx >= 183 && safePt.cx <= 215 && safePt.cy >= 70 && safePt.cy <= 102;
    const hitLyric = safePt.cx >= 218 && safePt.cx <= 250 && safePt.cy >= 70 && safePt.cy <= 102;
    assert.equal(hitPlay || hitLyric, false, `点击坐标 (${safePt.cx}, ${safePt.cy}) 必须避开内部播放/歌词子按钮热区`);

    // 4. parkEl 必须同步施加 inert 与 aria-hidden="true"，彻底阻断原位幽灵触控穿透与伴侣收纳仓互抢
    dockEngine.parkEl(musicCapsule);
    assert.equal(musicCapsule.inert, true, '停泊节点必须设置 el.inert = true 封死子按钮穿透点击');
    assert.equal(musicCapsule.getAttribute('aria-hidden'), 'true', '停泊节点必须标记 aria-hidden="true" 供伴侣收纳仓自动避让');
    assert.equal(musicCapsule.style.getPropertyValue('clip-path'), 'inset(100%)');

    // 未经用户点击时，音乐胶囊歌词条变宽（如 220x135）绝不能自发解除停泊蹿出屏幕
    musicCapsule._rect = { left: 85, top: 64, right: 305, bottom: 199, width: 220, height: 135 };
    assert.equal(
      dockEngine.shouldAutoUnparkExpandedItem({ autoPreset: 'music', isIsland: true, userTriggeredUntil: 0 }, musicCapsule, Date.now()),
      false,
      '未经用户点击的音乐歌词胶囊尺寸波动不得自动解除停泊'
    );
    // 用户刚在盒内点击触发后（userTriggeredUntil 有效期内），正常展开面板立即放行
    assert.equal(
      dockEngine.shouldAutoUnparkExpandedItem({ autoPreset: 'music', isIsland: true, userTriggeredUntil: Date.now() + 2000 }, musicCapsule, Date.now()),
      true,
      '用户主动点击触发期内应立即放行面板展开'
    );

    dockEngine.unparkEl(musicCapsule);
    assert.equal(musicCapsule.inert, false, '解除停泊后必须还原 el.inert = false');
    assert.equal(musicCapsule.getAttribute('aria-hidden'), null, '解除停泊后必须清除临时 aria-hidden');

    // 5. 动态计数（「0 狸猫机」->「8 狸猫机」）与动态歌名秒表签名保持恒定，不因文字跳动掉出收纳盒
    const limao0 = makeMockEl('DIV', { textContent: '0 狸猫机', parentElement: bodyEl });
    const limao8 = makeMockEl('DIV', { textContent: '8 狸猫机', parentElement: bodyEl });
    assert.equal(scanner.getElementSignature(limao0), scanner.getElementSignature(limao8), '未读数变化不应改变悬浮球签名');

    const songA = makeMockEl('DIV', { textContent: '她说 林俊杰 词 0:51 5:20 歌词与强调色', parentElement: bodyEl });
    songA.appendChild(makeMockEl('AUDIO'));
    const songB = makeMockEl('DIV', { textContent: '晴天 周杰伦 词 2:15 4:29 歌词与强调色', parentElement: bodyEl });
    songB.appendChild(makeMockEl('AUDIO'));
    assert.equal(scanner.getElementSignature(songA), scanner.getElementSignature(songB), '歌曲与播放进度变化不应改变音乐悬浮球签名');

    // 6. SillyTavern 伴侣 (st-mate) 双向兼容握手：禁区隔离、合成点击 data-stm-clicking 豁免、同侧边缘错位避让与工作台/纯享阅读联动让位
    const stmCapsule = makeMockEl('DIV', {
      id: 'stm-float-capsule',
      className: 'stm-float-capsule is-right',
      rect: { left: 352, top: 340, right: 384, bottom: 452, width: 32, height: 112 },
    });
    assert.equal(scanner.isHardForbiddenZone(stmCapsule), true, '必须跳过 st-mate 伴侣收纳球防止互相吞噬');

    // 已被伴侣收纳仓托管隐藏的挂件（data-stm-clutter-hidden="1"）应被识别为已托管，不抢夺也不误报缺失
    const stmTuckedWidget = makeMockEl('DIV', {
      id: 'third-party-tucked-by-stmate',
      dataset: { stmClutterHidden: '1' },
      attrs: { 'data-stm-clutter-hidden': '1' },
    });
    mockDocument.getElementById = (id) => (id === 'third-party-tucked-by-stmate' ? stmTuckedWidget : (id === 'stm-float-capsule' ? stmCapsule : null));
    assert.equal(
      scanner.isSavedBallCoveredByDocked('div#third-party-tucked-by-stmate', { elementId: 'third-party-tucked-by-stmate' }),
      true,
      '已由伴侣收纳仓托管的节点应主动礼让且不误报丢失'
    );

    // unlockPointerForDispatch 期间必须临时打上 data-stm-clicking="1"，避免伴侣全局 pointerdown 误捕为拖拽重隐
    dockEngine.parkEl(dragBall);
    dockEngine.unlockPointerForDispatch(dragBall);
    assert.equal(dragBall.dataset.stmClicking, '1', '派发点击期间应自动挂上伴侣豁免标记 data-stm-clicking="1"');
    assert.equal(dragBall.inert, false, '派发点击期间必须临时解除 inert');
    dockEngine.unparkEl(dragBall);

    // 验证 ui.js 同侧边缘与伴侣 112px 高悬浮胶囊重叠时自动上下避让 + data-rm-tool-menu 防误吸标记 + 纯享阅读/工作台联动让位
    const ui = await import('../modules/ui.js');
    mockDocument.querySelectorAll = (sel) => (String(sel).includes('#stm-float-capsule') ? [stmCapsule] : []);
    const dodgedTop = ui.dodgeOverlappingNativeControls(366, 360, 24, 38, 56, 780);
    const stillOverlapsStm = Math.min(dodgedTop + 38, 452) - Math.max(dodgedTop, 340) > 0;
    assert.equal(stillOverlapsStm, false, `同侧悬浮球 (${dodgedTop}..${dodgedTop + 38}) 必须自动避让伴侣胶囊 (340..452)`);

    ui.buildUI();
    assert.equal(ui. healStMateClutterResidueOnSelf !== undefined, true);
    const stateMod = await import('../modules/state.js');
    assert.equal(stateMod.dom.rootEl.getAttribute('data-rm-tool-menu'), 'st-glass-dock', '根容器必须声明 data-rm-tool-menu 防止被伴侣列为野生挂件或拖动误吸');
    assert.equal(stateMod.dom.orbEl.getAttribute('data-rm-tool-menu'), 'st-glass-dock', '主悬浮球必须声明 data-rm-tool-menu');

    // 模拟伴侣开启顶部工作台（如「连接站子」API 抽屉）与沉浸纯享阅读模式
    bodyEl.classList.add('stm-dock-open');
    ui.syncOrbNativeModalYield();
    assert.equal(stateMod.dom.orbEl.getAttribute('data-modal-yield'), 'true', '伴侣展开顶部工作台时悬浮球应自动半透让位点击');
    bodyEl.classList.remove('stm-dock-open');

    bodyEl.classList.add('stm-pure-reading');
    ui.syncOrbNativeModalYield();
    assert.equal(stateMod.dom.orbEl.getAttribute('data-stm-reading-hide'), 'true', '伴侣开启纯享阅读模式时悬浮球应同步隐身');
    bodyEl.classList.remove('stm-pure-reading');
    ui.syncOrbNativeModalYield();
    assert.equal(stateMod.dom.orbEl.getAttribute('data-stm-reading-hide'), null, '退出纯享阅读后悬浮球应立即恢复显示');

    // 7. v3.0.11 真机报告回归：
    // (a) 历史误收的 div.stm-float-track 在 purgeRememberedPanelEntries 时自动清除
    stateMod.state.savedBalls['div.stm-float-track'] = { sig: 'div.stm-float-track', tag: 'div', classSelector: '.stm-float-track' };
    stateMod.state.order.push('div.stm-float-track');
    scanner.purgeRememberedPanelEntries();
    assert.equal(Boolean(stateMod.state.savedBalls['div.stm-float-track']), false, '应自动清洗历史残留的 div.stm-float-track 指纹');
    assert.equal(stateMod.state.order.includes('div.stm-float-track'), false, '应同步从排序列表移除 div.stm-float-track');

    // (b) 酒馆原生 #bg1 (z-index: -1) 绝不误报 WARN_INVISIBLE_CLICK_BLOCKER
    const bg1Layer = {
      nodeType: 1,
      tagName: 'DIV',
      id: 'bg1',
      className: '',
      childElementCount: 0,
      _style: { display: 'block', visibility: 'visible', pointerEvents: 'auto', position: 'fixed', opacity: '0', backgroundColor: 'transparent', zIndex: '-1' },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 480, bottom: 982, width: 480, height: 982 }),
      getAttribute: () => null,
      closest: (s) => (String(s).includes('#bg1') ? bg1Layer : null),
      classList: { contains: () => false },
    };
    const bgAudit = auditEnvironmentConflicts({
      doc: { body: { children: [bg1Layer] }, getElementById: () => null, querySelectorAll: () => [], elementsFromPoint: () => [] },
      hostWin: { innerWidth: 480, innerHeight: 982, getComputedStyle: (n) => n._style },
      viewport: { vw: 480, vh: 982 },
      inventory: { extensions: [], enabledExtensions: [], tavernScripts: [], enabledTavernScripts: [], containingBlockIssues: [], customThemes: [] },
      externalErrors: [],
    });
    assert.equal(bgAudit.issues.some((i) => i.code === 'WARN_INVISIBLE_CLICK_BLOCKER'), false, '#bg1 负层级背景层不得误报透明点击劫持遮罩');

    // (c) /scripts/i18n.js 中的 translateElement 报错应归因给酒馆本体，不得误栽赃给 translate 扩展
    const i18nOwner = attributeErrorToOwner({
      filename: 'http://127.0.0.1:8000/scripts/i18n.js',
      stack: 'TypeError: Cannot read properties of null (reading \'split\')\n    at translateElement (http://127.0.0.1:8000/scripts/i18n.js:154:51)',
      message: 'Uncaught TypeError: Cannot read properties of null (reading \'split\')',
    }, {
      extensions: [{ id: 'ext:translate', source: { pluginId: 'translate' }, metadata: { title: 'translate' }, state: { enabled: true } }],
      tavernScripts: [],
    });
    assert.equal(i18nOwner.kind, 'sillytavern-core', 'scripts/i18n.js 报错应精准归属于酒馆本体而非 translate 扩展');

    // (d) 首字母缩写前缀匹配：div#om-fab-main 应自动归属到 third-party/Outfit-Manager
    const omNode = makeMockEl('DIV', { id: 'om-fab-main' });
    const omOwner = attributeDomNodeOwner(omNode, {
      extensions: [{ id: 'ext:third-party/Outfit-Manager', source: { pluginId: 'third-party/Outfit-Manager' }, metadata: { title: 'Outfit-Manager' }, state: { enabled: true } }],
      tavernScripts: [],
    });
    assert.equal(omOwner.id, 'third-party/Outfit-Manager', 'div#om-fab-main 应匹配首字母缩写归属至 Outfit-Manager');

    // 8. v3.0.12 诊断中心「自检无故障自动关闭报错提醒」回归：
    const diagMod = await import('../modules/diagnostics.js');
    // (a) 酒馆本体 scripts/i18n.js 噪音不再记入外部脚本报错池
    const extErrBefore = stateMod.diagExternalErrors.length;
    diagMod.recordExternalScriptError(
      'http://127.0.0.1:8000/scripts/i18n.js',
      "Uncaught TypeError: Cannot read properties of null (reading 'split')",
      "TypeError: Cannot read properties of null (reading 'split')\n    at translateElement (http://127.0.0.1:8000/scripts/i18n.js:154:51)",
      'http://127.0.0.1:8000/scripts/i18n.js:154:51'
    );
    assert.equal(stateMod.diagExternalErrors.length, extErrBefore, '酒馆本体 i18n 控制台噪音不应写入扩展报错提醒池');

    // (b) 模拟曾经留下过一条历史偶发报错与历史未找到图标 info 备注，实时自检无故障时自动清退报错角标并隐藏常规提醒卡片
    stateMod.diagRuntimeErrors.push({
      ts: Date.now() - 5000,
      time: new Date().toISOString(),
      code: 'ERR_TRANSIENT',
      scope: 'boot',
      message: 'transient boot warning',
      stack: '',
    });
    stateMod.state.savedBalls['div#offline-old-ball'] = { sig: 'div#offline-old-ball', elementId: 'offline-old-ball', label: '离线旧球' };
    stateMod.dom.diagBtn.classList.add('has-diag-error');

    const diagHost = makeMockEl('DIV');
    diagMod.renderDiagnosticsPanelContent(diagHost, { inHub: true, clearIfHealthy: true });
    assert.equal(stateMod.diagRuntimeErrors.length, 0, '实时 DOM 无故障时应自动清退已恢复的历史偶发报错记录');
    assert.equal(stateMod.dom.diagBtn.classList.contains('has-diag-error'), false, '自检无异常后应自动熄灭顶栏红色报错角标');
    assert.equal(stateMod.dom.diagBtn.classList.contains('has-diag-warn'), false, '自检无异常后应自动熄灭顶栏黄色提醒角标');
    assert.ok(diagHost.innerHTML.includes('data-diag-healthy-card="1"'), '无故障时应渲染清爽单卡通过状态');
    assert.equal(diagHost.innerHTML.includes('data-diag-info-notes-section="1"'), false, '无故障时常规环境备注提醒卡片应默认自动关闭收起');

    delete stateMod.state.savedBalls['div#offline-old-ball'];
    ui.clearIdleHide();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});

let passed = 0;
for (const t of tests) {
  try {
    await t.fn();
    passed++;
    console.log(`PASS: ${t.name}`);
  } catch (err) {
    console.error(`FAIL: ${t.name}`);
    console.error(err);
    process.exitCode = 1;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} P6 tests passed.`);
