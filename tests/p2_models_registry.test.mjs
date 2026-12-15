import assert from 'node:assert/strict';

import { EventBus } from '../src/core/eventBus.js';
import { RelationStore } from '../src/core/relations.js';
import { ObjectRegistry } from '../src/core/registry.js';
import {
  OBJECT_TYPES,
  FLOATING_SUBTYPES,
  RESOURCE_SUBTYPES,
  CUSTOM_ENTRY_SUBTYPES,
  REMOVAL_MODES,
  createExtensionObject,
  createFloatingUiObject,
  createResourceObject,
  createCustomEntryObject,
} from '../src/core/models.js';
import { createStableObjectId, normalizeAlias } from '../src/core/idGenerator.js';
import { CURRENT_SCHEMA_VERSION, migrateStateData } from '../src/core/migrations.js';

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('四类统一对象模型（扩展/悬浮UI/资源/自定义入口）字段结构完整', () => {
  const ext = createExtensionObject({ pluginId: 'third-party/my-ext', name: 'My Ext', enabled: true });
  const ui = createFloatingUiObject({ legacySig: 'button#om-fab', subtype: FLOATING_SUBTYPES.BALL, title: 'OM' });
  const res = createResourceObject({ subtype: RESOURCE_SUBTYPES.WORLDBOOK, sourceKey: 'wb_001', title: '幻想设定集' });
  const custom = createCustomEntryObject({ subtype: CUSTOM_ENTRY_SUBTYPES.SHORTCUT, target: '#open-settings', title: '快捷设置' });

  for (const obj of [ext, ui, res, custom]) {
    assert.equal(typeof obj.id, 'string');
    assert.ok(obj.id.length > 0);
    assert.equal(typeof obj.source.provider, 'string');
    assert.equal(typeof obj.metadata.title, 'string');
    assert.equal(typeof obj.state.available, 'boolean');
    assert.ok(Array.isArray(obj.capabilities));
    assert.equal(typeof obj.adapter, 'string');
    assert.equal(typeof obj.timestamps.created, 'number');
  }

  assert.equal(ext.type, OBJECT_TYPES.EXTENSION);
  assert.equal(ui.type, OBJECT_TYPES.FLOATING_UI);
  assert.equal(res.type, OBJECT_TYPES.RESOURCE);
  assert.equal(res.subtype, 'worldbook');
  assert.equal(custom.type, OBJECT_TYPES.CUSTOM_ENTRY);
});

test('稳定唯一 ID 不依赖显示名称', () => {
  const a = createResourceObject({ subtype: RESOURCE_SUBTYPES.WORLDBOOK, sourceKey: 'wb-stable-key', title: '旧名字' });
  const b = createResourceObject({ subtype: RESOURCE_SUBTYPES.WORLDBOOK, sourceKey: 'wb-stable-key', title: '改名后的新名字' });
  assert.equal(a.id, b.id);

  const c = createStableObjectId({ type: 'extension', subtype: 'third-party', provider: 'sillytavern', identityKey: 'ext-1' });
  const d = createStableObjectId({ type: 'extension', subtype: 'third-party', provider: 'sillytavern', identityKey: 'ext-1' });
  assert.equal(c, d);
});

test('同一对象可出现在多个分类与标签中，且关系表仅保存 ID 引用不复制原始对象', () => {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);

  const wb = reg.upsert(createResourceObject({
    subtype: RESOURCE_SUBTYPES.WORLDBOOK,
    sourceKey: 'wb-multi',
    title: '世界观主书',
  }));

  rel.upsertCategory({ id: 'cat-rp', name: '跑团' });
  rel.upsertCategory({ id: 'cat-common', name: '常用' });
  rel.addObjectToCategory(wb.id, 'cat-rp');
  rel.addObjectToCategory(wb.id, 'cat-common');
  rel.addTag(wb.id, '设定');
  rel.addTag(wb.id, '核心');
  rel.setFavorite(wb.id, true);

  assert.equal(reg.listByCategory('cat-rp').length, 1);
  assert.equal(reg.listByCategory('cat-common').length, 1);
  assert.equal(reg.listByTag('设定').length, 1);
  assert.equal(reg.listFavorites().length, 1);

  // 验证序列化后的关系表只含字符串 ID，不含对象拷贝
  const serialized = rel.toJSON();
  assert.deepEqual(serialized.categories['cat-rp'].itemIds, [wb.id]);
  assert.deepEqual(serialized.categories['cat-common'].itemIds, [wb.id]);
  assert.deepEqual(serialized.favorites, [wb.id]);
  assert.deepEqual(serialized.tags['核心'], [wb.id]);
});

test('对象改名、消失、重新出现与来源变化均保持同一身份与关系引用', () => {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);
  const events = [];

  bus.on('registry:renamed', (e) => events.push(`renamed:${e.oldTitle}->${e.newTitle}`));
  bus.on('registry:disappeared', (e) => events.push(`disappeared:${e.reason}`));
  bus.on('registry:reappeared', () => events.push('reappeared'));
  bus.on('registry:sourceChanged', (e) => events.push(`source:${e.oldSource.provider}->${e.newSource.provider}`));

  const initial = reg.upsert(createFloatingUiObject({
    legacySig: 'div#pet-fab',
    provider: 'sillytavern',
    title: '桌宠旧名',
  }));
  rel.addObjectToCategory(initial.id, 'cat-fun');
  rel.setFavorite(initial.id, true);

  // 1. 改名
  const renamed = reg.upsert(createFloatingUiObject({
    legacySig: 'div#pet-fab',
    provider: 'sillytavern',
    title: '桌宠新名',
  }));
  assert.equal(renamed.id, initial.id);
  assert.equal(renamed.metadata.title, '桌宠新名');

  // 2. 消失（保留引用关系）
  const gone = reg.markDisappeared(normalizeAlias('legacy', 'div#pet-fab'), 'extension-disabled');
  assert.equal(gone.state.available, false);
  assert.equal(gone.state.favorite, true);
  assert.deepEqual(gone.state.categoryIds, ['cat-fun']);

  // 3. 重新出现且来源发生变化（通过 legacySig 别名命中同一对象）
  const back = reg.upsert(createFloatingUiObject({
    legacySig: 'div#pet-fab',
    provider: 'tavern-helper',
    title: '桌宠新名',
    available: true,
  }));
  assert.equal(back.id, initial.id);
  assert.equal(back.state.available, true);
  assert.equal(back.source.provider, 'tavern-helper');
  assert.equal(back.state.favorite, true);
  assert.deepEqual(back.state.categoryIds, ['cat-fun']);

  assert.deepEqual(events, [
    'renamed:桌宠旧名->桌宠新名',
    'disappeared:extension-disabled',
    'source:sillytavern->tavern-helper',
    'reappeared',
  ]);
});

test('严格区分「移除收纳盒索引」与「删除原始资源」', async () => {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);

  let originalResourceStillExists = true;
  const wb = reg.upsert(createResourceObject({
    subtype: RESOURCE_SUBTYPES.WORLDBOOK,
    sourceKey: 'wb-protect',
    title: '受保护世界书',
  }));
  rel.setFavorite(wb.id, true);

  // 未授权禁止删除原始资源
  const denied = await reg.requestOriginalDelete(wb.id, { authorized: false });
  assert.equal(denied.ok, false);
  assert.equal(denied.mode, REMOVAL_MODES.DELETE_ORIGINAL);
  assert.equal(denied.reason, 'requires-explicit-authorization');
  assert.equal(originalResourceStillExists, true);
  assert.equal(reg.has(wb.id), true);

  // 普通移除仅清理收纳盒索引与引用，不删除原始资源
  const removed = reg.removeFromIndex(wb.id);
  assert.equal(removed.removed, true);
  assert.equal(removed.mode, REMOVAL_MODES.INDEX_ONLY);
  assert.equal(reg.has(wb.id), false);
  assert.equal(rel.isFavorite(wb.id), false);
  assert.equal(originalResourceStillExists, true);

  // 重新索引后，显式授权 + 执行器才允许删除原始资源
  const wb2 = reg.upsert(createResourceObject({
    subtype: RESOURCE_SUBTYPES.WORLDBOOK,
    sourceKey: 'wb-protect',
    title: '受保护世界书',
  }));
  const deleted = await reg.requestOriginalDelete(wb2.id, {
    authorized: true,
    executor: async () => { originalResourceStillExists = false; },
  });
  assert.equal(deleted.ok, true);
  assert.equal(originalResourceStillExists, false);
  assert.equal(reg.has(wb2.id), false);
});

test('v1 旧配置自动迁移至 schemaVersion v3 并生成 legacySigToId 与纯引用关系', () => {
  const legacy = {
    folders: [{ id: 'f1', name: '工具' }],
    itemFolders: { 'button#fab-a': 'f1' },
    itemSources: { 'button#fab-a': 'extension' },
    savedBalls: { 'button#fab-a': { elementId: 'fab-a' } },
    order: ['button#fab-a'],
  };
  const res = migrateStateData(legacy);
  assert.equal(res.migrated, true);
  assert.equal(res.fromVersion, 1);
  assert.equal(res.toVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(res.data.schemaVersion, 3);
  const mappedId = res.data.legacySigToId['button#fab-a'];
  assert.ok(mappedId && mappedId.startsWith('floating-ui:ball:'));
  assert.deepEqual(res.data.relations.categories.f1.itemIds, [mappedId]);
  // 旧字段完整保留
  assert.deepEqual(res.data.folders, [{ id: 'f1', name: '工具' }]);
  assert.deepEqual(res.data.order, ['button#fab-a']);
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
console.log(`\nSummary: ${passed}/${tests.length} P2 tests passed.`);
