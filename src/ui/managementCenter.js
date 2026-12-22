/**
 * src/ui/managementCenter.js — P5 统一管理中心 UI 控制器
 *
 * 架构约束：
 *  - UI 仅负责展示和收集用户操作，全部业务通过 Service 层（resourceService / extensionService / registry / relations）执行。
 *  - 关闭管理界面（close）只隐藏 UI，绝不停止后台同步、观察器或资源恢复逻辑。
 */
import { HUB_PAGES, HUB_PAGE_IDS } from './views/pageConfig.js';
import { MANAGEMENT_CENTER_CSS, MANAGEMENT_CENTER_STYLE_ID } from './styles/managementCenter.css.js';
import { renderDetailPanelHtml } from './components/detailPanel.js';
import { OBJECT_TYPES, RESOURCE_SUBTYPES } from '../core/models.js';
import { registry as defaultRegistry } from '../core/registry.js';
import { resourceService as defaultResourceService } from '../services/resourceService.js';
import { extensionService as defaultExtensionService } from '../services/extensionService.js';
import { eventBus as defaultBus } from '../core/eventBus.js';
import { invokeAction } from '../core/serviceBridge.js';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ManagementCenterUI {
  constructor({
    doc = null,
    registry = defaultRegistry,
    resourceService = defaultResourceService,
    extensionService = defaultExtensionService,
    bus = defaultBus,
    getTheme = () => 'light',
    getAccentColor = () => '',
    mountAppearanceSettings = null,
    mountDiagnosticsPanel = null,
    onOpenLegacyDiagnostics = null,
    onOpenLegacySettings = null,
  } = {}) {
    this._doc = doc;
    this._registry = registry;
    this._resourceService = resourceService;
    this._extensionService = extensionService;
    this._bus = bus;
    this._getTheme = getTheme;
    this._getAccentColor = getAccentColor;
    this._mountAppearanceSettings = mountAppearanceSettings;
    this._mountDiagnosticsPanel = mountDiagnosticsPanel;
    this._onOpenLegacyDiagnostics = onOpenLegacyDiagnostics;
    this._onOpenLegacySettings = onOpenLegacySettings;

    this._isOpen = false;
    this._activePage = 'overview';
    this._searchQuery = '';
    this._sortBy = 'favorite-first';
    this._filterCategory = '';
    this._filterTag = '';
    this._favoriteOnly = false;
    this._selectedItemId = null;
    this._collapsedSections = new Set();
    this._customOrder = [];

    this._overlayEl = null;
    this._styleEl = null;
    this._unsubs = [];
    this._viewportCleanups = [];
    this._navScrollLeft = 0;
    this._navScrollTop = 0;
    this._lastRenderedPage = '';
    this._keepActiveNavVisible = false;
  }

  get isOpen() {
    return this._isOpen;
  }

  get activePage() {
    return this._activePage;
  }

  get selectedItemId() {
    return this._selectedItemId;
  }

  setPage(pageId) {
    if (!HUB_PAGE_IDS.includes(pageId)) return false;
    this._activePage = pageId;
    this._keepActiveNavVisible = true;
    if (this._isOpen) this.render();
    return true;
  }

  setSearchQuery(query) {
    this._searchQuery = String(query || '').trim();
    if (this._isOpen) this.render();
  }

  setSort(sortBy) {
    this._sortBy = String(sortBy || 'favorite-first');
    if (this._isOpen) this.render();
  }

  setFilter({ categoryId, tag, favoriteOnly } = {}) {
    if (categoryId !== undefined) this._filterCategory = String(categoryId || '');
    if (tag !== undefined) this._filterTag = String(tag || '');
    if (favoriteOnly !== undefined) this._favoriteOnly = Boolean(favoriteOnly);
    if (this._isOpen) this.render();
  }

  toggleSectionCollapse(sectionId) {
    if (this._collapsedSections.has(sectionId)) {
      this._collapsedSections.delete(sectionId);
      return false;
    }
    this._collapsedSections.add(sectionId);
    return true;
  }

  isSectionCollapsed(sectionId) {
    return this._collapsedSections.has(sectionId);
  }

  selectItem(itemId) {
    this._selectedItemId = itemId || null;
    if (this._isOpen) this.render();
  }

  /** 支持拖拽排序结果更新显示顺序 */
  reorderItems(fromId, toId) {
    const ids = this.getItemsForPage(this._activePage).map((x) => x.id);
    const ordered = this._customOrder.length ? [...this._customOrder] : [...ids];
    for (const id of ids) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    const fromIdx = ordered.indexOf(fromId);
    const toIdx = ordered.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return false;
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);
    this._customOrder = ordered;
    if (this._isOpen) this.render();
    return true;
  }

  _sortItems(items) {
    const arr = [...items];
    if (this._customOrder.length) {
      const rank = new Map(this._customOrder.map((id, idx) => [id, idx]));
      arr.sort((a, b) => (rank.get(a.id) ?? 999999) - (rank.get(b.id) ?? 999999));
      return arr;
    }
    if (this._sortBy === 'title-asc') {
      arr.sort((a, b) => (a.metadata?.title || '').localeCompare(b.metadata?.title || ''));
    } else if (this._sortBy === 'title-desc') {
      arr.sort((a, b) => (b.metadata?.title || '').localeCompare(a.metadata?.title || ''));
    } else if (this._sortBy === 'recent') {
      arr.sort((a, b) => (b.timestamps?.lastUsed || 0) - (a.timestamps?.lastUsed || 0));
    } else {
      arr.sort((a, b) => {
        const favDiff = Number(Boolean(b.state?.favorite)) - Number(Boolean(a.state?.favorite));
        if (favDiff !== 0) return favDiff;
        return (a.metadata?.title || '').localeCompare(b.metadata?.title || '');
      });
    }
    return arr;
  }

  getItemsForPage(pageId = this._activePage) {
    let items = [];
    switch (pageId) {
      case 'extensions':
        items = this._registry.list({ type: OBJECT_TYPES.EXTENSION });
        break;
      case 'floating-ui':
        items = this._registry.list({ type: OBJECT_TYPES.FLOATING_UI });
        break;
      case 'worldbooks':
        items = this._resourceService.listBySubtype(RESOURCE_SUBTYPES.WORLDBOOK);
        break;
      case 'presets':
        items = this._resourceService.listBySubtype(RESOURCE_SUBTYPES.PRESET);
        break;
      case 'regex':
        items = this._resourceService.listBySubtype(RESOURCE_SUBTYPES.REGEX);
        break;
      case 'scripts':
        items = this._resourceService.listBySubtype(RESOURCE_SUBTYPES.TAVERN_HELPER_SCRIPT);
        break;
      case 'custom-entries':
        items = this._registry.list({ type: OBJECT_TYPES.CUSTOM_ENTRY });
        break;
      case 'overview':
      case 'categories':
      case 'search':
      default:
        items = this._registry.list();
        break;
    }

    const q = this._searchQuery.toLowerCase();
    const filtered = items.filter((item) => {
      if (this._favoriteOnly && !item.state?.favorite) return false;
      if (this._filterCategory && !(item.state?.categoryIds || []).includes(this._filterCategory)) return false;
      if (this._filterTag && !(item.metadata?.tags || []).includes(this._filterTag)) return false;
      if (!q) return true;
      const hay = [
        item.metadata?.title,
        item.metadata?.description,
        item.source?.name,
        item.source?.pluginId,
        item.type,
        item.subtype,
        ...(item.metadata?.tags || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    return this._sortItems(filtered);
  }

  /** 将用户动作统一委派给 Service 层执行 */
  async handleUserAction(action, payload = {}) {
    const id = payload.id || this._selectedItemId;
    switch (action) {
      case 'open':
        if (!id) return { ok: false, reason: 'no-item-selected' };
        return this._resourceService.openResource(id, payload.context);
      case 'switch':
      case 'toggle':
      case 'run':
        if (!id) return { ok: false, reason: 'no-item-selected' };
        return this._resourceService.executeAction(id, action, payload, payload.context);
      case 'toggle-favorite': {
        if (!id) return { ok: false, reason: 'no-item-selected' };
        const cur = this._registry.relations.isFavorite(id);
        this._registry.relations.setFavorite(id, !cur);
        if (this._isOpen) this.render();
        return { ok: true, favorite: !cur };
      }
      case 'add-tag':
        if (!id || !payload.tag) return { ok: false, reason: 'missing-id-or-tag' };
        this._registry.relations.addTag(id, payload.tag);
        if (this._isOpen) this.render();
        return { ok: true };
      case 'remove-tag':
        if (!id || !payload.tag) return { ok: false, reason: 'missing-id-or-tag' };
        this._registry.relations.removeTag(id, payload.tag);
        if (this._isOpen) this.render();
        return { ok: true };
      case 'create-category':
        if (!payload.id || !payload.name) return { ok: false, reason: 'missing-category-fields' };
        this._registry.relations.upsertCategory({ id: payload.id, name: payload.name });
        if (this._isOpen) this.render();
        return { ok: true };
      case 'delete-category':
        if (!payload.id) return { ok: false, reason: 'missing-category-id' };
        this._registry.relations.deleteCategory(payload.id);
        if (this._isOpen) this.render();
        return { ok: true };
      case 'toggle-category': {
        if (!id || !payload.categoryId) return { ok: false, reason: 'missing-params' };
        const cats = this._registry.relations.getObjectCategories(id);
        if (cats.includes(payload.categoryId)) {
          this._registry.relations.removeObjectFromCategory(id, payload.categoryId);
        } else {
          this._registry.relations.addObjectToCategory(id, payload.categoryId);
        }
        if (this._isOpen) this.render();
        return { ok: true };
      }
      case 'register-manual-entry':
        return this._extensionService.registerManualEntry(payload);
      case 'release-floating': {
        if (!id) return { ok: false, reason: 'no-item-selected' };
        const targetItem = this._registry.get(id);
        const sig = targetItem?.metadata?.legacySig || targetItem?.metadata?.extra?.legacySig;
        if (!sig) return { ok: false, reason: 'missing-legacy-sig' };
        invokeAction('dock:undockElement', sig, true);
        this._registry.markDisappeared(id, 'released');
        if (this._isOpen) this.render();
        return { ok: true, sig };
      }
      case 'remove-index':
        if (!id) return { ok: false, reason: 'no-item-selected' };
        if (this._selectedItemId === id) this._selectedItemId = null;
        return this._registry.removeFromIndex(id, { cleanRelations: true });
      case 'sync-all': {
        const resSync = await this._resourceService.syncAll(payload.context);
        const extSync = await this._extensionService.scanAndSync(payload.context);
        if (this._isOpen) this.render();
        return { ok: true, resources: resSync, extensions: extSync };
      }
      case 'open-legacy-diagnostics':
        this.close();
        this._onOpenLegacyDiagnostics?.();
        return { ok: true };
      case 'open-legacy-settings':
        this.close();
        this._onOpenLegacySettings?.();
        return { ok: true };
      default:
        return { ok: false, reason: 'unknown-action' };
    }
  }

  buildHtml() {
    const theme = this._getTheme?.() === 'dark' ? 'dark' : 'light';
    const items = this.getItemsForPage(this._activePage);
    const stats = this._resourceService.getStats();
    const compat = this._extensionService.getCompatibilityReport();
    const categories = this._registry.relations.listCategories();
    const selectedItem = this._selectedItemId ? this._registry.get(this._selectedItemId) : null;

    const navHtml = HUB_PAGES.map((p) => `
      <button type="button" class="st-hub-nav-btn${p.id === this._activePage ? ' is-active' : ''}" data-hub-page="${esc(p.id)}">
        <span>${esc(p.icon)} ${esc(p.label)}</span>
      </button>
    `).join('');

    let mainBody = '';
    if (this._activePage === 'overview') {
      const recentItems = this._registry.relations.getRecentIds(6).map((id) => this._registry.get(id)).filter(Boolean);
      const favItems = this._registry.listFavorites();
      mainBody = `
        <div class="st-hub-stats">
          <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">管理对象总数</div><div style="font-size:20px;font-weight:700;">${this._registry.size}</div></div>
          <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">已索引资源</div><div style="font-size:20px;font-weight:700;">${stats.total}</div></div>
          <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">第三方扩展</div><div style="font-size:20px;font-weight:700;">${compat.extensionsCount}</div></div>
          <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">收藏</div><div style="font-size:20px;font-weight:700;">${favItems.length}</div></div>
        </div>
        <div style="font-size:13px;font-weight:600;margin-bottom:8px;">当前激活预设：${esc(stats.activePreset || '未检测到')} · 最近使用：${recentItems.length} 项</div>
        ${this._renderCardGrid(items)}
      `;
    } else if (this._activePage === 'diagnostics') {
      const hasInlineDiag = typeof this._mountDiagnosticsPanel === 'function';
      mainBody = `
        <div class="st-hub-diagnostics-wrap">
          <div class="st-hub-stats" style="margin-bottom:0;">
            <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">已扫描第三方扩展</div><div style="font-size:20px;font-weight:700;">${compat.extensionsCount}</div></div>
            <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">已注册扩展适配器</div><div style="font-size:20px;font-weight:700;">${compat.adapters.length}</div></div>
            <div class="st-hub-stat-card"><div style="font-size:12px;color:var(--hub-muted);">适配器接管冲突</div><div style="font-size:20px;font-weight:700;">${compat.conflicts.length}</div></div>
          </div>
          ${hasInlineDiag
            ? `<div class="st-hub-diagnostics-host" data-hub-diagnostics-host="1"></div>`
            : `<button type="button" class="st-hub-btn st-hub-btn-primary" data-hub-action="open-legacy-diagnostics">打开悬浮窗实时诊断面板</button>`
          }
        </div>
      `;
    } else if (this._activePage === 'settings') {
      mainBody = `
        <div class="st-hub-settings-wrap">
          <div class="st-hub-settings-bar">
            <div style="font-size:13px;">当前毛玻璃主题：<strong data-hub-theme-label="1">${esc(theme)}</strong></div>
            <button type="button" class="st-hub-btn st-hub-btn-primary" data-hub-action="sync-all">立即同步全部资源与扩展</button>
          </div>
          <div class="st-hub-appearance-host" data-hub-appearance-host="1"></div>
        </div>
      `;
    } else {
      mainBody = this._renderCardGrid(items);
    }
    const rawAccent = String(this._getAccentColor?.() || '').trim();
    const accentStyle = /^#[0-9a-f]{3,6}$/i.test(rawAccent) ? ` style="--hub-accent:${esc(rawAccent)};"` : '';
    const showSelectionDrawer = Boolean(selectedItem) && this._activePage !== 'settings' && this._activePage !== 'diagnostics';
    return `
      <div class="st-hub-shell" data-theme="${esc(theme)}" data-active-page="${esc(this._activePage)}" data-has-selection="${showSelectionDrawer ? '1' : '0'}"${accentStyle}>
        <aside class="st-hub-sidebar">
          <div class="st-hub-brand">
            <span>玻璃收纳盒 3.0</span>
            <button type="button" class="st-hub-btn" data-hub-close="1">关闭</button>
          </div>
          <div class="st-hub-nav-list">${navHtml}</div>
        </aside>
        <section class="st-hub-main">
          <div class="st-hub-topbar">
            <input type="search" class="st-hub-search" data-hub-search="1" placeholder="全局搜索扩展、悬浮 UI、世界书、预设、正则、脚本…" value="${esc(this._searchQuery)}" />
            <button type="button" class="st-hub-btn" data-hub-action="sync-all">刷新索引</button>
          </div>
          <div class="st-hub-content">${mainBody}</div>
        </section>
        <aside class="st-hub-detail">
          ${renderDetailPanelHtml(selectedItem, { categories })}
        </aside>
      </div>
    `;
  }

  _renderCardGrid(items) {
    if (!items.length) {
      return `<div style="padding:24px;text-align:center;color:var(--hub-muted);font-size:13px;">当前视图暂无匹配项。</div>`;
    }
    return `
      <div class="st-hub-card-grid">
        ${items.map((it) => `
          <div class="st-hub-card${it.id === this._selectedItemId ? ' is-selected' : ''}" data-hub-item="${esc(it.id)}" draggable="true">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:13px;">${esc(it.metadata?.title || it.id)}</strong>
              ${it.state?.favorite ? '<span class="st-hub-badge">★</span>' : ''}
            </div>
            <div style="font-size:11px;color:var(--hub-muted);">${esc(it.subtype || it.type)} · ${esc(it.source?.provider || '')}</div>
            <div>
              <span class="st-hub-badge">${it.state?.available ? '可用' : '离线'}</span>
              ${it.metadata?.extra?.isActive ? '<span class="st-hub-badge">当前激活</span>' : ''}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  _ensureMounted() {
    if (!this._doc || !this._doc.body) return;
    if (!this._styleEl || !this._styleEl.isConnected) {
      const existing = this._doc.getElementById?.(MANAGEMENT_CENTER_STYLE_ID);
      if (existing) {
        this._styleEl = existing;
      } else {
        this._styleEl = this._doc.createElement('style');
        this._styleEl.id = MANAGEMENT_CENTER_STYLE_ID;
        this._styleEl.textContent = MANAGEMENT_CENTER_CSS;
        (this._doc.head || this._doc.documentElement).appendChild(this._styleEl);
      }
    }
    if (!this._overlayEl || !this._overlayEl.isConnected) {
      this._overlayEl = this._doc.createElement('div');
      this._overlayEl.id = 'st-glass-dock-hub-overlay';
      this._overlayEl.setAttribute?.('data-st-dock-ignore', 'true');
      this._overlayEl.setAttribute?.('data-rm-tool-menu', 'st-glass-dock');
      this._overlayEl.className = 'st-hub-overlay';
      this._overlayEl.hidden = true;
      this._overlayEl.addEventListener('click', (ev) => {
        const target = ev.target;
        if (target === this._overlayEl || target?.closest?.('[data-hub-close]')) {
          this.close();
          return;
        }
        if (target?.closest?.('[data-hub-clear-select]')) {
          this.selectItem(null);
          return;
        }
        const nav = target?.closest?.('[data-hub-page]');
        if (nav) {
          this.setPage(nav.getAttribute('data-hub-page'));
          return;
        }
        const card = target?.closest?.('[data-hub-item]');
        if (card) {
          this.selectItem(card.getAttribute('data-hub-item'));
          return;
        }
        const actBtn = target?.closest?.('[data-hub-action], [data-action]');
        if (actBtn) {
          const act = actBtn.getAttribute('data-hub-action') || actBtn.getAttribute('data-action');
          this.handleUserAction(act, {
            tag: actBtn.getAttribute('data-tag') || '',
            categoryId: actBtn.getAttribute('data-category-id') || '',
          });
        }
      });
      this._overlayEl.addEventListener('scroll', (ev) => {
        const t = ev.target;
        if (t?.classList?.contains?.('st-hub-nav-list')) {
          this._navScrollLeft = t.scrollLeft;
          this._navScrollTop = t.scrollTop;
        }
      }, true);
      this._overlayEl.addEventListener('wheel', (ev) => {
        const navList = ev.target?.closest?.('.st-hub-nav-list');
        if (navList && navList.scrollWidth > navList.clientWidth && Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
          navList.scrollLeft += ev.deltaY;
          this._navScrollLeft = navList.scrollLeft;
          ev.preventDefault();
        }
      }, { passive: false });
      this._overlayEl.addEventListener('input', (ev) => {
        if (ev.target?.matches?.('[data-hub-search]')) {
          this.setSearchQuery(ev.target.value);
        }
      });
      this._doc.body.appendChild(this._overlayEl);
    }
  }

  _syncViewportGeometry() {
    if (!this._isOpen || !this._overlayEl || !this._doc) return;
    try {
      const win = this._doc.defaultView;
      if (!win) return;
      const vv = win.visualViewport;
      const vw = Math.round((vv && vv.width) ? vv.width : (win.innerWidth || this._doc.documentElement?.clientWidth || 0));
      const vh = Math.round((vv && vv.height) ? vv.height : (win.innerHeight || this._doc.documentElement?.clientHeight || 0));
      const offsetTop = Math.round((vv && vv.offsetTop) ? vv.offsetTop : 0);
      const offsetLeft = Math.round((vv && vv.offsetLeft) ? vv.offsetLeft : 0);
      if (vw <= 0 || vh <= 0) return;

      const st = this._overlayEl.style;
      if (!st || typeof st.setProperty !== 'function') return;
      st.setProperty('--hub-vv-top', `${offsetTop}px`);
      st.setProperty('--hub-vv-left', `${offsetLeft}px`);
      st.setProperty('--hub-vv-width', `${vw}px`);
      st.setProperty('--hub-vv-height', `${vh}px`);

      const rect = this._overlayEl.getBoundingClientRect?.();
      if (rect && rect.width > 0 && rect.height > 0) {
        const dy = offsetTop - rect.top;
        const dx = offsetLeft - rect.left;
        if (Math.abs(dy) > 0.5) st.setProperty('--hub-vv-top', `${Math.round(offsetTop + dy)}px`);
        if (Math.abs(dx) > 0.5) st.setProperty('--hub-vv-left', `${Math.round(offsetLeft + dx)}px`);
      }
    } catch (_) {}
  }

  _bindViewportListeners() {
    if (this._viewportCleanups.length || !this._doc) return;
    const win = this._doc.defaultView;
    if (!win || typeof win.addEventListener !== 'function') return;
    const onViewportChange = () => this._syncViewportGeometry();
    const onKeyDown = (ev) => {
      if (ev?.key === 'Escape' && this._isOpen) {
        ev.stopPropagation?.();
        this.close();
      }
    };
    win.addEventListener('resize', onViewportChange);
    win.addEventListener('orientationchange', onViewportChange);
    this._doc.addEventListener?.('keydown', onKeyDown);
    this._viewportCleanups.push(
      () => win.removeEventListener('resize', onViewportChange),
      () => win.removeEventListener('orientationchange', onViewportChange),
      () => this._doc.removeEventListener?.('keydown', onKeyDown)
    );
    if (win.visualViewport && typeof win.visualViewport.addEventListener === 'function') {
      win.visualViewport.addEventListener('resize', onViewportChange);
      win.visualViewport.addEventListener('scroll', onViewportChange);
      this._viewportCleanups.push(
        () => win.visualViewport.removeEventListener('resize', onViewportChange),
        () => win.visualViewport.removeEventListener('scroll', onViewportChange)
      );
    }
  }

  _unbindViewportListeners() {
    for (const off of this._viewportCleanups.splice(0)) {
      try { off(); } catch (_) {}
    }
  }

  _syncShellThemeVars() {
    if (!this._overlayEl) return;
    const shell = this._overlayEl.querySelector?.('.st-hub-shell');
    if (!shell) return;
    const theme = this._getTheme?.() === 'dark' ? 'dark' : 'light';
    shell.setAttribute('data-theme', theme);
    const rawAccent = String(this._getAccentColor?.() || '').trim();
    if (/^#[0-9a-f]{3,6}$/i.test(rawAccent)) {
      shell.style?.setProperty?.('--hub-accent', rawAccent);
    } else {
      shell.style?.removeProperty?.('--hub-accent');
    }
    const labelEl = this._overlayEl.querySelector?.('[data-hub-theme-label]');
    if (labelEl) labelEl.textContent = theme;
  }

  render() {
    const prevNav = this._overlayEl?.querySelector?.('.st-hub-nav-list');
    if (prevNav) {
      this._navScrollLeft = prevNav.scrollLeft;
      this._navScrollTop = prevNav.scrollTop;
    }
    const samePage = this._lastRenderedPage === this._activePage;
    const prevContent = samePage ? this._overlayEl?.querySelector?.('.st-hub-content') : null;
    const prevContentScrollTop = prevContent ? prevContent.scrollTop : 0;

    const prevSearch = this._overlayEl?.querySelector?.('[data-hub-search]');
    const searchWasFocused = Boolean(prevSearch && this._doc?.activeElement === prevSearch);
    const selStart = searchWasFocused ? prevSearch.selectionStart : null;
    const selEnd = searchWasFocused ? prevSearch.selectionEnd : null;

    const html = this.buildHtml();
    this._lastRenderedPage = this._activePage;

    if (this._overlayEl) {
      this._overlayEl.innerHTML = html;
      this._overlayEl.hidden = !this._isOpen;

      const nextNav = this._overlayEl.querySelector?.('.st-hub-nav-list');
      if (nextNav) {
        nextNav.scrollLeft = this._navScrollLeft;
        nextNav.scrollTop = this._navScrollTop;
        if (this._keepActiveNavVisible) {
          this._keepActiveNavVisible = false;
          const activeBtn = nextNav.querySelector?.('.st-hub-nav-btn.is-active');
          if (activeBtn && nextNav.clientWidth > 0) {
            const btnLeft = activeBtn.offsetLeft;
            const btnRight = btnLeft + activeBtn.offsetWidth;
            const viewLeft = nextNav.scrollLeft;
            const viewRight = viewLeft + nextNav.clientWidth;
            if (btnLeft < viewLeft) {
              nextNav.scrollLeft = Math.max(0, btnLeft - 8);
            } else if (btnRight > viewRight) {
              nextNav.scrollLeft = btnRight - nextNav.clientWidth + 8;
            }
            this._navScrollLeft = nextNav.scrollLeft;
          }
        }
      }

      if (this._activePage === 'settings' && typeof this._mountAppearanceSettings === 'function') {
        const apHost = this._overlayEl.querySelector?.('[data-hub-appearance-host]');
        if (apHost) {
          this._mountAppearanceSettings(apHost, {
            refreshTheme: () => this._syncShellThemeVars(),
          });
        }
      }

      if (this._activePage === 'diagnostics' && typeof this._mountDiagnosticsPanel === 'function') {
        const diagHost = this._overlayEl.querySelector?.('[data-hub-diagnostics-host]');
        if (diagHost) {
          this._mountDiagnosticsPanel(diagHost);
        }
      }

      if (samePage && prevContentScrollTop > 0) {
        const nextContent = this._overlayEl.querySelector?.('.st-hub-content');
        if (nextContent) nextContent.scrollTop = prevContentScrollTop;
      }

      if (searchWasFocused) {
        const nextSearch = this._overlayEl.querySelector?.('[data-hub-search]');
        if (nextSearch) {
          try {
            nextSearch.focus();
            if (selStart !== null && selEnd !== null && typeof nextSearch.setSelectionRange === 'function') {
              nextSearch.setSelectionRange(selStart, selEnd);
            }
          } catch (_) {}
        }
      }

      if (this._isOpen) this._syncViewportGeometry();
    }
    return html;
  }

  open(pageId = null) {
    if (pageId && HUB_PAGE_IDS.includes(pageId)) this._activePage = pageId;
    this._isOpen = true;
    this._ensureMounted();
    this._bindViewportListeners();
    if (!this._unsubs.length && this._bus) {
      this._unsubs.push(
        this._bus.on('resources:synced', () => { if (this._isOpen) this.render(); }),
        this._bus.on('extensions:synced', () => { if (this._isOpen) this.render(); }),
        this._bus.on('dock:itemDocked', () => { if (this._isOpen) this.render(); }),
        this._bus.on('dock:itemUndocked', () => { if (this._isOpen) this.render(); })
      );
    }
    this._bus?.emit?.('hub:visibilityChanged', { open: true });
    return this.render();
  }

  /** 关闭管理界面：仅隐藏 UI，不停止任何后台同步、适配器或资源恢复逻辑 */
  close() {
    const wasOpen = this._isOpen;
    this._isOpen = false;
    this._unbindViewportListeners();
    if (this._overlayEl) this._overlayEl.hidden = true;
    if (wasOpen) this._bus?.emit?.('hub:visibilityChanged', { open: false });
  }

  toggle(pageId = null) {
    if (this._isOpen) this.close();
    else this.open(pageId);
  }

  dispose() {
    this.close();
    for (const off of this._unsubs.splice(0)) {
      try { off(); } catch (_) {}
    }
    if (this._overlayEl?.isConnected) this._overlayEl.remove();
    if (this._styleEl?.isConnected) this._styleEl.remove();
    this._overlayEl = null;
    this._styleEl = null;
  }
}
