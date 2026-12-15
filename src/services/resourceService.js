/**
 * src/services/resourceService.js — P3 统一资源管理服务
 *
 * 职责：
 *  - 管理独立的资源适配器（世界书 / 预设 / 正则 / 酒馆助手脚本）。
 *  - 执行默认只读的发现、索引同步、新增/改名/消失检测、全局搜索、分类/标签/收藏/最近使用与资源统计。
 *  - 所有写入/删除/覆盖动作均通过适配器与授权检查受控执行。
 */
import { eventBus } from '../core/eventBus.js';
import { registry as defaultRegistry } from '../core/registry.js';
import { createLogger } from '../core/logger.js';
import { OBJECT_TYPES, RESOURCE_SUBTYPES } from '../core/models.js';
import { resolveHostContext } from '../adapters/baseAdapter.js';
import { WorldbookAdapter } from '../adapters/worldbookAdapter.js';
import { PresetAdapter } from '../adapters/presetAdapter.js';
import { RegexAdapter } from '../adapters/regexAdapter.js';
import { TavernHelperAdapter } from '../adapters/tavernHelperAdapter.js';

const log = createLogger('resourceService');

export class ResourceService {
  constructor({ registry = defaultRegistry, bus = eventBus } = {}) {
    this._registry = registry;
    this._bus = bus;
    this._adapters = new Map(); // adapterId -> BaseAdapter
    this._adapterSubs = new Map(); // adapterId -> unsubscribe fn
  }

  registerAdapter(adapter, context = null) {
    if (!adapter || !adapter.id) throw new Error('ResourceService.registerAdapter requires an adapter with id');
    if (this._adapters.has(adapter.id)) {
      this.unregisterAdapter(adapter.id);
    }
    this._adapters.set(adapter.id, adapter);
    if (typeof adapter.subscribe === 'function') {
      try {
        const unsub = adapter.subscribe(() => {
          this.syncAdapter(adapter.id, context).catch((err) => log.warn(`资源同步失败: ${adapter.id}`, err));
        }, context);
        if (typeof unsub === 'function') this._adapterSubs.set(adapter.id, unsub);
      } catch (err) {
        log.warn(`订阅适配器 ${adapter.id} 失败`, err);
      }
    }
    return adapter;
  }

  unregisterAdapter(adapterId) {
    const unsub = this._adapterSubs.get(adapterId);
    if (unsub) {
      try { unsub(); } catch (_) {}
      this._adapterSubs.delete(adapterId);
    }
    const adapter = this._adapters.get(adapterId);
    if (!adapter) return false;
    try { adapter.dispose(); } catch (_) {}
    this._adapters.delete(adapterId);
    return true;
  }

  registerDefaultAdapters(context = null) {
    this.registerAdapter(new WorldbookAdapter(), context);
    this.registerAdapter(new PresetAdapter(), context);
    this.registerAdapter(new RegexAdapter(), context);
    this.registerAdapter(new TavernHelperAdapter(), context);
    return this.listAdapters();
  }

  listAdapters() {
    return Array.from(this._adapters.values()).map((a) => ({
      id: a.id,
      name: a.name,
      resourceSubtype: a.resourceSubtype,
      disposed: a.isDisposed,
    }));
  }

  async syncAdapter(adapterId, context = null) {
    const adapter = this._adapters.get(adapterId);
    if (!adapter || adapter.isDisposed) {
      return { adapterId, ok: false, reason: 'adapter-not-found', added: 0, updated: 0, disappeared: 0, total: 0 };
    }
    const ctx = context || resolveHostContext();
    let available = false;
    try {
      available = Boolean(await adapter.detect(ctx));
    } catch (err) {
      log.warn(`检测适配器 ${adapterId} 失败`, err);
      return { adapterId, ok: false, reason: 'detect-failed', added: 0, updated: 0, disappeared: 0, total: 0 };
    }
    if (!available) {
      return { adapterId, ok: true, skipped: true, added: 0, updated: 0, disappeared: 0, total: 0 };
    }

    let discovered = [];
    try {
      discovered = await adapter.discover(ctx);
      if (!Array.isArray(discovered)) discovered = [];
    } catch (err) {
      log.error(`适配器 ${adapterId} discover 失败`, err);
      return { adapterId, ok: false, reason: 'discover-failed', added: 0, updated: 0, disappeared: 0, total: 0 };
    }

    const prevItems = this._registry.list({ type: OBJECT_TYPES.RESOURCE, adapter: adapterId });
    const prevIds = new Set(prevItems.map((it) => it.id));
    const seenIds = new Set();

    let added = 0;
    let updated = 0;
    let disappeared = 0;

    for (const raw of discovered) {
      const existed = this._registry.has(raw.id);
      const saved = this._registry.upsert(raw);
      seenIds.add(saved.id);
      if (existed) updated++;
      else added++;
    }

    // 之前索引过、本次未出现且仍标记可用的项 -> 标记消失（保留用户分类/标签/收藏引用）
    for (const pid of prevIds) {
      if (!seenIds.has(pid)) {
        const cur = this._registry.get(pid);
        if (cur && cur.state.available) {
          this._registry.markDisappeared(pid, 'missing-from-source');
          disappeared++;
        }
      }
    }

    const summary = { adapterId, ok: true, added, updated, disappeared, total: seenIds.size };
    this._bus?.emit('resources:synced', summary);
    return summary;
  }

  async syncAll(context = null) {
    const ctx = context || resolveHostContext();
    const results = [];
    for (const adapterId of this._adapters.keys()) {
      results.push(await this.syncAdapter(adapterId, ctx));
    }
    return results;
  }

  listResources(filter = {}) {
    return this._registry.list({ type: OBJECT_TYPES.RESOURCE, ...filter });
  }

  listBySubtype(subtype) {
    return this.listResources({ subtype });
  }

  search(query = '', {
    subtype = '',
    categoryId = '',
    tag = '',
    favoriteOnly = false,
    availableOnly = false,
    enabledOnly = false,
  } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const candidates = this.listResources({
      ...(subtype ? { subtype } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(tag ? { tag } : {}),
      ...(favoriteOnly ? { favorite: true } : {}),
      ...(availableOnly ? { available: true } : {}),
    });

    return candidates.filter((item) => {
      if (enabledOnly && item.state.enabled !== true) return false;
      if (!q) return true;
      const haystack = [
        item.metadata?.title,
        item.metadata?.description,
        item.source?.name,
        item.source?.provider,
        item.subtype,
        ...(item.metadata?.tags || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  // ---------- 分类 / 标签 / 收藏 / 最近使用（纯引用委派） ----------

  addToCategory(id, categoryId) {
    return this._registry.relations.addObjectToCategory(id, categoryId);
  }

  removeFromCategory(id, categoryId) {
    return this._registry.relations.removeObjectFromCategory(id, categoryId);
  }

  addTag(id, tag) {
    return this._registry.relations.addTag(id, tag);
  }

  removeTag(id, tag) {
    return this._registry.relations.removeTag(id, tag);
  }

  setFavorite(id, isFav) {
    return this._registry.relations.setFavorite(id, isFav);
  }

  listFavorites() {
    return this._registry.listFavorites().filter((it) => it.type === OBJECT_TYPES.RESOURCE);
  }

  listRecent(limit = 20) {
    return this._registry.relations
      .getRecentIds(limit)
      .map((id) => this._registry.get(id))
      .filter((it) => it && it.type === OBJECT_TYPES.RESOURCE);
  }

  // ---------- 快捷打开与受控执行 ----------

  async openResource(id, context = null) {
    const target = this._registry.get(id);
    if (!target) return { ok: false, reason: 'resource-not-found' };
    const adapter = this._adapters.get(target.adapter);
    if (!adapter) return { ok: false, reason: 'adapter-not-found' };
    const res = await adapter.open(target, context || resolveHostContext());
    if (res?.ok) {
      this._registry.markUsed(target.id);
    }
    return res;
  }

  async executeAction(id, action, payload = {}, context = null) {
    const target = this._registry.get(id);
    if (!target) return { ok: false, reason: 'resource-not-found' };
    const adapter = this._adapters.get(target.adapter);
    if (!adapter) return { ok: false, reason: 'adapter-not-found' };
    const res = await adapter.execute(action, target, payload, context || resolveHostContext());
    if (res?.ok) {
      this._registry.markUsed(target.id);
    }
    return res;
  }

  // ---------- 资源统计 ----------

  getStats() {
    const all = this.listResources();
    const bySubtype = {
      [RESOURCE_SUBTYPES.WORLDBOOK]: 0,
      [RESOURCE_SUBTYPES.PRESET]: 0,
      [RESOURCE_SUBTYPES.REGEX]: 0,
      [RESOURCE_SUBTYPES.TAVERN_HELPER_SCRIPT]: 0,
      [RESOURCE_SUBTYPES.FRONTEND_SCRIPT]: 0,
    };
    const byAdapter = {};
    let available = 0;
    let unavailable = 0;
    let favorites = 0;
    let activePreset = null;

    for (const item of all) {
      if (item.state.available) available++;
      else unavailable++;
      if (item.state.favorite) favorites++;
      if (item.subtype in bySubtype) bySubtype[item.subtype]++;
      else bySubtype[item.subtype] = (bySubtype[item.subtype] || 0) + 1;
      byAdapter[item.adapter] = (byAdapter[item.adapter] || 0) + 1;
      if (item.subtype === RESOURCE_SUBTYPES.PRESET && item.metadata?.extra?.isActive) {
        activePreset = item.metadata.title;
      }
    }

    return {
      total: all.length,
      available,
      unavailable,
      favorites,
      activePreset,
      bySubtype,
      byAdapter,
    };
  }

  dispose() {
    for (const id of Array.from(this._adapters.keys())) {
      this.unregisterAdapter(id);
    }
  }
}

export const resourceService = new ResourceService();
