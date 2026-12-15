/**
 * src/adapters/extensionAdapterManager.js — 可插拔第三方扩展适配器管理器
 *
 * 职责：
 *  - 支持扩展专属 Adapter 注册、启用、停用与 dispose。
 *  - 执行 DOM 接管安全评估（VDOM 保护、Shadow DOM 保护、来源不明禁止接管、重复接管冲突检测）。
 *  - 对不兼容对象自动提供「仅记录入口 / 快捷打开（entry-only）」降级方案。
 */
import { createLogger } from '../core/logger.js';

const log = createLogger('extensionAdapterManager');

export const COMPAT_STATUS = Object.freeze({
  NATIVE: 'native',
  COMPATIBLE: 'compatible',
  ENTRY_ONLY: 'entry-only',
  INCOMPATIBLE: 'incompatible',
  DISABLED: 'disabled',
});

export function hasVdomFrameworkSignature(el) {
  if (!el || typeof el !== 'object') return false;
  try {
    const keys = Object.keys(el);
    for (const k of keys) {
      if (
        k.startsWith('__reactFiber$') ||
        k.startsWith('__reactProps$') ||
        k.startsWith('__reactInternalInstance$') ||
        k === '__vue__' ||
        k === '__vueParentComponent' ||
        k === '__vue_app__' ||
        k === '__svelte_meta' ||
        k === '_x_dataStack'
      ) {
        return true;
      }
    }
  } catch (_) {}
  return false;
}

export function isShadowDomProtected(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.shadowRoot) return true;
  try {
    const root = typeof el.getRootNode === 'function' ? el.getRootNode() : null;
    if (root && root.host) return true;
  } catch (_) {}
  return false;
}

export class ExtensionAdapterManager {
  constructor() {
    this._entries = new Map(); // adapterId -> { adapter, enabled, compatibility, managedTargets: Set<string>, lastError }
    this._targetOwners = new Map(); // targetKey -> Set<adapterId>
    this._domClaims = new WeakMap(); // Element -> Set<adapterId>
    this._conflicts = [];
  }

  register(adapter, { enabled = true, compatibility = COMPAT_STATUS.COMPATIBLE } = {}) {
    if (!adapter || !adapter.id) {
      throw new Error('ExtensionAdapterManager.register requires an adapter with id');
    }
    if (this._entries.has(adapter.id)) {
      this.unregister(adapter.id);
    }
    this._entries.set(adapter.id, {
      adapter,
      enabled: Boolean(enabled),
      compatibility: enabled ? compatibility : COMPAT_STATUS.DISABLED,
      baseCompatibility: compatibility,
      managedTargets: new Set(),
      lastError: null,
    });
    return this.getStatus(adapter.id);
  }

  unregister(adapterId) {
    const rec = this._entries.get(adapterId);
    if (!rec) return false;
    this._releaseAdapterClaims(adapterId);
    try { rec.adapter.dispose?.(); } catch (err) { log.warn(`dispose 适配器 ${adapterId} 异常`, err); }
    this._entries.delete(adapterId);
    return true;
  }

  enable(adapterId) {
    const rec = this._entries.get(adapterId);
    if (!rec) return false;
    rec.enabled = true;
    rec.compatibility = rec.baseCompatibility || COMPAT_STATUS.COMPATIBLE;
    return true;
  }

  disable(adapterId) {
    const rec = this._entries.get(adapterId);
    if (!rec) return false;
    rec.enabled = false;
    rec.compatibility = COMPAT_STATUS.DISABLED;
    this._releaseAdapterClaims(adapterId);
    return true;
  }

  get(adapterId) {
    return this._entries.get(adapterId)?.adapter || null;
  }

  getStatus(adapterId) {
    const rec = this._entries.get(adapterId);
    if (!rec) return null;
    return {
      id: rec.adapter.id,
      name: rec.adapter.name || rec.adapter.id,
      enabled: rec.enabled,
      compatibility: rec.compatibility,
      managedCount: rec.managedTargets.size,
      lastError: rec.lastError,
    };
  }

  listStatuses() {
    return Array.from(this._entries.keys()).map((id) => this.getStatus(id));
  }

  /**
   * DOM 接管安全评估（严格执行 P4 DOM 安全规则）：
   *  - 来源不明且非手动登记 -> 禁止自动接管，降级 entry-only
   *  - React/Vue/Svelte 等 VDOM 节点 -> 禁止原生直移，降级 entry-only/mirror
   *  - Shadow DOM 节点 -> 禁止破坏 Shadow DOM，降级 entry-only
   *  - 已被其他适配器接管 -> 标记重复接管冲突并阻止二次接管
   */
  evaluateDomTakeoverSafety(el, {
    adapterId = 'default',
    targetKey = '',
    sourceConfidence = 'unknown',
    manual = false,
  } = {}) {
    const reasons = [];
    let allowDirectMove = true;
    let allowAutoTakeover = true;
    let recommendedMode = 'reparent';
    let conflict = null;

    if (!el || el.nodeType !== 1) {
      return {
        allowAutoTakeover: false,
        allowDirectMove: false,
        recommendedMode: 'entry-only',
        compatibility: COMPAT_STATUS.INCOMPATIBLE,
        reasons: ['invalid-dom-node'],
        conflict: null,
      };
    }

    // 检查重复接管冲突
    const existingDomOwners = this._domClaims.get(el);
    if (existingDomOwners && existingDomOwners.size > 0 && !existingDomOwners.has(adapterId)) {
      const owners = Array.from(existingDomOwners);
      conflict = {
        type: 'duplicate-takeover',
        targetKey: targetKey || el.id || 'anonymous-node',
        existingAdapters: owners,
        attemptingAdapter: adapterId,
      };
      this._conflicts.push(conflict);
      return {
        allowAutoTakeover: false,
        allowDirectMove: false,
        recommendedMode: 'entry-only',
        compatibility: COMPAT_STATUS.INCOMPATIBLE,
        reasons: ['duplicate-takeover-conflict'],
        conflict,
      };
    }

    if (sourceConfidence === 'unknown' && !manual) {
      allowAutoTakeover = false;
      allowDirectMove = false;
      recommendedMode = 'entry-only';
      reasons.push('unknown-origin-no-auto-takeover');
    }

    if (hasVdomFrameworkSignature(el)) {
      allowDirectMove = false;
      recommendedMode = allowAutoTakeover ? 'mirror' : 'entry-only';
      reasons.push('vdom-framework-managed');
    }

    if (isShadowDomProtected(el)) {
      allowDirectMove = false;
      recommendedMode = 'entry-only';
      reasons.push('shadow-dom-protected');
    }

    const compatibility = !allowAutoTakeover
      ? COMPAT_STATUS.ENTRY_ONLY
      : (allowDirectMove ? COMPAT_STATUS.NATIVE : COMPAT_STATUS.COMPATIBLE);

    return {
      allowAutoTakeover,
      allowDirectMove,
      recommendedMode,
      compatibility,
      reasons,
      conflict,
    };
  }

  /**
   * 声明某适配器接管某 DOM 目标；若已被其他适配器接管则记录冲突并拒绝重复接管。
   */
  claimTarget(adapterId, targetKey, el = null) {
    const rec = this._entries.get(adapterId);
    if (!rec || !rec.enabled) {
      return { ok: false, reason: 'adapter-disabled-or-missing' };
    }

    const owners = this._targetOwners.get(targetKey);
    if (owners && owners.size > 0 && !owners.has(adapterId)) {
      const conflict = {
        type: 'duplicate-takeover',
        targetKey,
        existingAdapters: Array.from(owners),
        attemptingAdapter: adapterId,
      };
      this._conflicts.push(conflict);
      return { ok: false, reason: 'duplicate-takeover-conflict', conflict };
    }

    if (el && el.nodeType === 1) {
      let domSet = this._domClaims.get(el);
      if (domSet && domSet.size > 0 && !domSet.has(adapterId)) {
        const conflict = {
          type: 'duplicate-takeover',
          targetKey,
          existingAdapters: Array.from(domSet),
          attemptingAdapter: adapterId,
        };
        this._conflicts.push(conflict);
        return { ok: false, reason: 'duplicate-takeover-conflict', conflict };
      }
      if (!domSet) {
        domSet = new Set();
        this._domClaims.set(el, domSet);
      }
      domSet.add(adapterId);
    }

    let keySet = this._targetOwners.get(targetKey);
    if (!keySet) {
      keySet = new Set();
      this._targetOwners.set(targetKey, keySet);
    }
    keySet.add(adapterId);
    rec.managedTargets.add(targetKey);
    return { ok: true };
  }

  _releaseAdapterClaims(adapterId) {
    const rec = this._entries.get(adapterId);
    if (!rec) return;
    for (const targetKey of rec.managedTargets) {
      const set = this._targetOwners.get(targetKey);
      if (set) {
        set.delete(adapterId);
        if (set.size === 0) this._targetOwners.delete(targetKey);
      }
    }
    rec.managedTargets.clear();
  }

  getConflicts() {
    return [...this._conflicts];
  }

  clearConflicts() {
    this._conflicts.length = 0;
  }

  async runEnabledAdapters(context) {
    const discovered = [];
    for (const [id, rec] of this._entries.entries()) {
      if (!rec.enabled) continue;
      try {
        if (!rec.adapter.detect(context)) continue;
        const items = await rec.adapter.discover(context);
        if (Array.isArray(items)) {
          for (const it of items) {
            discovered.push({ adapterId: id, item: it });
          }
        }
        rec.lastError = null;
      } catch (err) {
        rec.lastError = String(err?.message || err);
        log.error(`扩展适配器 ${id} 执行失败`, err);
      }
    }
    return discovered;
  }

  dispose() {
    for (const id of Array.from(this._entries.keys())) {
      this.unregister(id);
    }
    this._targetOwners.clear();
    this._conflicts.length = 0;
  }
}

export const extensionAdapterManager = new ExtensionAdapterManager();
