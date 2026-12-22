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
