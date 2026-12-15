/**
 * src/core/idGenerator.js — 稳定、不依赖显示名称的唯一对象 ID 生成器
 *
 * 设计原则：
 *  - ID 仅由不可变或低漂移的身份锚点（provider、pluginId、sourceKey、legacySig 或 UUID）生成，
 *    绝不依赖可变显示名称（metadata.title），从而在对象改名时保持身份与引用关系稳定。
 */

function fnv1aHex(input) {
  const str = String(input || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (ch + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function sanitizeToken(val, maxLen = 40) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

/**
 * 基于稳定身份锚点生成确定性对象 ID。
 * 同一 (type, subtype, provider, identityKey) 无论显示名称如何变化，均生成相同 ID。
 */
export function createStableObjectId({ type, subtype = '', provider = 'unknown', identityKey = '' } = {}) {
  const safeType = sanitizeToken(type, 24) || 'object';
  const safeSub = sanitizeToken(subtype, 24);
  const safeProvider = sanitizeToken(provider, 24) || 'unknown';
  const cleanKey = String(identityKey || '').trim();
  const hash = cleanKey
    ? fnv1aHex(`${safeType}|${safeSub}|${safeProvider}|${cleanKey}`)
    : fnv1aHex(`${safeType}|${safeSub}|${safeProvider}|${Date.now()}|${Math.random()}`);

  return safeSub ? `${safeType}:${safeSub}:${hash}` : `${safeType}:${hash}`;
}

export function createCustomEntryId(seed = '') {
  const cleanSeed = String(seed || '').trim();
  const hash = cleanSeed
    ? fnv1aHex(`custom-entry|${cleanSeed}`)
    : fnv1aHex(`custom-entry|${Date.now()}|${Math.random().toString(36).slice(2)}`);
  return `custom:${hash}`;
}

export function normalizeAlias(kind, value) {
  const k = sanitizeToken(kind, 24);
  const v = String(value || '').trim();
  if (!k || !v) return '';
  return `${k}:${v}`;
}
