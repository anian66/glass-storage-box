/**
 * 玻璃收纳盒 v2.3.0 (SillyTavern 悬浮球 & 灵动岛双模毛玻璃收纳框架 — ES Modules 入口)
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
import { onDiagWinError, onDiagRejection } from './modules/diagnostics.js';

// 若旧实例仍在运行，立即无损清理（支持热重载与重复加载防冲突）
if (typeof hostWin.__stGlassDockCleanup === 'function') {
  try {
    hostWin.__stGlassDockCleanup();
  } catch (_) {}
}

// 注册跨模块弱耦合渲染钩子
hooks.renderOrbIcon = renderOrbIcon;
hooks.renderItemIcon = renderItemIcon;

const HEARTBEAT_INTERVAL_MS = 5000;

export function cleanup() {
  if (runtime.isCleanedUp) return;
  runtime.isCleanedUp = true;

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
  runtime.bootTime = Date.now();
  runtime.restoreWindowUntil = runtime.bootTime + REMEMBERED_RESTORE_TIMEOUT_MS;
  runtime.preHidePrunedAfterTimeout = false;

  hydrateStateFromScriptVars();
  saveState(false);
  updatePreHideStyles();
  clearStaleParkedMarkers();
  injectStyles();
  buildUI();
  ensureExpandedResizeObserver();
  hydrateAndMigrateIconsFromIdb();

  const shouldAutoDiscover = () => state.rememberOnlyMode === false || !state.hasCompletedFirstScan;

  // 0ms 优先精准恢复「已记住的指纹」（O(N) 直查，不触发整页盲扫）
  restoreRememberedBalls({ force: true });

  if (shouldAutoDiscover()) {
    scanFloatingElements();
    if (dockedItems.size > 0) {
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
        if (ms >= 6000 || dockedItems.size > 0) {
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

  // 增量微批队列：仅对刚挂载的节点在下一帧 (<16ms) 做精准检测
  const pendingNodes = new Set();
  let pendingRaf = false;
  const flushPendingNodes = () => {
    pendingRaf = false;
    if (runtime.isCleanedUp || pendingNodes.size === 0) return;
    const batch = Array.from(pendingNodes);
    pendingNodes.clear();
    const beforeCount = dockedItems.size;
    runtime.isBatchDocking = true;
    try {
      for (const node of batch) {
        if (node && node.isConnected && !isElParked(node)) {
          inspectContainerElement(node);
        }
      }
    } catch (_) {
    } finally {
      runtime.isBatchDocking = false;
    }
    if (dockedItems.size !== beforeCount) {
      saveState();
      updatePreHideStyles();
      updateCounts();
      if (runtime.isOpen) flushDirtyIcons();
    }
  };
  const queueIncrementalInspect = (node) => {
    if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return;
    if (isHardForbiddenZone(node)) return;
    pendingNodes.add(node);
    if (!pendingRaf) {
      pendingRaf = true;
      hostWin.requestAnimationFrame(flushPendingNodes);
    }
  };

  // 短生命周期监听（30s + 频率与节点数双重熔断），防止第三方高频渲染容器拖死主线程
  const watchExtensionRoot = (rootNode) => {
    if (!rootNode || rootNode.nodeType !== 1 || rootNode.id === ROOT_ID) return;
    if (watchedExtRoots.has(rootNode) || isHardForbiddenZone(rootNode)) return;
    if (rootNode.id === 'sheld' || rootNode.id === 'chat' || rootNode.id === 'movingDivs') return;
    // 跳过已包含大量节点的既有大面板/页面主容器，避免挂上高开销 subtree 监听
    if (rootNode.childElementCount > 40) return;
    watchedExtRoots.add(rootNode);
    try {
      let winStart = 0;
      let hitCount = 0;
      const obs = new MutationObserver((muts) => {
        if (runtime.isCleanedUp || !rootNode.isConnected) {
          try { obs.disconnect(); } catch (_) {}
          extraObservers.delete(obs);
          return;
        }
        if (runtime.isInternalReparenting) return;
        const now = Date.now();
        if (now - winStart > 500) {
          winStart = now;
          hitCount = 1;
        } else if (++hitCount > 24) {
          // 500ms 内高频变动超过 24 次，自动熔断防止手机端卡死
          try { obs.disconnect(); } catch (_) {}
          extraObservers.delete(obs);
          return;
        }
        let inspectedInBatch = 0;
        for (const m of muts) {
          if (!m.addedNodes) continue;
          for (const added of m.addedNodes) {
            if (!added || added.nodeType !== 1) continue;
            if (++inspectedInBatch > 40) return;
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
      setManagedTimeout(() => {
        try { obs.disconnect(); } catch (_) {}
        extraObservers.delete(obs);
      }, 30000);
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
          // 对新挂载到顶层的扩展/脚本容器始终做一次轻量增量探测，避免默认 rememberOnlyMode 下新装插件彻底无法自动收纳
          queueIncrementalInspect(added);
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

  runtime.htmlObserver = new MutationObserver(onTopMutation);
  runtime.htmlObserver.observe(doc.documentElement, { childList: true, subtree: false });

  // 定向监听 #movingDivs 与 #sheld（绝不深入 #chat）
  for (const stContainerId of ['movingDivs', 'sheld']) {
    const cEl = doc.getElementById(stContainerId);
    if (cEl) {
      try {
        const cObs = new MutationObserver((muts) => {
          if (runtime.isCleanedUp) return;
          for (const m of muts) {
            if (!m.addedNodes) continue;
            for (const added of m.addedNodes) {
              if (!added || added.nodeType !== 1) continue;
              if (added.id === 'chat' || added.id === 'form_sheld' || added.id === 'send_form') continue;
              tryImmediateRebind(added);
              if (shouldAutoDiscover()) {
                queueIncrementalInspect(added);
              } else if (hasPendingRememberedBalls()) {
                scheduleRestoreRememberedBalls();
              }
            }
          }
        });
        cObs.observe(cEl, { childList: true, subtree: false });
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
    if (shouldAutoDiscover() && hbTick % 2 === 0) {
      scanFloatingElements();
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
