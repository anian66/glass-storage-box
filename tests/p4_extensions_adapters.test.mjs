import assert from 'node:assert/strict';

import { EventBus } from '../src/core/eventBus.js';
import { RelationStore } from '../src/core/relations.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { OBJECT_TYPES, FLOATING_SUBTYPES, createFloatingUiObject } from '../src/core/models.js';
import { BaseAdapter } from '../src/adapters/baseAdapter.js';
import { ExtensionAdapterManager, COMPAT_STATUS } from '../src/adapters/extensionAdapterManager.js';
import { ExtensionService } from '../src/services/extensionService.js';
import { scanInstalledExtensions, attributeDomToExtension, inferFloatingUiSubtype } from '../src/scanners/extensionScanner.js';

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function createHarness() {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);
  const mgr = new ExtensionAdapterManager();
  const svc = new ExtensionService({ registry: reg, adapterManager: mgr, bus });
  return { bus, rel, reg, mgr, svc };
}

test('扫描已安装扩展元数据，仅在存在可靠来源时识别启用状态', () => {
  const ctxWithReliable = {
    stContext: {
      extensions: [
        { id: 'third-party/pet-widget', display_name: '桌宠插件', version: '1.2.0' },
        { id: 'third-party/music-bar', display_name: '音乐条', version: '2.0.0' },
      ],
      extensionSettings: {
        disabledExtensions: ['third-party/music-bar'],
      },
    },
    doc: null,
  };

  const exts = scanInstalledExtensions(ctxWithReliable);
  assert.equal(exts.length, 2);
  const pet = exts.find((e) => e.source.pluginId === 'third-party/pet-widget');
  const music = exts.find((e) => e.source.pluginId === 'third-party/music-bar');
  assert.equal(pet.state.enabled, true);
  assert.equal(music.state.enabled, false);

  // 无可靠 disabledExtensions 或 enabled 字段时，必须返回 null 而不猜测
  const ctxWithoutReliable = {
    stContext: {
      extensions: [{ id: 'third-party/unknown-state', display_name: '未知状态插件' }],
      extensionSettings: {},
    },
    doc: null,
  };
  const exts2 = scanInstalledExtensions(ctxWithoutReliable);
  assert.equal(exts2[0].state.enabled, null);
});

test('DOM 与扩展来源关联、子类型识别，及未知来源自动降级为 entry-only', () => {
  const { svc } = createHarness();
  const installed = scanInstalledExtensions({
    stContext: {
      extensions: [{ id: 'third-party/cool-island', display_name: 'Cool Island' }],
      extensionSettings: { disabledExtensions: [] },
    },
    doc: null,
  });

  // 1. 显式声明 data-extension-id -> high 置信度，可正常接管
  const knownEl = {
    nodeType: 1,
    id: 'cool-island-bar',
    className: 'rd-island',
    getAttribute: (k) => (k === 'data-extension-id' ? 'third-party/cool-island' : null),
  };
  const attr1 = attributeDomToExtension(knownEl, installed);
  assert.equal(attr1.confidence, 'high');
  assert.equal(attr1.pluginId, 'third-party/cool-island');
  assert.equal(inferFloatingUiSubtype(knownEl), FLOATING_SUBTYPES.ISLAND);

  const res1 = svc.inspectAndRegisterFloatingDom(knownEl, { installedExtensions: installed });
  assert.equal(res1.fallbackApplied, false);
  assert.equal(res1.safety.recommendedMode, 'reparent');

  // 2. 来源不明 DOM -> 禁止自动接管，降级为 entry-only
  const unknownEl = {
    nodeType: 1,
    id: 'mystery-box',
    className: 'some-div',
    getAttribute: () => null,
  };
  const res2 = svc.inspectAndRegisterFloatingDom(unknownEl, { installedExtensions: installed });
  assert.equal(res2.attribution.confidence, 'unknown');
  assert.equal(res2.fallbackApplied, true);
  assert.equal(res2.safety.allowAutoTakeover, false);
  assert.equal(res2.safety.recommendedMode, 'entry-only');
});

test('DOM 安全护栏：React/Vue VDOM 禁止直移，Shadow DOM 保护降级 entry-only', () => {
  const { mgr } = createHarness();

  const reactEl = {
    nodeType: 1,
    id: 'react-fab',
    __reactFiber$xyz: {},
    getAttribute: () => null,
  };
  const sReact = mgr.evaluateDomTakeoverSafety(reactEl, { sourceConfidence: 'high' });
  assert.equal(sReact.allowDirectMove, false);
  assert.equal(sReact.recommendedMode, 'mirror');
  assert.ok(sReact.reasons.includes('vdom-framework-managed'));

  const shadowEl = {
    nodeType: 1,
    id: 'shadow-host',
    shadowRoot: { mode: 'open' },
    getAttribute: () => null,
  };
  const sShadow = mgr.evaluateDomTakeoverSafety(shadowEl, { sourceConfidence: 'high' });
  assert.equal(sShadow.allowDirectMove, false);
  assert.equal(sShadow.recommendedMode, 'entry-only');
  assert.ok(sShadow.reasons.includes('shadow-dom-protected'));
});

test('扩展专属 Adapter 生命周期（注册/启用/停用/dispose）与重复接管冲突检测', async () => {
  const { svc, mgr, reg } = createHarness();
  let disposedA = false;

  class PluginAdapterA extends BaseAdapter {
    constructor() { super({ id: 'adapter-a', name: '插件A适配器' }); }
    detect() { return true; }
    async discover() {
      return [createFloatingUiObject({ legacySig: '#shared-fab', title: '共享球A', adapter: this.id })];
    }
    dispose() { super.dispose(); disposedA = true; }
  }

  class PluginAdapterB extends BaseAdapter {
    constructor() { super({ id: 'adapter-b', name: '插件B适配器' }); }
    detect() { return true; }
    async discover() {
      return [createFloatingUiObject({ legacySig: '#shared-fab', title: '共享球B', adapter: this.id })];
    }
  }

  svc.registerExtensionAdapter(new PluginAdapterA(), { enabled: true, compatibility: COMPAT_STATUS.NATIVE });
  svc.registerExtensionAdapter(new PluginAdapterB(), { enabled: true, compatibility: COMPAT_STATUS.COMPATIBLE });

  const syncRes = await svc.scanAndSync({ stContext: { extensions: [] }, doc: null });
  // adapter-a 成功声明 #shared-fab，adapter-b 触发重复接管冲突并被阻止
  assert.equal(syncRes.adapterItemsRegistered, 1);
  assert.equal(syncRes.conflicts.length, 1);
  assert.equal(syncRes.conflicts[0].type, 'duplicate-takeover');
  assert.equal(syncRes.conflicts[0].attemptingAdapter, 'adapter-b');

  // 停用 adapter-a 后释放声明，兼容状态变为 disabled
  svc.disableExtensionAdapter('adapter-a');
  assert.equal(mgr.getStatus('adapter-a').compatibility, COMPAT_STATUS.DISABLED);

  // 重新启用再 dispose
  svc.enableExtensionAdapter('adapter-a');
  assert.equal(mgr.getStatus('adapter-a').compatibility, COMPAT_STATUS.NATIVE);
  svc.dispose();
  assert.equal(disposedA, true);
  assert.equal(reg.list({ type: OBJECT_TYPES.FLOATING_UI }).length, 1);
});

test('用户手动登记自定义入口与兼容报告输出', () => {
  const { svc, reg } = createHarness();
  const res = svc.registerManualEntry({
    title: '快捷打开世界书面板',
    target: '#world_button',
    tags: ['快捷'],
    categoryId: 'cat-quick',
  });
  assert.equal(res.ok, true);
  assert.equal(res.entry.type, OBJECT_TYPES.CUSTOM_ENTRY);
  assert.equal(reg.has(res.entry.id), true);

  const report = svc.getCompatibilityReport();
  assert.equal(report.manualEntriesCount, 1);

  const removed = svc.removeManualEntry(res.entry.id);
  assert.equal(removed.removed, true);
  assert.equal(reg.has(res.entry.id), false);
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
console.log(`\nSummary: ${passed}/${tests.length} P4 tests passed.`);
