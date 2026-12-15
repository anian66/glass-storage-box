/**
 * src/services/actionService.js — P6 统一动作系统、L1/L2/L3 权限分级与撤销栈
 *
 * 权限分级：
 *  - L1：读取、索引、搜索、分类、收藏 -> 默认允许
 *  - L2：打开、切换、跳转原生管理页、调用公开受支持接口 -> 根据对象/接口能力开放
 *  - L3：修改、删除、覆盖、批量操作 -> 必须明确授权（authorized: true）与确认（confirmed: true），并在执行前自动备份/入撤销栈
 */
import { eventBus } from '../core/eventBus.js';
import { createLogger } from '../core/logger.js';
import { registry as defaultRegistry } from '../core/registry.js';
import { backupService as defaultBackupService } from '../core/backupService.js';
import { resourceService as defaultResourceService } from './resourceService.js';

const log = createLogger('actionService');

export const PERMISSION_LEVELS = Object.freeze({
  L1: 'L1',
  L2: 'L2',
  L3: 'L3',
});

export const ACTION_LEVEL_MAP = Object.freeze({
  read: PERMISSION_LEVELS.L1,
  index: PERMISSION_LEVELS.L1,
  search: PERMISSION_LEVELS.L1,
  categorize: PERMISSION_LEVELS.L1,
  tag: PERMISSION_LEVELS.L1,
  favorite: PERMISSION_LEVELS.L1,

  open: PERMISSION_LEVELS.L2,
  switch: PERMISSION_LEVELS.L2,
  toggle: PERMISSION_LEVELS.L2,
  run: PERMISSION_LEVELS.L2,
  'navigate-native': PERMISSION_LEVELS.L2,
  'call-public-api': PERMISSION_LEVELS.L2,

  modify: PERMISSION_LEVELS.L3,
  delete: PERMISSION_LEVELS.L3,
  overwrite: PERMISSION_LEVELS.L3,
  'batch-modify': PERMISSION_LEVELS.L3,
  'batch-delete': PERMISSION_LEVELS.L3,
});

export class ActionService {
  constructor({
    registry = defaultRegistry,
    resourceService = defaultResourceService,
    backupService = defaultBackupService,
    bus = eventBus,
    getStateSnapshot = () => ({}),
    maxLogEntries = 100,
    maxUndoEntries = 30,
  } = {}) {
    this._registry = registry;
    this._resourceService = resourceService;
    this._backupService = backupService;
    this._bus = bus;
    this._getStateSnapshot = getStateSnapshot;
    this._maxLogEntries = maxLogEntries;
    this._maxUndoEntries = maxUndoEntries;
    this._actionLog = [];
    this._undoStack = [];
  }

  getActionLevel(action) {
    return ACTION_LEVEL_MAP[String(action || '').trim()] || PERMISSION_LEVELS.L3;
  }

  _recordLog(entry) {
    const rec = {
      timestamp: Date.now(),
      ...entry,
    };
    this._actionLog.unshift(rec);
    if (this._actionLog.length > this._maxLogEntries) {
      this._actionLog.length = this._maxLogEntries;
    }
    this._bus?.emit('action:recorded', rec);
    return rec;
  }

  getActionLog(limit = 50) {
    return this._actionLog.slice(0, limit).map((e) => ({ ...e }));
  }

  clearActionLog() {
    this._actionLog.length = 0;
  }

  pushUndo(label, undoFn) {
    if (typeof undoFn !== 'function') return;
    this._undoStack.unshift({ label: String(label || 'undo'), undoFn, createdAt: Date.now() });
    if (this._undoStack.length > this._maxUndoEntries) {
      this._undoStack.length = this._maxUndoEntries;
    }
  }

  getUndoStack() {
    return this._undoStack.map(({ label, createdAt }) => ({ label, createdAt }));
  }

  async undoLast() {
    const top = this._undoStack.shift();
    if (!top) return { ok: false, reason: 'undo-stack-empty' };
    try {
      await top.undoFn();
      this._recordLog({ action: 'undo', level: PERMISSION_LEVELS.L2, targetId: null, ok: true, detail: top.label });
      return { ok: true, label: top.label };
    } catch (err) {
      log.error('撤销操作失败', err);
      this._recordLog({ action: 'undo', level: PERMISSION_LEVELS.L2, targetId: null, ok: false, error: String(err?.message || err) });
      return { ok: false, reason: 'undo-failed', error: String(err?.message || err) };
    }
  }

  async execute({
    action,
    targetId = null,
    payload = {},
    context = null,
    publicApiFn = null,
    undoFn = null,
  } = {}) {
    const act = String(action || '').trim();
    const level = this.getActionLevel(act);

    // L3 强门控：必须同时明确授权和确认
    if (level === PERMISSION_LEVELS.L3) {
      if (payload?.authorized !== true || payload?.confirmed !== true) {
        const res = {
          ok: false,
          level,
          action: act,
          reason: 'l3-requires-authorization-and-confirmation',
        };
        this._recordLog({ action: act, level, targetId, ok: false, reason: res.reason });
        return res;
      }
      // 关键操作前自动创建配置备份快照
      this._backupService?.createSnapshot(this._getStateSnapshot(), `pre-l3:${act}`);
    }

    try {
      let result = null;

      // L1 操作
      if (level === PERMISSION_LEVELS.L1) {
        if (act === 'search') {
          result = { ok: true, data: this._resourceService.search(payload.query || '', payload.filters || {}) };
        } else if (act === 'favorite' && targetId) {
          const prevFav = this._registry.relations.isFavorite(targetId);
          const nextFav = typeof payload.favorite === 'boolean' ? payload.favorite : !prevFav;
          this._registry.relations.setFavorite(targetId, nextFav);
          this.pushUndo(`favorite:${targetId}`, () => this._registry.relations.setFavorite(targetId, prevFav));
          result = { ok: true, favorite: nextFav };
        } else if (act === 'categorize' && targetId && payload.categoryId) {
          this._registry.relations.addObjectToCategory(targetId, payload.categoryId);
          this.pushUndo(`categorize:${targetId}`, () => this._registry.relations.removeObjectFromCategory(targetId, payload.categoryId));
          result = { ok: true, categoryId: payload.categoryId };
        } else if (act === 'tag' && targetId && payload.tag) {
          this._registry.relations.addTag(targetId, payload.tag);
          this.pushUndo(`tag:${targetId}`, () => this._registry.relations.removeTag(targetId, payload.tag));
          result = { ok: true, tag: payload.tag };
        } else if (act === 'read' && targetId) {
          result = { ok: true, data: this._registry.get(targetId) };
        } else {
          result = { ok: false, reason: 'invalid-l1-params' };
        }
      }

      // L2 操作（根据对象能力或公开接口开放）
      else if (level === PERMISSION_LEVELS.L2) {
        if (act === 'call-public-api') {
          if (typeof publicApiFn !== 'function') {
            result = { ok: false, reason: 'public-api-not-supported' };
          } else {
            const data = await publicApiFn(payload);
            result = { ok: true, data };
          }
        } else if (act === 'open' || act === 'navigate-native') {
          result = await this._resourceService.openResource(targetId, context);
        } else {
          const target = targetId ? this._registry.get(targetId) : null;
          if (!target) {
            result = { ok: false, reason: 'target-not-found' };
          } else if (!Array.isArray(target.capabilities) || !target.capabilities.includes(act)) {
            result = { ok: false, reason: 'capability-not-supported', action: act };
          } else {
            result = await this._resourceService.executeAction(targetId, act, payload, context);
          }
        }
      }

      // L3 受控写/删操作
      else if (level === PERMISSION_LEVELS.L3) {
        if (typeof payload.authorizedExecutor === 'function') {
          const data = await payload.authorizedExecutor(targetId, payload);
          result = { ok: true, data };
        } else if (targetId) {
          result = await this._resourceService.executeAction(targetId, act, payload, context);
        } else {
          result = { ok: false, reason: 'missing-l3-executor-or-target' };
        }
        if (result?.ok && typeof undoFn === 'function') {
          this.pushUndo(`l3:${act}:${targetId || 'batch'}`, undoFn);
        }
      }

      const finalRes = { ...result, level, action: act };
      this._recordLog({
        action: act,
        level,
        targetId,
        ok: Boolean(finalRes.ok),
        reason: finalRes.reason || null,
      });
      return finalRes;
    } catch (err) {
      log.error(`动作 ${act} 执行异常`, err);
      const errMsg = String(err?.message || err);
      this._recordLog({ action: act, level, targetId, ok: false, error: errMsg });
      return { ok: false, level, action: act, reason: 'execution-error', error: errMsg };
    }
  }
}

export const actionService = new ActionService();
