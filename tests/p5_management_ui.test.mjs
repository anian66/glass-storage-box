import assert from 'node:assert/strict';

import { EventBus } from '../src/core/eventBus.js';
import { RelationStore } from '../src/core/relations.js';
import { ObjectRegistry } from '../src/core/registry.js';
import { ResourceService } from '../src/services/resourceService.js';
import { ExtensionAdapterManager } from '../src/adapters/extensionAdapterManager.js';
import { ExtensionService } from '../src/services/extensionService.js';
import { ManagementCenterUI } from '../src/ui/managementCenter.js';
import { HUB_PAGES, HUB_PAGE_IDS } from '../src/ui/views/pageConfig.js';
import { MANAGEMENT_CENTER_CSS } from '../src/ui/styles/managementCenter.css.js';

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

async function createPopulatedHub(theme = 'dark') {
  const bus = new EventBus();
  const rel = new RelationStore(bus);
  const reg = new ObjectRegistry(bus, rel);
  const resSvc = new ResourceService({ registry: reg, bus });
  const extMgr = new ExtensionAdapterManager();
  const extSvc = new ExtensionService({ registry: reg, adapterManager: extMgr, bus });

  resSvc.registerDefaultAdapters();
  const hostCtx = {
    stContext: {
      worldNames: [{ id: 'wb-1', name: '龙与地下城世界书' }, { id: 'wb-2', name: '赛博世界书' }],
      getPresetManager: () => ({
        getAllPresets: () => ['默认预设', '剧情增强预设'],
        getSelectedPresetName: () => '剧情增强预设',
        selectPreset: async () => {},
      }),
      extensionSettings: {
        regex: [{ id: 'rx-1', scriptName: '清除思考标签', disabled: false }],
        disabledExtensions: [],
      },
      extensions: [{ id: 'third-party/pet-ball', display_name: '桌宠扩展' }],
    },
    tavernHelper: {
      getScripts: () => [{ id: 'sc-1', name: '自动总结脚本', scope: 'global', enabled: true }],
    },
    doc: null,
  };

  await resSvc.syncAll(hostCtx);
  await extSvc.scanAndSync(hostCtx);
  extSvc.registerManualEntry({ title: '自定义快捷入口', target: '#world_button' });

  const ui = new ManagementCenterUI({
    doc: null,
    registry: reg,
    resourceService: resSvc,
    extensionService: extSvc,
    bus,
    getTheme: () => theme,
  });

  return { bus, rel, reg, resSvc, extSvc, ui, hostCtx };
}

test('12 个标准管理页面全部存在且均可正常切换与渲染', async () => {
  assert.equal(HUB_PAGES.length, 12);
  const expectedIds = [
    'overview', 'extensions', 'floating-ui', 'worldbooks', 'presets', 'regex',
    'scripts', 'custom-entries', 'categories', 'search', 'diagnostics', 'settings',
  ];
  assert.deepEqual(HUB_PAGE_IDS, expectedIds);

  const { ui } = await createPopulatedHub('dark');
  ui.open('overview');

  for (const pageId of expectedIds) {
    assert.equal(ui.setPage(pageId), true);
    const html = ui.buildHtml();
    assert.ok(html.includes(`data-active-page="${pageId}"`), `页面 ${pageId} 渲染缺少 active 标记`);
    assert.ok(html.includes('data-theme="dark"'), '未应用深色毛玻璃主题');
  }

  // 验证毛玻璃样式包含 backdrop-filter 与响应式媒体查询
  assert.ok(MANAGEMENT_CENTER_CSS.includes('backdrop-filter'));
  assert.ok(MANAGEMENT_CENTER_CSS.includes('@media (max-width: 900px)'));
});

test('搜索、排序、折叠展开、拖拽排序与收藏/分类/标签通过 Service 执行', async () => {
  const { ui, reg } = await createPopulatedHub('light');
  ui.open('worldbooks');

  // 搜索筛选
  ui.setSearchQuery('赛博');
  const hits = ui.getItemsForPage('worldbooks');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].metadata.title, '赛博世界书');

  // 清空搜索后排序与拖拽重排
  ui.setSearchQuery('');
  ui.setSort('title-asc');
  const books = ui.getItemsForPage('worldbooks');
  assert.equal(books.length, 2);
  const reordered = ui.reorderItems(books[1].id, books[0].id);
  assert.equal(reordered, true);
  assert.equal(ui.getItemsForPage('worldbooks')[0].id, books[1].id);

  // 折叠/展开状态切换
  assert.equal(ui.toggleSectionCollapse('sec-recent'), true);
  assert.equal(ui.isSectionCollapsed('sec-recent'), true);
  assert.equal(ui.toggleSectionCollapse('sec-recent'), false);

  // 通过 handleUserAction 委派 Service 执行收藏、标签、分类
  const targetId = books[0].id;
  ui.selectItem(targetId);
  await ui.handleUserAction('toggle-favorite');
  await ui.handleUserAction('add-tag', { tag: '跑团核心' });
  await ui.handleUserAction('create-category', { id: 'cat-1', name: '常用世界书' });
  await ui.handleUserAction('toggle-category', { categoryId: 'cat-1' });

  const updated = reg.get(targetId);
  assert.equal(updated.state.favorite, true);
  assert.ok(updated.metadata.tags.includes('跑团核心'));
  assert.ok(updated.state.categoryIds.includes('cat-1'));

  // 详情面板展示来源、状态、能力与可用操作
  const detailHtml = ui.buildHtml();
  assert.ok(detailHtml.includes(`data-detail-id="${targetId}"`));
  assert.ok(detailHtml.includes('sillytavern'));
  assert.ok(detailHtml.includes('worldbook-adapter'));
  assert.ok(detailHtml.includes('取消收藏'));
});

test('关闭管理界面（close）绝不停止后台资源同步或清空注册表', async () => {
  const { ui, resSvc, reg, hostCtx } = await createPopulatedHub('light');
  ui.open('overview');
  assert.equal(ui.isOpen, true);

  ui.close();
  assert.equal(ui.isOpen, false);

  // 关闭 UI 后，后台资源服务与注册表仍正常运行
  assert.equal(resSvc.listAdapters().length, 4);
  assert.ok(reg.size >= 6);
  const syncAfterClose = await resSvc.syncAll(hostCtx);
  assert.equal(syncAfterClose.every((r) => r.ok), true);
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
console.log(`\nSummary: ${passed}/${tests.length} P5 tests passed.`);
