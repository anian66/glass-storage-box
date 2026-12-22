/**
 * dockEngine.js — 停泊与原生直移引擎、VDOM 硬护栏、ResizeObserver 展开同步、安全 SVG 克隆与事件模拟
 */
import {
  hostWin,
  doc,
  SHADOW_STYLE_ATTR,
  PRESET_ICONS,
  CLONE_MAX_NODES,
  state,
  runtime,
  dockedItems,
  releasedElements,
  injectedShadowRoots,
  containerObservers,
  elementStyleObservers,
  extraObservers,
  diagRuntimeErrors,
  saveState,
  updatePreHideStyles,
  resolveItemCustomIconUrl,
  resolveEffectiveIconShape,
  isSafeImageUrl,
  isPrimaryTouchDevice,
  setManagedTimeout,
} from './state.js';
import {
  getElementSignature,
  detectSourceCategory,
  detectFunctionalPreset,
  inferElementLabel,
  isCandidateVisible,
  isDockedElementAlive,
  isElementExpandedPanel,
  hasLargeVisibleChild,
  isHardForbiddenZone,
  isForbiddenZone,
  isExcludedElement,
  buildBallFingerprint,
  promoteToClickableFloatingOwner,
  scanFloatingElements,
  restoreRememberedBalls,
  hasEmbeddedPopupOrPanel,
} from './scanner.js';
import { isElParked } from '../src/core/domGuards.js';
import { invokeAction } from '../src/core/serviceBridge.js';
import { eventBus } from '../src/core/eventBus.js';

export { isElParked, hasEmbeddedPopupOrPanel };

const recordDiagError = (...args) => invokeAction('diag:recordError', ...args);
const insertSlotByOrder = (...args) => invokeAction('ui:insertSlotByOrder', ...args);
const updateCounts = (...args) => invokeAction('ui:updateCounts', ...args);
const updateReleasedBar = (...args) => invokeAction('ui:updateReleasedBar', ...args);
const setPanelOpen = (...args) => invokeAction('ui:setPanelOpen', ...args);
const renderItemEditor = (...args) => invokeAction('ui:renderItemEditor', ...args);
const switchSubView = (...args) => invokeAction('ui:switchSubView', ...args);
const applyFolderFilter = (...args) => invokeAction('ui:applyFolderFilter', ...args);
const schedulePositionOrb = (...args) => invokeAction('ui:schedulePositionOrb', ...args);

export function shouldAutoUnparkExpandedItem(item, el, now = Date.now()) {
  if (!el || !el.isConnected || !isElementExpandedPanel(el)) return false;
  // 用户刚在盒内点击触发过该项：立即放行一切合法展开面板或竖向菜单
  if (item?.userTriggeredUntil && now <= item.userTriggeredUntil) return true;
  // 未经用户点击的后台自发尺寸变动（如音乐灵动岛跳歌词、未读角标动画）：仅在确实弹出大型独立窗口时才自动解除停泊，防止悬浮球自己蹿出屏幕
  const isMusicOrIsland = Boolean(item?.autoPreset === 'music' || item?.isIsland);
  const minW = isMusicOrIsland ? 245 : 210;
  const minH = isMusicOrIsland ? 205 : 170;
  try {
    const r = el.getBoundingClientRect();
    if (r.width > minW && r.height > minH) return true;
    if (el.children && el.children.length > 0) {
      const limit = Math.min(el.children.length, 16);
      for (let i = 0; i < limit; i++) {
        const ch = el.children[i];
        if (!ch || ch.nodeType !== 1 || ch.hidden || ch.style?.display === 'none') continue;
        const cr = ch.getBoundingClientRect();
        if (cr.width > minW && cr.height > minH) {
          const cs = hostWin.getComputedStyle(ch);
          if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) !== 0) {
            return true;
          }
        }
      }
    }
  } catch (_) {}
  return false;
}

export function watchDockedElementStyle(el) {
  if (!el || el.nodeType !== 1 || elementStyleObservers.has(el)) return;
  try {
    let winStart = 0;
    let writeCount = 0;
    let rafScheduled = false;
    const obs = new MutationObserver(() => {
      if (runtime.isCleanedUp || !el.isConnected || runtime.isDiagOpen) return;
      if (rafScheduled) return;
      rafScheduled = true;
      hostWin.requestAnimationFrame(() => {
        rafScheduled = false;
        if (runtime.isCleanedUp || !el.isConnected || runtime.isDiagOpen || elementStyleObservers.get(el) !== obs) return;
        const sig = el.dataset?.stDockSig;
        const item = sig ? dockedItems.get(sig) : null;
        if (!item || item.el !== el || item.expandedOpen || item.isDispatchingClick) return;
        const now = Date.now();
        // 展开检测在 rAF 异步执行，且过滤未经用户点击的音乐歌词条/小气泡抖动
        if (shouldAutoUnparkExpandedItem(item, el, now)) {
          item.expandedOpen = true;
          item.collapseMissCount = 0;
          item.expandGraceUntil = now + 900;
          unparkEl(el);
          try { obs.takeRecords(); } catch (_) {}
          return;
        }
        const curClip = el.style?.getPropertyValue?.('clip-path') || '';
        const curPrio = el.style?.getPropertyPriority?.('clip-path') || '';
        const curPe = el.style?.getPropertyValue?.('pointer-events') || '';
        const curPePrio = el.style?.getPropertyPriority?.('pointer-events') || '';
        const needsReparkWrite =
          curClip !== 'inset(100%)' ||
          curPrio !== 'important' ||
          curPe !== 'none' ||
          curPePrio !== 'important' ||
          el.getAttribute('data-st-dock-parked') !== '1' ||
          !el.inert;
        // 仅在真正需要回写停泊样式时才计入互搏熔断阈值：音乐播放器内部每秒更新进度条/歌词变量不会误触发熔断脱管
        if (!needsReparkWrite) return;

        if (now - winStart > 500) {
          winStart = now;
          writeCount = 1;
        } else if (++writeCount > 12) {
          try { obs.disconnect(); } catch (_) {}
          elementStyleObservers.delete(el);
          const errSig = sig || el.id || el.tagName;
          recordDiagError(
            'ERR_STYLE_OBSERVER_LOOP',
            'watchDockedElementStyle',
            `检测到「${errSig}」高频强改根样式（500ms 内互搏 >12 次），已短暂冷却并将在 1.8s 后自动恢复停泊守护`,
            null,
            { sig: errSig, tag: el.tagName, id: el.id || '' }
          );
          setManagedTimeout(() => {
            if (runtime.isCleanedUp || !el.isConnected) return;
            const latestItem = sig ? dockedItems.get(sig) : null;
            if (latestItem && latestItem.el === el && latestItem.dockMode === 'mirror' && !latestItem.expandedOpen) {
              parkEl(el);
            }
          }, 1800);
          return;
        }

        el.removeAttribute('data-st-dock-open');
        el.classList.add('st-dock-parked');
        el.setAttribute('data-st-dock-parked', '1');
        applyParkedInteractivityLock(el);
        try {
          el.style.setProperty('clip-path', 'inset(100%)', 'important');
          el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
        } catch (_) {}
        try { obs.takeRecords(); } catch (_) {}
      });
    });
    obs.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'data-st-dock-parked', 'inert', 'aria-hidden'] });
    elementStyleObservers.set(el, obs);
  } catch (_) {}
}

export function watchDockedContainer(el) {
  watchDockedElementStyle(el);
  const parent = el?.parentNode;
  if (!parent || parent === doc.body || parent === doc.documentElement) return;
  if (containerObservers.has(parent)) return;
  try {
    const hostId = parent.host ? parent.host.id || '' : '';
    let winStart = 0;
    let hitCount = 0;
    const obs = new MutationObserver((mutations) => {
      if (runtime.isCleanedUp || runtime.isInternalReparenting) return;
      const now = Date.now();
      if (now - winStart > 500) {
        winStart = now;
        hitCount = 1;
      } else if (++hitCount > 12) {
        try { obs.disconnect(); } catch (_) {}
        containerObservers.delete(parent);
        return;
      }
      for (const m of mutations) {
        if (!m.addedNodes || m.addedNodes.length === 0) continue;
        for (const added of m.addedNodes) {
          if (!added || added.nodeType !== 1) continue;
          const sig = getElementSignature(added, hostId);
          if (sig && dockedItems.has(sig)) {
            dockElement(added, false, { hostId });
          }
        }
      }
    });
    obs.observe(parent, { childList: true, subtree: false });
    containerObservers.set(parent, obs);
  } catch (_) {}
}

const savedInlineClipMap = new WeakMap();

function applyParkedInteractivityLock(el) {
  if (!el || el.nodeType !== 1) return;
  try {
    // inert 可在浏览器引擎层彻底封死整个子树（含内联 pointer-events:auto !important 的音乐播放子按钮）的幽灵触控穿透
    el.inert = true;
    el.setAttribute('inert', '');
    el.setAttribute('data-st-dock-inert', '1');
    // aria-hidden="true" 同步标记已隐藏状态，并让伴侣收纳仓等第三方收纳器自动跳过已被本盒接管的节点
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('data-st-dock-aria-hidden', '1');
  } catch (_) {}
}

function clearOwnStmClickingFlag(el) {
  if (!el || el.nodeType !== 1) return;
  try {
    if (el.getAttribute('data-st-dock-stm-click') === '1') {
      el.removeAttribute('data-st-dock-stm-click');
      if (el.dataset && el.dataset.stmClicking === '1') {
        delete el.dataset.stmClicking;
      } else {
        el.removeAttribute('data-stm-clicking');
      }
    }
  } catch (_) {}
}

function restoreParkedInteractivityLock(el, prev = null) {
  if (!el || el.nodeType !== 1) return;
  try {
    el.removeAttribute('data-st-dock-inert');
    if (prev && prev.hadInert) {
      el.inert = true;
      el.setAttribute('inert', '');
    } else {
      el.inert = false;
      el.removeAttribute('inert');
    }
    el.removeAttribute('data-st-dock-aria-hidden');
    if (prev && typeof prev.ariaHidden === 'string') {
      el.setAttribute('aria-hidden', prev.ariaHidden);
    } else {
      el.removeAttribute('aria-hidden');
    }
  } catch (_) {}
}

export function parkEl(el) {
  if (!el || el.nodeType !== 1) return;
  ensureParkedStyleInRoot(el);
  watchDockedContainer(el);
  observeExpandedState(el);
  if (!savedInlineClipMap.has(el)) {
    const rawClip = el.style?.getPropertyValue?.('clip-path') || '';
    const rawWkClip = el.style?.getPropertyValue?.('-webkit-clip-path') || '';
    const rawPe = el.style?.getPropertyValue?.('pointer-events') || '';
    const rawPePrio = el.style?.getPropertyPriority?.('pointer-events') || '';
    const rawOp = el.style?.getPropertyValue?.('opacity') || '';
    const rawOpPrio = el.style?.getPropertyPriority?.('opacity') || '';
    // 防止第三方脚本通过 cloneNode / outerHTML 重建已停泊节点时，把收纳盒自身写入的停泊内联样式误存为插件原始样式
    const isSelfParkedResidue =
      el.hasAttribute?.('data-st-dock-parked') ||
      el.classList?.contains?.('st-dock-parked') ||
      rawClip.trim() === 'inset(100%)' ||
      rawWkClip.trim() === 'inset(100%)';
    const isSelfDispatchOpacity = rawOp.trim() === '0' && rawOpPrio === 'important';
    const isSelfInert = el.hasAttribute?.('data-st-dock-inert');
    const isSelfAriaHidden = el.hasAttribute?.('data-st-dock-aria-hidden');
    savedInlineClipMap.set(el, {
      clip: isSelfParkedResidue && rawClip.trim() === 'inset(100%)' ? '' : rawClip,
      clipPrio: isSelfParkedResidue && rawClip.trim() === 'inset(100%)' ? '' : (el.style?.getPropertyPriority?.('clip-path') || ''),
      wkClip: isSelfParkedResidue && rawWkClip.trim() === 'inset(100%)' ? '' : rawWkClip,
      wkClipPrio: isSelfParkedResidue && rawWkClip.trim() === 'inset(100%)' ? '' : (el.style?.getPropertyPriority?.('-webkit-clip-path') || ''),
      pe: isSelfParkedResidue && rawPe.trim() === 'none' && rawPePrio === 'important' ? '' : rawPe,
      pePrio: isSelfParkedResidue && rawPe.trim() === 'none' && rawPePrio === 'important' ? '' : rawPePrio,
      op: isSelfDispatchOpacity ? '' : rawOp,
      opPrio: isSelfDispatchOpacity ? '' : rawOpPrio,
      hadInert: isSelfInert ? false : Boolean(el.inert || el.hasAttribute?.('inert')),
      ariaHidden: isSelfAriaHidden ? null : (el.hasAttribute?.('aria-hidden') ? el.getAttribute('aria-hidden') : null),
    });
  }
  el.removeAttribute('data-st-dock-open');
  el.classList.add('st-dock-parked');
  el.setAttribute('data-st-dock-parked', '1');
  applyParkedInteractivityLock(el);
  try {
    // 内联 !important 优先级高于一切样式表规则（含 all: initial !important），配合 inert 彻底杜绝原位幽灵触控穿透
    el.style.setProperty('clip-path', 'inset(100%)', 'important');
    el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  } catch (_) {}
  try { elementStyleObservers.get(el)?.takeRecords?.(); } catch (_) {}
}

export function unparkEl(el) {
  if (!el || el.nodeType !== 1) return;
  el.classList.remove('st-dock-parked');
  el.removeAttribute('data-st-dock-parked');
  el.setAttribute('data-st-dock-open', '1');
  try {
    const prev = savedInlineClipMap.get(el);
    savedInlineClipMap.delete(el);
    restoreParkedInteractivityLock(el, prev);
    if (prev && prev.clip) {
      el.style.setProperty('clip-path', prev.clip, prev.clipPrio);
    } else {
      el.style.removeProperty('clip-path');
    }
    if (prev && prev.wkClip) {
      el.style.setProperty('-webkit-clip-path', prev.wkClip, prev.wkClipPrio);
    } else {
      el.style.removeProperty('-webkit-clip-path');
    }
    if (prev && prev.pe) {
      el.style.setProperty('pointer-events', prev.pe, prev.pePrio);
    } else {
      el.style.removeProperty('pointer-events');
    }
    if (prev && prev.op) {
      el.style.setProperty('opacity', prev.op, prev.opPrio);
    } else {
      el.style.removeProperty('opacity');
    }
  } catch (_) {}
  try { elementStyleObservers.get(el)?.takeRecords?.(); } catch (_) {}
}

function restoreSavedInlineOpacity(el) {
  if (!el || el.nodeType !== 1) return;
  try {
    const prev = savedInlineClipMap.get(el);
    if (prev && prev.op) {
      el.style.setProperty('opacity', prev.op, prev.opPrio);
    } else {
      el.style.removeProperty('opacity');
    }
  } catch (_) {}
}




export function pruneContainerObservers() {
  for (const [parent, obs] of Array.from(containerObservers.entries())) {
    if (!parent || !parent.isConnected) {
      try { obs.disconnect(); } catch (_) {}
      containerObservers.delete(parent);
      continue;
    }
    let stillReferenced = false;
    for (const item of dockedItems.values()) {
      if (item.el?.parentNode === parent || item.reparentRecord?.originalParent === parent) {
        stillReferenced = true;
        break;
      }
    }
    if (!stillReferenced) {
      try { obs.disconnect(); } catch (_) {}
      containerObservers.delete(parent);
    }
  }
}


export function isElementReparented(el) {
  return Boolean(el && el.nodeType === 1 && el.getAttribute('data-st-dock-reparented') === '1');
}


export function ensureParkedStyleInRoot(el) {
  const root = el.getRootNode?.();
  if (!root || root === doc) return;
  if (root.querySelector && root.querySelector(`style[${SHADOW_STYLE_ATTR}]`)) return;
  try {
    const st = doc.createElement('style');
    st.setAttribute(SHADOW_STYLE_ATTR, 'true');
    st.textContent = `.st-dock-parked, [data-st-dock-parked="1"] { clip-path: inset(100%) !important; -webkit-clip-path: inset(100%) !important; pointer-events: none !important; } .st-dock-parked *, [data-st-dock-parked="1"] * { pointer-events: none !important; }`;
    root.appendChild(st);
    injectedShadowRoots.add(root);
  } catch (_) {}
}


// ==================== v2.0 双模智能适配引擎（原生直移 + 样式代理锁 + 拖拽免疫） ====================

const dragNeutralizerMap = new WeakMap();
const nativeReparentMetaMap = new WeakMap();

export function installDragNeutralizer(el) {
  if (!el || dragNeutralizerMap.has(el)) return false;
  let hadDraggable = false;
  try {
    const jq = hostWin.$ || window.$;
    if (typeof jq === 'function') {
      const $el = jq(el);
      if ($el && typeof $el.data === 'function' && $el.data('ui-draggable') && typeof $el.draggable === 'function') {
        $el.draggable('disable');
        hadDraggable = true;
      }
    }
  } catch (_) {}

  let pointerActive = false;
  let downX = 0;
  let downY = 0;
  const getPt = (e) => {
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
    return { x: Number(t?.clientX) || 0, y: Number(t?.clientY) || 0 };
  };
  const onDown = (e) => {
    pointerActive = true;
    const pt = getPt(e);
    downX = pt.x;
    downY = pt.y;
  };
  const onUp = () => { pointerActive = false; };
  const onBlockDrag = (e) => {
    if (e.type === 'dragstart') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      return;
    }
    if (pointerActive) {
      const pt = getPt(e);
      if (Math.hypot(pt.x - downX, pt.y - downY) > 4) {
        e.stopPropagation();
        e.stopImmediatePropagation?.();
      }
    }
  };

  el.addEventListener('pointerdown', onDown, true);
  el.addEventListener('mousedown', onDown, true);
  el.addEventListener('touchstart', onDown, { capture: true, passive: true });
  hostWin.addEventListener('pointerup', onUp, true);
  hostWin.addEventListener('pointercancel', onUp, true);
  hostWin.addEventListener('mouseup', onUp, true);
  hostWin.addEventListener('touchend', onUp, true);
  hostWin.addEventListener('touchcancel', onUp, true);
  hostWin.addEventListener('blur', onUp, false);
  el.addEventListener('dragstart', onBlockDrag, true);
  hostWin.addEventListener('mousemove', onBlockDrag, true);
  hostWin.addEventListener('touchmove', onBlockDrag, { capture: true, passive: true });
  hostWin.addEventListener('pointermove', onBlockDrag, true);

  dragNeutralizerMap.set(el, {
    hadDraggable,
    cleanup() {
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('mousedown', onDown, true);
      el.removeEventListener('touchstart', onDown, true);
      hostWin.removeEventListener('pointerup', onUp, true);
      hostWin.removeEventListener('pointercancel', onUp, true);
      hostWin.removeEventListener('mouseup', onUp, true);
      hostWin.removeEventListener('touchend', onUp, true);
      hostWin.removeEventListener('touchcancel', onUp, true);
      hostWin.removeEventListener('blur', onUp, false);
      el.removeEventListener('dragstart', onBlockDrag, true);
      hostWin.removeEventListener('mousemove', onBlockDrag, true);
      hostWin.removeEventListener('touchmove', onBlockDrag, true);
      hostWin.removeEventListener('pointermove', onBlockDrag, true);
      if (hadDraggable) {
        try {
          const jq = hostWin.$ || window.$;
          if (typeof jq === 'function') {
            const $el = jq(el);
            if ($el && typeof $el.draggable === 'function') $el.draggable('enable');
          }
        } catch (_) {}
      }
    },
  });
  return hadDraggable;
}

export function removeDragNeutralizer(el) {
  const rec = dragNeutralizerMap.get(el);
  if (rec) {
    rec.cleanup();
    dragNeutralizerMap.delete(el);
  }
}

export function hasFrameworkVdomMarker(el) {
  if (!el || el.nodeType !== 1) return false;
  const checkNode = (n) => {
    if (!n) return false;
    if (n.tagName && n.tagName.includes('-')) return true;
    if (n.hasAttribute && (n.hasAttribute('data-v-app') || n.hasAttribute('data-reactroot') || n.hasAttribute('x-data'))) return true;
    try {
      for (const k of Object.keys(n)) {
        if (/^(__reactFiber|__reactProps|__reactContainer|__vueParentComponent|__vue__|__vnode|_vtc|__svelte|__ngContext__|_x_dataStack|_\$litPart\$|\$\$click|__k$)/.test(k)) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  };
  if (checkNode(el)) return true;
  // 向上检查最多 5 层祖先，防止嵌套在多层包装器内的 React/Vue/Svelte 节点被误直移导致框架 removeChild 崩溃
  let cur = el.parentElement;
  for (let depth = 0; depth < 5 && cur && cur !== doc.body && cur !== doc.documentElement; depth++) {
    if (cur.id === 'app' || cur.id === 'root' || checkNode(cur)) return true;
    cur = cur.parentElement;
  }
  return false;
}


const REPARENT_BREAKER_WINDOW_MS = 1000;
const REPARENT_BREAKER_MAX_OPS = 6;
export const reparentFreqMap = new Map();
export const reparentTrippedSigs = new Set();

export function drainReparentObserverRecords() {
  try { runtime.bodyObserver?.takeRecords?.(); } catch (_) {}
  try { runtime.htmlObserver?.takeRecords?.(); } catch (_) {}
  for (const obs of containerObservers.values()) {
    try { obs?.takeRecords?.(); } catch (_) {}
  }
  for (const obs of extraObservers) {
    try { obs?.takeRecords?.(); } catch (_) {}
  }
}

export function checkReparentCircuitBreaker(sig, scope, el) {
  if (!sig || runtime.isCleanedUp) return false;
  if (reparentTrippedSigs.has(sig)) return true;
  const now = Date.now();
  let rec = reparentFreqMap.get(sig);
  if (!rec || now - rec.winStart > REPARENT_BREAKER_WINDOW_MS) {
    rec = { winStart: now, count: 1 };
    reparentFreqMap.set(sig, rec);
    return false;
  }
  rec.count += 1;
  if (rec.count > REPARENT_BREAKER_MAX_OPS) {
    reparentTrippedSigs.add(sig);
    state.itemModes[sig] = 'mirror';
    saveState();
    recordDiagError(
      'ERR_REPARENT_LOOP',
      scope,
      `检测到「${sig}」节点搬移频率过高（${REPARENT_BREAKER_WINDOW_MS}ms 内 >${REPARENT_BREAKER_MAX_OPS} 次），已触发熔断并自动降级为镜像代理模式`,
      null,
      { sig, tag: el?.tagName || '', id: el?.id || '' }
    );
    return true;
  }
  return false;
}

export function getNativeReparentBlockReason(el, sig, hostId = '', isIsland = false, autoPreset = null, requestedMode = null) {
  if (!el || !el.isConnected) return '原始节点已不存在';
  const userMode = requestedMode || (state.itemModes && state.itemModes[sig]) || 'auto';
  if (reparentTrippedSigs.has(sig) && userMode !== 'reparent') return '该节点曾触发搬移熔断，已被安全保护';
  if (userMode === 'mirror') return '当前已明确设置为镜像代理';

  // Audio / 音乐悬浮挂件硬护栏（不可被旧配置或原生图标覆盖绕过，兼容暂停态 48x48 圆球与展开态歌词胶囊）：防止 DOM 搬移触发 <audio> 重载自播、歌词胶囊裁切及后台误触放歌
  const idClsRaw = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
  const detectedPreset = autoPreset || detectFunctionalPreset(el, hostId);
  if (
    detectedPreset === 'music' ||
    el.tagName === 'AUDIO' ||
    (el.querySelector && el.querySelector('audio')) ||
    /(?:^|[\s_-])(rd-island\d*|rainday|music[-_]?player|audio[-_]?player|bgm[-_]?player)(?:$|[\s_-])/i.test(idClsRaw)
  ) {
    return '这是音乐/音频悬浮挂件，固定使用镜像代理以防止自动放歌与歌词裁切';
  }

  const custom = state.customIcons && state.customIcons[sig];
  const hasCustomOverlayIcon =
    (custom && (custom.type === 'image' || custom.type === 'preset')) ||
    (isIsland && autoPreset && PRESET_ICONS[autoPreset] && (!custom || custom.type !== 'native'));
  if (hasCustomOverlayIcon) return '当前使用自定义/预设图标，不能同时显示原始节点';

  // Shadow DOM 节点不可跨根直移（会丢失 Shadow 内部样式表）
  if (hostId || (el.getRootNode && el.getRootNode() !== doc)) return '节点位于 Shadow DOM 中，跨根搬移会丢失原样式';
  // Canvas / Video / Iframe 像素级桌宠或嵌入式窗口必须保持镜像代理（直移进图标槽可能裁切画面或重载嵌入内容）
  if (el.id === 'st-chatu8-fab' || el.tagName === 'CANVAS' || el.tagName === 'VIDEO' || el.tagName === 'IFRAME') return '这是 Canvas/Video/Iframe 特殊悬浮窗，原生直移可能裁切画面或重载内容';
  if (el.querySelector && el.querySelector('video, canvas, iframe')) return '节点内部含 Canvas/Video/Iframe，当前版本保留镜像模式以避免画面异常';

  // 球与面板合一的复合容器不可直移，防止弹出面板被 46px 图标格裁切（优先于旧配置）
  if (hasEmbeddedPopupOrPanel(el)) return '悬浮球与展开面板位于同一容器，直移会裁切面板';
  // 若节点内部藏有当前不可见的子菜单/容器（常见点击后原地展开），保守使用镜像模式防止被槽位 overflow:hidden 与 transform 裁切
  try {
    const hiddenSub = el.querySelector?.('div, section, ul, nav, aside');
    if (hiddenSub) {
      const hcs = hostWin.getComputedStyle(hiddenSub);
      if (hcs && (hcs.display === 'none' || hcs.visibility === 'hidden')) return '节点内部含隐藏子菜单/面板，直移后可能被图标槽裁切';
    }
  } catch (_) {}

  // 硬护栏（不可被用户模式绕过）：React / Vue / Svelte / Angular 等 VDOM 托管节点严禁直移，防止框架 removeChild 崩溃
  if (hasFrameworkVdomMarker(el)) return '节点由 React/Vue/Svelte 等前端框架管理，禁止原生直移';

  // 自动模式下统一默认采用零位移镜像代理，防止第三方可拖拽悬浮球在 resize/触控时将网格坐标写入 localStorage 导致悬浮球乱飞；
  // 仅当用户在单项编辑中显式指定「原生直移 (reparent)」时才执行 DOM 搬移。
  if (userMode !== 'reparent') {
    return '自动模式下默认采用零位移镜像代理，保护原悬浮球边缘坐标不漂移';
  }
  return '';
}

export function shouldUseNativeReparent(el, sig, hostId = '', isIsland = false, autoPreset = null) {
  const userMode = (state.itemModes && state.itemModes[sig]) || 'auto';
  if (userMode !== 'reparent') return false;
  if (getNativeReparentBlockReason(el, sig, hostId, isIsland, autoPreset, 'reparent')) return false;
  return true;
}

export function mountNativeReparent(item) {
  const { el, stageEl, sig } = item;
  if (!el || !stageEl || !el.isConnected) return false;
  if (checkReparentCircuitBreaker(sig, 'mountNativeReparent', el)) {
    item.dockMode = 'mirror';
    parkEl(el);
    if (runtime.isOpen) renderItemIcon(item);
    else item.iconDirty = true;
    return false;
  }

  // 无论之前是否带停泊标记，直移前一律彻底清除停泊类/属性与内联 clip-path/pointer-events，防止盒内隐身或无法点击
  if (isElParked(el) || el.hasAttribute('data-st-dock-parked') || el.classList.contains('st-dock-parked')) {
    unparkEl(el);
  }
  el.removeAttribute('data-st-dock-parked');
  el.classList.remove('st-dock-parked');
  try {
    if (el.style.getPropertyValue('clip-path') === 'inset(100%)') el.style.removeProperty('clip-path');
    if (el.style.getPropertyValue('-webkit-clip-path') === 'inset(100%)') el.style.removeProperty('-webkit-clip-path');
    if (el.style.getPropertyValue('pointer-events') === 'none') el.style.removeProperty('pointer-events');
  } catch (_) {}
  const sObs = elementStyleObservers.get(el);
  if (sObs) {
    try { sObs.disconnect(); } catch (_) {}
    elementStyleObservers.delete(el);
  }

  let origW = 44;
  let origH = 44;
  try {
    const rect = el.getBoundingClientRect();
    origW = Math.max(20, Math.min(160, rect.width || 44));
    origH = Math.max(20, Math.min(160, rect.height || 44));
  } catch (_) {}

  const REPARENT_PROPS = ['position', 'top', 'left', 'right', 'bottom', 'margin', 'z-index', 'transform'];
  const savedProps = {};
  for (const prop of REPARENT_PROPS) {
    savedProps[prop] = {
      val: el.style?.getPropertyValue?.(prop) || '',
      prio: el.style?.getPropertyPriority?.(prop) || '',
    };
  }
  const record = {
    originalParent: el.parentNode,
    originalNextSibling: el.nextSibling,
    savedProps,
    origW,
    origH,
  };
  item.reparentRecord = record;
  nativeReparentMetaMap.set(el, record);

  const maxBox = 44;
  const scale = Math.min(maxBox / origW, maxBox / origH, 1);

  const custom = state.customIcons[sig];
  stageEl.dataset.shape = resolveEffectiveIconShape(custom);
  stageEl.classList.add('is-native-reparent');
  stageEl.innerHTML = '';

  const wrap = doc.createElement('div');
  wrap.className = 'st-dock-native-wrap';
  wrap.style.width = `${origW}px`;
  wrap.style.height = `${origH}px`;
  wrap.style.setProperty('--native-base-scale', scale.toFixed(3));

  runtime.isInternalReparenting = true;
  try {
    wrap.appendChild(el);
    stageEl.appendChild(wrap);
  } finally {
    drainReparentObserverRecords();
    runtime.isInternalReparenting = false;
  }

  el.setAttribute('data-st-dock-reparented', '1');
  // 通过高优先级 CSS 规则 (#st-glass-dock-root .st-dock-native-wrap > [data-st-dock-reparented="1"]) 锁定布局，不再劫持 el.style
  try {
    el.style.setProperty('position', 'relative', 'important');
    el.style.setProperty('top', 'auto', 'important');
    el.style.setProperty('left', 'auto', 'important');
    el.style.setProperty('right', 'auto', 'important');
    el.style.setProperty('bottom', 'auto', 'important');
    el.style.setProperty('margin', '0', 'important');
    el.style.setProperty('z-index', 'auto', 'important');
    el.style.setProperty('transform', 'none', 'important');
  } catch (_) {}
  installDragNeutralizer(el);
  unobserveExpandedState(el);
  item.dockMode = 'reparent';
  item.iconDirty = false;
  return true;
}

export function unmountNativeReparent(item) {
  const { el, stageEl, reparentRecord } = item;
  if (!el || !reparentRecord) return;
  if (!runtime.isCleanedUp && checkReparentCircuitBreaker(item.sig, 'unmountNativeReparent', el)) {
    // 熔断触发后记录并阻止后续反复直移；若当前节点仍在槽位内则完成本次安全归位
    if (!stageEl || !stageEl.contains(el)) return;
  }

  removeDragNeutralizer(el);
  el.removeAttribute('data-st-dock-reparented');

  try {
    // 仅还原收纳盒改写过的 8 个定位样式属性，不整段覆盖 cssText，避免抹掉原插件期间更新的状态样式
    if (el.style && reparentRecord.savedProps) {
      for (const [prop, info] of Object.entries(reparentRecord.savedProps)) {
        if (info.val) el.style.setProperty(prop, info.val, info.prio);
        else el.style.removeProperty(prop);
      }
    }
  } catch (_) {}

  runtime.isInternalReparenting = true;
  try {
    const { originalParent, originalNextSibling } = reparentRecord;
    if (originalParent && originalParent.isConnected) {
      if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
        originalParent.insertBefore(el, originalNextSibling);
      } else {
        originalParent.appendChild(el);
      }
    } else if (doc.body) {
      doc.body.appendChild(el);
    }
  } catch (_) {
    try { doc.body.appendChild(el); } catch (__) {}
  } finally {
    drainReparentObserverRecords();
    runtime.isInternalReparenting = false;
  }

  clampFloatingElementIntoViewport(el);
  if (stageEl) {
    stageEl.classList.remove('is-native-reparent');
  }
  nativeReparentMetaMap.delete(el);
  item.reparentRecord = null;
}

export function clampFloatingElementIntoViewport(el) {
  if (!el || el.nodeType !== 1 || !el.isConnected) return;
  try {
    const cs = hostWin.getComputedStyle(el);
    if (!cs || cs.position !== 'fixed') return;
    const r = el.getBoundingClientRect();
    if (!r || r.width < 8 || r.height < 8) return;
    const vw = hostWin.innerWidth || 390;
    const vh = hostWin.innerHeight || 844;
    if (r.right < 8 || r.left > vw - 8 || r.bottom < 8 || r.top > vh - 8) {
      const clampedLeft = Math.max(8, Math.min(vw - Math.round(r.width) - 8, Math.round(r.left)));
      const clampedTop = Math.max(54, Math.min(vh - Math.round(r.height) - 12, Math.round(r.top)));
      el.style.left = `${clampedLeft}px`;
      el.style.top = `${clampedTop}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }
  } catch (_) {}
}

export function switchItemDockMode(item, targetMode) {
  if (!item || !item.el || !item.el.isConnected) return false;
  const requested = ['auto', 'reparent', 'mirror'].includes(targetMode) ? targetMode : 'mirror';
  if (requested === 'reparent') {
    // 用户主动重试时允许清除旧熔断计数；结构性硬护栏仍然不可绕过。
    reparentTrippedSigs.delete(item.sig);
    reparentFreqMap.delete(item.sig);
    const blockReason = getNativeReparentBlockReason(item.el, item.sig, item.hostId, item.isIsland, item.autoPreset, 'reparent');
    if (blockReason) {
      item.modeBlockReason = blockReason;
      return false;
    }
  }
  state.itemModes[item.sig] = requested;
  saveState();
  item.modeBlockReason = '';

  const wantReparent = shouldUseNativeReparent(item.el, item.sig, item.hostId, item.isIsland, item.autoPreset);
  if (wantReparent && item.dockMode !== 'reparent') {
    mountNativeReparent(item);
  } else if (!wantReparent && item.dockMode === 'reparent') {
    unmountNativeReparent(item);
    item.dockMode = 'mirror';
    parkEl(item.el);
    renderItemIcon(item);
  }
  return requested === 'auto'
    ? item.dockMode === (wantReparent ? 'reparent' : 'mirror')
    : item.dockMode === requested;
}



// ==================== ResizeObserver 驱动的展开状态同步（替代高频心跳回流） ====================

const expandedResizePending = new Set();
let expandedResizeRaf = false;

export function ensureExpandedResizeObserver() {
  if (runtime.expandedResizeObserver || typeof hostWin.ResizeObserver !== 'function') {
    return runtime.expandedResizeObserver;
  }
  try {
    runtime.expandedResizeObserver = new hostWin.ResizeObserver((entries) => {
      if (runtime.isCleanedUp || runtime.isDiagOpen) return;
      for (const entry of entries) {
        if (entry?.target) expandedResizePending.add(entry.target);
      }
      if (!expandedResizeRaf && expandedResizePending.size > 0) {
        expandedResizeRaf = true;
        hostWin.requestAnimationFrame(() => {
          expandedResizeRaf = false;
          if (runtime.isCleanedUp || runtime.isDiagOpen) {
            expandedResizePending.clear();
            return;
          }
          const batch = Array.from(expandedResizePending);
          expandedResizePending.clear();
          const now = Date.now();
          for (const el of batch) {
            if (!el || !el.isConnected) continue;
            const sig = el.dataset?.stDockSig;
            const item = sig ? dockedItems.get(sig) : null;
            if (item && item.el === el) {
              syncExpandedStateForItem(item, now);
            }
          }
        });
      }
    });
  } catch (_) {
    runtime.expandedResizeObserver = null;
  }
  return runtime.expandedResizeObserver;
}

export function observeExpandedState(el) {
  if (!el || el.nodeType !== 1) return;
  const ro = ensureExpandedResizeObserver();
  if (ro) {
    try { ro.observe(el); } catch (_) {}
  }
}

export function unobserveExpandedState(el) {
  if (!el || !runtime.expandedResizeObserver) return;
  try { runtime.expandedResizeObserver.unobserve(el); } catch (_) {}
  expandedResizePending.delete(el);
}

export function syncExpandedStateForItem(item, now = Date.now()) {
  if (!item || item.dockMode === 'reparent') return;
  const { el } = item;
  if (!el || !el.isConnected || item.isDispatchingClick) return;
  const expanded = item.expandedOpen
    ? isElementExpandedPanel(el)
    : shouldAutoUnparkExpandedItem(item, el, now);
  if (expanded) {
    item.collapseMissCount = 0;
    if (!item.expandedOpen) {
      item.expandedOpen = true;
      item.expandGraceUntil = now + 900;
      unparkEl(el);
    }
  } else if (item.expandedOpen) {
    // 保护期内不提前收起，且需连续 2 轮确认才重新停泊，防止插件切换标签/动画瞬间闪烁
    if (item.expandGraceUntil && now < item.expandGraceUntil) return;
    item.collapseMissCount = (item.collapseMissCount || 0) + 1;
    if (item.collapseMissCount >= 2) {
      item.expandedOpen = false;
      item.collapseMissCount = 0;
      parkEl(el);
    }
  } else if (!isElParked(el)) {
    parkEl(el);
  }
}

export function syncExpandedStates({ onlyExpanded = false } = {}) {
  const now = Date.now();
  for (const item of dockedItems.values()) {
    if (item.dockMode === 'reparent') continue;
    if (onlyExpanded && !item.expandedOpen && isElParked(item.el)) continue;
    syncExpandedStateForItem(item, now);
  }
}


// ==================== 图标渲染引擎 ====================

export function parsePseudoContent(raw) {
  if (!raw || raw === 'none' || raw === 'normal' || raw === '""' || raw === "''") return '';
  return raw.replace(/^["']|["']$/g, '');
}

export function clonePseudoElement(srcEl, pseudoName) {
  try {
    const ps = hostWin.getComputedStyle(srcEl, pseudoName);
    const text = parsePseudoContent(ps.content);
    const hasBg = ps.backgroundImage && ps.backgroundImage !== 'none';
    if (!text && !hasBg) return null;

    const span = doc.createElement('span');
    if (text) span.textContent = text;
    span.style.fontFamily = ps.fontFamily;
    span.style.fontSize = ps.fontSize;
    span.style.fontWeight = ps.fontWeight;
    span.style.fontStyle = ps.fontStyle;
    span.style.color = ps.color;
    span.style.lineHeight = ps.lineHeight;
    span.style.visibility = 'visible';
    span.style.opacity = '1';
    const isSafeBgImage = (bgVal) => {
      if (!bgVal || bgVal === 'none') return false;
      const urls = [...String(bgVal).matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)];
      return urls.every((m) => isSafeImageUrl(m[1]));
    };
    if (hasBg && isSafeBgImage(ps.backgroundImage)) {
      span.style.display = 'inline-block';
      span.style.width = ps.width !== 'auto' ? ps.width : '100%';
      span.style.height = ps.height !== 'auto' ? ps.height : '100%';
      span.style.backgroundImage = ps.backgroundImage;
      span.style.backgroundSize = ps.backgroundSize;
      span.style.backgroundPosition = ps.backgroundPosition;
      span.style.backgroundRepeat = ps.backgroundRepeat;
    }
    return span;
  } catch (_) {
    return null;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ALLOWED_SVG_TAGS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
  'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'title', 'desc', 'symbol',
]);
const ALLOWED_SVG_ATTRS = new Set([
  'viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity',
  'opacity', 'transform', 'offset', 'stop-color', 'stop-opacity',
  'gradientunits', 'gradienttransform', 'spreadmethod',
  'clip-rule', 'clip-path', 'mask', 'id', 'class', 'xmlns', 'preserveaspectratio',
  'aria-hidden', 'role', 'focusable',
]);
const SVG_URL_ATTRS = new Set(['fill', 'stroke', 'clip-path', 'mask']);

function isSafeSvgAttrValue(attrLower, rawVal) {
  const val = String(rawVal ?? '').trim();
  if (!val) return true;
  if (/(?:javascript|vbscript|data)\s*:/i.test(val) || /expression\s*\(/i.test(val)) {
    return false;
  }
  if (SVG_URL_ATTRS.has(attrLower) && /url\s*\(/i.test(val)) {
    // 仅允许指向内部锚点的 url(#safe-id)，禁止外链或 data URI
    return /^url\(\s*['"]?#[A-Za-z0-9_.-]+['"]?\s*\)$/i.test(val);
  }
  return true;
}

export function sanitizeSvgNode(srcSvg, budget = { count: 0, max: CLONE_MAX_NODES }) {
  if (!srcSvg || srcSvg.nodeType !== 1) return null;
  let sourceRoot = srcSvg;

  // 1. 若宿主已加载 DOMPurify（如 SillyTavern 内置），先做一次严格 SVG 净化
  try {
    const dp = hostWin.DOMPurify || window.DOMPurify;
    if (dp && typeof dp.sanitize === 'function' && srcSvg.tagName?.toUpperCase() === 'SVG') {
      const purified = dp.sanitize(srcSvg.outerHTML, {
        USE_PROFILES: { svg: true, svgFilters: false },
        FORBID_TAGS: [
          'script', 'foreignObject', 'iframe', 'object', 'embed', 'style',
          'animate', 'set', 'animateTransform', 'animateMotion', 'handler', 'use', 'a', 'image', 'feImage',
        ],
        FORBID_ATTR: ['style', 'href', 'xlink:href'],
        RETURN_DOM: true,
      });
      if (purified && purified.nodeType === 1) {
        sourceRoot = purified.tagName?.toUpperCase() === 'SVG'
          ? purified
          : (purified.querySelector?.('svg') || sourceRoot);
      }
    }
  } catch (_) {}

  // 2. 始终执行严格白名单重建（纵深防御 + 无 DOMPurify 时的独立防线）
  const rebuild = (node, depth) => {
    if (!node || node.nodeType !== 1 || depth > 8 || budget.count >= budget.max) return null;
    const tagLower = String(node.tagName || '').toLowerCase();
    if (!ALLOWED_SVG_TAGS.has(tagLower)) return null;
    budget.count += 1;

    const cleanEl = doc.createElementNS(SVG_NS, tagLower);
    if (node.attributes) {
      for (const attr of Array.from(node.attributes)) {
        const attrLower = attr.name.toLowerCase();
        if (attrLower.startsWith('on') || !ALLOWED_SVG_ATTRS.has(attrLower)) continue;
        if (!isSafeSvgAttrValue(attrLower, attr.value)) continue;
        try {
          cleanEl.setAttribute(attr.name, attr.value);
        } catch (_) {}
      }
    }
    for (const child of Array.from(node.children || [])) {
      if (budget.count >= budget.max) break;
      const cleanChild = rebuild(child, depth + 1);
      if (cleanChild) cleanEl.appendChild(cleanChild);
    }
    return cleanEl;
  };

  return rebuild(sourceRoot, 0);
}

export function cloneNodeWithStyles(srcNode, depth = 0, budget = { count: 0, max: CLONE_MAX_NODES }) {
  if (depth > 5) return null;
  if (budget.count >= budget.max) return null;
  if (srcNode.nodeType === 3) {
    budget.count += 1;
    return doc.createTextNode(srcNode.textContent || '');
  }
  if (srcNode.nodeType !== 1) return null;

  const tag = srcNode.tagName.toUpperCase();
  if (['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE'].includes(tag)) return null;

  const cs = hostWin.getComputedStyle(srcNode);
  if (cs.display === 'none') return null;

  if (tag === 'VIDEO') {
    budget.count += 1;
    try {
      const poster = srcNode.getAttribute('poster');
      const img = doc.createElement('img');
      if (poster && isSafeImageUrl(poster)) {
        img.src = poster;
      } else if (srcNode.videoWidth > 0 && srcNode.videoHeight > 0) {
        const cv = doc.createElement('canvas');
        cv.width = Math.min(96, srcNode.videoWidth);
        cv.height = Math.min(96, srcNode.videoHeight);
        cv.getContext('2d').drawImage(srcNode, 0, 0, cv.width, cv.height);
        img.src = cv.toDataURL('image/png');
      } else {
        return null;
      }
      const r = srcNode.getBoundingClientRect();
      img.style.width = `${r.width || 44}px`;
      img.style.height = `${r.height || 44}px`;
      img.style.objectFit = 'cover';
      img.style.borderRadius = cs.borderRadius;
      img.style.display = 'block';
      return img;
    } catch (_) {
      return null;
    }
  }

  if (tag === 'CANVAS') {
    budget.count += 1;
    try {
      const img = doc.createElement('img');
      img.src = srcNode.toDataURL();
      const r = srcNode.getBoundingClientRect();
      img.style.width = `${r.width || 36}px`;
      img.style.height = `${r.height || 36}px`;
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      return img;
    } catch (_) {
      return null;
    }
  }

  if ((typeof hostWin.SVGElement === 'function' && srcNode instanceof hostWin.SVGElement) || tag === 'SVG') {
    const svgClone = sanitizeSvgNode(srcNode, budget);
    if (!svgClone) return null;
    const r = srcNode.getBoundingClientRect();
    if (tag === 'SVG') {
      svgClone.style.width = `${Math.max(14, r.width || 24)}px`;
      svgClone.style.height = `${Math.max(14, r.height || 24)}px`;
      svgClone.style.position = 'static';
      svgClone.style.left = 'auto';
      svgClone.style.right = 'auto';
      svgClone.style.top = 'auto';
      svgClone.style.bottom = 'auto';
      svgClone.style.color = cs.color;
      svgClone.style.fill = cs.fill;
      svgClone.style.stroke = cs.stroke;
      svgClone.style.display = 'block';
      svgClone.style.visibility = 'visible';
      svgClone.style.opacity = '1';
      svgClone.style.flexShrink = '0';
    }
    return svgClone;
  }

  if (tag === 'IMG') {
    budget.count += 1;
    const rawSrc = srcNode.currentSrc || srcNode.src || srcNode.getAttribute('src') || '';
    if (!rawSrc || !isSafeImageUrl(rawSrc)) return null;
    const imgClone = doc.createElement('img');
    imgClone.src = rawSrc;
    imgClone.alt = srcNode.alt || '';
    const r = srcNode.getBoundingClientRect();
    imgClone.style.width = r.width > 0 ? `${r.width}px` : (cs.width !== 'auto' ? cs.width : '100%');
    imgClone.style.height = r.height > 0 ? `${r.height}px` : (cs.height !== 'auto' ? cs.height : '100%');
    imgClone.style.objectFit = cs.objectFit || 'contain';
    imgClone.style.borderRadius = cs.borderRadius;
    imgClone.style.display = 'block';
    imgClone.style.visibility = 'visible';
    imgClone.style.opacity = '1';
    imgClone.draggable = false;
    return imgClone;
  }

  budget.count += 1;
  const clone = doc.createElement(tag === 'I' || tag === 'SPAN' ? tag.toLowerCase() : 'div');
  const r = srcNode.getBoundingClientRect();
  const styleProps = [
    'display', 'alignItems', 'justifyContent', 'flexDirection', 'gap',
    'backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat',
    'borderRadius', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
    'color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'textAlign',
    'padding', 'boxSizing', 'overflow', 'filter',
  ];
  for (const prop of styleProps) {
    try {
      const val = cs[prop];
      if (val && val !== 'none' && val !== 'normal' && val !== 'auto') {
        if (prop === 'backgroundImage') {
          const urls = [...String(val).matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)];
          if (urls.some((m) => !isSafeImageUrl(m[1]))) continue;
        }
        clone.style[prop] = val;
      }
    } catch (_) {}
  }
  clone.style.visibility = 'visible';
  clone.style.opacity = '1';

  if (depth === 0) {
    clone.style.position = 'relative';
    clone.style.width = `${Math.max(24, Math.round(r.width || 42))}px`;
    clone.style.height = `${Math.max(24, Math.round(r.height || 42))}px`;
    clone.style.margin = '0';
    clone.style.display = cs.display === 'inline' ? 'inline-flex' : (cs.display || 'flex');
    if (!cs.alignItems || cs.alignItems === 'normal') clone.style.alignItems = 'center';
    if (!cs.justifyContent || cs.justifyContent === 'normal') clone.style.justifyContent = 'center';
  } else {
    if (cs.position === 'absolute') {
      clone.style.position = 'absolute';
      clone.style.top = cs.top;
      clone.style.left = cs.left;
      clone.style.right = cs.right;
      clone.style.bottom = cs.bottom;
    }
    if (r.width > 0 && r.height > 0 && (cs.backgroundImage !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.position === 'absolute')) {
      clone.style.width = `${Math.round(r.width)}px`;
      clone.style.height = `${Math.round(r.height)}px`;
    }
  }

  if (budget.count < budget.max) {
    const beforeEl = clonePseudoElement(srcNode, '::before');
    if (beforeEl) {
      budget.count += 1;
      clone.appendChild(beforeEl);
    }
  }
  for (const child of srcNode.childNodes) {
    if (budget.count >= budget.max) break;
    const childClone = cloneNodeWithStyles(child, depth + 1, budget);
    if (childClone) clone.appendChild(childClone);
  }
  if (budget.count < budget.max) {
    const afterEl = clonePseudoElement(srcNode, '::after');
    if (afterEl) {
      budget.count += 1;
      clone.appendChild(afterEl);
    }
  }

  return clone;
}

export function extractAlbumCoverUrl(el) {
  try {
    const img = el.querySelector('img');
    const candidate = img && (img.currentSrc || img.src);
    if (candidate && isSafeImageUrl(candidate)) return candidate;
  } catch (_) {}
  return '';
}

export function renderItemIcon(item) {
  const { sig, el, stageEl, isIsland, autoPreset } = item;
  if (!stageEl) return;

  const custom = state.customIcons[sig];
  const shape = resolveEffectiveIconShape(custom);
  stageEl.dataset.shape = shape;

  // 若当前处于原生直移模式，且用户未设置自定义图片/预设覆盖，保留真节点不被 innerHTML 清空
  const wantsCustomOverlay =
    (custom && (custom.type === 'image' || custom.type === 'preset')) ||
    (isIsland && autoPreset && PRESET_ICONS[autoPreset] && (!custom || custom.type !== 'native'));
  if (item.dockMode === 'reparent') {
    if (wantsCustomOverlay) {
      unmountNativeReparent(item);
      item.dockMode = 'mirror';
      if (el && el.isConnected) parkEl(el);
    } else {
      if (el && el.isConnected && !stageEl.contains(el)) {
        mountNativeReparent(item);
      }
      return;
    }
  }

  const customImgUrl = resolveItemCustomIconUrl(sig, custom);
  if (custom && custom.type === 'image' && customImgUrl) {
    stageEl.innerHTML = '';
    const img = doc.createElement('img');
    img.className = 'st-dock-custom-img';
    img.src = customImgUrl;
    img.alt = '';
    img.draggable = false;
    stageEl.appendChild(img);
    return;
  }

  const presetKey =
    custom && custom.type === 'preset' && PRESET_ICONS[custom.preset]
      ? custom.preset
      : (isIsland && autoPreset && PRESET_ICONS[autoPreset] ? autoPreset : null);

  if (presetKey && (!custom || custom.type !== 'native')) {
    const coverUrl = presetKey === 'music' && el && el.isConnected ? extractAlbumCoverUrl(el) : '';
    stageEl.innerHTML = PRESET_ICONS[presetKey].render(coverUrl);
    return;
  }

  if (el && el.isConnected && isCandidateVisible(el)) {
    let mirror = null;
    let origW = 44;
    let origH = 44;
    try {
      const rect = el.getBoundingClientRect();
      origW = Math.max(20, rect.width || 44);
      origH = Math.max(20, rect.height || 44);
      // 兼容贴边半隐后按钮变窄但内部 SVG 仍为完整尺寸的情况（如 Living Japan）
      const innerSvg = el.querySelector?.('svg');
      if (innerSvg) {
        const sr = innerSvg.getBoundingClientRect();
        if (sr.width > origW && sr.width <= 120) origW = sr.width;
        if (sr.height > origH && sr.height <= 120) origH = sr.height;
      }
      mirror = cloneNodeWithStyles(el, 0);
    } catch (_) {
      mirror = null;
    }

    if (mirror) {
      stageEl.innerHTML = '';
      const maxBox = 44;
      const scale = Math.min(maxBox / origW, maxBox / origH, 1);
      const wrap = doc.createElement('div');
      wrap.className = 'st-dock-mirror-wrap';
      wrap.style.width = `${origW}px`;
      wrap.style.height = `${origH}px`;
      wrap.style.setProperty('--mirror-base-scale', scale.toFixed(3));
      wrap.appendChild(mirror);
      stageEl.appendChild(wrap);
      return;
    }
  }

  // 若元素当前临时隐藏（如面板正打开），保留已有渲染内容避免闪烁成单字
  if (stageEl.childNodes.length === 0) {
    const fallback = doc.createElement('div');
    fallback.className = 'st-dock-fallback-icon';
    fallback.textContent = (inferElementLabel(el, sig, autoPreset) || '浮').slice(0, 1);
    stageEl.appendChild(fallback);
  }
}

const MEDIA_OR_AUX_CONTROL_RE = /(close|dismiss|hide|mute|unmute|remove|del|play|pause|resume|stop|prev|next|skip|forward|rewind|lyric|lrc|loop|repeat|shuffle|volume|vol|播放|暂停|上一曲|下一曲|上一首|下一首|切歌|歌词|静音|关闭|隐藏|^词$|×|✕|✖|▶|►|❚❚|⏸|⏯|⏮|⏭|⏹)/i;
const EXPLICIT_OPEN_CONTROL_RE = /(?:^|[-_\s])(open|expand|fab|main|launcher|panel|menu|list|playlist|cover|disc|vinyl|打开|展开|面板|歌单|列表)(?:$|[-_\s])/i;

function getControlHintText(node) {
  if (!node || node.nodeType !== 1) return '';
  return [
    node.id || '',
    typeof node.className === 'string' ? node.className : '',
    node.getAttribute?.('aria-label') || '',
    node.getAttribute?.('title') || '',
    node.dataset?.action || '',
    (node.textContent || '').trim().slice(0, 24),
  ].join(' ');
}

export function resolveClickTarget(el) {
  if (!el) return el;
  let selfPointerNone = false;
  // 若元素处于收纳盒停泊态（由收纳盒施加的 pointer-events: none），绝不能因此错误跳转到父容器！
  if (!isElParked(el)) {
    try {
      const cs = hostWin.getComputedStyle(el);
      selfPointerNone = Boolean(cs && cs.pointerEvents === 'none');
    } catch (_) {}
  }
  if (!selfPointerNone && (el.tagName === 'BUTTON' || el.tagName === 'A')) return el;
  // 若容器自身可交互且已绑定显式点击回调或框架事件属性，直接触发容器本身，避免误点内部关闭/播放/切歌小按钮
  if (!selfPointerNone && (typeof el.onclick === 'function' || hasFrameworkClickProps(el))) return el;

  let elArea = 1;
  try {
    const er = el.getBoundingClientRect();
    elArea = Math.max(1, er.width * er.height);
  } catch (_) {}

  const allInnerBtns = el.querySelectorAll
    ? Array.from(el.querySelectorAll('button:not([disabled]), a[href], [role="button"]')).filter((b) => isCandidateVisible(b))
    : [];
  const isMusicWidget = detectFunctionalPreset(el) === 'music';
  const isMultiBtnCapsule = isMusicWidget || allInnerBtns.length >= 2;

  const isSecondaryBtn = (cand) => {
    try {
      const r = cand.getBoundingClientRect();
      const area = r.width * r.height;
      const ratio = elArea > 0 ? area / elArea : 1;
      const hint = getControlHintText(cand);
      if (ratio < 0.58 && MEDIA_OR_AUX_CONTROL_RE.test(hint)) return true;
      // 音乐灵动岛或多按钮胶囊（内含无文字 SVG 播放三角键、切歌键、「词」键）：禁止盲点未声明 open/expand 的局部小按钮
      if (isMultiBtnCapsule && !selfPointerNone && ratio < 0.52 && !EXPLICIT_OPEN_CONTROL_RE.test(hint)) {
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  };

  if (allInnerBtns.length > 0) {
    // 优先命中明确标识为打开/展开/主按钮的控件
    const explicitOpenBtn = allInnerBtns.find((b) => EXPLICIT_OPEN_CONTROL_RE.test(getControlHintText(b)) && !MEDIA_OR_AUX_CONTROL_RE.test(getControlHintText(b)));
    if (explicitOpenBtn) return explicitOpenBtn;

    const safePrimaryBtn = allInnerBtns.find((b) => !isSecondaryBtn(b));
    if (safePrimaryBtn) return safePrimaryBtn;
  }

  // 兼容 DIV/SPAN 外壳型悬浮球（如 div#om-fab-main 内嵌 div#om-fab-main-btn，或音乐胶囊封面/歌名展开区）
  try {
    let selfCursorPointer = false;
    if (!selfPointerNone) {
      try { selfCursorPointer = hostWin.getComputedStyle(el)?.cursor === 'pointer'; } catch (_) {}
    }
    const secondaryBtnSet = new Set(allInnerBtns.filter((b) => isSecondaryBtn(b)));
    const isInsideSecondary = (node) => {
      for (const sb of secondaryBtnSet) {
        if (sb === node || (sb.contains && sb.contains(node))) return true;
      }
      return false;
    };
    const descendants = el.querySelectorAll ? Array.from(el.querySelectorAll('*')).slice(0, 28) : [];
    let bestCand = null;
    let bestScore = -1;
    for (const child of descendants) {
      if (!child || child.nodeType !== 1 || !isCandidateVisible(child)) continue;
      if (isInsideSecondary(child) || isSecondaryBtn(child)) continue;
      const ccs = hostWin.getComputedStyle(child);
      if (!ccs || ccs.pointerEvents === 'none') continue;
      let score = 0;
      const hint = getControlHintText(child);
      if (EXPLICIT_OPEN_CONTROL_RE.test(hint)) score += 6;
      if (typeof child.onclick === 'function' || hasFrameworkClickProps(child)) score += 6;
      const idCls = `${child.id || ''} ${typeof child.className === 'string' ? child.className : ''}`;
      if (!isMultiBtnCapsule && /(?:^|[-_])(btn|button|fab|trigger|toggle|open|handle|orb)(?:$|[-_])/i.test(idCls)) score += 4;
      if (ccs.cursor === 'pointer' && (selfPointerNone || !selfCursorPointer)) score += 3;
      if (selfPointerNone) score += 2;
      if (score > bestScore && score >= 3) {
        bestScore = score;
        bestCand = child;
      }
    }
    if (bestCand) return bestCand;
  } catch (_) {}

  if (selfPointerNone && el.parentElement && el.parentElement !== doc.body) {
    try {
      const pcs = hostWin.getComputedStyle(el.parentElement);
      if (pcs && pcs.pointerEvents !== 'none') return el.parentElement;
    } catch (_) {}
  }
  return el;
}

export function pickSafeTriggerPoint(target, ownerEl = null) {
  const rect = target.getBoundingClientRect();
  const fallbackX = rect.left + rect.width / 2 || 20;
  const fallbackY = rect.top + rect.height * 0.55 || 20;
  if (!ownerEl || target !== ownerEl || !ownerEl.querySelectorAll || rect.width < 24 || rect.height < 16) {
    return { cx: fallbackX, cy: fallbackY };
  }
  try {
    const subBtns = Array.from(ownerEl.querySelectorAll('button, a[href], [role="button"]'))
      .filter((b) => b !== ownerEl && isCandidateVisible(b))
      .map((b) => b.getBoundingClientRect())
      .filter((br) => br.width > 0 && br.height > 0 && (br.width * br.height) < (rect.width * rect.height * 0.55));
    if (subBtns.length === 0) return { cx: fallbackX, cy: fallbackY };
    const samples = [
      [0.18, 0.5],
      [0.5, 0.55],
      [0.82, 0.5],
      [0.34, 0.5],
      [0.66, 0.5],
    ];
    for (const [rx, ry] of samples) {
      const px = rect.left + rect.width * rx;
      const py = rect.top + rect.height * ry;
      const hitsSubBtn = subBtns.some((br) => px >= br.left - 2 && px <= br.right + 2 && py >= br.top - 2 && py <= br.bottom + 2);
      if (!hitsSubBtn) return { cx: px, cy: py };
    }
  } catch (_) {}
  return { cx: fallbackX, cy: fallbackY };
}

export function createTouchObj(target, cx, cy) {
  try {
    if (typeof hostWin.Touch === 'function') {
      return new hostWin.Touch({
        identifier: Date.now() % 10000,
        target,
        clientX: cx,
        clientY: cy,
        screenX: cx,
        screenY: cy,
        pageX: cx + (hostWin.scrollX || 0),
        pageY: cy + (hostWin.scrollY || 0),
        radiusX: 4,
        radiusY: 4,
        force: 1,
      });
    }
  } catch (_) {}
  return null;
}

// 仅针对脚本管理器 / Avatar Studio 等带 tmDock 贴边唤醒机制的悬浮球，绝不误伤小手机脚本
export function snapshotEdgeSleepState(el) {
  const tmDock = el.dataset?.tmDock || '';
  return {
    isEdgeSleeping: Boolean(tmDock),
    sig: tmDock,
  };
}

export function hasFrameworkClickProps(node) {
  if (!node) return false;
  try {
    const keys = Object.keys(node);
    if (keys.some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$') || k.startsWith('__vue') || k === '_vei' || k.startsWith('__svelte'))) {
      return true;
    }
  } catch (_) {}
  return node.tagName === 'BUTTON' || node.tagName === 'A' || node.getAttribute?.('role') === 'button' || typeof node.onclick === 'function';
}

export function dispatchTapSequence(target, cx, cy, ownerEl = null, pointerType = '') {
  const resolvedType = pointerType || runtime.lastUserPointerType || (isPrimaryTouchDevice() ? 'touch' : 'mouse');
  const isTouchInput = resolvedType === 'touch';
  const pType = isTouchInput ? 'touch' : (resolvedType === 'pen' ? 'pen' : 'mouse');
  const baseOpts = { bubbles: true, cancelable: true, composed: true, view: hostWin, clientX: cx, clientY: cy, button: 0, detail: 1 };
  const dispatched = [];
  const checkEl = ownerEl || target;
  const beforeExpanded = checkEl ? isElementExpandedPanel(checkEl) : false;
  const beforeAriaExpanded = target?.getAttribute?.('aria-expanded') || checkEl?.getAttribute?.('aria-expanded') || '';
  const countVisibleDialogs = () => {
    try {
      let c = 0;
      for (const n of doc.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"], .modal, .drawer')) {
        if (n.id === 'st-glass-dock-root') continue;
        const cs = hostWin.getComputedStyle(n);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0) c++;
      }
      return c;
    } catch (_) {
      return 0;
    }
  };
  const beforeDialogs = isTouchInput ? countVisibleDialogs() : 0;

  const withSafeSyntheticPointerCapture = (fn) => {
    const proto = hostWin.Element?.prototype;
    if (!proto) return fn();
    const origSet = proto.setPointerCapture;
    const origRel = proto.releasePointerCapture;
    try {
      if (typeof origSet === 'function') {
        proto.setPointerCapture = function safeSetPointerCapture(pid) {
          try { return origSet.call(this, pid); } catch (err) {
            if (err?.name === 'NotFoundError' || err?.name === 'InvalidPointerId') return;
            throw err;
          }
        };
      }
      if (typeof origRel === 'function') {
        proto.releasePointerCapture = function safeReleasePointerCapture(pid) {
          try { return origRel.call(this, pid); } catch (err) {
            if (err?.name === 'NotFoundError' || err?.name === 'InvalidPointerId') return;
            throw err;
          }
        };
      }
      return fn();
    } finally {
      if (typeof origSet === 'function') proto.setPointerCapture = origSet;
      if (typeof origRel === 'function') proto.releasePointerCapture = origRel;
    }
  };
  let pointerHandled = false;
  if (typeof hostWin.PointerEvent === 'function') {
    try {
      const pd = new hostWin.PointerEvent('pointerdown', {
        ...baseOpts, pointerId: 1, pointerType: pType, isPrimary: true, buttons: 1,
      });
      withSafeSyntheticPointerCapture(() => target.dispatchEvent(pd));
      dispatched.push('pointerdown');
    } catch (_) {}
  }

  let touchHandled = false;
  let touchTriggeredChange = false;
  if (isTouchInput) {
    const touch = createTouchObj(target, cx, cy);
    if (touch && typeof hostWin.TouchEvent === 'function') {
      let touchMutObs = null;
      try {
        if (typeof hostWin.MutationObserver === 'function') {
          touchMutObs = new hostWin.MutationObserver(() => {});
          if (doc?.body) {
            touchMutObs.observe(doc.body, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['style', 'class', 'hidden', 'open', 'aria-expanded'],
            });
          }
          const targetRoot = checkEl?.getRootNode?.();
          if (targetRoot && targetRoot.host && targetRoot !== doc) {
            touchMutObs.observe(targetRoot, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['style', 'class', 'hidden', 'open', 'aria-expanded'],
            });
          }
        }
        target.dispatchEvent(new hostWin.TouchEvent('touchstart', {
          bubbles: true, cancelable: true, composed: true,
          touches: [touch], targetTouches: [touch], changedTouches: [touch],
        }));
        dispatched.push('touchstart');
        const endEv = new hostWin.TouchEvent('touchend', {
          bubbles: true, cancelable: true, composed: true,
          touches: [], targetTouches: [], changedTouches: [touch],
        });
        const notPrevented = target.dispatchEvent(endEv);
        dispatched.push('touchend');
        if (!notPrevented || endEv.defaultPrevented) {
          touchHandled = true;
        }
        let hadExternalTouchMutation = false;
        if (touchMutObs) {
          const recs = touchMutObs.takeRecords();
          hadExternalTouchMutation = recs.some((r) => {
            const mt = r?.target;
            if (!mt || mt.nodeType !== 1) return false;
            if (mt.id === 'st-glass-dock-root' || mt.closest?.('#st-glass-dock-root')) return false;
            if (mt === target || mt === checkEl || (checkEl?.contains && checkEl.contains(mt))) {
              return Boolean(r.addedNodes && r.addedNodes.length > 0);
            }
            return true;
          });
        }
        const afterExpanded = checkEl ? isElementExpandedPanel(checkEl) : false;
        const afterAriaExpanded = target?.getAttribute?.('aria-expanded') || checkEl?.getAttribute?.('aria-expanded') || '';
        const afterDialogs = countVisibleDialogs();
        if (
          hadExternalTouchMutation ||
          afterExpanded !== beforeExpanded ||
          afterAriaExpanded !== beforeAriaExpanded ||
          afterDialogs !== beforeDialogs
        ) {
          touchTriggeredChange = true;
        }
      } catch (_) {
      } finally {
        try { touchMutObs?.disconnect(); } catch (_) {}
      }
    }
  }

  if (typeof hostWin.PointerEvent === 'function') {
    try {
      const pu = new hostWin.PointerEvent('pointerup', {
        ...baseOpts, pointerId: 1, pointerType: pType, isPrimary: true, buttons: 0,
      });
      const notPrevented = withSafeSyntheticPointerCapture(() => target.dispatchEvent(pu));
      dispatched.push('pointerup');
      if (!notPrevented || pu.defaultPrevented) pointerHandled = true;
    } catch (_) {}
  }

  // 防止移动端 touchend 已触发展开/挂载弹窗后，紧接着派发 click 导致「打开瞬间又关闭」（双击反转）；
  // 若脚本仅在 touchend 中调用 preventDefault() 防拖拽穿透、并未实际展开任何面板，则必须继续派发 click。
  let clickPrevented = false;
  if (!touchTriggeredChange) {
    try { target.dispatchEvent(new hostWin.MouseEvent('mousedown', { ...baseOpts, buttons: 1 })); dispatched.push('mousedown'); } catch (_) {}
    try { target.dispatchEvent(new hostWin.MouseEvent('mouseup', { ...baseOpts, buttons: 0 })); dispatched.push('mouseup'); } catch (_) {}
    try {
      const clickEv = new hostWin.MouseEvent('click', baseOpts);
      const ok = target.dispatchEvent(clickEv);
      dispatched.push('click');
      if (!ok || clickEv.defaultPrevented) clickPrevented = true;
    } catch (_) {
      if (typeof target.click === 'function') {
        target.click();
        dispatched.push('el.click()');
      }
    }
  }
  return { clickPrevented, dispatched, touchHandled, touchTriggeredChange, pointerHandled };
}

export function unlockPointerForDispatch(el) {
  const prevPe = savedInlineClipMap.get(el);
  try {
    // 与 SillyTavern 伴侣 (st-mate) 协同：标记 data-stm-clicking="1" 豁免伴侣全局 pointerdown 拖拽捕获，防止 pointerup 时被伴侣误判重隐
    if (el.dataset && el.dataset.stmClicking !== '1') {
      el.dataset.stmClicking = '1';
      el.setAttribute('data-st-dock-stm-click', '1');
    }
    // 关键修复：必须同时解除 inert / aria-hidden / .st-dock-parked / data-st-dock-parked="1"，确保合成点击事件完整送达
    restoreParkedInteractivityLock(el, prevPe);
    el.classList.remove('st-dock-parked');
    el.removeAttribute('data-st-dock-parked');
    el.setAttribute('data-st-dock-open', '1');
    if (prevPe && prevPe.pe) {
      el.style.setProperty('pointer-events', prevPe.pe, prevPe.pePrio);
    } else {
      el.style.removeProperty('pointer-events');
    }
    // 派发期间临时移除 clip-path 并改用 opacity:0 保持视觉无闪烁，确保第三方脚本内的 document.elementFromPoint() 能正确命中目标
    el.style.removeProperty('clip-path');
    el.style.removeProperty('-webkit-clip-path');
    el.style.setProperty('opacity', '0', 'important');
  } catch (_) {}
}

export function triggerOriginalElement(item, pointerType = '') {
  const el = item?.el;
  if (!el || !el.isConnected) return;

  let needSecondTap = false;
  let target = el;
  let cx = 20;
  let cy = 20;
  const errCountBefore = diagRuntimeErrors.length;
  const expandedBefore = isElementExpandedPanel(el);
  let dispatchMeta = null;

  item.userTriggeredUntil = Date.now() + 2600;
  item.isDispatchingClick = true;
  unlockPointerForDispatch(el);

  try {
    const beforeSleep = snapshotEdgeSleepState(el);
    target = resolveClickTarget(el);
    const safePt = pickSafeTriggerPoint(target, el);
    cx = safePt.cx;
    cy = safePt.cy;

    // 视频/Canvas 型悬浮球：事件必须派发到真正接收指针的画布，而不只是外层 DIV。
    // 画布上的事件会正常冒泡到外层容器，因此同时兼容监听在 canvas 与祖先节点上的插件。
    let hitSurface = null;
    try {
      const candidates = /^(CANVAS|VIDEO)$/.test(target.tagName)
        ? [target]
        : Array.from(target.querySelectorAll?.('canvas, video') || []).slice(0, 8);
      hitSurface = candidates.find((node) => {
        if (!node?.isConnected) return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }) || null;
    } catch (_) {}
    const hitCanvas = hitSurface?.tagName === 'CANVAS' ? hitSurface : null;
    if (hitSurface) {
      const surfaceRect = hitSurface.getBoundingClientRect();
      // 将事件派发到可见画布/视频本身。事件仍会冒泡到外层 DIV，但也能命中绑定在媒体节点上的监听器。
      target = hitSurface;
      cx = surfaceRect.left + surfaceRect.width / 2;
      cy = surfaceRect.top + surfaceRect.height / 2;
      // 若是 2D 透明像素画布，尽量把坐标落在非透明像素上，避免点到透明边缘。
      if (hitCanvas && hitCanvas.width > 0 && hitCanvas.height > 0) {
        try {
          const ctx = hitCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            const cr = hitCanvas.getBoundingClientRect();
            const cw = hitCanvas.width;
            const ch = hitCanvas.height;
            const samples = [
              [0.5, 0.55], [0.5, 0.45], [0.5, 0.65], [0.5, 0.35],
              [0.4, 0.55], [0.6, 0.55], [0.5, 0.75], [0.5, 0.25],
            ];
            for (const [rx, ry] of samples) {
              const px = Math.min(cw - 1, Math.max(0, Math.floor(cw * rx)));
              const py = Math.min(ch - 1, Math.max(0, Math.floor(ch * ry)));
              const alpha = ctx.getImageData(px, py, 1, 1).data[3];
              if (alpha > 20) {
                cx = cr.left + cr.width * rx;
                cy = cr.top + cr.height * ry;
                break;
              }
            }
          }
        } catch (_) {}
      }
    }

    dispatchMeta = dispatchTapSequence(target, cx, cy, el, pointerType);

    if (beforeSleep.isEdgeSleeping && dispatchMeta.clickPrevented) {
      const afterSleep = snapshotEdgeSleepState(el);
      if (afterSleep.sig !== beforeSleep.sig) {
        needSecondTap = true;
      }
    }
  } catch (err) {
    recordDiagError('ERR_TRIGGER_DISPATCH', 'triggerOriginalElement', `触发悬浮窗 ${item.sig} 失败`, err, { sig: item.sig });
  } finally {
    const isStillMirrorDocked = () =>
      !runtime.isCleanedUp && el.isConnected && dockedItems.get(item.sig) === item && item.dockMode === 'mirror';

    const checkPark = () => {
      if (!isStillMirrorDocked()) return;
      if (isElementExpandedPanel(el)) {
        item.expandedOpen = true;
        item.collapseMissCount = 0;
        item.expandGraceUntil = Date.now() + 900;
        unparkEl(el);
      } else if (!item.expandedOpen) {
        parkEl(el);
      }
    };

    const commitParkAfterDispatch = () => {
      item.isDispatchingClick = false;
      clearOwnStmClickingFlag(el);
      if (runtime.isCleanedUp || !el.isConnected) return;
      restoreSavedInlineOpacity(el);
      if (!isStillMirrorDocked()) return;
      if (isElementExpandedPanel(el)) {
        item.expandedOpen = true;
        item.collapseMissCount = 0;
        item.expandGraceUntil = Date.now() + 900;
        unparkEl(el);
      } else {
        parkEl(el);
      }
      setManagedTimeout(checkPark, 90);
      setManagedTimeout(checkPark, 260);
      setManagedTimeout(checkPark, 580);
    };

    const finishParking = () => {
      if (isElementExpandedPanel(el)) {
        commitParkAfterDispatch();
        return;
      }
      setManagedTimeout(commitParkAfterDispatch, 36);
    };

    item.lastTriggerTrace = {
      time: new Date().toISOString(),
      mode: item.dockMode,
      targetTag: target?.tagName || '',
      targetId: target?.id || '',
      coords: [Math.round(cx), Math.round(cy)],
      dispatched: dispatchMeta?.dispatched || [],
      needSecondTap,
      expandedBefore,
      expandedAfter: isElementExpandedPanel(el),
      newRuntimeErrors: diagRuntimeErrors.length - errCountBefore,
    };

    if (needSecondTap) {
      // 二次唤醒点击期间同样保持 isDispatchingClick 与 pointer-events 解锁状态
      setManagedTimeout(() => {
        if (!runtime.isCleanedUp && el.isConnected) {
          try {
            unlockPointerForDispatch(el);
            dispatchTapSequence(target, cx, cy, el, pointerType);
          } catch (err) {
            recordDiagError('ERR_TRIGGER_SECOND_TAP', 'triggerOriginalElement', `二次唤醒 ${item.sig} 失败`, err, { sig: item.sig });
          }
        }
        finishParking();
      }, 30);
    } else {
      finishParking();
    }
  }
}

export function compressImageFile(file, maxSize = 128) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const canvas = doc.createElement('canvas');
        const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const webp = canvas.toDataURL('image/webp', 0.86);
          resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
        } catch (_) {
          resolve(canvas.toDataURL('image/png'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}


export function flushDirtyIcons() {
  for (const item of dockedItems.values()) {
    if (item.iconDirty && isDockedElementAlive(item.el)) {
      item.iconDirty = false;
      if (isCandidateVisible(item.el)) {
        renderItemIcon(item);
      }
    }
  }
}


export function dockElement(el, forceManual = false, meta = {}) {
  if (!el || el.nodeType !== 1) return false;
  el = promoteToClickableFloatingOwner(el);
  // 若目标是含内嵌面板的复合外层 DIV（如 div#living-japan-floating-control），自动下钻至内部显式触发按钮（如 button#living-japan-open）
  if (!forceManual && el.tagName === 'DIV' && hasEmbeddedPopupOrPanel(el)) {
    try {
      const innerTrigger = el.querySelector('button[id*="open" i], button[id*="fab" i], button[id*="toggle" i]');
      if (innerTrigger && isCandidateVisible(innerTrigger) && !isHardForbiddenZone(innerTrigger)) {
        el = innerTrigger;
        if (meta && meta.preferredSig) {
          meta = { ...meta, preferredSig: '' };
        }
      }
    } catch (_) {}
  }
  if (isForbiddenZone(el)) return false;
  if (!forceManual && isExcludedElement(el)) return false;
  if (isElParked(el)) return false;
  // 防止重复收纳已收纳元素的子节点；若新目标是已收纳内层图标的真正父按钮，则先释放内层图标再收纳父按钮
  for (const [existingSig, existingItem] of dockedItems.entries()) {
    const exEl = existingItem?.el;
    if (!exEl || exEl === el) continue;
    if (exEl.contains && exEl.contains(el)) return false;
    if (el.contains && el.contains(exEl)) {
      undockElement(existingSig, false);
    }
  }

  const hostId = meta.hostId || '';
  const sig = (meta.fromRestore && meta.preferredSig && !dockedItems.has(meta.preferredSig))
    ? meta.preferredSig
    : getElementSignature(el, hostId);
  if (!sig) return false;
  if (!forceManual && state.ignored.includes(sig)) return false;

  // 若目标脚本定时重建了同签名悬浮球，按当前兼容模式正确接管（修复原生直移节点重建后状态撕裂）
  if (dockedItems.has(sig)) {
    const prev = dockedItems.get(sig);
    if (prev.el === el) {
      if (prev.dockMode === 'reparent') {
        if (prev.stageEl && !prev.stageEl.contains(el)) {
          mountNativeReparent(prev);
        }
      } else if (!prev.expandedOpen && !isElementExpandedPanel(el)) {
        parkEl(el);
      }
      return false;
    }
    if (prev.dockMode === 'reparent') {
      // 关键修复：绝不调用 unmountNativeReparent 把旧节点放回 document.body，否则会触发 bodyObserver 无限乒乓死循环卡死页面！
      const oldEl = prev.el;
      if (oldEl) {
        removeDragNeutralizer(oldEl);
        const oldRec = nativeReparentMetaMap.get(oldEl);
        if (oldEl.isConnected && (!prev.stageEl || !prev.stageEl.contains(oldEl)) && oldRec?.savedProps) {
          try {
            for (const [prop, info] of Object.entries(oldRec.savedProps)) {
              if (info.val) oldEl.style.setProperty(prop, info.val, info.prio);
              else oldEl.style.removeProperty(prop);
            }
          } catch (_) {}
        }
        nativeReparentMetaMap.delete(oldEl);
        try { oldEl.removeAttribute('data-st-dock-reparented'); } catch (_) {}
        try { delete oldEl.dataset.stDockSig; } catch (_) {}
      }
      prev.reparentRecord = null;
      prev.el = el;
      prev.expandedOpen = false;
      el.dataset.stDockSig = sig;
      mountNativeReparent(prev);
    } else {
      prev.el = el;
      prev.expandedOpen = false;
      el.dataset.stDockSig = sig;
      parkEl(el);
      if (runtime.isOpen) renderItemIcon(prev);
      else prev.iconDirty = true;
    }
    return true;
  }

  releasedElements.delete(sig);

  if (forceManual) {
    state.ignored = state.ignored.filter((s) => s !== sig);
    if (!state.manualSelectors.includes(sig)) {
      state.manualSelectors.push(sig);
    }
    saveState();
  }

  const rect = el.getBoundingClientRect();
  const isIsland =
    typeof meta.isIsland === 'boolean'
      ? meta.isIsland
      : (rect.width >= 115 && rect.height <= 86 && rect.width / Math.max(1, rect.height) >= 1.75);
  const autoPreset = detectFunctionalPreset(el, hostId);
  const sourceType = state.itemSources[sig] || meta.forceSourceType || detectSourceCategory(el, hostId);
  const label = inferElementLabel(el, sig, autoPreset);

  const slotEl = doc.createElement('div');
  slotEl.className = 'st-dock-slot';
  slotEl.dataset.sig = sig;
  slotEl.title = label;

  const stageEl = doc.createElement('div');
  stageEl.className = 'st-dock-slot-stage';

  const labelEl = doc.createElement('div');
  labelEl.className = 'st-dock-slot-label';
  labelEl.textContent = label;
  labelEl.title = label;

  const editBtn = doc.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'st-dock-slot-badge-btn st-dock-edit-btn';
  editBtn.title = '自定义图标与文件夹';
  editBtn.textContent = '✎';
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    runtime.editingSig = sig;
    switchSubView('item-editor');
  });

  const releaseBtn = doc.createElement('button');
  releaseBtn.type = 'button';
  releaseBtn.className = 'st-dock-slot-badge-btn st-dock-release-btn';
  releaseBtn.title = '移出并恢复原悬浮窗';
  releaseBtn.textContent = '×';
  releaseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    undockElement(sig, true);
  });

  slotEl.appendChild(stageEl);
  slotEl.appendChild(labelEl);
  slotEl.appendChild(editBtn);
  slotEl.appendChild(releaseBtn);

  const useReparent = shouldUseNativeReparent(el, sig, hostId, isIsland, autoPreset);
  const item = {
    sig, el, slotEl, stageEl, labelEl, isIsland, autoPreset, sourceType, hostId,
    expandedOpen: false,
    dockMode: useReparent ? 'reparent' : 'mirror',
    reparentRecord: null,
    iconDirty: !useReparent && !runtime.isOpen,
  };

  el.dataset.stDockSig = sig;
  if (useReparent) {
    mountNativeReparent(item);
  } else {
    if (runtime.isOpen) {
      renderItemIcon(item);
      item.iconDirty = false;
    }
    el.querySelectorAll('img').forEach((img) => {
      if (!img.complete) {
        img.addEventListener('load', () => {
          if (dockedItems.has(sig) && item.dockMode === 'mirror') renderItemIcon(item);
        }, { once: true });
      }
    });
    parkEl(el);
  }

  let reparentPostTapScheduled = false;
  const scheduleReparentPostTap = () => {
    if (reparentPostTapScheduled) return;
    reparentPostTapScheduled = true;
    setManagedTimeout(() => { reparentPostTapScheduled = false; }, 120);
    // 若原生直移节点点击后在自身内部展开成了大面板，在 120ms 与 320ms 双窗口检测并自动切换为镜像代理，避免动画延迟漏检
    const checkReparentExpanded = () => {
      if (runtime.isCleanedUp || !item.el || !item.el.isConnected || item.dockMode !== 'reparent') return;
      if (isElementExpandedPanel(item.el)) {
        switchItemDockMode(item, 'mirror');
        item.expandedOpen = true;
        item.collapseMissCount = 0;
        item.expandGraceUntil = Date.now() + 900;
        unparkEl(item.el);
      }
    };
    setManagedTimeout(checkReparentExpanded, 120);
    setManagedTimeout(checkReparentExpanded, 320);
    if (state.autoCollapse) {
      setManagedTimeout(() => { if (!runtime.isCleanedUp) setPanelOpen(false); }, 60);
    }
  };

  slotEl.addEventListener('pointerup', (e) => {
    if (runtime.isSortMode || item.dockMode !== 'reparent') return;
    if (e.target.closest?.('.st-dock-slot-badge-btn')) return;
    if (e.target === item.el || (item.el.contains && item.el.contains(e.target))) {
      scheduleReparentPostTap();
    }
  }, true);

  slotEl.addEventListener('contextmenu', (e) => {
    if (runtime.isSortMode || isPrimaryTouchDevice()) return;
    if (e.target.closest?.('.st-dock-slot-badge-btn')) return;
    e.preventDefault();
    e.stopPropagation();
    runtime.editingSig = sig;
    switchSubView('item-editor');
  });

  slotEl.addEventListener('click', (e) => {
    if (runtime.isSortMode) return;
    if (e.target.closest('.st-dock-slot-badge-btn')) return;

    if (!isDockedElementAlive(item.el)) {
      try { restoreRememberedBalls({ force: true }); } catch (_) {}
      if (!isDockedElementAlive(item.el)) {
        undockElement(sig, false);
        return;
      }
    }

    item.userTriggeredUntil = Date.now() + 2600;
    // 原生直移模式：点击落在真实悬浮球内部时，100% 放行原生 isTrusted 冒泡至 document/body（兼容 $(document).on 事件委托插件）
    if (item.dockMode === 'reparent') {
      const hitNative = e.target === item.el || (item.el.contains && item.el.contains(e.target));
      const errBefore = diagRuntimeErrors.length;
      if (!hitNative) {
        e.stopPropagation();
        e.preventDefault();
        try {
          const t = resolveClickTarget(item.el);
          const pt = pickSafeTriggerPoint(t, item.el);
          dispatchTapSequence(t, pt.cx, pt.cy, item.el, e.pointerType || runtime.lastUserPointerType);
        } catch (err) {
          recordDiagError('ERR_REPARENT_FALLBACK_CLICK', 'slotEl.click', `直移槽位补发点击失败: ${sig}`, err, { sig });
        }
      }
      item.lastTriggerTrace = {
        time: new Date().toISOString(),
        mode: 'reparent',
        hitNative,
        targetTag: item.el?.tagName || '',
        targetId: item.el?.id || '',
        newRuntimeErrors: diagRuntimeErrors.length - errBefore,
      };
      scheduleReparentPostTap();
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
    if (state.autoCollapse) {
      setPanelOpen(false);
    }
    triggerOriginalElement(item, e.pointerType || runtime.lastUserPointerType);
  });

  dockedItems.set(sig, item);
  eventBus.emit('dock:itemDocked', item);

  // 记录四维指纹，确保「收纳一次永久记住」
  const fp = buildBallFingerprint(el, sig, hostId, sourceType);
  if (fp) {
    state.savedBalls[sig] = fp;
  }

  if (!state.order.includes(sig)) {
    state.order.push(sig);
  }
  if (!runtime.isBatchDocking) saveState();

  insertSlotByOrder(slotEl, sig);
  if (!runtime.isBatchDocking) updateCounts();
  return true;
}

export function undockElement(sig, addToIgnore = false) {
  const item = dockedItems.get(sig);
  if (!item) return;

  const { el, slotEl } = item;
  if (el) {
    const sObs = elementStyleObservers.get(el);
    if (sObs) { try { sObs.disconnect(); } catch (_) {} elementStyleObservers.delete(el); }
    unobserveExpandedState(el);
  }
  if (item.dockMode === 'reparent' && item.reparentRecord) {
    unmountNativeReparent(item);
  }
  if (el && el.isConnected) {
    if (isElParked(el)) unparkEl(el);
    if (addToIgnore) clampFloatingElementIntoViewport(el);
    delete el.dataset.stDockSig;
  }

  slotEl.remove();
  dockedItems.delete(sig);
  eventBus.emit('dock:itemUndocked', { sig });
  pruneContainerObservers();

  if (addToIgnore) {
    if (!state.ignored.includes(sig)) state.ignored.push(sig);
    if (el && el.isConnected) {
      releasedElements.set(sig, el);
    }
    state.manualSelectors = state.manualSelectors.filter((s) => s !== sig);
    state.order = state.order.filter((s) => s !== sig);
    if (state.savedBalls && state.savedBalls[sig]) delete state.savedBalls[sig];
    saveState();
    updatePreHideStyles();
  }
  updateCounts();
}

export function reconcileReleasedElements() {
  let changed = false;
  for (const [sig, el] of Array.from(releasedElements.entries())) {
    if (!el || !el.isConnected) {
      releasedElements.delete(sig);
      if (state.ignored.includes(sig)) {
        state.ignored = state.ignored.filter((s) => s !== sig);
        changed = true;
      }
    }
  }
  if (changed) {
    saveState();
    updateReleasedBar();
  }
}

export function reclaimAllReleased() {
  if (state.ignored.length === 0) return;
  state.ignored = [];
  releasedElements.clear();
  saveState();
  updateReleasedBar();
  scanFloatingElements();
  refreshAllIcons();
}

export function pruneDeadItems() {
  let changed = false;
  for (const [sig, item] of Array.from(dockedItems.entries())) {
    if (!isDockedElementAlive(item.el)) {
      undockElement(sig, false);
      changed = true;
    }
  }
  if (changed) {
    pruneContainerObservers();
    updateCounts();
  }
}

export function refreshAllIcons() {
  for (const item of dockedItems.values()) {
    if (isDockedElementAlive(item.el) && isCandidateVisible(item.el)) {
      renderItemIcon(item);
    }
  }
}


export function clearStaleParkedMarkers() {
  try {
    doc.querySelectorAll('.st-dock-parked, [data-st-dock-parked], [data-st-dock-inert], [data-st-dock-aria-hidden]').forEach((n) => unparkEl(n));
    const topNodes = [
      ...Array.from(doc.body?.children || []),
      ...Array.from(doc.documentElement?.children || []),
    ];
    for (const n of topNodes) {
      if (n && n.shadowRoot) {
        n.shadowRoot.querySelectorAll('.st-dock-parked, [data-st-dock-parked], [data-st-dock-inert], [data-st-dock-aria-hidden]').forEach((sn) => unparkEl(sn));
      }
    }
  } catch (_) {}
}
