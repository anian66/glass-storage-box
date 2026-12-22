/**
 * src/scanners/extensionScanner.js — 第三方扩展元数据扫描与 DOM 来源关联器
 *
 * 原则：
 *  - 只负责发现和识别，不调用 UI，不执行 DOM 接管。
 *  - 仅在有可靠来源时识别扩展启用状态；无可靠来源时保持 enabled: null，绝不猜测。
 */
import { normalizeAdapterContext } from '../adapters/baseAdapter.js';
import { createExtensionObject } from '../core/models.js';
import { FLOATING_SUBTYPES } from '../core/models.js';

export function scanInstalledExtensions(context = null) {
  const ctx = normalizeAdapterContext(context);
  const st = ctx.stContext;
  const results = [];
  const seen = new Set();

  const disabledSet = new Set(
    Array.isArray(st?.extensionSettings?.disabledExtensions)
      ? st.extensionSettings.disabledExtensions.map((x) => String(x || '').trim()).filter(Boolean)
      : []
  );
  const hasReliableDisabledList = Array.isArray(st?.extensionSettings?.disabledExtensions);

  // 1. 优先读取 SillyTavern 官方结构化扩展清单（若存在）
  const manifestList = Array.isArray(st?.extensions)
    ? st.extensions
    : (Array.isArray(ctx.hostWin?.extensionNames) ? ctx.hostWin.extensionNames : null);

  if (manifestList) {
    for (const entry of manifestList) {
      const isObj = entry && typeof entry === 'object';
      const pluginId = String(isObj ? (entry.id || entry.name || entry.folder || '') : (entry || '')).trim();
      if (!pluginId || seen.has(pluginId)) continue;
      seen.add(pluginId);

      const title = String(isObj ? (entry.display_name || entry.title || entry.name || pluginId) : pluginId).trim();
      const description = String(isObj ? (entry.description || '') : '').trim();
      let enabled = null;
      if (isObj && typeof entry.enabled === 'boolean') {
        enabled = entry.enabled;
      } else if (hasReliableDisabledList) {
        enabled = !disabledSet.has(pluginId);
      }

      results.push(createExtensionObject({
        pluginId,
        name: pluginId,
        title,
        description,
        provider: 'sillytavern',
        enabled,
        available: true,
        extra: {
          version: isObj ? (entry.version || '') : '',
          author: isObj ? (entry.author || '') : '',
          sourceType: 'api',
        },
      }));
    }
  }

  // 2. 补充扫描原生扩展设置抽屉 DOM（只读，不修改）
  const containers = [
    ctx.doc?.getElementById?.('extensions_settings'),
    ctx.doc?.getElementById?.('extensions_settings2'),
  ].filter(Boolean);

  for (const container of containers) {
    const drawers = container.querySelectorAll ? container.querySelectorAll('[data-extension-id], .inline-drawer') : [];
    for (const drawer of Array.from(drawers)) {
      const pluginId = String(
        drawer.getAttribute?.('data-extension-id') ||
        drawer.id ||
        ''
      ).trim();
      if (!pluginId || seen.has(pluginId)) continue;
      seen.add(pluginId);

      const titleEl = drawer.querySelector?.('.inline-drawer-header b, .inline-drawer-header span, h4, h3');
      const title = String(titleEl?.textContent || pluginId).trim();
      const enabled = hasReliableDisabledList ? !disabledSet.has(pluginId) : null;

      results.push(createExtensionObject({
        pluginId,
        name: pluginId,
        title,
        provider: 'sillytavern',
        enabled,
        available: true,
        extra: { sourceType: 'drawer-dom' },
      }));
    }
  }

  return results;
}

/**
 * 建立 DOM 节点与扩展来源的关联：
 *  - high: 节点显式声明 data-extension-id / data-plugin-id
 *  - medium: 节点 id/class 前缀精确命中已安装扩展的 pluginId 标识
 *  - unknown: 来源不明（不允许自动接管，仅允许手动登记或降级为快捷入口）
 */
export function attributeDomToExtension(el, installedExtensions = []) {
  if (!el || el.nodeType !== 1) {
    return { pluginId: null, extensionId: null, confidence: 'unknown', reason: 'invalid-element' };
  }

  const explicitId = String(
    el.getAttribute?.('data-extension-id') ||
    el.getAttribute?.('data-plugin-id') ||
    ''
  ).trim();

  if (explicitId) {
    const matched = installedExtensions.find((ext) => ext.source?.pluginId === explicitId);
    return {
      pluginId: explicitId,
      extensionId: matched?.id || null,
      confidence: 'high',
      reason: 'explicit-data-attribute',
    };
  }

  const rawId = String(el.id || '').toLowerCase();
  const rawClass = typeof el.className === 'string' ? el.className.toLowerCase() : '';
  const haystack = `${rawId} ${rawClass}`.trim();

  if (haystack) {
    for (const ext of installedExtensions) {
      const pid = String(ext.source?.pluginId || '').trim().toLowerCase();
      const shortName = pid.includes('/') ? pid.split('/').pop() : pid;
      if (!shortName || shortName.length < 3) continue;
      const escaped = shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const boundaryRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (boundaryRe.test(haystack)) {
        return {
          pluginId: ext.source.pluginId,
          extensionId: ext.id,
          confidence: 'medium',
          reason: 'id-class-token-match',
        };
      }
    }
    // 首字母缩写前缀匹配（如 Outfit-Manager -> om-fab-main、st-context-lens -> scl-*）
    for (const ext of installedExtensions) {
      const pid = String(ext.source?.pluginId || '').trim().toLowerCase();
      const shortName = pid.includes('/') ? pid.split('/').pop() : pid;
      if (!shortName) continue;
      const parts = shortName.split(/[-_]+/).filter(Boolean);
      if (parts.length < 2) continue;
      const initials = parts.map((p) => p[0]).join('');
      if (initials.length < 2 || initials.length > 5) continue;
      const acronymRe = new RegExp(`(?:^|\s)${initials}[-_](?:fab|ball|orb|float|floating|dock|btn|button|main|root|panel|widget|menu|toggle)(?:$|[^a-z0-9])`, 'i');
      if (acronymRe.test(haystack)) {
        return {
          pluginId: ext.source.pluginId,
          extensionId: ext.id,
          confidence: 'medium',
          reason: 'acronym-prefix-match',
        };
      }
    }
  }

  return { pluginId: null, extensionId: null, confidence: 'unknown', reason: 'unattributable-origin' };
}

/**
 * 识别悬浮 UI 子类型（悬浮球 / 灵动岛 / 工具栏 / 面板）
 */
export function inferFloatingUiSubtype(el) {
  if (!el || el.nodeType !== 1) return FLOATING_SUBTYPES.WIDGET;
  const token = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute?.('role') || ''}`.toLowerCase();
  if (/island|pill|capsule/.test(token)) return FLOATING_SUBTYPES.ISLAND;
  if (/toolbar|tool-bar|menubar/.test(token)) return FLOATING_SUBTYPES.TOOLBAR;
  if (/panel|drawer|modal|window|dialog/.test(token)) return FLOATING_SUBTYPES.PANEL;
  if (/ball|fab|orb|float-btn|floating-btn/.test(token)) return FLOATING_SUBTYPES.BALL;
  return FLOATING_SUBTYPES.WIDGET;
}
