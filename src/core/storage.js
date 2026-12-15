/**
 * src/core/storage.js — 统一持久化存储服务（localStorage + schemaVersion 迁移 + 安全读写）
 */
import { createLogger } from './logger.js';
import { migrateStateData, CURRENT_SCHEMA_VERSION } from './migrations.js';

const log = createLogger('storage');

export function readJsonStorage(storage, key) {
  if (!storage || typeof storage.getItem !== 'function' || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    log.warn(`读取存储键 "${key}" 失败，将回退默认配置`, err);
    return null;
  }
}

export function writeJsonStorage(storage, key, value) {
  if (!storage || typeof storage.setItem !== 'function' || !key) {
    return { ok: false, quotaExceeded: false };
  }
  try {
    storage.setItem(key, JSON.stringify(value));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quotaExceeded = Boolean(err && (err.name === 'QuotaExceededError' || err.code === 22));
    if (quotaExceeded) {
      log.warn(`存储键 "${key}" 配额已满，部分配置可能无法保存`, err);
    } else {
      log.warn(`写入存储键 "${key}" 失败`, err);
    }
    return { ok: false, quotaExceeded, error: err };
  }
}

export function removeStorageKey(storage, key) {
  if (!storage || typeof storage.removeItem !== 'function' || !key) return;
  try {
    storage.removeItem(key);
  } catch (_) {}
}

export function loadMigratedState(storage, key, normalizeFn) {
  const raw = readJsonStorage(storage, key);
  if (!raw) {
    const fresh = typeof normalizeFn === 'function' ? normalizeFn({ schemaVersion: CURRENT_SCHEMA_VERSION }) : { schemaVersion: CURRENT_SCHEMA_VERSION };
    return { state: fresh, migrated: false, fromVersion: CURRENT_SCHEMA_VERSION, toVersion: CURRENT_SCHEMA_VERSION };
  }
  const result = migrateStateData(raw, { storage, storageKey: key });
  const normalized = typeof normalizeFn === 'function' ? normalizeFn(result.data) : result.data;
  normalized.schemaVersion = result.toVersion || CURRENT_SCHEMA_VERSION;
  if (result.migrated) {
    writeJsonStorage(storage, key, normalized);
  }
  return {
    state: normalized,
    migrated: result.migrated,
    fromVersion: result.fromVersion,
    toVersion: result.toVersion,
    backedUp: result.backedUp,
  };
}
