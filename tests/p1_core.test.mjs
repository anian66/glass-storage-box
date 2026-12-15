import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { EventBus } from '../src/core/eventBus.js';
import { LifecycleManager } from '../src/core/lifecycle.js';
import { CURRENT_SCHEMA_VERSION, LEGACY_BACKUP_SUFFIX, detectSchemaVersion, migrateStateData } from '../src/core/migrations.js';
import { loadMigratedState, writeJsonStorage } from '../src/core/storage.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { registerActions, invokeAction, clearActions, hasAction } from '../src/core/serviceBridge.js';
import { createLogger, setLogLevel, setErrorSink, safeCall } from '../src/core/logger.js';
import { isElParked } from '../src/core/domGuards.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function listJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'tests') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('所有 JS 文件语法检查通过 (node --check)', () => {
  const files = listJsFiles(repoRoot);
  assert.ok(files.length >= 14, `期望至少 14 个 JS 文件，实际 ${files.length}`);
  for (const f of files) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
});

test('全仓库 ES Module 静态导入图零循环依赖', () => {
  const files = listJsFiles(repoRoot);
  const graph = new Map();
  const importRe = /import\s+(?:[\s\S]*?)\s+from\s+['"](.+?)['"]/g;

  for (const f of files) {
    const rel = path.relative(repoRoot, f);
    const txt = fs.readFileSync(f, 'utf8');
    const deps = [];
    for (const m of txt.matchAll(importRe)) {
      const spec = m[1];
      if (spec.startsWith('.')) {
        const target = path.relative(repoRoot, path.resolve(path.dirname(f), spec));
        deps.push(target);
      }
    }
    graph.set(rel, deps);
  }

  const visited = new Set();
  const stack = new Set();
  const cycles = [];

  function dfs(node, trail) {
    visited.add(node);
    stack.add(node);
    for (const dep of graph.get(node) || []) {
      if (stack.has(dep)) {
        cycles.push([...trail, dep]);
      } else if (!visited.has(dep)) {
        dfs(dep, [...trail, dep]);
      }
    }
    stack.delete(node);
  }

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node, [node]);
  }

  assert.deepEqual(cycles, [], `检测到循环依赖: ${JSON.stringify(cycles)}`);
});

test('版本号与 manifest.json SHA-256 校验一致', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'manifest.json'), 'utf8'));
  const entryBytes = fs.readFileSync(path.join(repoRoot, 'st_floating_dock.js'));
  const sha = crypto.createHash('sha256').update(entryBytes).digest('hex');
  assert.equal(manifest.sha256, sha, 'manifest.json sha256 与 st_floating_dock.js 不一致');

  const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
  const entryText = entryBytes.toString('utf8');
  const stateText = fs.readFileSync(path.join(repoRoot, 'modules/state.js'), 'utf8');
  assert.ok(readme.includes(`v${manifest.version}`), 'README.md 版本号不一致');
  assert.ok(entryText.includes(`v${manifest.version}`), 'st_floating_dock.js 注释版本号不一致');
  assert.ok(stateText.includes(`SCRIPT_VERSION = '${manifest.version}'`), 'state.js SCRIPT_VERSION 不一致');
});

test('EventBus 发布/订阅、once 与异常隔离', () => {
  const bus = new EventBus();
  const seen = [];
  setLogLevel('silent');
  bus.on('evt', () => { throw new Error('boom'); });
  const off = bus.on('evt', (v) => seen.push(`on:${v}`));
  bus.once('evt', (v) => seen.push(`once:${v}`));

  bus.emit('evt', 1);
  bus.emit('evt', 2);
  off();
  bus.emit('evt', 3);

  assert.deepEqual(seen, ['on:1', 'once:1', 'on:2']);
  bus.clear();
  assert.equal(bus.listenerCount('evt'), 0);
});

test('LifecycleManager 统一注销监听器、观察器、定时器与 AbortController', () => {
  const lm = new LifecycleManager(globalThis);
  let observerDisconnected = false;
  let listenerRemoved = false;
  let disposeCalled = 0;

  const fakeTarget = {
    addEventListener() {},
    removeEventListener() { listenerRemoved = true; },
  };
  lm.addEventListener(fakeTarget, 'click', () => {});
  lm.trackObserver({ disconnect() { observerDisconnected = true; } });
  const ctrl = lm.createAbortController();
  lm.setTimeout(() => {}, 60000);
  lm.setInterval(() => {}, 60000);
  lm.onDispose(() => { disposeCalled += 1; });

  assert.equal(lm.getStats().observers, 1);
  assert.equal(lm.getStats().listeners, 1);

  lm.dispose();
  lm.dispose(); // 幂等

  assert.equal(observerDisconnected, true);
  assert.equal(listenerRemoved, true);
  assert.equal(ctrl.signal.aborted, true);
  assert.equal(disposeCalled, 1);
  assert.equal(lm.getStats().timeouts, 0);
  assert.equal(lm.getStats().intervals, 0);
});

test('Migrations & Storage 兼容旧版 v2.3.6 数据并自动备份与幂等迁移', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const legacyData = {
    side: 'left',
    topRatio: 0.5,
    order: ['button#test-fab'],
    savedBalls: { 'button#test-fab': { elementId: 'test-fab' } },
    folders: [{ id: 'f1', name: '常用' }],
    appearance: { mode: 'dark', blur: 18 },
  };
  writeJsonStorage(mockStorage, 'st_glass_storage_box_v4', legacyData);
  assert.equal(detectSchemaVersion(legacyData), 1);

  const first = loadMigratedState(mockStorage, 'st_glass_storage_box_v4', (d) => d);
  assert.equal(first.migrated, true);
  assert.equal(first.fromVersion, 1);
  assert.equal(first.toVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(first.backedUp, true);
  assert.ok(mockStorage.getItem(`st_glass_storage_box_v4${LEGACY_BACKUP_SUFFIX}`));
  assert.deepEqual(first.state.order, ['button#test-fab']);
  assert.equal(first.state.schemaVersion, CURRENT_SCHEMA_VERSION);

  // 第二次加载应为幂等，不重复迁移
  const second = loadMigratedState(mockStorage, 'st_glass_storage_box_v4', (d) => d);
  assert.equal(second.migrated, false);
  assert.equal(second.fromVersion, CURRENT_SCHEMA_VERSION);
});

test('ObjectRegistry 注册、更新、筛选、注销与事件通知', () => {
  const bus = new EventBus();
  const events = [];
  bus.on('registry:added', (e) => events.push(`add:${e.id}`));
  bus.on('registry:updated', (e) => events.push(`upd:${e.id}`));
  bus.on('registry:removed', (e) => events.push(`rem:${e.id}`));

  const reg = new ObjectRegistry(bus);
  reg.register({ id: 'floating:a', type: 'floating-ui', subtype: 'ball' });
  reg.register({ id: 'floating:a', type: 'floating-ui', subtype: 'island' });
  reg.register({ id: 'resource:wb1', type: 'resource', subtype: 'worldbook' });

  assert.equal(reg.size, 2);
  assert.equal(reg.list({ type: 'resource' }).length, 1);
  assert.equal(reg.unregister('floating:a'), true);
  assert.deepEqual(events, ['add:floating:a', 'upd:floating:a', 'add:resource:wb1', 'rem:floating:a']);
});

test('ServiceBridge 命令注册与清理、Logger 错误下沉、domGuards 谓词', () => {
  clearActions();
  const off = registerActions({ 'math:add': (a, b) => a + b });
  assert.equal(hasAction('math:add'), true);
  assert.equal(invokeAction('math:add', 2, 3), 5);
  off();
  assert.equal(hasAction('math:add'), false);

  const sunk = [];
  setLogLevel('silent');
  setErrorSink((scope, msg) => sunk.push(`${scope}:${msg}`));
  createLogger('test').error('sample');
  setErrorSink(null);
  assert.deepEqual(sunk, ['test:sample']);
  assert.equal(safeCall('test', () => { throw new Error('x'); }, 'fallback'), 'fallback');

  const fakeEl = {
    nodeType: 1,
    classList: { contains: (c) => c === 'st-dock-parked' },
    getAttribute: () => null,
  };
  assert.equal(isElParked(fakeEl), true);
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
console.log(`\nSummary: ${passed}/${tests.length} tests passed.`);
