/**
 * scanner.js — 悬浮窗 DOM 探测、分类识别、四维指纹记忆与启动超时恢复引擎
 */
import {
  hostWin,
  doc,
  ROOT_ID,
  EXCLUDED_IDS,
  REMEMBERED_RESTORE_TIMEOUT_MS,
  state,
  runtime,
  dockedItems,
  getOwnScriptId,
  saveState,
  updatePreHideStyles,
  getViewportSize,
} from './state.js';
import { isElParked } from '../src/core/domGuards.js';
import { invokeAction } from '../src/core/serviceBridge.js';

const dockElement = (...args) => invokeAction('dock:dockElement', ...args);
const undockElement = (...args) => invokeAction('dock:undockElement', ...args);
const flushDirtyIcons = (...args) => invokeAction('dock:flushDirtyIcons', ...args);
const syncExpandedStates = (...args) => invokeAction('dock:syncExpandedStates', ...args);
const reconcileReleasedElements = (...args) => invokeAction('dock:reconcileReleasedElements', ...args);
const pruneDeadItems = (...args) => invokeAction('dock:pruneDeadItems', ...args);
const updateCounts = (...args) => invokeAction('ui:updateCounts', ...args);

export function hasEmbeddedPopupOrPanel(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.children && el.children.length > 8) return true;
  if (hasLargeVisibleChild(el, 0)) return true;
  try {
    if (el.querySelector && el.querySelector('[role="dialog"], [aria-modal="true"], [class*="panel" i], [class*="modal" i], [class*="drawer" i], [class*="popup" i]')) {
      return true;
    }
  } catch (_) {}
  return false;
}

export { EXCLUDED_IDS };

export const EXCLUDED_TAGS = new Set([
  'SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'HTML', 'HEAD', 'BODY', 'TEMPLATE',
  'INPUT', 'TEXTAREA', 'SELECT', 'FORM', 'P', 'ARTICLE', 'PRE', 'CODE', 'DIALOG', 'AUDIO',
]);

export const EXCLUDED_ROLES = new Set([
  'dialog', 'alertdialog', 'status', 'alert', 'log', 'tooltip', 'menu', 'menubar', 'menuitem',
  'toolbar', 'tablist', 'tab', 'navigation', 'listbox', 'textbox', 'separator', 'slider',
]);

export const FORBIDDEN_ANCESTOR_SELECTOR = [
  `#${ROOT_ID}`,
  '#st-glass-dock-hub-overlay',
  '.st-hub-overlay',
  '#chat',
  '#form_sheld',
  '#send_form',
  '#top-bar',
  '#top-settings-holder',
  '#options',
  '#extensionsMenu',
  '#delete_oai_preset',
  '#delete_preset',
  '#openai_preset_delete',
  '#settings_preset_openai',
  '#openai_preset_select',
  '[data-preset-manager]',
  '[data-preset-manager-delete]',
  '[data-preset-manager-update]',
  '[data-preset-manager-new]',
  '[data-preset-manager-rename]',
  '[data-preset-manager-export]',
  '[data-preset-manager-import]',
  '.preset_delete',
  '#dialogue_popup_ok',
  '#dialogue_popup_cancel',
  '.popup-button-ok',
  '.popup-button-cancel',
  '#left-nav-panel',
  '#right-nav-panel',
  '#dialogue_popup',
  '#shadow_popup',
  '.popup-controls',
  '.popup-body',
  '#sp-modal-root',
  '#toast-container',
  '#extensions_settings',
  '#extensions_settings2',
  '.mes',
  '.mes_block',
  '.mes_text',
  '.st-local-editor-container',
  '.le-block',
  '.edge-panel-root',
  '.capture-mode-overlay',
  '#capture-mode-overlay',
  '.captured-balls-container',
  '#stm-float-capsule',
  '.stm-float-capsule',
  '.stm-float-popover',
  '.stm-float-quick-jump',
  '.stm-float-pick-banner',
  '[id^="stm-"]',
  '.stm-dialog',
  '.stm-charlib-backdrop',
  '.stm-cfl-backdrop',
  '.stm-fs-editor-overlay',
  '.stm-vibe-backdrop',
  '[data-stm-clutter-hidden="1"]',
  '.swal2-container',
  '.popup',
  '.drawer-content',
  '#tt-embedded-runtime-iframe-parking-lot',
  '#tauritavern-perf-hud',
  '#tt-startup-status-overlay',
  '#tt-startup-failure',
  '[id^="tauritavern-"]',
  '[id^="worldbook-switcher-"][id$="-menu"]',
  '[id^="wb-"][id$="-panel"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="toolbar"]',
  '[role="tablist"]',
  '[aria-modal="true"]',
  '.streaming-display',
  '.app-use-cursor',
  '.st-chatu8-click-trigger-overlay',
  '.st-chatu8-click-trigger-bubble',
  '.st-chatu8-popup-overlay',
  '.st-chatu8-position-modal-overlay',
  '.st-chatu8-summary-overlay',
  '.st-chatu8-placeholder-menu',
  '.st-chatu8-tag-actions-menu',
  '.st-chatu8-image-process-menu',
  '[data-st-dock-ignore="true"]',
].join(',');

export const EXCLUDED_TOKEN_RE = /(drawer-content|toast|toastr|swal|sweet-alert|banner|context-?menu|backdrop|inline-?edit|local-?edit|partial-?edit|le-block|mes_text|mes_block|resize-handle|page-nav|edge-panel-root|capture-mode-overlay|captured-balls-container|stm-float-capsule|stm-float-popover|stm-float-quick-jump|stm-float-pick-banner|(?:^|\s)stm-[a-z0-9_-]+|streaming-display|tauritavern-perf-hud|tt-embedded-runtime|tt-startup-|app-use-cursor|st-chatu8-click-trigger|st-chatu8-popup-overlay|st-chatu8-position-modal|st-chatu8-summary-overlay|st-chatu8-placeholder-menu|st-chatu8-tag-actions-menu|st-chatu8-image-process-menu)/i;

export const ACTION_BTN_TEXT_RE = /^(×|✕|✖|x|close|关闭|取消|确认|保存|确定|ok|cancel)$/i;

// 原生 CSS 选择器定向直查（<0.3ms，不遍历全 DOM）：捕获深层嵌套在扩展根容器内的悬浮球/FAB/灵动岛
export const TARGETED_FLOATING_SELECTOR = [
  '[style*="position: fixed" i]',
  '[style*="position:fixed" i]',
  '[id*="fab" i]',
  '[id*="float" i]',
  '[id*="ball" i]',
  '[id*="island" i]',
  '[id*="orb" i]',
  '[id*="bubble" i]',
  '[id*="pet" i]',
  '[id*="mascot" i]',
  '[class*="fab" i]',
  '[class*="float-btn" i]',
  '[class*="floating-btn" i]',
  '[class*="floating-ball" i]',
  '[class*="float-ball" i]',
  '[class*="floating-widget" i]',
  '[class*="rd-island" i]',
  '[class*="launcher" i]',
  '[id*="editor" i]',
  '[class*="floating" i]',
  '[class~="fixed"]',
  '[data-floating]',
].join(',');


// ==================== v2.0 四维指纹记忆与精准恢复引擎 ====================

// 某些悬浮插件会把按钮与完整工作面板放在同一个 Shadow DOM 宿主中。
// 这些面板内部的工具栏/标签按钮不是独立悬浮窗，禁止进入收纳扫描。
export const NON_DOCK_PANEL_HOST_IDS = new Set([
  'sp-modal-root',
  'worldbook-switcher-simple-menu',
  'worldbook-switcher-mobile-menu',
  'wb-all-worldbooks-panel',
  'wb-frequent-entries-panel',
]);
const NON_DOCK_LEGACY_SIG_RE = /#(worldbook-switcher-|wb-(all-worldbooks|frequent-entries|switch-to-full|simple-close|mobile-|worldbook-pin|frequent-pin|frequent-remove)|stm-[a-z0-9_-]+|delete_oai_preset|delete_preset|openai_preset|settings_preset|dialogue_popup|persona-management-button|extensions-settings-button|user-settings-button|sys-settings-button|ai-config-button|WI-SP-button|backgrounds-button|rightNavHolder|leftNavHolder|options_button|extensionsMenuButton|send_but)|\.(wb-mobile-(tab|worldbook-pin|frequent-pin|frequent-remove)|stm-[a-z0-9_-]+|st-chatu8-click-trigger-(overlay|bubble|button)|st-chatu8-popup-overlay|preset_delete|fa-trash-can|fa-trash)\b|data-preset-manager/i;

export function isInsideNonDockPanelHost(el) {
  if (!el || el.nodeType !== 1) return false;
  let cur = el;
  for (let depth = 0; cur && depth < 10; depth++) {
    if (cur.id && NON_DOCK_PANEL_HOST_IDS.has(cur.id)) return true;
    try {
      const root = cur.getRootNode?.();
      if (root?.host) {
        cur = root.host;
        continue;
      }
    } catch (_) {}
    cur = cur.parentElement || null;
  }
  return false;
}

function removeRememberedPanelEntry(sig) {
  if (!sig) return;
  if (state.savedBalls && Object.prototype.hasOwnProperty.call(state.savedBalls, sig)) delete state.savedBalls[sig];
  state.order = (state.order || []).filter((s) => s !== sig);
  state.manualSelectors = (state.manualSelectors || []).filter((s) => s !== sig);
  for (const key of ['itemFolders', 'itemSources', 'customLabels', 'customIcons', 'itemModes']) {
    if (state[key] && Object.prototype.hasOwnProperty.call(state[key], sig)) delete state[key][sig];
  }
}

export function purgeRememberedPanelEntries() {
  let changed = false;
  // 先释放旧版本已经错误收纳的面板内按钮或酒馆原生/预设操作键，恢复其原始状态。
  for (const [sig, item] of Array.from(dockedItems.entries())) {
    const blockedByHostId = NON_DOCK_PANEL_HOST_IDS.has(item?.hostId || '');
    const isAutoToolbarChild = !state.manualSelectors.includes(sig) && isInsideToolbarOrPanelGroup(item?.el);
    const inForbiddenNative = Boolean(item?.el && item.el.isConnected && isHardForbiddenZone(item.el));
    if (blockedByHostId || inForbiddenNative || NON_DOCK_LEGACY_SIG_RE.test(sig) || isInsideNonDockPanelHost(item?.el) || isAutoToolbarChild) {
      try { undockElement(sig, false); } catch (_) {}
      removeRememberedPanelEntry(sig);
      changed = true;
    }
  }
  // 清理旧版本误存入 savedBalls / order / manualSelectors 的原生按键、预设删除键及面板内部按钮指纹。
  for (const [sig, fp] of Object.entries(state.savedBalls || {})) {
    const elId = fp?.elementId || fp?.id || '';
    const titleStr = String(fp?.title || '');
    const isPresetTrashTitle = /^(Delete the preset|删除预设|删除当前预设)$/i.test(titleStr.trim());
    if (
      NON_DOCK_PANEL_HOST_IDS.has(fp?.hostId || '') ||
      (elId && EXCLUDED_IDS.has(elId)) ||
      isPresetTrashTitle ||
      NON_DOCK_LEGACY_SIG_RE.test(sig) ||
      (elId && NON_DOCK_LEGACY_SIG_RE.test(`#${elId}`)) ||
      (fp?.classSelector && NON_DOCK_LEGACY_SIG_RE.test(fp.classSelector))
    ) {
      removeRememberedPanelEntry(sig);
      changed = true;
    }
  }
  for (const sig of [...(state.order || []), ...(state.manualSelectors || [])]) {
    if (NON_DOCK_LEGACY_SIG_RE.test(sig)) {
      removeRememberedPanelEntry(sig);
      changed = true;
    }
  }
  if (changed) {
    try { saveState(); } catch (_) {}
    try { updatePreHideStyles(); } catch (_) {}
    try { updateCounts(); } catch (_) {}
  }
  return changed;
}

export function cssEscapeSimple(str) {
  const s = String(str || '');
  if (hostWin.CSS && typeof hostWin.CSS.escape === 'function') {
    return hostWin.CSS.escape(s);
  }
  return s.replace(/([\\!"#$%&'()*+,./:;<=>?@[\]^`{|}~\s])/g, '\\$1');
}

const GENERIC_UTILITY_CLASS_RE = /^(fixed|absolute|relative|sticky|flex|inline-flex|grid|block|inline-block|hidden|visible|rounded|rounded-.*|shadow|shadow-.*|border|border-.*|bg-.*|text-.*|p-\d.*|px-.*|py-.*|m-\d.*|w-\d.*|h-\d.*|z-\d.*|items-.*|justify-.*|gap-.*|cursor-.*|transition.*|duration-.*|opacity-.*|fa|fas|far|fab|fa-solid|fa-regular|fa-brands|btn|button|icon|menu_button)$/i;

export function extractElementImgToken(el) {
  try {
    const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
    if (!img) return '';
    const src = String(img.getAttribute('src') || img.currentSrc || '');
    if (!src) return '';
    if (src.startsWith('data:')) return src.slice(0, 48);
    const extMatch = src.match(/\/scripts\/extensions\/(?:third-party\/)?([^?#]+)/i);
    if (extMatch && extMatch[1]) return extMatch[1].slice(0, 80);
    return src.split('?')[0].split('/').slice(-2).join('/').slice(0, 64);
  } catch (_) {
    return '';
  }
}

export function normalizeFloatingTextToken(raw) {
  return String(raw || '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/v?\d+\.\d+(?:\.\d+)*/gi, ' ')
    .trim()
    .replace(/^\d+\s*(?=[\u4e00-\u9fffA-Za-z])/, '')
    .replace(/\s+/g, '')
    .slice(0, 12);
}

export function buildBallFingerprint(el, sig, hostId = '', sourceType = 'extension') {
  if (!el || el.nodeType !== 1) return null;
  const scriptId = el.getAttribute('script_id') || el.closest?.('[script_id]')?.getAttribute?.('script_id') || '';
  const elementId = el.id || '';
  const classes = Array.from(el.classList || [])
    .filter((c) => c && !c.startsWith('st-dock-') && !/^(active|open|hover|focus|show|hide|visible|hidden|dragging|is-|has-|mobile|desktop|tablet|touch|ios|ipad|android|mac|win|compact|narrow|wide|dark|light|day|night|sp-day|sp-night|sp-forced-day|sp-forced-night)$/i.test(c) && !/^(is-|has-)/i.test(c))
    .slice(0, 5);
  const stableClasses = classes.filter((c) => !GENERIC_UTILITY_CLASS_RE.test(c)).slice(0, 3);
  const chosenClasses = stableClasses.length > 0 ? stableClasses : classes.slice(0, 3);
  const classSelector = chosenClasses.length > 0 ? `.${chosenClasses.map(cssEscapeSimple).join('.')}` : '';
  const rawTitleAttr = (el.getAttribute('title') || el.getAttribute('aria-label') || el.dataset?.name || el.dataset?.title || '').trim();
  const preset = detectFunctionalPreset(el, hostId) || '';
  const rawText = preset === 'music' && !rawTitleAttr ? '' : (el.textContent || '').trim().slice(0, 24);
  const title = (rawTitleAttr || rawText || '').trim();
  const normText = normalizeFloatingTextToken(rawTitleAttr || rawText);
  const imgToken = extractElementImgToken(el);
  return {
    sig,
    tag: el.tagName.toLowerCase(),
    scriptId,
    elementId,
    classes: chosenClasses,
    classSelector,
    title,
    normText,
    preset,
    imgToken,
    hostId: hostId || '',
    sourceType: sourceType || 'extension',
  };
}

export function findInShadowRoot(sr, fp, hostId) {
  if (!sr) return null;
  if (fp.elementId) {
    const byId = sr.getElementById ? sr.getElementById(fp.elementId) : sr.querySelector(`#${cssEscapeSimple(fp.elementId)}`);
    if (byId && !isHardForbiddenZone(byId)) return byId;
  }
  if (fp.classSelector) {
    try {
      const list = Array.from(sr.querySelectorAll(fp.classSelector)).filter((n) => !isHardForbiddenZone(n));
      if (list.length === 1) return list[0];
      for (const cand of list) {
        if (getElementSignature(cand, hostId) === fp.sig) return cand;
      }
    } catch (_) {}
  }
  for (const sc of Array.from(sr.children || [])) {
    if (!isHardForbiddenZone(sc) && getElementSignature(sc, hostId) === fp.sig) return sc;
    for (const gsc of Array.from(sc.children || [])) {
      if (!isHardForbiddenZone(gsc) && getElementSignature(gsc, hostId) === fp.sig) return gsc;
    }
  }
  return null;
}

export function findElementByFingerprint(fp) {
  if (!fp) return null;
  // 1. Shadow DOM 宿主直查（含已知 hostId 及无 ID Shadow 宿主兜底扫描）
  if (fp.hostId) {
    const host = doc.getElementById(fp.hostId);
    const found = findInShadowRoot(host && host.shadowRoot, fp, fp.hostId);
    if (found) return found;
  }

  // 2. 精确 ID 直查（O(1)）
  if (fp.elementId && !EXCLUDED_IDS.has(fp.elementId)) {
    const byId = doc.getElementById(fp.elementId);
    if (byId && !isHardForbiddenZone(byId)) return byId;
  }

  // 3. 酒馆助手 script_id 属性直查
  if (fp.scriptId) {
    try {
      const byScript = doc.querySelector(`[script_id="${cssEscapeSimple(fp.scriptId)}"]`);
      if (byScript && !isHardForbiddenZone(byScript)) return byScript;
    } catch (_) {}
  }

  // 4. 稳定类名选择器（完整组合 -> 单类名逐级降级）+ 签名/标题/图标校验
  const matchFromList = (list) => {
    if (list.length === 0) return null;
    if (list.length === 1) return list[0];
    for (const cand of list) {
      if (getElementSignature(cand) === fp.sig) return cand;
    }
    if (fp.imgToken) {
      for (const cand of list) {
        if (extractElementImgToken(cand) === fp.imgToken) return cand;
      }
    }
    if (fp.title) {
      for (const cand of list) {
        const ct = (cand.getAttribute('title') || cand.getAttribute('aria-label') || (cand.textContent || '').trim()).trim();
        if (ct && (ct === fp.title || ct.startsWith(fp.title.slice(0, 8)))) return cand;
      }
    }
    return null;
  };

  if (fp.classSelector) {
    try {
      const list = Array.from(doc.querySelectorAll(fp.classSelector)).filter((n) => !isHardForbiddenZone(n) && !isElParked(n));
      const hit = matchFromList(list);
      if (hit) return hit;
    } catch (_) {}
  }

  if (Array.isArray(fp.classes) && fp.classes.length > 0) {
    for (const cls of fp.classes) {
      if (!cls || GENERIC_UTILITY_CLASS_RE.test(cls)) continue;
      try {
        const list = Array.from(doc.querySelectorAll(`.${cssEscapeSimple(cls)}`)).filter((n) => !isHardForbiddenZone(n) && !isElParked(n));
        const hit = matchFromList(list);
        if (hit) return hit;
      } catch (_) {}
    }
  }

  // 6. 动态 ID / 哈希类名插件兜底：按稳定 title / aria-label 匹配
  if (fp.title && fp.title.length >= 2) {
    try {
      const escapedTitle = cssEscapeSimple(fp.title);
      const byTitle = doc.querySelectorAll(`[title="${escapedTitle}"], [aria-label="${escapedTitle}"]`);
      for (const cand of byTitle) {
        if (!cand || isHardForbiddenZone(cand) || isElParked(cand)) continue;
        const pos = hostWin.getComputedStyle(cand).position;
        if (pos === 'fixed' || pos === 'sticky' || (cand.parentElement && hostWin.getComputedStyle(cand.parentElement).position === 'fixed')) {
          return cand;
        }
      }
    } catch (_) {}
  }

  // 6.5 纯内联样式 / 无 ID 无类名脚本悬浮球兜底（如「预设快照」「0 狸猫机」「音乐灵动岛」动态计数/歌名漂移恢复）
  if (!fp.hostId) {
    try {
      const fpNorm = fp.normText || normalizeFloatingTextToken(fp.title || '');
      const pool = new Set([
        ...Array.from(doc.body?.children || []),
        ...Array.from(doc.getElementById?.('sheld')?.children || []),
        ...Array.from(doc.getElementById?.('movingDivs')?.children || []),
        ...(doc.querySelectorAll ? Array.from(doc.querySelectorAll('[style*="fixed" i]')).slice(0, 48) : []),
      ]);
      let checked = 0;
      for (const cand of pool) {
        if (++checked > 64) break;
        if (!cand || cand.nodeType !== 1 || cand.id === ROOT_ID || isHardForbiddenZone(cand) || isElParked(cand)) continue;
        if (fp.tag && cand.tagName.toLowerCase() !== fp.tag) continue;
        const cs = hostWin.getComputedStyle(cand);
        if (!cs || cs.display === 'none') continue;
        const inMovingDivs = Boolean(cand.parentElement && cand.parentElement.id === 'movingDivs');
        const isFixed = cs.position === 'fixed' || cs.position === 'sticky' || inMovingDivs || (cand.parentElement && hostWin.getComputedStyle(cand.parentElement)?.position === 'fixed');
        if (!isFixed) continue;
        const r = cand.getBoundingClientRect();
        if (r.width < 16 || r.height < 16 || r.width > 380 || r.height > 200) continue;
        if (getElementSignature(cand) === fp.sig) return cand;
        if (fp.imgToken && extractElementImgToken(cand) === fp.imgToken) return cand;
        if (fp.preset === 'music' && detectFunctionalPreset(cand) === 'music') return cand;
        if (fpNorm && fpNorm.length >= 2) {
          const candNorm = normalizeFloatingTextToken(cand.getAttribute('title') || cand.getAttribute('aria-label') || cand.textContent || '');
          if (candNorm && (candNorm === fpNorm || (fpNorm.length >= 3 && candNorm.includes(fpNorm)))) {
            return cand;
          }
        }
      }
    } catch (_) {}
  }

  // 7. 无 ID 的 Shadow DOM 宿主兜底遍历
  try {
    for (const child of Array.from(doc.body?.children || [])) {
      if (child && child.shadowRoot && child.id !== ROOT_ID) {
        const found = findInShadowRoot(child.shadowRoot, fp, child.id || '');
        if (found) return found;
      }
    }
  } catch (_) {}

  return null;
}

export function isSavedBallCoveredByDocked(sig, fp) {
  const existing = dockedItems.get(sig);
  if (existing && isDockedElementAlive(existing.el)) return true;
  if (!fp) return false;
  const fpId = typeof fp.elementId === 'string' ? fp.elementId : '';
  let fpEl = null;
  if (fpId) {
    try { fpEl = doc.getElementById(fpId); } catch (_) { fpEl = null; }
  }
  // 若该悬浮球（或其外层容器 / Shadow Host）当前正由 SillyTavern 伴侣 (st-mate) 收纳仓托管隐藏，主动礼让且不误报缺失
  if (fpEl && fpEl.isConnected && (fpEl.dataset?.stmClutterHidden === '1' || fpEl.closest?.('[data-stm-clutter-hidden="1"]'))) {
    return true;
  }
  if (fp.hostId) {
    try {
      const hostEl = doc.getElementById(fp.hostId);
      if (hostEl && hostEl.isConnected && (hostEl.dataset?.stmClutterHidden === '1' || hostEl.closest?.('[data-stm-clutter-hidden="1"]'))) {
        return true;
      }
    } catch (_) {}
  } else if (fpId && !fpEl) {
    try {
      for (const child of Array.from(doc.body?.children || [])) {
        if (child && child.shadowRoot && child.dataset?.stmClutterHidden === '1' && child.shadowRoot.getElementById?.(fpId)) {
          return true;
        }
      }
    } catch (_) {}
  }
  if (dockedItems.size === 0) return false;
  for (const item of dockedItems.values()) {
    const el = item?.el;
    if (!el || !el.isConnected) continue;
    if (fpId && el.id === fpId) return true;
    if (fpEl && (fpEl === el || fpEl.contains(el) || el.contains(fpEl))) return true;
  }
  return false;
}

export function hasPendingRememberedBalls() {
  const deadline = runtime.restoreWindowUntil || (runtime.bootTime > 0 ? runtime.bootTime + REMEMBERED_RESTORE_TIMEOUT_MS : 0);
  if (deadline > 0 && Date.now() > deadline) {
    // 恢复窗口超时后释放未命中的历史预隐藏 CSS 规则，防止升级后复用 ID 的第三方扩展界面被永久裁切隐身
    if (!runtime.preHidePrunedAfterTimeout) {
      runtime.preHidePrunedAfterTimeout = true;
      updatePreHideStyles({ onlyDocked: true });
    }
    return false;
  }
  const entries = Object.entries(state.savedBalls || {});
  if (entries.length === 0) return false;
  for (const [sig, fp] of entries) {
    if (!state.ignored.includes(sig) && !isSavedBallCoveredByDocked(sig, fp)) return true;
  }
  return false;
}

const RESTORE_COOLDOWN_MS = 300;

export function scheduleRestoreRememberedBalls() {
  if (runtime.isCleanedUp || runtime.restoreScheduledRaf || !hasPendingRememberedBalls()) return;
  runtime.restoreScheduledRaf = true;
  hostWin.requestAnimationFrame(() => {
    runtime.restoreScheduledRaf = false;
    if (!runtime.isCleanedUp) restoreRememberedBalls();
  });
}

export function restoreRememberedBalls({ force = false } = {}) {
  if (runtime.isCleanedUp || runtime.isRestoringRemembered) return 0;
  const now = Date.now();
  if (!force && (runtime.restoreRanThisFrame || (now - runtime.lastRestoreRunAt < RESTORE_COOLDOWN_MS))) {
    return 0;
  }
  purgeRememberedPanelEntries();
  const entries = Object.entries(state.savedBalls || {});
  if (entries.length === 0) return 0;

  runtime.isRestoringRemembered = true;
  runtime.restoreRanThisFrame = true;
  runtime.lastRestoreRunAt = now;
  hostWin.requestAnimationFrame(() => {
    runtime.restoreRanThisFrame = false;
  });

  let pending = 0;
  const beforeCount = dockedItems.size;
  runtime.isBatchDocking = true;
  try {
    const matchedCandidates = [];
    for (const [sig, fp] of entries) {
      if (!fp || state.ignored.includes(sig) || isSavedBallCoveredByDocked(sig, fp)) continue;
      let found = findElementByFingerprint(fp);
      // 若旧指纹指向复合面板外层容器（如 div#living-japan-floating-control），自动下钻至其内部显式触发按钮（如 button#living-japan-open）
      let effectiveSig = sig;
      if (found && found.isConnected && found.tagName === 'DIV' && hasEmbeddedPopupOrPanel(found)) {
        try {
          const innerTrigger = found.querySelector('button[id*="open" i], button[id*="fab" i], button[id*="toggle" i]');
          if (innerTrigger && isCandidateVisible(innerTrigger) && !isHardForbiddenZone(innerTrigger)) {
            const tSig = getElementSignature(innerTrigger, fp.hostId || '');
            if (tSig) {
              found = innerTrigger;
              effectiveSig = tSig;
            }
          }
        } catch (_) {}
      }
      if (found && found.isConnected && !isElParked(found) && found.getAttribute('data-st-dock-reparented') !== '1') {
        matchedCandidates.push({ sig: effectiveSig, fp, el: found });
      } else {
        pending++;
      }
    }
    // 若多个已记住指纹在本轮命中了互为父子包含关系的 DOM 节点（如外层复合容器与内层真实按钮），优先收纳内层精准按钮，跳过外层容器
    const filteredCandidates = matchedCandidates.filter((cand) => {
      return !matchedCandidates.some((other) => other !== cand && other.el !== cand.el && cand.el.contains(other.el));
    });
    for (const { sig, fp, el: found } of filteredCandidates) {
      if (isSavedBallCoveredByDocked(sig, fp)) continue;
      const ok = dockElement(found, false, { hostId: fp.hostId || '', forceSourceType: fp.sourceType || '', fromRestore: true, preferredSig: sig });
      if (!ok && !isSavedBallCoveredByDocked(sig, fp)) pending++;
    }
  } finally {
    runtime.isBatchDocking = false;
    runtime.isRestoringRemembered = false;
  }
  if (dockedItems.size !== beforeCount) {
    saveState();
    updatePreHideStyles();
    updateCounts();
    if (runtime.isOpen) flushDirtyIcons();
  }
  return pending;
}


export function isHardForbiddenZone(el) {
  if (!el || el.nodeType !== 1) return true;
  if (isInsideNonDockPanelHost(el)) return true;
  if (EXCLUDED_TAGS.has(el.tagName)) return true;
  if (el.id && EXCLUDED_IDS.has(el.id)) return true;
  if (el.getAttribute('data-st-dock-ignore') === 'true' || el.hasAttribute('data-st-dock-ignore')) return true;
  const ownSid = getOwnScriptId();
  if (ownSid && el.getAttribute('script_id') === ownSid) return true;
  if (el.isContentEditable) return true;

  try {
    if (el.closest && el.closest(FORBIDDEN_ANCESTOR_SELECTOR)) return true;
  } catch (_) {}

  const rootNode = el.getRootNode?.();
  if (rootNode && rootNode.host) {
    try {
      if (rootNode.host.closest && rootNode.host.closest(FORBIDDEN_ANCESTOR_SELECTOR)) return true;
    } catch (_) {}
  }

  if (el.querySelector && el.querySelector('.st-local-editor-container, .le-block')) {
    return true;
  }

  return false;
}

export function containsEditableInput(el) {
  if (!el || el.nodeType !== 1 || !el.querySelector) return false;
  return Boolean(el.querySelector('textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable="true"], [contenteditable=""]'));
}

export function isForbiddenZone(el) {
  if (isHardForbiddenZone(el)) return true;
  if (containsEditableInput(el)) return true;
  return false;
}

export function hasVisualIcon(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.tagName === 'IMG' || el.tagName === 'SVG' || el.tagName === 'CANVAS') return true;
  if (el.querySelector && el.querySelector('img, svg, canvas, i, [class*="icon"], [class*="fa-"]')) return true;
  try {
    const cs = hostWin.getComputedStyle(el);
    if (cs && cs.backgroundImage && cs.backgroundImage !== 'none') return true;
  } catch (_) {}
  return false;
}

export function isTextHeavyContent(el) {
  const visibleText = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
  const maxLen = hasVisualIcon(el) ? 48 : 26;
  if (visibleText.length > maxLen) return true;
  const withoutVer = visibleText.replace(/v?\d+(?:\.\d+)+/gi, '');
  // 仅拦截长句/段落标点，允许短状态条与播放器歌名中的逗号、冒号、点号（如 "HP: 100, MP: 80" / "song.mp3"）
  if (withoutVer.length > 14 && /[。！？；“”‘’…!?]/.test(withoutVer)) return true;
  return false;
}

// 保护工作面板与多按钮工具栏（如 TT 酒馆工具栏、世界书切换条）内部的功能按键，防止被拆散误吞
export function isInsideToolbarOrPanelGroup(el) {
  if (!el || el.nodeType !== 1) return false;
  let cur = el.parentElement;
  for (let depth = 0; cur && depth < 5; depth++) {
    if (
      cur === doc.body ||
      cur === doc.documentElement ||
      cur.id === 'sheld' ||
      cur.id === 'movingDivs' ||
      cur.id === ROOT_ID
    ) {
      break;
    }
    try {
      const cs = hostWin.getComputedStyle(cur);
      if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0) {
        const role = (cur.getAttribute?.('role') || '').toLowerCase();
        if (role === 'toolbar' || role === 'tablist' || role === 'menubar' || role === 'dialog') {
          return true;
        }
        if (!isTransparentWrapper(cur)) {
          const r = cur.getBoundingClientRect();
          const isPanelOrBarSize = (r.width > 180 && r.height >= 32) || (r.height > 180 && r.width >= 32);
          if (isPanelOrBarSize && cur.children && cur.children.length >= 2) {
            // 统计该非透明面板/横条内可见的交互兄弟控件数量；若存在 >=2 个并排/同组交互控件，说明是工具栏或面板内部按键
            let interactiveSiblings = 0;
            const directChildren = Array.from(cur.children).slice(0, 20);
            for (const ch of directChildren) {
              if (!ch || ch.nodeType !== 1 || isElParked(ch)) continue;
              const ccs = hostWin.getComputedStyle(ch);
              if (!ccs || ccs.display === 'none' || ccs.visibility === 'hidden' || parseFloat(ccs.opacity) === 0) continue;
              const cr = ch.getBoundingClientRect();
              if (cr.width < 16 || cr.height < 16) continue;
              const cRole = (ch.getAttribute?.('role') || '').toLowerCase();
              const isCtrl =
                ch.tagName === 'BUTTON' ||
                ch.tagName === 'A' ||
                ch.tagName === 'INPUT' ||
                ch.tagName === 'SELECT' ||
                cRole === 'button' ||
                cRole === 'tab' ||
                ccs.cursor === 'pointer' ||
                Boolean(ch.querySelector?.('button, [role="button"], [role="tab"], input, select'));
              if (isCtrl && ++interactiveSiblings >= 2) {
                return true;
              }
            }
          }
        }
      }
    } catch (_) {}
    cur = cur.parentElement;
  }
  return false;
}

export function isExcludedElement(el) {
  if (isForbiddenZone(el)) return true;
  if (el.getAttribute('aria-modal') === 'true') return true;

  const role = (el.getAttribute('role') || '').toLowerCase();
  if (role && EXCLUDED_ROLES.has(role)) return true;

  const idAndCls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
  if (EXCLUDED_TOKEN_RE.test(idAndCls)) return true;

  const txt = (el.textContent || '').trim();
  if (txt && ACTION_BTN_TEXT_RE.test(txt) && !el.querySelector('img')) return true;

  if (isInsideToolbarOrPanelGroup(el)) return true;

  return false;
}

export function getElementSignature(el, hostId = '') {
  if (!el || el.nodeType !== 1) return '';
  if (el.dataset && el.dataset.stDockSig) return el.dataset.stDockSig;

  const parts = [];
  if (hostId) parts.push(`host#${hostId}>`);
  parts.push(el.tagName.toLowerCase());

  if (el.id && !/^\d+$/.test(el.id) && el.id.length < 64) {
    parts.push(`#${el.id}`);
  } else {
    const cls = typeof el.className === 'string'
      ? el.className
          .trim()
          .split(/\s+/)
          .filter((c) => c && !c.startsWith('st-dock-') && !/^\d+$/.test(c))
          .slice(0, 3)
          .join('.')
      : '';
    if (cls) parts.push(`.${cls}`);

    const title = el.getAttribute('title') || el.getAttribute('aria-label') || '';
    if (title) parts.push(`[t=${title.trim().split('·')[0].trim().slice(0, 18)}]`);

    const img = el.tagName === 'IMG' ? el : el.querySelector('img');
    if (img && img.getAttribute('src')) {
      const src = img.getAttribute('src');
      const token = src.startsWith('data:') ? src.slice(0, 42) : src.split('/').pop().slice(0, 32);
      parts.push(`[img=${token}]`);
    } else if (!title && detectFunctionalPreset(el, hostId) === 'music') {
      // 音乐播放器文本随歌名、歌词与 0:51 进度秒表每秒变化，固定使用功能标识防止签名漂移掉出收纳盒
      parts.push('[preset=music]');
    } else {
      const txt = normalizeFloatingTextToken(el.textContent || '').slice(0, 10);
      if (txt) parts.push(`[txt=${txt}]`);
    }
  }
  return parts.join('');
}

// 自动区分“酒馆助手脚本悬浮窗”与“SillyTavern 扩展自带悬浮窗”
export function detectSourceCategory(el, hostId = '') {
  try {
    // 1. 若图片资源直接来自 SillyTavern 扩展目录，明确为扩展悬浮窗
    const imgs = el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll?.('img') || []);
    for (const img of imgs) {
      const src = String(img.getAttribute('src') || img.currentSrc || '');
      if (/\/scripts\/extensions\/|\/third-party\//i.test(src)) {
        return 'extension';
      }
    }

    // 2. 若挂载在 SillyTavern 扩展浮动容器 #movingDivs 内，判定为扩展悬浮窗
    if (el.closest && el.closest('#movingDivs')) {
      return 'extension';
    }

    const raw = [
      hostId,
      el.id || '',
      typeof el.className === 'string' ? el.className : '',
      el.getAttribute('title') || '',
      el.getAttribute('aria-label') || '',
      el.dataset?.name || '',
      el.dataset?.extension || '',
      (el.textContent || '').slice(0, 30),
    ].join(' ').toLowerCase();

    // 3. 明确属于酒馆助手脚本的常见特征（含 Shadow DOM 挂载在 <html> 的脚本）
    const isKnownScript = /(tm-ball|脚本管理|pocket-phone|rd-island|rainday|twintail|双马尾|yuyuan|芋圆|limao|狸猫|预设快照|snapshot|slash-runner|tavern-helper|js-slash)/i.test(raw);
    if (isKnownScript) return 'script';

    const rootNode = el.getRootNode?.();
    if (rootNode && rootNode.host && rootNode.host.parentElement === doc.documentElement) {
      return 'script';
    }

    // 4. 常见 SillyTavern 扩展悬浮窗特征（st-*、ext-*、qr--、chatu8、memory/summary/tracker/expression/tts/lwb 等）
    const isKnownExtension = /(^|\s)(st-|ext[-_]|qr--|lwb[-_]|xb[-_]|ct[-_]|om[-_]|fab[-_]|amily|chatu|outfit|littlewhitebox|extension|third-party|memory[-_]|summary[-_]|tracker[-_]|expression|live2d|vrm[-_]|tts[-_]|translate|world[-_]?info|gallery[-_]|vn[-_])/i.test(raw)
      || /(st-chatu|om-fab|outfit|living[-_\s]?japan|extension|扩展|衣橱|换装|插件面板|记忆表格|总结|立绘|语音|翻译|世界书悬浮)/i.test(raw);
    if (isKnownExtension) return 'extension';
  } catch (_) {}
  return 'script';
}

export function getItemSourceType(sig, item) {
  const saved = state.itemSources[sig];
  if (saved === 'script' || saved === 'extension') return saved;
  return item?.sourceType || 'script';
}

export function detectFunctionalPreset(el, hostId = '') {
  const rawText = [
    hostId,
    el.id || '',
    typeof el.className === 'string' ? el.className : '',
    el.getAttribute('title') || '',
    el.getAttribute('aria-label') || '',
    el.dataset?.name || '',
    el.dataset?.tooltip || '',
    (el.textContent || '').slice(0, 40),
  ].join(' ').toLowerCase();

  if (el.classList.contains('rd-island60') || rawText.includes('rainday') || rawText.includes('island-wave')) {
    return 'music';
  }
  if (
    el.querySelector('audio') ||
    /(music|audio|player|song|vinyl|netease|spotify|lyric|track|waveform|音乐|听歌|播放|唱片|网易云|歌单|电台)/.test(rawText)
  ) {
    return 'music';
  }
  if (/(book|read|novel|epub|chapter|library|shelf|阅读|读书|一起读|看书|小说|书架|电子书)/.test(rawText)) {
    return 'book';
  }
  if (/(forum|bbs|weibo|twitter|social|post|feed|moments|community|论坛|社区|贴吧|微博|朋友圈|动态|小黑盒)/.test(rawText)) {
    return 'forum';
  }
  if (/(phone|mobile|wechat|qq|sms|狸猫|芋圆|手机|聊天机)/.test(rawText)) {
    return 'phone';
  }
  if (/(game|rpg|gacha|dice|quest|游戏|抽卡|跑团|娱乐)/.test(rawText)) {
    return 'game';
  }
  if (/(memory|database|status|hud|stat|world|记忆|数据|状态|变量|世界书)/.test(rawText)) {
    return 'data';
  }
  if (/(preset|setting|config|script|manager|snapshot|tool|预设|设置|脚本|快照|工具)/.test(rawText)) {
    return 'tool';
  }
  if (/(island|dynamic|pill|灵动岛|胶囊)/.test(rawText)) {
    return 'island';
  }

  const rect = el.getBoundingClientRect();
  if (rect.width >= 120 && rect.height >= 24 && rect.height <= 80 && rect.width / Math.max(1, rect.height) >= 1.8) {
    return el.querySelectorAll('svg rect, svg line, svg path, i').length >= 4 ? 'music' : 'island';
  }
  return null;
}

export function extractExtensionDirName(el) {
  try {
    const imgs = el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll?.('img') || []);
    for (const img of imgs) {
      const src = img.currentSrc || img.src || img.getAttribute?.('src') || '';
      const m = src.match(/\/scripts\/extensions\/(?:third-party\/)?([^/?#]+)/i);
      if (m && m[1]) return decodeURIComponent(m[1]);
    }
  } catch (_) {}
  return '';
}

export function stripTooltipActionPrefix(str) {
  const s = String(str || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  // 仅去掉提示语开头的“点击打开/点击展开/点击显示/打开/切换”动词，保留插件/脚本本身原名
  const stripped = s.replace(/^(?:请)?(?:点击|轻点|按此)?(?:打开|展开|显示|切换|唤出|呼出|开启)\s*/, '').trim();
  return stripped || s;
}

export function findMatchingExtensionDrawerTitle(el) {
  try {
    const parent = el.parentElement && el.parentElement !== doc.body ? el.parentElement : null;
    const rawTokens = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${parent?.id || ''}`.toLowerCase();
    const parts = rawTokens
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && !['st', 'fab', 'btn', 'button', 'main', 'open', 'float', 'floating', 'ball', 'icon', 'dock', 'parked', 'wrap', 'wrapper', 'container', 'control', 'root', 'panel', 'toggle', 'trigger', 'fixed', 'active', 'show', 'hide', 'mode', 'video', 'widget'].includes(t));
    if (parts.length === 0) return '';

    const drawers = doc.querySelectorAll('#extensions_settings .inline-drawer, #extensions_settings2 .inline-drawer');
    if (!drawers || drawers.length === 0) return '';

    for (const drawer of drawers) {
      const header = drawer.querySelector?.('.inline-drawer-header');
      if (!header) continue;
      const drawerTitle = (header.innerText || header.textContent || '').trim().replace(/\s+/g, ' ');
      if (!drawerTitle) continue;
      const drawerHaystack = `${drawer.id || ''} ${typeof drawer.className === 'string' ? drawer.className : ''} ${drawer.parentElement?.id || ''} ${drawerTitle}`.toLowerCase();
      // 检查扩展设置抽屉或其内部带 id 元素是否与悬浮球共享核心标识（如 chatu8 / om- / living-japan）
      const matched = parts.some((tok) => {
        if (tok.length >= 3 && drawerHaystack.includes(tok)) return true;
        if (tok.length === 2 && drawer.querySelector && drawer.querySelector(`[id^="${cssEscapeSimple(tok)}-"], [id^="${cssEscapeSimple(tok)}_"]`)) return true;
        return false;
      });
      if (matched) return drawerTitle;
    }
  } catch (_) {}
  return '';
}


export function getTavernScriptEntries() {
  const now = Date.now();
  if (runtime.cachedScriptMeta && now - runtime.cachedScriptMetaAt < 5000) return runtime.cachedScriptMeta;
  const list = [];
  try {
    const th = hostWin.TavernHelper || (typeof globalThis.TavernHelper !== 'undefined' ? globalThis.TavernHelper : null);
    if (th && typeof th.getScriptTrees === 'function') {
      const walk = (nodes) => {
        if (!Array.isArray(nodes)) return;
        for (const n of nodes) {
          if (!n) continue;
          if (n.type === 'script' && n.name && typeof n.content === 'string') {
            list.push({ name: String(n.name).trim(), content: n.content });
          }
          if (Array.isArray(n.scripts)) walk(n.scripts);
          if (Array.isArray(n.children)) walk(n.children);
        }
      };
      const trees = th.getScriptTrees();
      if (Array.isArray(trees)) {
        walk(trees);
      } else if (trees && typeof trees === 'object') {
        Object.values(trees).forEach((v) => walk(v));
      }
    }
  } catch (_) {}
  runtime.cachedScriptMeta = list;
  runtime.cachedScriptMetaAt = now;
  return list;
}

export function findMatchingTavernScriptName(el) {
  try {
    const scripts = getTavernScriptEntries();
    if (!scripts || scripts.length === 0) return '';
    const parent = el.parentElement && el.parentElement !== doc.body ? el.parentElement : null;
    const idCandidates = [el.id, parent?.id].filter((s) => typeof s === 'string' && s.length >= 3);
    for (const id of idCandidates) {
      const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && s.content.includes(id));
      if (hit) return hit.name;
    }
    const clsList = (typeof el.className === 'string' ? el.className : '')
      .split(/\s+/)
      .filter((c) => c.length >= 5 && !c.startsWith('st-dock-') && !['fixed', 'rounded', 'button', 'active'].includes(c));
    for (const cls of clsList) {
      const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && s.content.includes(cls));
      if (hit) return hit.name;
    }
  } catch (_) {}
  return '';
}

export function inferElementLabel(el, sig) {
  // 仅在用户主动通过 ✎ 重命名时使用自定义名；其余优先使用插件/扩展/脚本自身的真实原名
  if (state.customLabels[sig]) return state.customLabels[sig];

  const parent = el.parentElement && el.parentElement !== doc.body && el.parentElement !== doc.documentElement
    ? el.parentElement
    : null;

  const visibleText = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
  const meaningfulText = visibleText && visibleText.length <= 36 && /[\u4e00-\u9fffA-Za-z0-9]/.test(visibleText) ? visibleText : '';

  // 0. 优先读取酒馆助手脚本列表（TavernHelper.getScriptTrees）里的真实脚本原名，绝不改名
  const realScriptName = findMatchingTavernScriptName(el);
  if (realScriptName) return realScriptName;

  // 1. 先检查节点自身、子图标与父节点的显式名称/提示（仅去掉“点击打开/打开”等动词前缀）
  const explicitCandidates = [
    el.dataset?.name,
    el.dataset?.title,
    el.dataset?.label,
    el.getAttribute?.('aria-label'),
    el.getAttribute?.('title'),
    el.dataset?.tooltip,
    meaningfulText,
    el.querySelector?.('img')?.getAttribute?.('alt'),
    el.querySelector?.('[aria-label]')?.getAttribute?.('aria-label'),
    el.querySelector?.('[title]')?.getAttribute?.('title'),
    parent?.dataset?.name,
    parent?.dataset?.title,
    parent?.getAttribute?.('aria-label'),
    parent?.getAttribute?.('title'),
    parent?.dataset?.tooltip,
  ];
  for (const raw of explicitCandidates) {
    if (typeof raw !== 'string') continue;
    const clean = stripTooltipActionPrefix(raw);
    if (clean.length > 0) return clean;
  }

  // 2. 若悬浮球本身无 title/文字（如 om-fab-main-btn、st-chatu8-fab），从酒馆扩展面板读取真实原版扩展名或扩展目录名
  const drawerTitle = findMatchingExtensionDrawerTitle(el);
  if (drawerTitle) return drawerTitle;

  const extDir = extractExtensionDirName(el);
  if (extDir) return extDir;

  // 3. 最后兜底使用原始 ID
  for (const fallback of [el.id, parent?.id]) {
    if (typeof fallback === 'string' && fallback.trim()) return fallback.trim();
  }
  return '悬浮项';
}

// 仅用于“扫描新候选”时的可见性检查
export function isCandidateVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.hidden) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.opacity === '0') {
    return false;
  }
  try {
    const cs = hostWin.getComputedStyle(el);
    if (cs.display === 'none') return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
  } catch (_) {
    return false;
  }
  return true;
}

// 已收纳项存活判定：只要 DOM 节点仍在页面中（isConnected），即便脚本打开面板时临时把原悬浮球设为 display:none / hidden，也保留在收纳盒内！
// 只有当脚本真正被关闭/卸载（DOM 节点被移除）时，才移出收纳盒。
export function isDockedElementAlive(el) {
  return Boolean(el && el.isConnected);
}

export function isExpandedDimensions(w, h) {
  // 常规大面板 (>180x120) 或竖向展开工具栏/菜单 (>=44x220)；不误判横向灵动岛/迷你播放器条
  if (w > 180 && h > 120) return true;
  if (w >= 44 && h >= 220) return true;
  return false;
}

const SKIP_EXPAND_CHECK_TAGS = new Set([
  'SVG', 'PATH', 'G', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'DEFS', 'USE', 'SYMBOL',
  'STYLE', 'SCRIPT', 'LINK', 'META', 'BR', 'HR', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'TEXTAREA', 'OPTION',
]);

export function hasLargeVisibleChild(node, depth = 0, budget = { count: 0, max: 45 }) {
  if (!node || depth > 3 || budget.count >= budget.max) return false;
  const childList = [];
  if (node.children && node.children.length > 0) {
    const len = Math.min(node.children.length, 24);
    for (let i = 0; i < len; i++) childList.push(node.children[i]);
  }
  if (node.shadowRoot && node.shadowRoot.children && node.shadowRoot.children.length > 0) {
    const slen = Math.min(node.shadowRoot.children.length, 12);
    for (let i = 0; i < slen; i++) childList.push(node.shadowRoot.children[i]);
  }
  if (childList.length === 0) return false;
  const { vw, vh } = getViewportSize();
  for (const ch of childList) {
    if (budget.count >= budget.max) return false;
    if (!ch || ch.nodeType !== 1) continue;
    const tag = ch.tagName ? ch.tagName.toUpperCase() : '';
    if (SKIP_EXPAND_CHECK_TAGS.has(tag)) continue;
    budget.count++;
    if (ch.hidden || ch.style?.display === 'none') continue;
    let r;
    try { r = ch.getBoundingClientRect(); } catch (_) { continue; }
    if (!r || (r.width === 0 && r.height === 0)) continue;
    const inViewport = r.right > 10 && r.left < vw - 10 && r.bottom > 10 && r.top < vh - 10;
    if (inViewport && isExpandedDimensions(r.width, r.height)) {
      try {
        const cs = hostWin.getComputedStyle(ch);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) !== 0) {
          return true;
        }
      } catch (_) {}
    }
    if (depth < 3 && budget.count < budget.max && hasLargeVisibleChild(ch, depth + 1, budget)) return true;
  }
  return false;
}

export function isElementExpandedPanel(el) {
  try {
    const rect = el.getBoundingClientRect();
    if (isExpandedDimensions(rect.width, rect.height)) return true;
    if (hasLargeVisibleChild(el, 0)) return true;
  } catch (_) {}
  return false;
}


export function classifyFloatingCandidate(el, inShadow = false, inheritedFixed = false) {
  if (isExcludedElement(el)) return null;
  if (isElParked(el)) return null;
  if (el.hidden) return null;

  const style = hostWin.getComputedStyle(el);
  const isTopAbsFloating =
    style.position === 'absolute' &&
    el.parentElement &&
    (el.parentElement === doc.body || el.parentElement === doc.documentElement || el.parentElement.id === 'sheld');
  if (!inheritedFixed && style.position !== 'fixed' && !isTopAbsFloating) return null;
  if (inheritedFixed && !['fixed', 'absolute', 'relative', 'static'].includes(style.position)) return null;
  if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
    return null;
  }
  const idClsCheck = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
  const isCanvasHitTestFab =
    el.id === 'st-chatu8-fab' ||
    ((el.tagName === 'CANVAS' || Boolean(el.querySelector && el.querySelector('canvas'))) && /(fab|mascot|pet|chibi|live2d|avatar|float|ball|chatu)/i.test(idClsCheck));
  if (style.pointerEvents === 'none' && !isCanvasHitTestFab) return null;
  if (isTextHeavyContent(el)) return null;

  const rect = el.getBoundingClientRect();
  const vw = hostWin.innerWidth;
  const vh = hostWin.innerHeight;

  if (rect.width >= 20 && rect.height >= 20 && rect.width <= 160 && rect.height <= 165) {
    if (rect.width <= vw * 0.45 && rect.height <= vh * 0.36) {
      const isButtonLike =
        el.tagName === 'BUTTON' ||
        el.tagName === 'A' ||
        el.tagName === 'IMG' ||
        el.tagName === 'CANVAS' ||
        el.tagName === 'VIDEO' ||
        el.tagName === 'IFRAME' ||
        el.getAttribute('role') === 'button' ||
        style.cursor === 'pointer' ||
        style.cursor === 'grab' ||
        style.cursor === 'move' ||
        Boolean(el.querySelector('img, svg, i, button, video, canvas')) ||
        (style.backgroundImage && style.backgroundImage !== 'none') ||
        parseFloat(style.borderTopLeftRadius) >= 8;
      if (isButtonLike) {
        return { isIsland: false };
      }
    }
  }

  if (
    rect.width >= 115 &&
    rect.width <= Math.min(360, vw * 0.85) &&
    rect.height >= 24 &&
    rect.height <= 78
  ) {
    const br = parseFloat(style.borderTopLeftRadius) || 0;
    const idCls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
    const hasIslandHint = /(island|launcher|dynamic|pill|player|music|audio|book|read|灵动|播放|音乐|阅读)/i.test(idCls);
    const isInteractiveTrigger =
      el.tagName === 'BUTTON' ||
      el.getAttribute('role') === 'button' ||
      style.cursor === 'pointer' ||
      style.cursor === 'grab' ||
      style.cursor === 'move' ||
      Boolean(el.querySelector && el.querySelector('button, img, svg, i')) ||
      hasIslandHint;
    if (!isInteractiveTrigger) return null;

    if (hasIslandHint || (inShadow && br >= 14) || br >= 16) {
      return { isIsland: true };
    }
  }

  return null;
}


export function promoteToClickableFloatingOwner(el) {
  if (!el || el.nodeType !== 1) return el;
  let cur = el;
  for (let step = 0; step < 3; step++) {
    const parent = cur.parentElement;
    if (!parent || parent === doc.body || parent === doc.documentElement) break;
    if (isForbiddenZone(parent)) break;
    try {
      const pcs = hostWin.getComputedStyle(parent);
      if (!pcs || pcs.display === 'none' || pcs.visibility === 'hidden' || pcs.pointerEvents === 'none') break;
      const pr = parent.getBoundingClientRect();
      if (pr.width < 18 || pr.height < 18 || pr.width > 180 || pr.height > 180) break;
      const curIsIconChild =
        cur.tagName === 'IMG' ||
        cur.tagName === 'SVG' ||
        cur.tagName === 'I' ||
        cur.tagName === 'SPAN' ||
        hostWin.getComputedStyle(cur).pointerEvents === 'none';
      const parentIsClickable =
        parent.tagName === 'BUTTON' ||
        parent.tagName === 'A' ||
        parent.getAttribute('role') === 'button' ||
        pcs.cursor === 'pointer' ||
        pcs.cursor === 'grab' ||
        pcs.cursor === 'move' ||
        pcs.position === 'fixed';
      if ((curIsIconChild && parentIsClickable) || (parent.tagName === 'BUTTON' || parent.tagName === 'A')) {
        if ((parent.children?.length || 0) <= 4) {
          cur = parent;
          continue;
        }
      }
    } catch (_) {}
    break;
  }
  return cur;
}


export function isTransparentWrapper(el) {
  try {
    const cs = hostWin.getComputedStyle(el);
    if (cs.pointerEvents === 'none') return true;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return true;
    const bg = cs.backgroundColor || '';
    const isClearBg = bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
    const hasBgImg = cs.backgroundImage && cs.backgroundImage !== 'none';
    return isClearBg && !hasBgImg;
  } catch (_) {
    return false;
  }
}

export function inspectContainerElement(el) {
  if (!el || el.nodeType !== 1) return;
  if (el.id === ROOT_ID || EXCLUDED_TAGS.has(el.tagName) || isInsideNonDockPanelHost(el)) return;

  // 特别支持 SillyTavern 扩展浮动容器 #movingDivs 内部的紧凑悬浮入口（绝不收纳 #movingDivs 自身或大面板）
  if (el.id === 'movingDivs') {
    for (const child of Array.from(el.children || [])) {
      if (isExcludedElement(child) || isElParked(child)) continue;
      const cInfo = classifyFloatingCandidate(child, false, true);
      if (cInfo) {
        dockElement(child, false, { ...cInfo, forceSourceType: 'extension' });
      }
    }
    return;
  }

  if (el.shadowRoot) {
    const hostId = el.id || '';
    let hostIsFixed = false;
    try {
      hostIsFixed = hostWin.getComputedStyle(el).position === 'fixed';
    } catch (_) {}
    // 递归探测 ShadowRoot 内最多 4 层（带 40 节点预算），兼容非 fixed 宿主的 Web Component / React / Vue 扩展
    const budget = { count: 0, max: 40 };
    const walkShadow = (nodes, depth, inheritedFixed) => {
      if (depth > 4 || budget.count >= budget.max) return;
      for (const sc of Array.from(nodes || [])) {
        if (budget.count >= budget.max) break;
        if (!sc || sc.nodeType !== 1 || isElParked(sc) || EXCLUDED_TAGS.has(sc.tagName)) continue;
        budget.count++;
        const info = classifyFloatingCandidate(sc, true, inheritedFixed);
        if (info) {
          dockElement(sc, false, { ...info, hostId });
          continue;
        }
        if (state.manualSelectors.length > 0 && !isForbiddenZone(sc)) {
          const sSig = getElementSignature(sc, hostId);
          if (state.manualSelectors.includes(sSig) && isCandidateVisible(sc)) {
            dockElement(sc, true, { hostId });
            continue;
          }
        }
        if (!isHardForbiddenZone(sc) && sc.children && sc.children.length > 0 && sc.children.length <= 25) {
          let childInherited = inheritedFixed;
          if (!childInherited) {
            try {
              childInherited = isTransparentWrapper(sc) && hostWin.getComputedStyle(sc).position === 'fixed';
            } catch (_) {}
          }
          walkShadow(sc.children, depth + 1, childInherited);
        }
      }
    };
    walkShadow(el.shadowRoot.children, 0, hostIsFixed);
    return;
  }

  if (isHardForbiddenZone(el)) return;
  if (isElParked(el)) return;

  const elExcluded = isExcludedElement(el);
  if (!elExcluded) {
    const clsInfo = classifyFloatingCandidate(el, false);
    if (clsInfo) {
      dockElement(el, false, clsInfo);
      return;
    }

    if (state.manualSelectors.length > 0) {
      const sig = getElementSignature(el);
      if (state.manualSelectors.includes(sig) && isCandidateVisible(el)) {
        dockElement(el, true);
        return;
      }
    }
  }

  // 含输入框的根节点（如悬浮球与隐藏设置面板共用同一个根节点）自己不收纳，但继续检查其直属子元素
  if (elExcluded) {
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (el.getAttribute('aria-modal') === 'true' || (role && EXCLUDED_ROLES.has(role))) {
      return;
    }
    if (!containsEditableInput(el)) {
      return;
    }
    // 若容器本身是有实体背景的可见弹出菜单/工作面板（非透明外壳），绝不向下穿透拆收其内部按钮
    if (!isTransparentWrapper(el)) {
      try {
        const r = el.getBoundingClientRect();
        if ((r.width >= 180 && r.height >= 32) || (r.height >= 180 && r.width >= 32)) return;
      } catch (_) {}
    }
  }

  const canDescend = el.children && el.children.length > 0 && el.children.length <= 25;
  const elIsTransparent = canDescend && isTransparentWrapper(el);
  if (canDescend) {
    let parentIsFixed = false;
    try {
      parentIsFixed = (elIsTransparent || containsEditableInput(el)) && hostWin.getComputedStyle(el).position === 'fixed';
    } catch (_) {}
    for (const child of Array.from(el.children)) {
      if (child.shadowRoot) {
        inspectContainerElement(child);
        continue;
      }
      if (isExcludedElement(child) || isElParked(child)) continue;
      const childInfo = classifyFloatingCandidate(child, false, parentIsFixed);
      if (childInfo) {
        dockElement(child, false, childInfo);
      } else if (child.children && child.children.length > 0 && child.children.length <= 10 && !isHardForbiddenZone(child)) {
        const childFixed = parentIsFixed || (isTransparentWrapper(child) && hostWin.getComputedStyle(child).position === 'fixed');
        for (const gc of Array.from(child.children)) {
          if (isExcludedElement(gc) || isElParked(gc)) continue;
          const gcInfo = classifyFloatingCandidate(gc, false, childFixed);
          if (gcInfo) dockElement(gc, false, gcInfo);
        }
      } else if (state.manualSelectors.length > 0 && !isForbiddenZone(child)) {
        const cSig = getElementSignature(child);
        if (state.manualSelectors.includes(cSig) && isCandidateVisible(child)) {
          dockElement(child, true);
        }
      }
    }
  }
}

export function scanFloatingElements() {
  if (runtime.isScanning || runtime.isCleanedUp) return;
  runtime.isScanning = true;
  try {
    purgeRememberedPanelEntries();
    pruneDeadItems();
    syncExpandedStates();
    reconcileReleasedElements();

    const topNodes = new Set([
      ...Array.from(doc.body.children || []),
      ...Array.from(doc.documentElement.children || []).filter((n) => n !== doc.body && n !== doc.head),
    ]);

    // 兼容部分将 position:fixed 悬浮球/桌宠小人挂载在 #sheld 下的扩展（绝不扫描 #chat 正文区）
    const sheldEl = doc.getElementById('sheld');
    if (sheldEl && sheldEl.children) {
      for (const sc of Array.from(sheldEl.children)) {
        if (sc && sc.id !== 'chat' && sc.id !== 'form_sheld' && sc.id !== 'send_form') {
          topNodes.add(sc);
        }
      }
    }
    const chatuFab = doc.getElementById('st-chatu8-fab');
    if (chatuFab) topNodes.add(chatuFab);

    // 定向直查深层嵌套在各类扩展/脚本容器里的悬浮球（如 3~5 层嵌套的 FAB / 悬浮按钮）
    try {
      doc.querySelectorAll(TARGETED_FLOATING_SELECTOR).forEach((node) => {
        if (!node || node.id === ROOT_ID) return;
        if (node.closest && node.closest(`#${ROOT_ID}, #chat, .mes`)) return;
        topNodes.add(node);
      });
    } catch (_) {}

    const beforeCount = dockedItems.size;
    runtime.isBatchDocking = true;
    try {
      for (const el of topNodes) {
        try {
          inspectContainerElement(el);
        } catch (_) {}
      }
    } finally {
      runtime.isBatchDocking = false;
    }
    if (dockedItems.size !== beforeCount) {
      saveState();
      updateCounts();
    }
  } finally {
    runtime.isScanning = false;
  }
}

export function scheduleScan(delay = 450) {
  if (runtime.isCleanedUp) return;
  if (runtime.scanTimer) hostWin.clearTimeout(runtime.scanTimer);
  runtime.scanTimer = hostWin.setTimeout(scanFloatingElements, delay);
}

