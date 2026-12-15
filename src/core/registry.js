/**
 * src/core/registry.js — P2 统一对象注册表
 *
 * 职责：
 *  - 统一注册与索引扩展、悬浮 UI、资源与用户自定义入口对象。
 *  - 支持别名映射（legacySig / sourceKey / pluginId），处理对象改名、消失、重新出现与来源变化。
 *  - 与 RelationStore 协作实现纯引用分类/标签/收藏视图，绝不复制原始对象。
 *  - 严格区分「从收纳盒移除索引（index-only）」与「删除原始资源（delete-original）」。
 */
import { eventBus } from './eventBus.js';
import { normalizeManagedObject, REMOVAL_MODES } from './models.js';
import { normalizeAlias } from './idGenerator.js';
import { RelationStore, relations as defaultRelations } from './relations.js';

export class ObjectRegistry {
  constructor(bus = eventBus, relationStore = defaultRelations) {
    this._bus = bus;
    this._relations = relationStore || new RelationStore(bus);
    this._items = new Map();       // canonical id -> normalized object
    this._aliases = new Map();     // aliasKey -> canonical id
    this._idAliases = new Map();   // canonical id -> Set<aliasKey>
  }

  get relations() {
    return this._relations;
  }

  bindAlias(aliasKey, id) {
    const key = String(aliasKey || '').trim();
    const oid = String(id || '').trim();
    if (!key || !oid || !this._items.has(oid)) return false;
    this._aliases.set(key, oid);
    let set = this._idAliases.get(oid);
    if (!set) {
      set = new Set();
      this._idAliases.set(oid, set);
    }
    set.add(key);
    return true;
  }

  resolveId(idOrAlias) {
    const key = String(idOrAlias || '').trim();
    if (!key) return null;
    if (this._items.has(key)) return key;
    const mapped = this._aliases.get(key);
    if (mapped && this._items.has(mapped)) return mapped;
    return null;
  }

  _extractAutoAliases(obj) {
    const out = [];
    if (obj.metadata?.legacySig) out.push(normalizeAlias('legacy', obj.metadata.legacySig));
    if (obj.source?.sourceKey) out.push(normalizeAlias('source', `${obj.type}:${obj.subtype}:${obj.source.sourceKey}`));
    if (obj.source?.pluginId) out.push(normalizeAlias('plugin', `${obj.type}:${obj.source.pluginId}`));
    return out.filter(Boolean);
  }

  _projectWithRelations(obj) {
    if (!obj) return null;
    const categoryIds = this._relations.getObjectCategories(obj.id);
    const relationTags = this._relations.getObjectTags(obj.id);
    const mergedTags = Array.from(new Set([...(obj.metadata?.tags || []), ...relationTags]));
    const favorite = this._relations.isFavorite(obj.id);
    return {
      ...obj,
      source: { ...obj.source },
      metadata: { ...obj.metadata, tags: mergedTags, extra: { ...(obj.metadata?.extra || {}) } },
      state: {
        ...obj.state,
        favorite,
        categoryId: categoryIds[0] || null,
        categoryIds,
      },
      capabilities: [...obj.capabilities],
      timestamps: { ...obj.timestamps },
    };
  }

  /**
   * 创建或更新统一对象：
   *  - 自动通过 ID 或别名定位既有对象
   *  - 识别改名（title 变化）、来源变化（provider/pluginId 变化）、消失后重新出现（available false -> true）
   */
  upsert(entry, { aliases = [] } = {}) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('ObjectRegistry.upsert requires an object entry');
    }

    const candidate = normalizeManagedObject(entry);
    const autoAliases = [...this._extractAutoAliases(candidate), ...aliases.map((a) => String(a || '').trim()).filter(Boolean)];

    let existingId = this.resolveId(candidate.id);
    if (!existingId) {
      for (const a of autoAliases) {
        const hit = this.resolveId(a);
        if (hit) {
          existingId = hit;
          break;
        }
      }
    }

    const now = Date.now();
    const prev = existingId ? this._items.get(existingId) : null;
    const finalId = prev ? prev.id : candidate.id;

    const merged = prev
      ? {
          ...candidate,
          id: finalId,
          timestamps: {
            created: prev.timestamps.created || now,
            updated: now,
            lastUsed: entry.timestamps?.lastUsed ?? prev.timestamps.lastUsed ?? 0,
          },
        }
      : {
          ...candidate,
          id: finalId,
          timestamps: {
            created: candidate.timestamps.created || now,
            updated: now,
            lastUsed: candidate.timestamps.lastUsed || 0,
          },
        };

    this._items.set(finalId, merged);
    for (const a of autoAliases) {
      this.bindAlias(a, finalId);
    }

    // 同步初始分类/标签/收藏到纯引用关系表（不复制对象）
    for (const cid of candidate.state.categoryIds || []) {
      this._relations.addObjectToCategory(finalId, cid);
    }
    for (const t of candidate.metadata.tags || []) {
      this._relations.addTag(finalId, t);
    }
    if (!prev && entry.state?.favorite === true) {
      this._relations.setFavorite(finalId, true);
    }

    const projected = this._projectWithRelations(merged);

    if (!prev) {
      this._bus?.emit('registry:added', projected);
    } else {
      if (prev.metadata.title !== merged.metadata.title) {
        this._bus?.emit('registry:renamed', {
          id: finalId,
          oldTitle: prev.metadata.title,
          newTitle: merged.metadata.title,
          item: projected,
        });
      }
      if (prev.source.provider !== merged.source.provider || prev.source.pluginId !== merged.source.pluginId) {
        this._bus?.emit('registry:sourceChanged', {
          id: finalId,
          oldSource: { ...prev.source },
          newSource: { ...merged.source },
          item: projected,
        });
      }
      if (prev.state.available === false && merged.state.available === true) {
        this._bus?.emit('registry:reappeared', projected);
      }
      this._bus?.emit('registry:updated', projected);
    }

    return projected;
  }

  /** P1 兼容方法：等价于 upsert */
  register(entry, opts) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) {
      throw new Error('ObjectRegistry.register requires a non-empty string id');
    }
    return this.upsert(entry, opts);
  }

  /**
   * 标记对象暂时消失（如插件被禁用、节点被卸载或文件暂不可见）：
   * 保留对象身份与分类/标签/收藏引用，后续重新出现时自动无缝恢复。
   */
  markDisappeared(idOrAlias, reason = 'unavailable') {
    const id = this.resolveId(idOrAlias);
    if (!id) return null;
    const cur = this._items.get(id);
    if (!cur) return null;
    const updated = {
      ...cur,
      state: {
        ...cur.state,
        available: false,
        missingReason: String(reason || 'unavailable'),
      },
      timestamps: {
        ...cur.timestamps,
        updated: Date.now(),
      },
    };
    this._items.set(id, updated);
    const projected = this._projectWithRelations(updated);
    this._bus?.emit('registry:disappeared', { id, reason: updated.state.missingReason, item: projected });
    return projected;
  }

  /**
   * 仅从收纳盒移除索引（index-only）：绝不删除底层原始资源。
   */
  removeFromIndex(idOrAlias, { cleanRelations = true } = {}) {
    const id = this.resolveId(idOrAlias);
    if (!id) return { removed: false, mode: REMOVAL_MODES.INDEX_ONLY, id: null };
    const prev = this._projectWithRelations(this._items.get(id));
    this._items.delete(id);

    const aliases = this._idAliases.get(id);
    if (aliases) {
      for (const a of aliases) {
        if (this._aliases.get(a) === id) this._aliases.delete(a);
      }
      this._idAliases.delete(id);
    }
    if (cleanRelations) {
      this._relations.removeObjectReferences(id);
    }

    this._bus?.emit('registry:indexRemoved', { id, mode: REMOVAL_MODES.INDEX_ONLY, item: prev });
    this._bus?.emit('registry:removed', prev);
    return { removed: true, mode: REMOVAL_MODES.INDEX_ONLY, id, item: prev };
  }

  /**
   * 删除原始资源（delete-original）：受控入口，必须显式授权并提供合法执行器，
   * 绝不会由普通移除索引操作隐式触发。
   */
  async requestOriginalDelete(idOrAlias, { authorized = false, executor = null } = {}) {
    const id = this.resolveId(idOrAlias);
    if (!id) {
      return { ok: false, mode: REMOVAL_MODES.DELETE_ORIGINAL, reason: 'not-found' };
    }
    if (authorized !== true) {
      return { ok: false, mode: REMOVAL_MODES.DELETE_ORIGINAL, reason: 'requires-explicit-authorization' };
    }
    if (typeof executor !== 'function') {
      return { ok: false, mode: REMOVAL_MODES.DELETE_ORIGINAL, reason: 'missing-authorized-executor' };
    }
    const target = this.get(id);
    await executor(target);
    this.removeFromIndex(id, { cleanRelations: true });
    this._bus?.emit('registry:originalDeleted', { id, mode: REMOVAL_MODES.DELETE_ORIGINAL, item: target });
    return { ok: true, mode: REMOVAL_MODES.DELETE_ORIGINAL, id };
  }

  /** P1 兼容方法：仅移除索引 */
  unregister(idOrAlias) {
    return this.removeFromIndex(idOrAlias, { cleanRelations: true }).removed;
  }

  markUsed(idOrAlias, ts = Date.now()) {
    const id = this.resolveId(idOrAlias);
    if (!id) return null;
    const cur = this._items.get(id);
    const updated = {
      ...cur,
      timestamps: { ...cur.timestamps, lastUsed: Number(ts) || Date.now() },
    };
    this._items.set(id, updated);
    this._relations.recordUsage(id, updated.timestamps.lastUsed);
    return this._projectWithRelations(updated);
  }

  get(idOrAlias) {
    const id = this.resolveId(idOrAlias);
    if (!id) return null;
    return this._projectWithRelations(this._items.get(id));
  }

  has(idOrAlias) {
    return this.resolveId(idOrAlias) !== null;
  }

  get size() {
    return this._items.size;
  }

  list(filter = null) {
    const all = Array.from(this._items.values()).map((obj) => this._projectWithRelations(obj));
    if (!filter) return all;
    if (typeof filter === 'function') return all.filter(filter);
    return all.filter((item) => {
      if (filter.type && item.type !== filter.type) return false;
      if (filter.subtype && item.subtype !== filter.subtype) return false;
      if (filter.adapter && item.adapter !== filter.adapter) return false;
      if (typeof filter.available === 'boolean' && item.state.available !== filter.available) return false;
      if (typeof filter.favorite === 'boolean' && item.state.favorite !== filter.favorite) return false;
      if (filter.categoryId && !item.state.categoryIds.includes(filter.categoryId)) return false;
      if (filter.tag && !item.metadata.tags.includes(filter.tag)) return false;
      return true;
    });
  }

  listByCategory(categoryId) {
    return this._relations
      .getCategoryObjectIds(categoryId)
      .map((id) => this.get(id))
      .filter(Boolean);
  }

  listByTag(tag) {
    return this._relations
      .getTagObjectIds(tag)
      .map((id) => this.get(id))
      .filter(Boolean);
  }

  listFavorites() {
    return this._relations
      .getFavoriteIds()
      .map((id) => this.get(id))
      .filter(Boolean);
  }

  clear({ clearRelations = false } = {}) {
    if (this._items.size === 0 && !clearRelations) return;
    this._items.clear();
    this._aliases.clear();
    this._idAliases.clear();
    if (clearRelations) this._relations.clear();
    this._bus?.emit('registry:cleared', null);
  }
}

export const registry = new ObjectRegistry(eventBus, defaultRelations);
