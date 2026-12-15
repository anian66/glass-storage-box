/**
 * src/adapters/baseAdapter.js — 资源与扩展适配器基类
 *
 * 原则：
 *  - 默认只读索引、分类、收藏和快捷打开。
 *  - 编辑、覆盖、删除和批量操作必须显式授权（payload.authorized === true）且仅通过公开接口执行。
 */
import { createLogger } from '../core/logger.js';

export const L3_MUTATING_ACTIONS = new Set([
  'edit',
  'modify',
  'update',
  'overwrite',
  'delete',
  'batch-edit',
  'batch-delete',
]);

export function resolveHostContext(hostWin = globalThis) {
  const win = hostWin || globalThis;
  let stContext = null;
  try {
    if (typeof win.SillyTavern?.getContext === 'function') {
      stContext = win.SillyTavern.getContext();
    }
  } catch (_) {}
  return {
    hostWin: win,
    doc: win.document || null,
    stContext,
    tavernHelper: win.TavernHelper || null,
  };
}

export function normalizeAdapterContext(context) {
  if (context && ('stContext' in context || 'tavernHelper' in context || 'doc' in context)) {
    return {
      hostWin: context.hostWin || globalThis,
      doc: context.doc ?? null,
      stContext: context.stContext ?? null,
      tavernHelper: context.tavernHelper ?? null,
    };
  }
  return resolveHostContext(context?.hostWin);
}

export class BaseAdapter {
  constructor({ id, name, resourceSubtype = '' } = {}) {
    if (!id) throw new Error('BaseAdapter requires an id');
    this.id = String(id);
    this.name = String(name || id);
    this.resourceSubtype = String(resourceSubtype || '');
    this.log = createLogger(`adapter:${this.id}`);
    this._disposed = false;
    this._unsubscribers = [];
  }

  get isDisposed() {
    return this._disposed;
  }

  /** 检测当前宿主环境中该适配器是否可用 */
  detect(_context) {
    return false;
  }

  /** 只读发现并返回规范化对象数组（严禁在 discover 中修改宿主数据） */
  async discover(_context) {
    return [];
  }

  getMetadata(target) {
    return target?.metadata ? { ...target.metadata } : {};
  }

  getCapabilities(target) {
    return Array.isArray(target?.capabilities) ? [...target.capabilities] : ['open', 'favorite'];
  }

  /** 快捷打开资源或跳转到原生管理界面 */
  async open(_target, _context) {
    return { ok: false, reason: 'open-not-supported' };
  }

  /** 受控动作执行入口：L3 写入/删除动作必须显式授权 */
  async execute(action, target, payload = {}, context = {}) {
    const act = String(action || '').trim();
    if (!act) return { ok: false, reason: 'missing-action' };
    if (L3_MUTATING_ACTIONS.has(act) && payload?.authorized !== true) {
      return {
        ok: false,
        reason: 'requires-explicit-authorization',
        action: act,
      };
    }
    if (act === 'open') {
      return this.open(target, context);
    }
    return { ok: false, reason: 'unsupported-action', action: act };
  }

  /** 订阅底层变化（可选），返回注销函数 */
  subscribe(_callback, _context) {
    return () => {};
  }

  _trackUnsub(fn) {
    if (typeof fn === 'function') this._unsubscribers.push(fn);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const off of this._unsubscribers.splice(0)) {
      try { off(); } catch (_) {}
    }
  }
}
