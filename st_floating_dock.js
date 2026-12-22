/**
 * 玻璃收纳盒 v3.0.12 (SillyTavern 统一扩展与资源毛玻璃管理中心 — ES Modules 入口)
 * 适用环境：SillyTavern 原生扩展（支持 ES Modules 原生加载）
 * 模块结构：
 *  - ./modules/state.js       : 宿主环境、持久化配置、IndexedDB 图标库与共享运行时状态
 *  - ./modules/scanner.js     : DOM 探测、分类命名、四维指纹记忆与启动超时恢复
 *  - ./modules/dockEngine.js  : 停泊/直移引擎、VDOM 硬护栏、ResizeObserver 同步、安全 SVG 克隆与事件模拟
 *  - ./modules/ui.js          : 样式注入、毛玻璃面板、文件夹、外观编辑、手动更新、拖拽排序与拾取模式
 *  - ./modules/diagnostics.js : 来源过滤与脱敏错误捕获、冲突扫描、一键修复与安全报告导出
 */
import {
  hostWin,
  doc,
  myFrame,
  SCRIPT_VERSION,
  ROOT_ID,
  SHADOW_STYLE_ATTR,
  state,
  runtime,
  dom,
  hooks,
  dockedItems,
  releasedElements,
  injectedShadowRoots,
  containerObservers,
  elementStyleObservers,
  extraObservers,
  watchedExtRoots,
  resetWatchedExtRoots,
  managedTimers,
  externalEventCleanups,
  iconDataUrlCache,
  hydrateStateFromScriptVars,
  hydrateAndMigrateIconsFromIdb,
  REMEMBERED_RESTORE_TIMEOUT_MS,
  saveState,
  updatePreHideStyles,
  onTrackPointerType,
  setManagedTimeout,
} from './modules/state.js';
import {
  getElementSignature,
  isHardForbiddenZone,
  hasPendingRememberedBalls,
  scheduleRestoreRememberedBalls,
  restoreRememberedBalls,
  inspectContainerElement,
  scanFloatingElements,
  scheduleScan,
} from './modules/scanner.js';
import {
  reparentFreqMap,
  reparentTrippedSigs,
  isElParked,
  dockElement,
  undockElement,
  reconcileReleasedElements,
  pruneDeadItems,
  flushDirtyIcons,
  renderItemIcon,
  clearStaleParkedMarkers,
  ensureExpandedResizeObserver,
  syncExpandedStates,
} from './modules/dockEngine.js';
import {
  injectStyles,
  buildUI,
  renderOrbIcon,
  updateCounts,
  schedulePositionOrb,
  onKeyDown,
  onOutsidePointerDown,
  PICK_BLOCK_EVENTS,
  onPickHover,
  onPickPointerDown,
  onPickSuppressEvent,
  cancelSortDrag,
} from './modules/ui.js';
import { onDiagWinError, onDiagRejection, cleanupDiagnosticsTools, autoRefreshQuietDiagBadge } from './modules/diagnostics.js';
import { lifecycle } from './src/core/lifecycle.js';
import { eventBus } from './src/core/eventBus.js';
import { wireDockServices, disposeDockServices } from './src/services/dockService.js';

// 若旧实例仍在运行，立即无损清理（支持热重载与重复加载防冲突）
const hadCleanupHook = typeof hostWin.__stGlassDockCleanup === 'function';
if (hadCleanupHook) {
  try {
    hostWin.__stGlassDockCleanup();
  } catch (_) {}
}
try {
  const orphanRoots = doc?.querySelectorAll ? Array.from(doc.querySelectorAll(`#${ROOT_ID}`)) : [];
  if (orphanRoots.length > 0) {
    if (!hadCleanupHook) runtime.legacyDualScriptDetected = true;
    for (const r of orphanRoots) {
      try { r.remove(); } catch (_) {}
    }
  }
} catch (_) {}
// 新版本入口加载后重置共享弱集合，清除旧版本热重载留下的不可枚举标记。
resetWatchedExtRoots();

// 注册跨模块弱耦合渲染钩子
hooks.renderOrbIcon = renderOrbIcon;
hooks.renderItemIcon = renderItemIcon;

const HEARTBEAT_INTERVAL_MS = 5000;
// 与 WeakSet 配套保存可遍历引用，便于热重载时清除旧实例留下的观察标记。
const watchedExtRootRefs = new Set();

export function cleanup() {
  if (runtime.isCleanedUp) return;
  runtime.isCleanedUp = true;
  cleanupDiagnosticsTools();
  disposeDockServices();
  lifecycle.dispose();
  eventBus.clear();

  if (runtime.bodyObserver) runtime.bodyObserver.disconnect();
  if (runtime.htmlObserver) runtime.htmlObserver.disconnect();
  if (runtime.frameObserver) runtime.frameObserver.disconnect();
  if (runtime.expandedResizeObserver) {
    try { runtime.expandedResizeObserver.disconnect(); } catch (_) {}
    runtime.expandedResizeObserver = null;
  }
  for (const obs of containerObservers.values()) {
    try { obs.disconnect(); } catch (_) {}
  }
  containerObservers.clear();
  for (const obs of elementStyleObservers.values()) {
    try { obs.disconnect(); } catch (_) {}
  }
  elementStyleObservers.clear();

  if (runtime.idleTimer) hostWin.clearTimeout(runtime.idleTimer);
  if (runtime.scanTimer) hostWin.clearTimeout(runtime.scanTimer);
  if (runtime.pickHintTimer) hostWin.clearTimeout(runtime.pickHintTimer);
  if (runtime.scriptVarSyncTimer) hostWin.clearTimeout(runtime.scriptVarSyncTimer);
  if (runtime.heartbeatTimer) hostWin.clearInterval(runtime.heartbeatTimer);
  for (const tid of managedTimers) {
    try { hostWin.clearTimeout(tid); } catch (_) {}
  }
  managedTimers.clear();
  for (const offFn of externalEventCleanups) {
    try { offFn(); } catch (_) {}
  }
  externalEventCleanups.length = 0;
  runtime.uiAbortController = null;

  // 修复：彻底清理拖拽排序期间绑定在 hostWin 上的监听器与幽灵节点
  cancelSortDrag();

  runtime.isPickMode = false;
  runtime.pickSuppressUntil = 0;
  if (runtime.highlightedEl) {
    runtime.highlightedEl.classList.remove('st-dock-pick-highlight');
    runtime.highlightedEl = null;
  }
  hostWin.removeEventListener('pointerover', onPickHover, true);
  hostWin.removeEventListener('pointerdown', onPickPointerDown, true);
  for (const evt of PICK_BLOCK_EVENTS) {
    hostWin.removeEventListener(evt, onPickSuppressEvent, true);
  }

  doc.removeEventListener('pointerdown', onTrackPointerType, true);
  doc.removeEventListener('pointerdown', onOutsidePointerDown, true);
  doc.removeEventListener('pointerdown', onOutsidePointerDown);
  doc.removeEventListener('keydown', onKeyDown);
  hostWin.removeEventListener('error', onDiagWinError);
  hostWin.removeEventListener('unhandledrejection', onDiagRejection);
  hostWin.removeEventListener('resize', schedulePositionOrb);
  hostWin.removeEventListener('orientationchange', schedulePositionOrb);
  hostWin.visualViewport?.removeEventListener('resize', schedulePositionOrb);
  hostWin.visualViewport?.removeEventListener('scroll', schedulePositionOrb);
  window.removeEventListener('pagehide', cleanup);
  window.removeEventListener('unload', cleanup);
  window.removeEventListener('beforeunload', cleanup);
  if (typeof window.$ === 'function') {
    try { window.$(window).off('pagehide unload', cleanup); } catch (_) {}
  }

  for (const sig of Array.from(dockedItems.keys())) {
    undockElement(sig, false);
  }
  releasedElements.clear();

  for (const sr of injectedShadowRoots) {
    try {
      sr.querySelector?.(`style[${SHADOW_STYLE_ATTR}]`)?.remove();
    } catch (_) {}
  }
  injectedShadowRoots.clear();

  for (const obs of extraObservers) {
    try { obs.disconnect(); } catch (_) {}
  }
  extraObservers.clear();
  for (const rootNode of watchedExtRootRefs) watchedExtRoots.delete(rootNode);
  watchedExtRootRefs.clear();

  if (dom.rootEl && dom.rootEl.isConnected) dom.rootEl.remove();
  if (dom.styleEl && dom.styleEl.isConnected) dom.styleEl.remove();
  if (dom.preHideStyleEl && dom.preHideStyleEl.isConnected) dom.preHideStyleEl.remove();
  dom.preHideStyleEl = null;

  runtime.restoreScheduledRaf = false;
  runtime.restoreRanThisFrame = false;
  runtime.isRestoringRemembered = false;
  reparentFreqMap.clear();
  reparentTrippedSigs.clear();
  iconDataUrlCache.clear();
  if (runtime.iconDbInstance) {
    try { runtime.iconDbInstance.close(); } catch (_) {}
    runtime.iconDbInstance = null;
    runtime.iconDbPromise = null;
  }

  if (hostWin.__stGlassDockCleanup === cleanup) {
    delete hostWin.__stGlassDockCleanup;
  }
}

export function init() {
  runtime.isCleanedUp = false;
  lifecycle.reset(hostWin);
  wireDockServices();
  runtime.bootTime = Date.now();
  runtime.restoreWindowUntil = runtime.bootTime + REMEMBERED_RESTORE_TIMEOUT_MS;
  runtime.preHidePrunedAfterTimeout = false;

  hydrateStateFromScriptVars();
  // 升级自愈：清理旧版本被诊断一键修复误写入的强制原生直移标记，并在首次启动窗口自动收回散落在屏幕中间的漏收悬浮球
  const needsVersionHeal = state.lastHealVersion !== SCRIPT_VERSION;
  if (needsVersionHeal && state.itemModes && typeof state.itemModes === 'object') {
    for (const k of Object.keys(state.itemModes)) {
      if (state.itemModes[k] === 'reparent') {
        delete state.itemModes[k];
      }
    }
  }
  saveState(false);
  updatePreHideStyles();
  clearStaleParkedMarkers();
  injectStyles();
  buildUI();
  ensureExpandedResizeObserver();
  hydrateAndMigrateIconsFromIdb();

  const shouldAutoDiscover = () =>
    state.rememberOnlyMode === false || !state.hasCompletedFirstScan || state.lastHealVersion !== SCRIPT_VERSION;

  // 0ms 优先精准恢复「已记住的指纹」（O(N) 直查，不触发整页盲扫）
  restoreRememberedBalls({ force: true });

  if (shouldAutoDiscover()) {
    scanFloatingElements();
    if (dockedItems.size > 0 && state.lastHealVersion === SCRIPT_VERSION) {
      state.hasCompletedFirstScan = true;
      saveState();
    }
    scheduleScan(250);
  }

  [400, 1200, 2800, 6000].forEach((ms) => {
    setManagedTimeout(() => {
      if (runtime.isCleanedUp) return;
      if (hasPendingRememberedBalls()) {
        restoreRememberedBalls();
      }
      if (shouldAutoDiscover()) {
        scanFloatingElements();
        if (ms >= 2800) {
          state.hasCompletedFirstScan = true;
          state.lastHealVersion = SCRIPT_VERSION;
          saveState();
          autoRefreshQuietDiagBadge();
        } else if (dockedItems.size > 0 && state.lastHealVersion === SCRIPT_VERSION) {
          state.hasCompletedFirstScan = true;
          saveState();
        }
      }
      if (runtime.isOpen) flushDirtyIcons();
    }, ms);
  });

  const onWinLoad = () => {
    if (runtime.isCleanedUp) return;
    if (hasPendingRememberedBalls()) restoreRememberedBalls();
    if (shouldAutoDiscover()) scanFloatingElements();
    if (runtime.isOpen) flushDirtyIcons();
  };
  hostWin.addEventListener('load', onWinLoad, { once: true });
  externalEventCleanups.push(() => {
    try { hostWin.removeEventListener('load', onWinLoad); } catch (_) {}
  });

  const onTavernLifecycleEvent = () => {
    if (runtime.isCleanedUp) return;
    runtime.cachedScriptMeta = null;
    // 切换角色/更新扩展设置时重新开启 60s 恢复窗口，避免晚加载扩展或角色专属脚本因超时失明
    runtime.restoreWindowUntil = Date.now() + REMEMBERED_RESTORE_TIMEOUT_MS;
    runtime.preHidePrunedAfterTimeout = false;
    if (hasPendingRememberedBalls()) restoreRememberedBalls();
    if (shouldAutoDiscover()) scheduleScan(120);
  };

  // 监听 SillyTavern 原生 eventSource
  try {
    const stCtx = hostWin.SillyTavern?.getContext?.();
    const es = stCtx?.eventSource;
    const et = stCtx?.eventTypes || stCtx?.event_types || {};
    if (es && typeof es.on === 'function') {
      [
        et.EXTENSIONS_FIRST_LOAD || 'extensions_first_load',
        et.EXTENSION_SETTINGS_LOADED || 'extension_settings_loaded',
        et.APP_READY || 'app_ready',
        et.CHAT_CHANGED || 'chat_id_changed',
        et.SETTINGS_UPDATED || 'settings_updated',
      ].forEach((ev) => {
        try {
          es.on(ev, onTavernLifecycleEvent);
          externalEventCleanups.push(() => {
            if (typeof es.off === 'function') es.off(ev, onTavernLifecycleEvent);
            else if (typeof es.removeListener === 'function') es.removeListener(ev, onTavernLifecycleEvent);
          });
        } catch (_) {}
      });
    }
  } catch (_) {}

  // 监听酒馆助手事件（兼容酒馆助手宿主）
  if (typeof globalThis.eventOn === 'function') {
    const stEvents = ['EXTENSIONS_FIRST_LOAD', 'APP_READY', 'CHAT_CHANGED', 'EXTENSION_SETTINGS_LOADED'];
    for (const evt of stEvents) {
      try {
        const evName = typeof globalThis.tavern_events !== 'undefined' ? (globalThis.tavern_events[evt] || evt) : evt;
        const handle = globalThis.eventOn(evName, onTavernLifecycleEvent);
        externalEventCleanups.push(() => {
          if (typeof handle === 'function') handle();
          else if (handle && typeof handle.stop === 'function') handle.stop();
          else if (typeof globalThis.eventRemoveListener === 'function') {
            globalThis.eventRemoveListener(evName, onTavernLifecycleEvent);
          }
        });
      } catch (_) {}
    }
  }

  const isKnownDockedSig = (sig) => {
    if (!sig) return false;
    if (dockedItems.has(sig)) return true;
    if (state.ignored.includes(sig)) return false;
    return Boolean((state.savedBalls && state.savedBalls[sig]) || state.order.includes(sig) || state.manualSelectors.includes(sig));
  };

  // 在浏览器渲染前 0ms 即时拦截已知悬浮球，彻底消除开屏闪烁
  const tryImmediateRebind = (node) => {
    if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return;
    if (node.shadowRoot) {
      const hostId = node.id || '';
      for (const sc of Array.from(node.shadowRoot.children || [])) {
        const sSig = getElementSignature(sc, hostId);
        if (isKnownDockedSig(sSig)) {
          dockElement(sc, false, { hostId });
        }
      }
      return;
    }
    const sig = getElementSignature(node);
    if (isKnownDockedSig(sig)) {
      dockElement(node, false);
      return;
    }
    if (node.children && node.children.length > 0 && node.children.length <= 10) {
      for (const ch of Array.from(node.children)) {
        const cSig = getElementSignature(ch);
        if (isKnownDockedSig(cSig)) {
          dockElement(ch, false);
        }
      }
    }
  };

  // 增量微批队列：按帧限量处理，避免第三方一次性挂载大量节点时阻塞主线程。
  const pendingNodes = new Set();
  const MAX_INCREMENTAL_INSPECT_PER_FRAME = 32;
  let pendingRaf = false;
  let pendingRafId = null;
  let instanceActive = true;
  const schedulePendingFlush = () => {
    if (!instanceActive || runtime.isCleanedUp || pendingRaf || pendingNodes.size === 0) return;
    pendingRaf = true;
    pendingRafId = hostWin.requestAnimationFrame(flushPendingNodes);
  };
  const flushPendingNodes = () => {
    pendingRaf = false;
    pendingRafId = null;
    if (!instanceActive || runtime.isCleanedUp) {
      pendingNodes.clear();
      return;
    }
    if (pendingNodes.size === 0) return;

    const batch = [];
    for (const node of pendingNodes) {
      batch.push(node);
      pendingNodes.delete(node);
      if (batch.length >= MAX_INCREMENTAL_INSPECT_PER_FRAME) break;
    }

    const beforeCount = dockedItems.size;
    runtime.isBatchDocking = true;
    try {
      for (const node of batch) {
        if (!node || !node.isConnected || isElParked(node)) continue;
        // 单节点异常不应中止同一帧剩余候选的检查。
        try { inspectContainerElement(node); } catch (_) {}
      }
    } finally {
      runtime.isBatchDocking = false;
    }
    try {
      if (dockedItems.size !== beforeCount) {
        saveState();
        updatePreHideStyles();
        updateCounts();
        if (runtime.isOpen) flushDirtyIcons();
      }
    } catch (_) {
      // UI/持久化更新失败不应阻断其余待检查节点。
    }

    // 还有积压节点时留到下一帧，不在当前帧无限循环。
    schedulePendingFlush();
  };
  const queueIncrementalInspect = (node) => {
    if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return;
    if (isHardForbiddenZone(node)) return;
    pendingNodes.add(node);
    schedulePendingFlush();
  };

  // 观察器单批达到上限时，交给已有低频扫描/记忆恢复流程兜底，避免静默漏掉后续节点。
  const scheduleCandidateFallback = () => {
    if (shouldAutoDiscover()) {
      scheduleScan(380);
    } else if (hasPendingRememberedBalls()) {
      scheduleRestoreRememberedBalls();
    }
  };
  externalEventCleanups.push(() => {
    instanceActive = false;
    if (pendingRafId !== null) {
      try { hostWin.cancelAnimationFrame(pendingRafId); } catch (_) {}
      pendingRafId = null;
    }
    pendingRaf = false;
    pendingNodes.clear();
  });

  // 短生命周期监听（30s + 频率与节点数双重熔断），防止第三方高频渲染容器拖死主线程
  const watchExtensionRoot = (rootNode) => {
    if (!rootNode || rootNode.nodeType !== 1 || rootNode.id === ROOT_ID) return;
    if (watchedExtRoots.has(rootNode) || isHardForbiddenZone(rootNode)) return;
    if (rootNode.id === 'sheld' || rootNode.id === 'chat' || rootNode.id === 'movingDivs') return;
    // 跳过已包含大量节点的既有大面板/页面主容器，避免挂上高开销 subtree 监听
    if (rootNode.childElementCount > 40) return;
    watchedExtRoots.add(rootNode);
    watchedExtRootRefs.add(rootNode);
    try {
      let winStart = 0;
      let hitCount = 0;
      let stopped = false;
      let observerTimerId = null;
      const stopWatchingRoot = () => {
        if (stopped) return;
        stopped = true;
        if (observerTimerId !== null) {
          try { hostWin.clearTimeout(observerTimerId); } catch (_) {}
          managedTimers.delete(observerTimerId);
          observerTimerId = null;
        }
        try { obs.disconnect(); } catch (_) {}
        extraObservers.delete(obs);
        // 清除弱集合标记，节点被扩展卸载后再次挂载时允许重新建立观察器。
        watchedExtRoots.delete(rootNode);
        watchedExtRootRefs.delete(rootNode);
      };
      const obs = new MutationObserver((muts) => {
        if (runtime.isCleanedUp || !rootNode.isConnected) {
          stopWatchingRoot();
          return;
        }
        if (runtime.isInternalReparenting) return;
        const now = Date.now();
        if (now - winStart > 500) {
          winStart = now;
          hitCount = 1;
        } else if (++hitCount > 24) {
          // 500ms 内高频变动超过 24 次，自动熔断防止手机端卡死。
          stopWatchingRoot();
          return;
        }
        let inspectedInBatch = 0;
        for (const m of muts) {
          if (!m.addedNodes) continue;
          for (const added of m.addedNodes) {
            if (!added || added.nodeType !== 1) continue;
            if (++inspectedInBatch > 40) {
              scheduleCandidateFallback();
              return;
            }
            tryImmediateRebind(added);
            if (shouldAutoDiscover()) {
              queueIncrementalInspect(added);
            } else if (hasPendingRememberedBalls()) {
              scheduleRestoreRememberedBalls();
            }
          }
        }
      });
      obs.observe(rootNode, { childList: true, subtree: true });
      extraObservers.add(obs);
      observerTimerId = setManagedTimeout(() => {
        stopWatchingRoot();
      }, 30000);
    } catch (_) {
      watchedExtRoots.delete(rootNode);
      watchedExtRootRefs.delete(rootNode);
    }
  };

  const isLikelyHiddenFloatingBall = (node) => {
    if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return false;
    if (isHardForbiddenZone(node) || isElParked(node)) return false;
    try {
      const idCls = `${node.id || ''} ${typeof node.className === 'string' ? node.className : ''}`;
      const hasBallHint =
        node.hasAttribute?.('data-floating-ball') ||
        node.hasAttribute?.('data-floating') ||
        /(floating[-_]?ball|float[-_]?ball|float[-_]?btn|esg-ball|fab)/i.test(idCls);
      if (!hasBallHint) return false;
      const cs = hostWin.getComputedStyle(node);
      return Boolean(cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0));
    } catch (_) {
      return false;
    }
  };

  const watchDelayedVisibleBall = (node) => {
    if (!isLikelyHiddenFloatingBall(node)) return;
    try {
      let done = false;
      let timerId = null;
      const stop = () => {
        if (done) return;
        done = true;
        if (timerId !== null) {
          try { hostWin.clearTimeout(timerId); } catch (_) {}
          managedTimers.delete(timerId);
          timerId = null;
        }
        try { obs.disconnect(); } catch (_) {}
        extraObservers.delete(obs);
      };
      const obs = new MutationObserver(() => {
        if (runtime.isCleanedUp || !node.isConnected || isElParked(node)) {
          stop();
          return;
        }
        try {
          const cs = hostWin.getComputedStyle(node);
          if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0) {
            stop();
            queueIncrementalInspect(node);
          }
        } catch (_) {
          stop();
        }
      });
      obs.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      extraObservers.add(obs);
      timerId = setManagedTimeout(stop, 120000);
    } catch (_) {}
  };
  const onTopMutation = (mutations) => {
    if (runtime.isInternalReparenting) return;
    let needFallbackScan = false;
    let hadRemovedNodes = false;
    const autoMode = shouldAutoDiscover();
    const pendingRemembered = hasPendingRememberedBalls();
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length > 0) {
        for (const added of m.addedNodes) {
          if (!added || added.nodeType !== 1 || added.id === ROOT_ID) continue;
          tryImmediateRebind(added);
          if (autoMode) {
            queueIncrementalInspect(added);
            watchDelayedVisibleBall(added);
          } else if (pendingRemembered) {
            scheduleRestoreRememberedBalls();
          }
          if (autoMode || pendingRemembered) {
            watchExtensionRoot(added);
          }
        }
        if (autoMode || pendingRemembered) needFallbackScan = true;
      }
      if (m.removedNodes && m.removedNodes.length > 0) {
        hadRemovedNodes = true;
      }
    }
    if (hadRemovedNodes && dockedItems.size > 0) {
      pruneDeadItems();
    }
    if (needFallbackScan) {
      if (autoMode) {
        scheduleScan(Date.now() - runtime.bootTime < 15000 ? 120 : 380);
      } else if (pendingRemembered) {
        scheduleRestoreRememberedBalls();
      }
    }
  };

  runtime.bodyObserver = new MutationObserver(onTopMutation);
  runtime.bodyObserver.observe(doc.body, { childList: true, subtree: false });

  // 实时响应 SillyTavern 伴侣 (st-mate) 在 body 上切换 stm-dock-open（顶部工作台）与 stm-pure-reading（纯享阅读）状态
  try {
    const bodyClassObs = new MutationObserver(() => {
      if (!runtime.isCleanedUp) schedulePositionOrb();
    });
    bodyClassObs.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    extraObservers.add(bodyClassObs);
  } catch (_) {}

  runtime.htmlObserver = new MutationObserver(onTopMutation);
  runtime.htmlObserver.observe(doc.documentElement, { childList: true, subtree: false });

  // 在已有扩展根节点上也建立短期观察：解决插件根容器先创建、悬浮窗稍后才插入的漏检。
  if (shouldAutoDiscover() || hasPendingRememberedBalls()) {
    for (const rootNode of Array.from(doc.body?.children || [])) {
      watchExtensionRoot(rootNode);
    }
  }

  // 定向监听 SillyTavern 悬浮容器：#movingDivs 允许受限的子树监听；#sheld 只监听直属子节点，绝不深入 #chat。
  for (const stContainerId of ['movingDivs', 'sheld']) {
    const cEl = doc.getElementById(stContainerId);
    if (cEl) {
      try {
        let winStart = 0;
        let hitCount = 0;
        const cObs = new MutationObserver((muts) => {
          if (runtime.isCleanedUp || runtime.isInternalReparenting) return;
          const now = Date.now();
          if (now - winStart > 500) {
            winStart = now;
            hitCount = 1;
          } else if (++hitCount > 24) {
            // 高频期间短暂暂停观察，随后自动重连；不能永久丢失核心悬浮容器监听。
            try { cObs.disconnect(); } catch (_) {}
            extraObservers.delete(cObs);
            scheduleCandidateFallback();
            setManagedTimeout(() => {
              if (runtime.isCleanedUp || !cEl.isConnected) return;
              winStart = 0;
              hitCount = 0;
              try {
                cObs.observe(cEl, { childList: true, subtree: stContainerId === 'movingDivs' });
                extraObservers.add(cObs);
              } catch (_) {}
            }, 2000);
            return;
          }
          let inspectedInBatch = 0;
          for (const m of muts) {
            if (!m.addedNodes) continue;
            for (const added of m.addedNodes) {
              if (!added || added.nodeType !== 1) continue;
              if (added.id === 'chat' || added.id === 'form_sheld' || added.id === 'send_form') continue;
              if (++inspectedInBatch > 40) {
                scheduleCandidateFallback();
                return;
              }
              tryImmediateRebind(added);
              if (shouldAutoDiscover()) {
                queueIncrementalInspect(added);
              } else if (hasPendingRememberedBalls()) {
                scheduleRestoreRememberedBalls();
              }
            }
          }
        });
        cObs.observe(cEl, { childList: true, subtree: stContainerId === 'movingDivs' });
        extraObservers.add(cObs);
      } catch (_) {}
    }
  }

  // 不再无差别给 doc.body 所有既有子元素挂 subtree:true 监听（极易与第三方重绘面板冲突卡死）；
  // 既有元素已由启动时的 restoreRememberedBalls / scanFloatingElements 覆盖，仅监听后续新挂载的扩展根节点。

  const hadConnectedFrame = Boolean(myFrame && myFrame.isConnected && myFrame.parentNode);
  if (hadConnectedFrame) {
    runtime.frameObserver = new MutationObserver(() => {
      if (!myFrame.isConnected) {
        cleanup();
      }
    });
    runtime.frameObserver.observe(myFrame.parentNode, { childList: true, subtree: false });
  }

  // 低频保底心跳（5s）：主展开状态已由 ResizeObserver 驱动，心跳仅做零回流存活清理与低频兜底
  let hbTick = 0;
  runtime.heartbeatTimer = hostWin.setInterval(() => {
    if (hadConnectedFrame && !myFrame.isConnected) {
      cleanup();
      return;
    }
    if (doc.hidden) return;
    hbTick++;
    if (dockedItems.size > 0 && !runtime.isDiagOpen) {
      pruneDeadItems();
      // 若浏览器支持 ResizeObserver，仅对当前已展开项做低频收起兜底，避免全量同步回流
      syncExpandedStates({ onlyExpanded: Boolean(runtime.expandedResizeObserver) });
    }
    if (releasedElements.size > 0) {
      reconcileReleasedElements();
    }
    if (hasPendingRememberedBalls()) {
      restoreRememberedBalls();
    }
    if (hbTick % 2 === 0) {
      // 定期重新挂接已过期的根观察器；仅自动抓取模式执行全局扫描，记忆恢复模式不扩大收纳范围。
      if (shouldAutoDiscover() || hasPendingRememberedBalls()) {
        for (const rootNode of Array.from(doc.body?.children || [])) {
          watchExtensionRoot(rootNode);
        }
      }
      if (shouldAutoDiscover()) scanFloatingElements();
    }
  }, HEARTBEAT_INTERVAL_MS);

  // 已移除启动自动外联检查更新：仅在用户在「更新公告」面板手动点击「检查更新」时发起网络请求

  hostWin.__stGlassDockCleanup = cleanup;
  window.addEventListener('pagehide', cleanup);
  window.addEventListener('unload', cleanup);
  window.addEventListener('beforeunload', cleanup);
  if (typeof window.$ === 'function') {
    try {
      window.$(window).on('pagehide unload', cleanup);
    } catch (_) {}
  }
}

if (doc.readyState === 'loading') {
  doc.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
