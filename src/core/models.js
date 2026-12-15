/**
 * src/core/models.js — P2 统一对象数据模型（扩展 / 悬浮 UI / 资源 / 用户自定义入口）
 */
import { createStableObjectId, createCustomEntryId } from './idGenerator.js';

export const OBJECT_TYPES = Object.freeze({
  EXTENSION: 'extension',
  FLOATING_UI: 'floating-ui',
  RESOURCE: 'resource',
  CUSTOM_ENTRY: 'custom-entry',
});

export const FLOATING_SUBTYPES = Object.freeze({
  BALL: 'ball',
  ISLAND: 'island',
  TOOLBAR: 'toolbar',
  PANEL: 'panel',
  WIDGET: 'widget',
});

export const RESOURCE_SUBTYPES = Object.freeze({
  WORLDBOOK: 'worldbook',
  PRESET: 'preset',
  REGEX: 'regex',
  TAVERN_HELPER_SCRIPT: 'tavern-helper-script',
  FRONTEND_SCRIPT: 'frontend-script',
});

export const CUSTOM_ENTRY_SUBTYPES = Object.freeze({
  SHORTCUT: 'shortcut',
  COMMAND: 'command',
  URL: 'url',
  SELECTOR: 'selector',
});

export const REMOVAL_MODES = Object.freeze({
  INDEX_ONLY: 'index-only',
  DELETE_ORIGINAL: 'delete-original',
});

function sanitizeStringArray(arr, maxLen = 64) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const s = String(item || '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxLen) break;
  }
  return out;
}

export function normalizeManagedObject(input = {}) {
  const type = Object.values(OBJECT_TYPES).includes(input.type) ? input.type : OBJECT_TYPES.RESOURCE;
  const subtype = String(input.subtype || '').trim();
  const sourceIn = input.source && typeof input.source === 'object' ? input.source : {};
  const metaIn = input.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  const stateIn = input.state && typeof input.state === 'object' ? input.state : {};
  const tsIn = input.timestamps && typeof input.timestamps === 'object' ? input.timestamps : {};

  const provider = String(sourceIn.provider || 'sillytavern').trim() || 'sillytavern';
  const identityKey = String(
    input.identityKey ||
    sourceIn.sourceKey ||
    sourceIn.pluginId ||
    metaIn.legacySig ||
    ''
  ).trim();

  const id = typeof input.id === 'string' && input.id.trim()
    ? input.id.trim()
    : (type === OBJECT_TYPES.CUSTOM_ENTRY
      ? createCustomEntryId(identityKey)
      : createStableObjectId({ type, subtype, provider, identityKey }));

  const now = Date.now();
  const categoryIds = sanitizeStringArray(
    Array.isArray(stateIn.categoryIds)
      ? stateIn.categoryIds
      : (stateIn.categoryId ? [stateIn.categoryId] : [])
  );

  return {
    id,
    type,
    subtype,
    source: {
      provider,
      name: String(sourceIn.name || '').trim(),
      pluginId: sourceIn.pluginId == null ? null : String(sourceIn.pluginId),
      sourceKey: sourceIn.sourceKey == null ? null : String(sourceIn.sourceKey),
    },
    metadata: {
      title: String(metaIn.title || sourceIn.name || id).trim(),
      description: String(metaIn.description || '').trim(),
      icon: String(metaIn.icon || '').trim(),
      tags: sanitizeStringArray(metaIn.tags),
      legacySig: metaIn.legacySig == null ? null : String(metaIn.legacySig),
      extra: metaIn.extra && typeof metaIn.extra === 'object' ? { ...metaIn.extra } : {},
    },
    state: {
      available: typeof stateIn.available === 'boolean' ? stateIn.available : true,
      favorite: Boolean(stateIn.favorite),
      categoryId: categoryIds[0] || null,
      categoryIds,
      enabled: typeof stateIn.enabled === 'boolean' ? stateIn.enabled : null,
      dockMode: stateIn.dockMode || null,
      missingReason: stateIn.missingReason || null,
    },
    capabilities: sanitizeStringArray(input.capabilities && input.capabilities.length ? input.capabilities : ['open', 'favorite']),
    adapter: String(input.adapter || `${type}-default`).trim(),
    timestamps: {
      created: Number.isFinite(Number(tsIn.created)) && Number(tsIn.created) > 0 ? Number(tsIn.created) : now,
      updated: Number.isFinite(Number(tsIn.updated)) && Number(tsIn.updated) > 0 ? Number(tsIn.updated) : now,
      lastUsed: Number.isFinite(Number(tsIn.lastUsed)) && Number(tsIn.lastUsed) >= 0 ? Number(tsIn.lastUsed) : 0,
    },
  };
}

export function createExtensionObject({
  id,
  pluginId,
  name = '',
  title = '',
  description = '',
  icon = '',
  provider = 'sillytavern',
  enabled = null,
  available = true,
  tags = [],
  capabilities = ['open', 'inspect', 'favorite'],
  adapter = 'extension-adapter',
  extra = {},
} = {}) {
  return normalizeManagedObject({
    id,
    type: OBJECT_TYPES.EXTENSION,
    subtype: 'third-party',
    identityKey: pluginId || name,
    source: { provider, name: name || pluginId || '', pluginId: pluginId || null, sourceKey: pluginId || null },
    metadata: { title: title || name || pluginId || '未命名扩展', description, icon, tags, extra },
    state: { available, enabled },
    capabilities,
    adapter,
  });
}

export function createFloatingUiObject({
  id,
  legacySig,
  subtype = FLOATING_SUBTYPES.BALL,
  provider = 'sillytavern',
  pluginId = null,
  title = '',
  description = '',
  icon = '',
  available = true,
  dockMode = 'mirror',
  tags = [],
  capabilities = ['open', 'undock', 'favorite'],
  adapter = 'floating-ui-adapter',
  extra = {},
} = {}) {
  return normalizeManagedObject({
    id,
    type: OBJECT_TYPES.FLOATING_UI,
    subtype,
    identityKey: legacySig || pluginId || '',
    source: { provider, name: title || legacySig || '', pluginId, sourceKey: legacySig || null },
    metadata: { title: title || legacySig || '未命名悬浮组件', description, icon, tags, legacySig: legacySig || null, extra },
    state: { available, dockMode },
    capabilities,
    adapter,
  });
}

export function createResourceObject({
  id,
  subtype = RESOURCE_SUBTYPES.WORLDBOOK,
  sourceKey,
  provider = 'sillytavern',
  pluginId = null,
  name = '',
  title = '',
  description = '',
  icon = '',
  available = true,
  enabled = null,
  tags = [],
  capabilities = ['open', 'favorite'],
  adapter = '',
  extra = {},
} = {}) {
  const safeSub = Object.values(RESOURCE_SUBTYPES).includes(subtype) ? subtype : RESOURCE_SUBTYPES.WORLDBOOK;
  return normalizeManagedObject({
    id,
    type: OBJECT_TYPES.RESOURCE,
    subtype: safeSub,
    identityKey: sourceKey || `${safeSub}:${name}`,
    source: { provider, name: name || title || '', pluginId, sourceKey: sourceKey || null },
    metadata: { title: title || name || '未命名资源', description, icon, tags, extra },
    state: { available, enabled },
    capabilities,
    adapter: adapter || `${safeSub}-adapter`,
  });
}

export function createCustomEntryObject({
  id,
  subtype = CUSTOM_ENTRY_SUBTYPES.SHORTCUT,
  target = '',
  title = '',
  description = '',
  icon = '',
  tags = [],
  capabilities = ['open', 'edit', 'remove-index', 'favorite'],
  extra = {},
} = {}) {
  return normalizeManagedObject({
    id,
    type: OBJECT_TYPES.CUSTOM_ENTRY,
    subtype,
    identityKey: target || '',
    source: { provider: 'user', name: title || target || '自定义入口', pluginId: null, sourceKey: target || null },
    metadata: { title: title || '自定义入口', description, icon, tags, extra: { ...extra, target } },
    state: { available: true },
    capabilities,
    adapter: 'custom-entry-adapter',
  });
}
