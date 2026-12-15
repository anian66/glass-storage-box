import assert from 'node:assert/strict';

import { EventBus } from '../src/core/eventBus.js';
import { RelationStore } from '../src/core/relations.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { RESOURCE_SUBTYPES } from '../src/core/models.js';
import { ResourceService } from '../src/services/resourceService.js';
import { WorldbookAdapter } from '../src/adapters/worldbookAdapter.js';
import { PresetAdapter } from '../src/adapters/presetAdapter.js';
import { RegexAdapter } from '../src/adapters/regexAdapter.js';
import { TavernHelperAdapter } from '../src/adapters/tavernHelperAdapter.js';

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function createHarness() {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);
  const svc = new ResourceService({ registry: reg, bus });
  return { bus, rel, reg, svc };
}

test('WorldbookAdapter: 发现索引、快捷打开、新增/改名/删除检测且保留用户收藏', async () => {
  const { svc, bus } = createHarness();
  svc.registerAdapter(new WorldbookAdapter());

  const opened = [];
  const renamedEvents = [];
  bus.on('registry:renamed', (e) => renamedEvents.push(`${e.oldTitle}->${e.newTitle}`));

  const worldList = [
    { id: 'wb-1', name: '中世纪设定' },
    { id: 'wb-2', name: '现代都市' },
  ];
  const ctx = {
    stContext: {
      worldNames: worldList,
      openWorldInfoEditor: async (name) => opened.push(name),
    },
    doc: null,
  };

  const s1 = await svc.syncAdapter('worldbook-adapter', ctx);
  assert.equal(s1.ok, true);
  assert.equal(s1.added, 2);

  const books = svc.listBySubtype(RESOURCE_SUBTYPES.WORLDBOOK);
  assert.equal(books.length, 2);
  const wb1 = books.find((b) => b.source.sourceKey === 'wb-1');
  svc.setFavorite(wb1.id, true);
  svc.addToCategory(wb1.id, 'cat-lore');

  // 快捷打开并记录最近使用
  const openRes = await svc.openResource(wb1.id, ctx);
  assert.equal(openRes.ok, true);
  assert.deepEqual(opened, ['中世纪设定']);
  assert.equal(svc.listRecent(5)[0].id, wb1.id);

  // 改名 wb-1、删除 wb-2、新增 wb-3
  ctx.stContext.worldNames = [
    { id: 'wb-1', name: '中世纪高魔设定' },
    { id: 'wb-3', name: '赛博朋克' },
  ];
  const s2 = await svc.syncAdapter('worldbook-adapter', ctx);
  assert.equal(s2.added, 1);
  assert.equal(s2.updated, 1);
  assert.equal(s2.disappeared, 1);
  assert.deepEqual(renamedEvents, ['中世纪设定->中世纪高魔设定']);

  // wb-1 改名后 ID、收藏和分类均保留
  const updatedWb1 = svc.listBySubtype(RESOURCE_SUBTYPES.WORLDBOOK).find((b) => b.id === wb1.id);
  assert.equal(updatedWb1.metadata.title, '中世纪高魔设定');
  assert.equal(updatedWb1.state.favorite, true);
  assert.deepEqual(updatedWb1.state.categoryIds, ['cat-lore']);
});

test('PresetAdapter: 索引预设、标识当前激活预设、仅通过官方接口安全切换', async () => {
  const { svc } = createHarness();
  svc.registerAdapter(new PresetAdapter());

  let active = 'Default';
  const ctx = {
    stContext: {
      getPresetManager: () => ({
        apiId: 'openai',
        getAllPresets: () => ['Default', 'Creative-RP', 'Coding'],
        getSelectedPresetName: () => active,
        selectPreset: async (name) => { active = name; },
      }),
    },
    doc: null,
  };

  await svc.syncAdapter('preset-adapter', ctx);
  const presets = svc.listBySubtype(RESOURCE_SUBTYPES.PRESET);
  assert.equal(presets.length, 3);
  assert.equal(svc.getStats().activePreset, 'Default');

  const target = presets.find((p) => p.metadata.title === 'Creative-RP');
  const sw = await svc.executeAction(target.id, 'switch', {}, ctx);
  assert.equal(sw.ok, true);
  assert.equal(active, 'Creative-RP');

  // 无官方 selectPreset 接口时拒绝切换（绝不篡改内部对象）
  const readOnlyCtx = {
    stContext: {
      getPresetManager: () => ({
        getAllPresets: () => ['Default'],
        getSelectedPresetName: () => 'Default',
      }),
    },
    doc: null,
  };
  const denied = await svc.executeAction(target.id, 'switch', {}, readOnlyCtx);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'official-switch-api-unavailable');
});

test('RegexAdapter: 索引启用状态、跳转原生管理界面、修改/删除强制 L3 授权', async () => {
  const { svc } = createHarness();
  svc.registerAdapter(new RegexAdapter());

  let scrolled = false;
  let extClicked = false;
  const ctx = {
    stContext: {
      extensionSettings: {
        regex: [
          { id: 'rx-1', scriptName: '清除思考标签', findRegex: '<think>.*?</think>', disabled: false },
          { id: 'rx-2', scriptName: '状态栏美化', findRegex: '\\[status\\]', disabled: true },
        ],
      },
    },
    doc: {
      getElementById: (id) => {
        if (id === 'regex_container') return { scrollIntoView: () => { scrolled = true; } };
        if (id === 'extensions-settings-button') return { click: () => { extClicked = true; } };
        return null;
      },
    },
  };

  await svc.syncAdapter('regex-adapter', ctx);
  const rules = svc.listBySubtype(RESOURCE_SUBTYPES.REGEX);
  assert.equal(rules.length, 2);
  const rx1 = rules.find((r) => r.source.sourceKey === 'rx-1');
  const rx2 = rules.find((r) => r.source.sourceKey === 'rx-2');
  assert.equal(rx1.state.enabled, true);
  assert.equal(rx2.state.enabled, false);

  const openRes = await svc.openResource(rx1.id, ctx);
  assert.equal(openRes.ok, true);
  assert.equal(scrolled, true);
  assert.equal(extClicked, true);

  // 未授权禁止删除或修改
  const denyDel = await svc.executeAction(rx1.id, 'delete', {}, ctx);
  assert.equal(denyDel.ok, false);
  assert.equal(denyDel.reason, 'requires-explicit-authorization');

  let executed = false;
  const okDel = await svc.executeAction(rx1.id, 'delete', {
    authorized: true,
    authorizedExecutor: async () => { executed = true; },
  }, ctx);
  assert.equal(okDel.ok, true);
  assert.equal(executed, true);
});

test('TavernHelperAdapter: 仅索引结构化脚本（拒绝模糊推断），仅官方接口支持时执行/切换', async () => {
  const { svc } = createHarness();
  svc.registerAdapter(new TavernHelperAdapter());

  const toggled = [];
  const ctx = {
    tavernHelper: {
      getScripts: () => [
        { id: 'th-1', name: '自动总结脚本', scope: 'global', enabled: true },
        { name: '无ID非法条目' }, // 必须被跳过，不做模糊推断
        'loose-string-entry',     // 必须被跳过
      ],
      setScriptEnabled: async (id, val) => toggled.push([id, val]),
    },
    stContext: null,
    doc: null,
  };

  await svc.syncAdapter('tavern-helper-adapter', ctx);
  const scripts = svc.listBySubtype(RESOURCE_SUBTYPES.TAVERN_HELPER_SCRIPT);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].metadata.title, '自动总结脚本');
  assert.equal(scripts[0].metadata.extra.scope, 'global');
  assert.equal(scripts[0].capabilities.includes('toggle'), true);
  assert.equal(scripts[0].capabilities.includes('run'), false);

  const tRes = await svc.executeAction(scripts[0].id, 'toggle', { enabled: false }, ctx);
  assert.equal(tRes.ok, true);
  assert.deepEqual(toggled, [['th-1', false]]);

  const rRes = await svc.executeAction(scripts[0].id, 'run', {}, ctx);
  assert.equal(rRes.ok, false);
  assert.equal(rRes.reason, 'official-run-api-unavailable');
});

test('ResourceService: 全局搜索、分类标签收藏筛选与资源统计', async () => {
  const { svc } = createHarness();
  svc.registerDefaultAdapters();

  const ctx = {
    stContext: {
      worldNames: [{ id: 'w1', name: '魔法世界书' }],
      getPresetManager: () => ({
        getAllPresets: () => ['魔导预设'],
        getSelectedPresetName: () => '魔导预设',
      }),
      extensionSettings: {
        regex: [{ id: 'r1', scriptName: '魔法高亮正则', disabled: false }],
      },
    },
    tavernHelper: {
      getScripts: () => [{ id: 's1', name: '战斗计算脚本', scope: 'character', enabled: true }],
    },
    doc: null,
  };

  const results = await svc.syncAll(ctx);
  assert.equal(results.length, 4);
  assert.equal(results.every((r) => r.ok), true);

  const magicHits = svc.search('魔法');
  assert.equal(magicHits.length, 2); // 世界书 + 正则

  const wb = magicHits.find((x) => x.subtype === RESOURCE_SUBTYPES.WORLDBOOK);
  svc.addTag(wb.id, '常用设定');
  svc.setFavorite(wb.id, true);
  assert.equal(svc.search('', { tag: '常用设定', favoriteOnly: true }).length, 1);

  const stats = svc.getStats();
  assert.equal(stats.total, 4);
  assert.equal(stats.available, 4);
  assert.equal(stats.favorites, 1);
  assert.equal(stats.activePreset, '魔导预设');
  assert.equal(stats.bySubtype.worldbook, 1);
  assert.equal(stats.bySubtype.preset, 1);
  assert.equal(stats.bySubtype.regex, 1);
  assert.equal(stats.bySubtype['tavern-helper-script'], 1);

  svc.dispose();
  assert.equal(svc.listAdapters().length, 0);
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
console.log(`\nSummary: ${passed}/${tests.length} P3 tests passed.`);
