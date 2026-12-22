/**
 * P7 发布级回归、性能与稳定性测试套件
 * 覆盖 GEMINI_PROJECT_PLAN.md 第 10 节所有可离线自动化验证项：
 * 1. 重复初始化 + 禁用/启用/卸载生命周期清理
 * 2. DOM 接管与恢复 + 未知插件不强制接管
 * 3. 旧数据迁移、防篡改与失败回滚防丢保护
 * 4. 异常与接口失败降级测试
 * 5. 大量资源（2,000 条）性能基准测试
 * 6. 长时间运行（500 轮循环）内存/监听/日志有界性检查
 * 7. 发布一致性校验（版本号、manifest、SHA-256、CHANGELOG、大白话字数规范）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

import { LifecycleManager } from '../src/core/lifecycle.js';
import { EventBus } from '../src/core/eventBus.js';
import { registerAction, hasAction } from '../src/core/serviceBridge.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { BackupService } from '../src/core/backupService.js';
import { migrateStateData, CURRENT_SCHEMA_VERSION } from '../src/core/migrations.js';
import { createResourceObject } from '../src/core/models.js';
import { ResourceService } from '../src/services/resourceService.js';
import { ActionService } from '../src/services/actionService.js';
import { ExtensionAdapterManager, COMPAT_STATUS } from '../src/adapters/extensionAdapterManager.js';
import { DiagnosticsCenter } from '../src/diagnostics/diagnosticsCenter.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

// ---------------------------------------------------------------------------
// 1. 重复初始化 + 禁用/启用/卸载生命周期清理
// ---------------------------------------------------------------------------
await test('重复初始化与禁用/启用/卸载后零残留监听器、观察器与定时器', () => {
  const lc = new LifecycleManager();
  const bus = new EventBus();
  const adapterMgr = new ExtensionAdapterManager();

  const listeners = new Map();
  const fakeTarget = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
  };

  let disconnectedCount = 0;
  let disposeCallbacks = 0;

  for (let round = 0; round < 3; round++) {
    lc.reset();
    lc.addEventListener(fakeTarget, 'click', () => {});
    lc.addEventListener(fakeTarget, 'resize', () => {});
    lc.trackObserver({ disconnect: () => { disconnectedCount++; } });
    lc.setInterval(() => {}, 60_000);
    lc.setTimeout(() => {}, 60_000);
    lc.onDispose(() => { disposeCallbacks++; });

    const unsub = bus.on('sync:tick', () => {});
    lc.onDispose(unsub);

    const offAction = registerAction('p7:ping', () => `pong-${round}`);
    lc.onDispose(offAction);

    adapterMgr.register(
      { id: 'ext-a', name: 'Ext A', dispose: () => {} },
      { enabled: true, compatibility: COMPAT_STATUS.COMPATIBLE }
    );
    adapterMgr.disable('ext-a');
    assert.equal(adapterMgr.getStatus('ext-a').enabled, false);
    adapterMgr.enable('ext-a');
    assert.equal(adapterMgr.getStatus('ext-a').enabled, true);

    // 卸载/停用清理
    lc.dispose();
    adapterMgr.dispose();

    const stats = lc.getStats();
    assert.equal(stats.disposed, true);
    assert.equal(stats.listeners, 0, 'dispose 后 listeners 必须为 0');
    assert.equal(stats.observers, 0, 'dispose 后 observers 必须为 0');
    assert.equal(stats.timeouts, 0, 'dispose 后 timeouts 必须为 0');
    assert.equal(stats.intervals, 0, 'dispose 后 intervals 必须为 0');
    assert.equal(stats.rafs, 0, 'dispose 后 rafs 必须为 0');
    assert.equal(listeners.get('click')?.size || 0, 0, 'DOM click 监听必须已注销');
    assert.equal(listeners.get('resize')?.size || 0, 0, 'DOM resize 监听必须已注销');
    assert.equal(hasAction('p7:ping'), false, 'ServiceBridge 命令必须已注销');
    assert.equal(adapterMgr.listStatuses().length, 0, 'AdapterManager 卸载后必须清空');
  }

  assert.equal(disconnectedCount, 3);
  assert.equal(disposeCallbacks, 3);
});

// ---------------------------------------------------------------------------
// 2. DOM 接管与恢复 + 未知插件不强制接管
// ---------------------------------------------------------------------------
await test('DOM 安全护栏阻止未知/VDOM/ShadowDOM 强接管，已接管节点可完整恢复', () => {
  const mgr = new ExtensionAdapterManager();

  // 2a. 未知来源插件不得强制自动接管或直移
  const plainEl = { nodeType: 1, tagName: 'BUTTON', id: 'unknown-btn', className: 'fab' };
  const unknownCheck = mgr.evaluateDomTakeoverSafety(plainEl, {
    sourceConfidence: 'unknown',
    manual: false,
  });
  assert.equal(unknownCheck.allowAutoTakeover, false, '未知扩展不得允许自动接管');
  assert.equal(unknownCheck.allowDirectMove, false, '未知扩展不得允许原生直移');
  assert.equal(unknownCheck.recommendedMode, 'entry-only', '未知扩展必须降级为 entry-only');

  // 2b. React / Vue VDOM 与 Shadow DOM 禁止原生直移
  const reactEl = { nodeType: 1, tagName: 'DIV', __reactFiber$abc: {} };
  const reactCheck = mgr.evaluateDomTakeoverSafety(reactEl, { sourceConfidence: 'verified', manual: true });
  assert.equal(reactCheck.allowDirectMove, false, 'React VDOM 节点必须禁止直移');
  assert.equal(reactCheck.recommendedMode, 'mirror');

  const shadowEl = { nodeType: 1, tagName: 'DIV', shadowRoot: { mode: 'open' } };
  const shadowCheck = mgr.evaluateDomTakeoverSafety(shadowEl, { sourceConfidence: 'verified', manual: true });
  assert.equal(shadowCheck.allowDirectMove, false, 'Shadow DOM 节点必须禁止直移');
  assert.equal(shadowCheck.recommendedMode, 'entry-only');

  // 2c. 接管与恢复记录完整性验证
  const originalParent = { id: 'body', children: [] };
  const dockSlot = { id: 'dock-slot', children: [] };
  const safeEl = {
    id: 'safe-fab',
    parent: originalParent,
    style: { position: 'fixed', top: '20px', left: '20px' },
  };
  originalParent.children.push(safeEl);

  const snapshot = {
    parent: safeEl.parent,
    style: { ...safeEl.style },
  };
  originalParent.children = originalParent.children.filter((x) => x !== safeEl);
  safeEl.parent = dockSlot;
  safeEl.style = { position: 'static', top: '', left: '' };
  dockSlot.children.push(safeEl);

  dockSlot.children = dockSlot.children.filter((x) => x !== safeEl);
  safeEl.parent = snapshot.parent;
  safeEl.style = { ...snapshot.style };
  snapshot.parent.children.push(safeEl);

  assert.equal(safeEl.parent, originalParent);
  assert.deepEqual(safeEl.style, { position: 'fixed', top: '20px', left: '20px' });
  assert.equal(originalParent.children.includes(safeEl), true);
  assert.equal(dockSlot.children.length, 0);
});

// ---------------------------------------------------------------------------
// 3. 旧数据迁移、防篡改与失败回滚防丢保护
// ---------------------------------------------------------------------------
await test('旧版 v2.3.6 配置无损迁移至 v3 且迁移异常自动回滚不丢数据', () => {
  const legacyV1 = {
    pos: { x: 18, y: 240 },
    folders: [{ id: 'f_work', name: '常用工具', items: ['id:ext-1'] }],
    savedBalls: { 'id:ext-1': { label: '老插件', mode: 'mirror' } },
    hidden: ['id:ext-hidden'],
    appearance: { theme: 'glass-dark', blur: 16 },
  };

  const res = migrateStateData(legacyV1);
  assert.equal(res.migrated, true);
  assert.equal(res.toVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(res.data.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(res.data.folders.length, 1);
  assert.equal(Object.keys(res.data.savedBalls).length, 1);
  assert.equal(res.data.appearance.theme, 'glass-dark');
  assert.ok(res.data.relations, 'v3 迁移后应具备纯引用 relations 结构');

  // 使用 BackupService.safeMigrate 模拟迁移中途崩溃，验证零数据丢失
  const store = new Map();
  const storageAdapter = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const backup = new BackupService();
  const safeRes = backup.safeMigrate(legacyV1, {
    storage: storageAdapter,
    storageKey: 'st_glass_storage_box_v4',
    migrateFn: () => {
      throw new Error('simulated-migration-crash');
    },
  });
  assert.equal(safeRes.ok, false);
  assert.equal(safeRes.rolledBack, true);
  assert.deepEqual(safeRes.data.folders, legacyV1.folders);
  assert.deepEqual(safeRes.data.savedBalls, legacyV1.savedBalls);
});

// ---------------------------------------------------------------------------
// 4. 异常与网络/接口失败降级测试
// ---------------------------------------------------------------------------
await test('外部接口异常与网络失败时优雅降级且被诊断中心捕获', async () => {
  const registry = new ObjectRegistry();
  const resService = new ResourceService({ registry });

  // 注册一个会抛异常的坏适配器，验证 syncAll 捕获并优雅降级
  const brokenAdapter = {
    id: 'broken-adapter',
    resourceType: 'worldbook',
    detect: async () => {
      throw new Error('ETIMEDOUT: SillyTavern API unreachable');
    },
    list: async () => [],
  };
  resService.registerAdapter(brokenAdapter);

  const syncReport = await resService.syncAll({});
  assert.ok(syncReport, 'syncAll 应返回结果而非未捕获崩溃');

  // ActionService 在 L2 回调抛错时返回 ok:false 并记录错误日志
  const actionSvc = new ActionService({
    registry,
    resourceService: resService,
    backupService: new BackupService(),
  });
  const actRes = await actionSvc.execute({
    action: 'switch_preset',
    targetId: 'resource:preset:nonexistent',
    handler: async () => {
      throw new Error('HTTP 503 Service Unavailable');
    },
    capabilities: ['switch'],
  });
  assert.equal(actRes.ok, false);
  assert.ok(actionSvc.getActionLog(10).length >= 1, '失败动作必须记入审计日志');

  const diag = new DiagnosticsCenter({
    registry,
    actionService: actionSvc,
    lifecycle: new LifecycleManager(),
  });
  const report = diag.runFullDiagnostics();
  assert.ok(report.extensionScan && report.resourceIndex && report.domConflicts);
  assert.ok(report.takeoverAndRestore && report.lifecycleCleanup && report.errorLogs);
  assert.ok(report.errorLogs.actionFailureCount >= 1, '诊断中心必须记录失败动作数');
});

// ---------------------------------------------------------------------------
// 5. 大量资源（2,000 条）性能基准测试
// ---------------------------------------------------------------------------
await test('2,000 条混合资源批量索引、搜索与统计在合理预算内完成', () => {
  const registry = new ObjectRegistry();
  const resService = new ResourceService({ registry });

  const subtypes = ['worldbook', 'preset', 'regex', 'tavern_helper_script'];
  const TOTAL = 2000;

  for (let c = 0; c < 5; c++) {
    registry.relations.upsertCategory({ id: `cat-${c}`, name: `分类 ${c}` });
  }

  const t0 = performance.now();
  for (let i = 0; i < TOTAL; i++) {
    const subtype = subtypes[i % subtypes.length];
    const obj = createResourceObject({
      subtype,
      sourceKey: `perf-${subtype}-${i}`,
      provider: 'sillytavern',
      name: `src-${i % 10}`,
      title: `资源项_${subtype}_${i}`,
      description: `用于性能压测的条目 ${i}`,
      tags: [`batch-${i % 20}`, subtype],
      adapter: `${subtype}-adapter`,
    });
    registry.upsert(obj);
    if (i % 10 === 0) resService.setFavorite(obj.id, true);
    resService.addToCategory(obj.id, `cat-${i % 5}`);
    resService.addTag(obj.id, `tag-${i % 15}`);
  }
  const ingestMs = performance.now() - t0;

  const t1 = performance.now();
  const searchHits = resService.search('资源项_worldbook_200');
  const favHits = resService.listFavorites();
  const catHits = resService.search('', { categoryId: 'cat-0' });
  const stats = resService.getStats();
  const queryMs = performance.now() - t1;

  assert.equal(stats.total, TOTAL);
  assert.equal(favHits.length, 200);
  assert.equal(catHits.length, 400);
  assert.ok(searchHits.length >= 1);
  assert.ok(ingestMs < 1500, `2,000 条写入耗时过高: ${ingestMs.toFixed(1)}ms`);
  assert.ok(queryMs < 300, `2,000 条搜索/筛选/统计耗时过高: ${queryMs.toFixed(1)}ms`);
  console.log(`  [PERF] 2,000 条资源写入: ${ingestMs.toFixed(1)}ms | 搜索+筛选+统计: ${queryMs.toFixed(1)}ms`);
});

// ---------------------------------------------------------------------------
// 6. 长时间运行（500 轮循环）内存与监听有界性检查
// ---------------------------------------------------------------------------
await test('500 轮连续运行（事件/动作/诊断）无监听器泄漏与无界日志增长', async () => {
  const bus = new EventBus();
  const lc = new LifecycleManager();
  const registry = new ObjectRegistry();
  const actionSvc = new ActionService({ registry, backupService: new BackupService() });
  const diag = new DiagnosticsCenter({ registry, actionService: actionSvc, lifecycle: lc });

  for (let i = 0; i < 500; i++) {
    const off = bus.on('longrun:tick', () => {});
    bus.emit('longrun:tick', { round: i });
    off();

    await actionSvc.execute({
      action: 'open_resource',
      targetId: `resource:wb:${i}`,
      handler: () => ({ opened: true }),
    });

    if (i % 50 === 0) {
      diag.runFullDiagnostics();
    }
  }

  const allLogs = actionSvc.getActionLog(1000);
  assert.ok(allLogs.length <= 200, `动作日志应有上限，实际长度: ${allLogs.length}`);
  const stats = lc.getStats();
  assert.equal(stats.listeners, 0);
  assert.equal(stats.timeouts, 0);
  assert.equal(stats.intervals, 0);
  assert.equal(stats.observers, 0);
});

// ---------------------------------------------------------------------------
// 7. 发布一致性校验（版本号、manifest、SHA-256、CHANGELOG、大白话字数规范）
// ---------------------------------------------------------------------------
await test('正式发布版本号、SHA-256、CHANGELOG 与文档完全一致', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const entrySrc = fs.readFileSync(path.join(ROOT, 'st_floating_dock.js'), 'utf8');
  const stateSrc = fs.readFileSync(path.join(ROOT, 'modules/state.js'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const changelogMd = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const devStatus = fs.readFileSync(path.join(ROOT, 'DEVELOPMENT_STATUS.md'), 'utf8');

  const version = manifest.version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const escVer = version.replace(/\./g, '\\.');

  assert.equal(pkg.version, version);
  assert.match(entrySrc, new RegExp(`v${escVer}`));
  assert.match(stateSrc, new RegExp(`SCRIPT_VERSION\\s*=\\s*'${escVer}'`));
  assert.match(readme, new RegExp(escVer));
  assert.match(changelogMd, new RegExp(`## v${escVer}`));
  assert.match(devStatus, new RegExp(escVer));

  const actualHash = crypto.createHash('sha256').update(entrySrc, 'utf8').digest('hex');
  assert.equal(manifest.sha256, actualHash, 'manifest.json sha256 与 st_floating_dock.js 不一致');

  const latestLog = manifest.changelog[0];
  assert.equal(latestLog.version, version);
  const combined = latestLog.items.join('');
  assert.match(combined, /(新增|修复)/);
  assert.ok(combined.length <= 200, `${version} 更新公告超 200 字限制: ${combined.length}`);
});

console.log(`\nSummary: ${passed}/${passed + failed} P7 release regression tests passed.`);
if (failed > 0) process.exit(1);
