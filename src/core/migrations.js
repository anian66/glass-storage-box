/**
 * src/core/migrations.js — schemaVersion 与幂等数据迁移机制
 *
 * 版本说明：
 *  - v1（无 schemaVersion 字段）：v2.x 遗留 localStorage 结构（st_glass_storage_box_v4）
 *  - v2：P1 核心架构重构结构，引入 schemaVersion 字段并保留全部 v1 字段向后兼容
 *  - v3：P2 统一对象与纯引用关系结构，新增 relations（categories/tags/favorites/recents）与 legacySigToId 映射，同时保留旧字段
 */
import { createLogger } from './logger.js';
import { createStableObjectId } from './idGenerator.js';

const log = createLogger('migrations');

export const CURRENT_SCHEMA_VERSION = 3;
export const LEGACY_BACKUP_SUFFIX = '_backup_pre_v3';

const MIGRATION_STEPS = {
  1(data) {
    const next = { ...data };
    if (!next.devicePositions || typeof next.devicePositions !== 'object' || Array.isArray(next.devicePositions)) {
      next.devicePositions = {};
    }
    if (!next.itemSources || typeof next.itemSources !== 'object' || Array.isArray(next.itemSources)) {
      next.itemSources = {};
    }
    if (!next.savedBalls || typeof next.savedBalls !== 'object' || Array.isArray(next.savedBalls)) {
      next.savedBalls = {};
    }
    if (!next.itemModes || typeof next.itemModes !== 'object' || Array.isArray(next.itemModes)) {
      next.itemModes = {};
    }
    next.schemaVersion = 2;
    return next;
  },

  2(data) {
    const next = { ...data };
    const legacySigToId =
      next.legacySigToId && typeof next.legacySigToId === 'object' && !Array.isArray(next.legacySigToId)
        ? { ...next.legacySigToId }
        : {};

    const ensureSigId = (sig) => {
      if (!sig || typeof sig !== 'string') return '';
      if (!legacySigToId[sig]) {
        const srcType = next.itemSources?.[sig];
        const provider = srcType === 'script' ? 'tavern-helper' : 'sillytavern';
        legacySigToId[sig] = createStableObjectId({
          type: 'floating-ui',
          subtype: 'ball',
          provider,
          identityKey: sig,
        });
      }
      return legacySigToId[sig];
    };

    const categories = {};
    if (Array.isArray(next.folders)) {
      next.folders.forEach((f, idx) => {
        if (f && typeof f.id === 'string' && f.id) {
          categories[f.id] = {
            id: f.id,
            name: String(f.name || f.id),
            icon: '',
            order: idx,
            itemIds: [],
          };
        }
      });
    }

    if (next.itemFolders && typeof next.itemFolders === 'object') {
      for (const [sig, folderId] of Object.entries(next.itemFolders)) {
        if (!folderId || typeof folderId !== 'string') continue;
        const oid = ensureSigId(sig);
        if (!oid) continue;
        if (!categories[folderId]) {
          categories[folderId] = { id: folderId, name: folderId, icon: '', order: Object.keys(categories).length, itemIds: [] };
        }
        if (!categories[folderId].itemIds.includes(oid)) {
          categories[folderId].itemIds.push(oid);
        }
      }
    }

    for (const sig of Object.keys(next.savedBalls || {})) {
      ensureSigId(sig);
    }
    if (Array.isArray(next.order)) {
      for (const sig of next.order) ensureSigId(sig);
    }

    next.legacySigToId = legacySigToId;
    next.relations = next.relations && typeof next.relations === 'object'
      ? next.relations
      : { categories, tags: {}, favorites: [], recents: [] };
    if (!Array.isArray(next.customEntries)) {
      next.customEntries = [];
    }
    next.schemaVersion = 3;
    return next;
  },
};

export function detectSchemaVersion(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return CURRENT_SCHEMA_VERSION;
  const v = Number(raw.schemaVersion);
  if (Number.isInteger(v) && v >= 1) return v;
  return 1;
}

export function migrateStateData(raw, { storage = null, storageKey = '' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      data: { schemaVersion: CURRENT_SCHEMA_VERSION },
      migrated: false,
      fromVersion: CURRENT_SCHEMA_VERSION,
      toVersion: CURRENT_SCHEMA_VERSION,
      backedUp: false,
    };
  }

  const fromVersion = detectSchemaVersion(raw);
  if (fromVersion >= CURRENT_SCHEMA_VERSION) {
    return {
      data: { ...raw, schemaVersion: fromVersion },
      migrated: false,
      fromVersion,
      toVersion: fromVersion,
      backedUp: false,
    };
  }

  let backedUp = false;
  if (storage && storageKey && typeof storage.setItem === 'function') {
    const backupKey = `${storageKey}${LEGACY_BACKUP_SUFFIX}`;
    try {
      if (typeof storage.getItem !== 'function' || !storage.getItem(backupKey)) {
        storage.setItem(backupKey, JSON.stringify({
          backedUpAt: Date.now(),
          fromVersion,
          payload: raw,
        }));
        backedUp = true;
      }
    } catch (err) {
      log.warn('迁移前写入备份失败，将继续安全迁移', err);
    }
  }

  let current = { ...raw };
  let version = fromVersion;
  while (version < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATION_STEPS[version];
    if (typeof step !== 'function') {
      log.warn(`缺少从 schema v${version} 升级的迁移函数，中止后续步骤`);
      break;
    }
    try {
      current = step(current);
      version = Number(current.schemaVersion) || (version + 1);
    } catch (err) {
      log.error(`数据迁移 v${version} 失败，回退至原始快照`, err);
      return {
        data: { ...raw },
        migrated: false,
        fromVersion,
        toVersion: fromVersion,
        backedUp,
        error: err,
      };
    }
  }

  return {
    data: current,
    migrated: version > fromVersion,
    fromVersion,
    toVersion: version,
    backedUp,
  };
}
