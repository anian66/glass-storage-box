/**
 * src/core/relations.js — 纯引用关系存储（分类 / 标签 / 收藏 / 最近使用）
 *
 * 核心约束：
 *  - 分类、标签、收藏仅保存对象 ID 引用，绝不复制原始对象数据。
 *  - 同一对象可同时出现在多个分类与多个标签视图中。
 */
import { eventBus } from './eventBus.js';

export class RelationStore {
  constructor(bus = eventBus) {
    this._bus = bus;
    this._categories = new Map(); // categoryId -> { id, name, icon, order, itemIds: Set<string> }
    this._tags = new Map();       // tag -> Set<string>
    this._favorites = new Set();  // Set<string>
    this._recents = [];           // Array<{ id: string, lastUsed: number }>
  }

  // ---------- 分类管理（支持多对多） ----------

  upsertCategory({ id, name, icon = '', order = 0 } = {}) {
    const cid = String(id || '').trim();
    if (!cid) throw new Error('Category id is required');
    const prev = this._categories.get(cid);
    const cat = {
      id: cid,
      name: String(name || prev?.name || cid).trim().slice(0, 32),
      icon: String(icon ?? prev?.icon ?? ''),
      order: Number.isFinite(Number(order)) ? Number(order) : (prev?.order || 0),
      itemIds: prev ? prev.itemIds : new Set(),
    };
    this._categories.set(cid, cat);
    this._bus?.emit('relations:categoryUpdated', { id: cat.id, name: cat.name });
    return this.getCategory(cid);
  }

  deleteCategory(categoryId) {
    if (!this._categories.has(categoryId)) return false;
    this._categories.delete(categoryId);
    this._bus?.emit('relations:categoryDeleted', { id: categoryId });
    return true;
  }

  getCategory(categoryId) {
    const cat = this._categories.get(categoryId);
    if (!cat) return null;
    return {
      id: cat.id,
      name: cat.name,
      icon: cat.icon,
      order: cat.order,
      itemIds: Array.from(cat.itemIds),
    };
  }

  listCategories() {
    return Array.from(this._categories.values())
      .sort((a, b) => a.order - b.order)
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        order: cat.order,
        itemIds: Array.from(cat.itemIds),
      }));
  }

  addObjectToCategory(objectId, categoryId) {
    const oid = String(objectId || '').trim();
    const cid = String(categoryId || '').trim();
    if (!oid || !cid) return false;
    if (!this._categories.has(cid)) {
      this.upsertCategory({ id: cid, name: cid });
    }
    const set = this._categories.get(cid).itemIds;
    if (set.has(oid)) return false;
    set.add(oid);
    this._bus?.emit('relations:changed', { kind: 'category:add', objectId: oid, categoryId: cid });
    return true;
  }

  removeObjectFromCategory(objectId, categoryId) {
    const cat = this._categories.get(categoryId);
    if (!cat) return false;
    const deleted = cat.itemIds.delete(objectId);
    if (deleted) {
      this._bus?.emit('relations:changed', { kind: 'category:remove', objectId, categoryId });
    }
    return deleted;
  }

  getObjectCategories(objectId) {
    const out = [];
    for (const cat of this._categories.values()) {
      if (cat.itemIds.has(objectId)) out.push(cat.id);
    }
    return out;
  }

  getCategoryObjectIds(categoryId) {
    const cat = this._categories.get(categoryId);
    return cat ? Array.from(cat.itemIds) : [];
  }

  // ---------- 标签管理（纯引用） ----------

  addTag(objectId, tag) {
    const oid = String(objectId || '').trim();
    const t = String(tag || '').trim();
    if (!oid || !t) return false;
    let set = this._tags.get(t);
    if (!set) {
      set = new Set();
      this._tags.set(t, set);
    }
    if (set.has(oid)) return false;
    set.add(oid);
    this._bus?.emit('relations:changed', { kind: 'tag:add', objectId: oid, tag: t });
    return true;
  }

  removeTag(objectId, tag) {
    const set = this._tags.get(tag);
    if (!set) return false;
    const deleted = set.delete(objectId);
    if (set.size === 0) this._tags.delete(tag);
    if (deleted) {
      this._bus?.emit('relations:changed', { kind: 'tag:remove', objectId, tag });
    }
    return deleted;
  }

  getObjectTags(objectId) {
    const out = [];
    for (const [tag, set] of this._tags.entries()) {
      if (set.has(objectId)) out.push(tag);
    }
    return out;
  }

  getTagObjectIds(tag) {
    const set = this._tags.get(tag);
    return set ? Array.from(set) : [];
  }

  listTags() {
    return Array.from(this._tags.entries()).map(([tag, set]) => ({
      tag,
      count: set.size,
      itemIds: Array.from(set),
    }));
  }

  // ---------- 收藏管理（纯引用） ----------

  setFavorite(objectId, isFav) {
    const oid = String(objectId || '').trim();
    if (!oid) return false;
    const changed = isFav ? !this._favorites.has(oid) : this._favorites.has(oid);
    if (!changed) return false;
    if (isFav) this._favorites.add(oid);
    else this._favorites.delete(oid);
    this._bus?.emit('relations:changed', { kind: 'favorite', objectId: oid, favorite: Boolean(isFav) });
    return true;
  }

  isFavorite(objectId) {
    return this._favorites.has(objectId);
  }

  getFavoriteIds() {
    return Array.from(this._favorites);
  }

  // ---------- 最近使用（纯引用） ----------

  recordUsage(objectId, ts = Date.now(), maxEntries = 50) {
    const oid = String(objectId || '').trim();
    if (!oid) return;
    this._recents = this._recents.filter((r) => r.id !== oid);
    this._recents.unshift({ id: oid, lastUsed: Number(ts) || Date.now() });
    if (this._recents.length > maxEntries) this._recents.length = maxEntries;
  }

  getRecentIds(limit = 20) {
    return this._recents.slice(0, limit).map((r) => r.id);
  }

  // ---------- 引用清理（仅移除收纳盒索引引用，不触碰原始资源） ----------

  removeObjectReferences(objectId) {
    for (const cat of this._categories.values()) {
      cat.itemIds.delete(objectId);
    }
    for (const [tag, set] of Array.from(this._tags.entries())) {
      set.delete(objectId);
      if (set.size === 0) this._tags.delete(tag);
    }
    this._favorites.delete(objectId);
    this._recents = this._recents.filter((r) => r.id !== objectId);
  }

  clear() {
    this._categories.clear();
    this._tags.clear();
    this._favorites.clear();
    this._recents = [];
  }

  toJSON() {
    const categories = {};
    for (const [cid, cat] of this._categories.entries()) {
      categories[cid] = {
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        order: cat.order,
        itemIds: Array.from(cat.itemIds),
      };
    }
    const tags = {};
    for (const [t, set] of this._tags.entries()) {
      tags[t] = Array.from(set);
    }
    return {
      categories,
      tags,
      favorites: Array.from(this._favorites),
      recents: this._recents.map((r) => ({ id: r.id, lastUsed: r.lastUsed })),
    };
  }

  fromJSON(raw = {}) {
    this.clear();
    if (!raw || typeof raw !== 'object') return;
    if (raw.categories && typeof raw.categories === 'object') {
      for (const cat of Object.values(raw.categories)) {
        if (!cat || typeof cat.id !== 'string') continue;
        this._categories.set(cat.id, {
          id: cat.id,
          name: String(cat.name || cat.id),
          icon: String(cat.icon || ''),
          order: Number(cat.order) || 0,
          itemIds: new Set(Array.isArray(cat.itemIds) ? cat.itemIds.filter((x) => typeof x === 'string') : []),
        });
      }
    }
    if (raw.tags && typeof raw.tags === 'object') {
      for (const [t, ids] of Object.entries(raw.tags)) {
        if (!t || !Array.isArray(ids)) continue;
        const set = new Set(ids.filter((x) => typeof x === 'string'));
        if (set.size > 0) this._tags.set(t, set);
      }
    }
    if (Array.isArray(raw.favorites)) {
      for (const id of raw.favorites) {
        if (typeof id === 'string' && id) this._favorites.add(id);
      }
    }
    if (Array.isArray(raw.recents)) {
      this._recents = raw.recents
        .filter((r) => r && typeof r.id === 'string' && r.id)
        .map((r) => ({ id: r.id, lastUsed: Number(r.lastUsed) || 0 }));
    }
  }
}

export const relations = new RelationStore(eventBus);
