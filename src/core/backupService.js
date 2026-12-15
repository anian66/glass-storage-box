/**
 * src/core/backupService.js — P6 配置备份、校验恢复与迁移失败回滚保护
 */
import { createLogger } from './logger.js';
import { writeJsonStorage } from './storage.js';
import { CURRENT_SCHEMA_VERSION, migrateStateData } from './migrations.js';

const log = createLogger('backupService');

function computeChecksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj ?? {}));
}

export class BackupService {
  constructor({ maxSnapshots = 10 } = {}) {
    this._maxSnapshots = maxSnapshots;
    this._snapshots = [];
  }

  createSnapshot(stateObj, reason = 'manual') {
    const payload = deepClone(stateObj);
    const serialized = JSON.stringify(payload);
    const snapshot = {
      format: 'glass-storage-box-backup-v1',
      schemaVersion: Number(payload.schemaVersion) || CURRENT_SCHEMA_VERSION,
      createdAt: Date.now(),
      reason: String(reason || 'manual'),
      checksum: computeChecksum(serialized),
      payload,
    };
    this._snapshots.unshift(snapshot);
    if (this._snapshots.length > this._maxSnapshots) {
      this._snapshots.length = this._maxSnapshots;
    }
    return deepClone(snapshot);
  }

  listSnapshots() {
    return this._snapshots.map((s) => ({
      createdAt: s.createdAt,
      reason: s.reason,
      schemaVersion: s.schemaVersion,
      checksum: s.checksum,
    }));
  }

  getLatestSnapshot() {
    return this._snapshots[0] ? deepClone(this._snapshots[0]) : null;
  }

  validateSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
      return { valid: false, reason: 'invalid-snapshot-object' };
    }
    if (snapshot.format !== 'glass-storage-box-backup-v1') {
      return { valid: false, reason: 'unsupported-backup-format' };
    }
    if (!snapshot.payload || typeof snapshot.payload !== 'object' || Array.isArray(snapshot.payload)) {
      return { valid: false, reason: 'invalid-payload' };
    }
    const expected = computeChecksum(JSON.stringify(snapshot.payload));
    if (snapshot.checksum !== expected) {
      return { valid: false, reason: 'checksum-mismatch' };
    }
    return { valid: true };
  }

  restoreSnapshot(snapshot, { currentState = null, storage = null, storageKey = '', applyFn = null } = {}) {
    const check = this.validateSnapshot(snapshot);
    if (!check.valid) {
      return { ok: false, reason: check.reason };
    }

    // 恢复前先保存一份安全快照，确保恢复操作本身也可回退
    let preRestoreSnapshot = null;
    if (currentState && typeof currentState === 'object') {
      preRestoreSnapshot = this.createSnapshot(currentState, 'pre-restore-safety');
    }

    const restored = deepClone(snapshot.payload);
    if (typeof applyFn === 'function') {
      applyFn(restored);
    }
    if (storage && storageKey) {
      writeJsonStorage(storage, storageKey, restored);
    }
    return {
      ok: true,
      restored,
      preRestoreSnapshot,
    };
  }

  /**
   * 数据迁移失败保护：迁移前自动留存快照，迁移抛错或返回 error 时无损回滚。
   */
  safeMigrate(rawState, { migrateFn = migrateStateData, storage = null, storageKey = '' } = {}) {
    const preSnapshot = this.createSnapshot(rawState, 'pre-migration');
    try {
      const res = migrateFn(rawState, { storage, storageKey });
      if (res && !res.error) {
        return { ok: true, result: res, preSnapshot };
      }
      log.warn('数据迁移返回错误，已回滚至迁移前快照', res?.error);
      return {
        ok: false,
        rolledBack: true,
        data: deepClone(preSnapshot.payload),
        preSnapshot,
        error: res?.error || new Error('migration-failed'),
      };
    } catch (err) {
      log.error('数据迁移抛出异常，已回滚至迁移前快照', err);
      return {
        ok: false,
        rolledBack: true,
        data: deepClone(preSnapshot.payload),
        preSnapshot,
        error: err,
      };
    }
  }

  clear() {
    this._snapshots.length = 0;
  }
}

export const backupService = new BackupService();
