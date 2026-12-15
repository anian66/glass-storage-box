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
