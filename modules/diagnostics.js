/**
 * diagnostics.js — 错误捕获（自身/第三方双池归因 + 敏感脱敏）、跨扩展冲突自检、「指哪查哪」点击探针、「8 秒暂停隔离测试」与报告导出引擎
 */
import {
  hostWin,
  doc,
  ROOT_ID,
  SCRIPT_VERSION,
  DIAG_MAX_ERRORS,
  DIAG_MAX_EXTERNAL_ERRORS,
  state,
  runtime,
  dom,
  dockedItems,
  releasedElements,
  diagRuntimeErrors,
  diagExternalErrors,
  saveState,
  updatePreHideStyles,
  getActiveOrbPosition,
  saveActiveOrbPosition,
  getViewportSize,
  getDeviceProfileKey,
  isPrimaryTouchDevice,
  escapeHtml,
  escapeAttr,
  setManagedTimeout,
} from './state.js';
import {
  isSavedBallCoveredByDocked,
  isElementExpandedPanel,
  restoreRememberedBalls,
  scanFloatingElements,
  getElementSignature,
  getTavernScriptEntries,
  findMatchingTavernScriptName,
  findMatchingExtensionDrawerTitle,
  extractExtensionDirName,
} from './scanner.js';
import {
  reparentTrippedSigs,
  hasFrameworkVdomMarker,
  getNativeReparentBlockReason,
  hasEmbeddedPopupOrPanel,
  resolveClickTarget,
  dispatchTapSequence,
  triggerOriginalElement,
  switchItemDockMode,
  parkEl,
  unparkEl,
  isElParked,
  pruneDeadItems,
  undockElement,
} from './dockEngine.js';
import { invokeAction } from '../src/core/serviceBridge.js';
import {
  collectEnvironmentInventory,
  attributeErrorToOwner,
  attributeDomNodeOwner,
  analyzePointHitStack,
  auditEnvironmentConflicts,
  NATIVE_CRITICAL_CONTROLS,
} from '../src/diagnostics/conflictSelfCheck.js';

const switchSubView = (...args) => invokeAction('ui:switchSubView', ...args);
const setPanelOpen = (...args) => invokeAction('ui:setPanelOpen', ...args);
const openManagementCenter = (...args) => invokeAction('ui:openManagementCenter', ...args);
const closeManagementCenter = (...args) => invokeAction('ui:closeManagementCenter', ...args);
const cancelPickMode = () => invokeAction('ui:cancelPickMode');
const positionOrbNow = () => invokeAction('ui:positionOrb');

const HUB_OVERLAY_ID = 'st-glass-dock-hub-overlay';
const DOCK_ORIGIN_RE = /(st_floating_dock|glass-storage-box|st-glass-dock|st-dock|modules\/(?:state|scanner|dockEngine|ui|diagnostics)\.js|src\/(?:core|adapters|scanners|services|ui|diagnostics)\/)/i;

let activeProbeDisposer = null;
let activeBypassDisposer = null;

/**
 * 脱敏敏感凭据、密钥、邮箱、本地用户路径与 URL 查询参数，防止导出诊断报告时泄露隐私。
 */
export function redactSensitiveText(raw) {
  if (raw == null) return '';
  let s = String(raw);
  // Bearer / Authorization tokens
  s = s.replace(/(Authorization\s*[:=]\s*Bearer\s+|Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED_TOKEN]');
  // 常见 API Key / GitHub / OpenAI / Anthropic / Slack / Google 密钥前缀
  s = s.replace(/\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{12,})\b/g, '[REDACTED_KEY]');
  // 键值对形式的敏感字段
  s = s.replace(/((?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|secret|password|passwd|cookie|session[_-]?id)\s*[:=]\s*['"]?)([^'"\s&,;\)\}]+)/gi, '$1[REDACTED]');
  // URL 内嵌账号密码与查询参数
  s = s.replace(/(https?:\/\/)([^\s/@]+):([^\s/@]+)@/gi, '$1[REDACTED_USER]:[REDACTED_PASS]@');
  s = s.replace(/(https?:\/\/[^\s?#]+)\?[^\s#)'"\]]+/gi, '$1?[REDACTED_QUERY]');
  // 邮箱地址
  s = s.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
  // 本地绝对路径（Windows / macOS / Linux 用户目录）
  s = s.replace(/[A-Za-z]:\\Users\\[^\\\s'"]+(?:\\[^\s'"]*)*/g, '[REDACTED_PATH]');
  s = s.replace(/\/(?:Users|home)\/[^/\s'"]+(?:\/[^\s'"]*)*/g, '[REDACTED_PATH]');
  return s;
}

export function sanitizeUserAgent(ua) {
  const s = String(ua || '');
  if (!s) return '';
  const platform = /iPhone|iPad|iPod/i.test(s)
    ? 'iOS'
    : (/Android/i.test(s) ? 'Android' : (/Macintosh|Mac OS X/i.test(s) ? 'macOS' : (/Windows/i.test(s) ? 'Windows' : 'OtherOS')));
  const browser = /Edg\//i.test(s)
    ? 'Edge'
    : (/Firefox\//i.test(s) ? 'Firefox' : (/Chrome\//i.test(s) ? 'Chrome' : (/Safari\//i.test(s) ? 'Safari' : 'Browser')));
  return `${platform} / ${browser}`;
}

export function sanitizeForExport(value, depth = 0) {
  if (depth > 8) return '[TRUNCATED]';
  if (typeof value === 'string') return redactSensitiveText(value);
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeForExport(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (/^(authorization|cookie|password|secret|token|apikey|api_key)$/i.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitizeForExport(v, depth + 1);
    }
  }
  return out;
}

function getAttributionHelpers() {
  return {
    rootId: ROOT_ID,
    hubOverlayId: HUB_OVERLAY_ID,
    findMatchingTavernScriptName,
    findMatchingExtensionDrawerTitle,
    extractExtensionDirName,
  };
}

export function buildLiveEnvironmentInventory() {
  return collectEnvironmentInventory({
    hostWin,
    doc,
    stContext: hostWin?.SillyTavern?.getContext?.() || null,
    tavernHelper: hostWin?.TavernHelper || null,
    scriptEntries: getTavernScriptEntries(),
  });
}

export function computeLiveOrbRect() {
  if (dom.orbEl) {
    try {
      const r = dom.orbEl.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }
    } catch (_) {}
  }
  const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
  const shape = state.appearance?.orbShape || 'squircle';
  const scale = Math.max(0.75, Math.min(1.45, Number(state.appearance?.orbScale) || 1));
  const dims = shape === 'bar'
    ? { w: Math.round(16 * scale), h: Math.round(38 * scale), margin: 0 }
    : (shape === 'bookmark'
      ? { w: Math.round(24 * scale), h: Math.round(38 * scale), margin: 0 }
      : (shape === 'circle'
        ? { w: Math.round(48 * scale), h: Math.round(48 * scale), margin: 10 }
        : { w: Math.round(46 * scale), h: Math.round(46 * scale), margin: 10 }));
  const pos = getActiveOrbPosition();
  const topPx = Math.max(10, Math.min(vh - dims.h - 10, Math.round(pos.topRatio * vh)));
  const leftPx = pos.side === 'left' ? dims.margin : Math.max(dims.margin, vw - dims.w - dims.margin);
  return {
    left: offsetLeft + leftPx,
    top: offsetTop + topPx,
    right: offsetLeft + leftPx + dims.w,
    bottom: offsetTop + topPx + dims.h,
    width: dims.w,
    height: dims.h,
  };
}

export function getEnvironmentAuditOptionsSnapshot() {
  const { vw, vh } = getViewportSize();
  return {
    doc,
    hostWin,
    orbRect: computeLiveOrbRect(),
    viewport: { vw, vh },
    rootId: ROOT_ID,
    hubOverlayId: HUB_OVERLAY_ID,
    preHideStyleEl: dom.preHideStyleEl,
    isPickMode: Boolean(runtime.isPickMode),
    pickSuppressUntil: Number(runtime.pickSuppressUntil || 0),
    reparentTrippedSigs,
    inventory: buildLiveEnvironmentInventory(),
    helpers: getAttributionHelpers(),
  };
}

/**
 * 来源判定：区分「与玻璃收纳盒自身或已收纳节点直接相关的报错」与「页面其他第三方扩展/脚本自身抛出的报错」。
 */
export function isDockRelatedError(filename = '', stack = '', message = '') {
  const combined = `${filename}\n${stack}\n${message}`;
  if (DOCK_ORIGIN_RE.test(combined)) return true;
  for (const [sig, item] of dockedItems.entries()) {
    const id = item?.el?.id;
    if (id && id.length >= 4 && combined.includes(id)) return true;
    if (sig && sig.length >= 6 && combined.includes(sig)) return true;
  }
  return false;
}

export function recordDiagError(code, scope, message, err = null, extra = null) {
  try {
    const rawStack = err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : '';
    const rawMsg = err && err.message ? String(err.message) : String(message || 'Unknown error');
    const entry = {
      ts: Date.now(),
      time: new Date().toISOString(),
      code: String(code || 'ERR_RUNTIME_EXCEPTION'),
      scope: String(scope || 'dock'),
      message: redactSensitiveText(rawMsg).slice(0, 260),
      stack: redactSensitiveText(rawStack).slice(0, 800),
      extra: extra ? sanitizeForExport(extra) : null,
    };
    diagRuntimeErrors.push(entry);
    if (diagRuntimeErrors.length > DIAG_MAX_ERRORS) {
      diagRuntimeErrors.splice(0, diagRuntimeErrors.length - DIAG_MAX_ERRORS);
    }
    syncDiagBadge();
  } catch (_) {}
}

/**
 * 记录其他第三方扩展/脚本自身报错（独立池、同源去重合并、不点亮收纳盒红点，专用于自检时帮用户定位哪个外部脚本崩了）。
 */
export function recordExternalScriptError(filename = '', message = '', stack = '', loc = '') {
  try {
    const inventory = buildLiveEnvironmentInventory();
    const owner = attributeErrorToOwner({ filename, stack, message }, inventory);
    if (owner.kind === 'sillytavern-core') return;
    const cleanMsg = redactSensitiveText(String(message || 'Script error')).slice(0, 220);
    if (!cleanMsg || cleanMsg === 'ResizeObserver loop completed with undelivered notifications.' || cleanMsg === 'ResizeObserver loop limit exceeded') {
      return;
    }
    const cleanLoc = redactSensitiveText(String(loc || filename || '')).slice(0, 180);
    const cleanStack = redactSensitiveText(String(stack || '').split('\n').slice(0, 4).join('\n')).slice(0, 500);
    const existing = diagExternalErrors.find((e) => e.ownerLabel === owner.label && e.message === cleanMsg);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.time = new Date().toISOString();
      return;
    }
    diagExternalErrors.push({
      time: new Date().toISOString(),
      ownerKind: owner.kind,
      ownerId: owner.id,
      ownerLabel: owner.label,
      message: cleanMsg,
      location: cleanLoc,
      stack: cleanStack,
      count: 1,
    });
    if (diagExternalErrors.length > DIAG_MAX_EXTERNAL_ERRORS) {
      diagExternalErrors.splice(0, diagExternalErrors.length - DIAG_MAX_EXTERNAL_ERRORS);
    }
  } catch (_) {}
}

export function onDiagWinError(ev) {
  if (runtime.isCleanedUp) return;
  try {
    const msg = ev?.message || 'Script error';
    const file = ev?.filename || '';
    const stack = ev?.error?.stack ? String(ev.error.stack) : '';
    const loc = file ? `${redactSensitiveText(file)}:${ev?.lineno || 0}:${ev?.colno || 0}` : '';
    if (isDockRelatedError(file, stack, msg)) {
      recordDiagError('ERR_PAGE_RUNTIME', 'window.error', msg, ev?.error || null, { location: loc });
    } else {
      recordExternalScriptError(file, msg, stack, loc);
    }
  } catch (_) {}
}

export function onDiagRejection(ev) {
  if (runtime.isCleanedUp) return;
  try {
    const reason = ev?.reason;
    const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
    const stack = reason && reason.stack ? String(reason.stack) : '';
    if (isDockRelatedError('', stack, msg)) {
      recordDiagError('ERR_PROMISE_REJECTION', 'unhandledrejection', msg, reason instanceof Error ? reason : null);
    } else {
      recordExternalScriptError('', msg, stack, '');
    }
  } catch (_) {}
}

export function getDiagIssueKey(issue) {
  if (!issue) return '';
  return `${issue.code || ''}::${issue.sig || ''}::${issue.ownerLabel || ''}`;
}

export function isDiagIssueDismissed(issue) {
  if (!issue) return false;
  return Boolean(runtime.dismissedDiagKeys && runtime.dismissedDiagKeys.has(getDiagIssueKey(issue)));
}

export function syncDiagBadge() {
  if (!dom.diagBtn) return;
  const activeIssues = runtime.lastDiagResult && Array.isArray(runtime.lastDiagResult.issues)
    ? runtime.lastDiagResult.issues.filter((x) => !isDiagIssueDismissed(x))
    : null;
  const hasErr = activeIssues
    ? activeIssues.some((x) => x.severity === 'error')
    : diagRuntimeErrors.length > 0;
  const hasWarn = Boolean(activeIssues && activeIssues.some((x) => x.severity === 'warn'));
  dom.diagBtn.classList.toggle('has-diag-error', hasErr);
  dom.diagBtn.classList.toggle('has-diag-warn', !hasErr && hasWarn);
}

export function autoRefreshQuietDiagBadge() {
  if (runtime.isCleanedUp) return;
  const hadBadgeOrErrors =
    diagRuntimeErrors.length > 0 ||
    Boolean(dom.diagBtn?.classList?.contains?.('has-diag-error')) ||
    Boolean(dom.diagBtn?.classList?.contains?.('has-diag-warn')) ||
    Boolean(runtime.lastDiagResult?.issues?.some?.((x) => x.severity === 'error' || x.severity === 'warn'));
  if (!hadBadgeOrErrors) return;
  try {
    runDiagnosticScan({ autoQuiet: true });
  } catch (_) {}
}

// ==================== 内置跨扩展冲突自检与节点快照引擎 ====================

export function describeElSnapshot(el) {
  if (!el || el.nodeType !== 1) return { connected: false };
  let cs = null;
  let rect = { width: 0, height: 0, left: 0, top: 0 };
  try { cs = hostWin.getComputedStyle(el); } catch (_) {}
  try { rect = el.getBoundingClientRect(); } catch (_) {}
  const cls = typeof el.className === 'string' ? el.className.trim().slice(0, 120) : '';
  const parent = el.parentElement;
  return {
    connected: Boolean(el.isConnected),
    tag: el.tagName,
    id: el.id || '',
    className: cls,
    parentTag: parent ? `${parent.tagName}${parent.id ? '#' + parent.id : ''}` : '',
    inShadow: Boolean(el.getRootNode && el.getRootNode() !== doc),
    attrs: {
      parked: el.getAttribute('data-st-dock-parked'),
      open: el.getAttribute('data-st-dock-open'),
      reparented: el.getAttribute('data-st-dock-reparented'),
    },
    rect: {
      w: Math.round(rect.width || 0),
      h: Math.round(rect.height || 0),
      x: Math.round(rect.left || 0),
      y: Math.round(rect.top || 0),
    },
    computed: cs ? {
      display: cs.display,
      visibility: cs.visibility,
      opacity: cs.opacity,
      position: cs.position,
      pointerEvents: cs.pointerEvents,
      clipPath: cs.clipPath || cs.webkitClipPath || '',
      zIndex: cs.zIndex,
    } : null,
  };
}

export function runDiagnosticScan(scanOpts = {}) {
  const issues = [];
  const itemsSummary = [];
  const { vw, vh } = getViewportSize();
  const inventory = buildLiveEnvironmentInventory();
  const helpers = getAttributionHelpers();

  // 1. 逐项扫描已收纳悬浮窗（附带精准扩展/脚本来源归因）
  for (const [sig, item] of dockedItems.entries()) {
    const el = item.el;
    const label = item.labelEl?.textContent || sig;
    const snap = describeElSnapshot(el);
    const owner = el ? attributeDomNodeOwner(el, inventory, helpers) : { label: '未知来源', kind: 'unknown' };
    itemsSummary.push({
      sig,
      label,
      ownerLabel: owner.label,
      dockMode: item.dockMode,
      userMode: state.itemModes?.[sig] || 'auto',
      expandedOpen: Boolean(item.expandedOpen),
      lastTriggerTrace: item.lastTriggerTrace || null,
      snapshot: snap,
    });

    if (!el || !el.isConnected) {
      issues.push({
        severity: 'error',
        code: 'ERR_NODE_DISCONNECTED',
        title: `「${label}」的原按钮不见了`,
        sig,
        targetName: label,
        ownerLabel: owner.label,
        reason: '这个小插件刚刚被关掉、删掉，或者自己刷新变了样子，盒子暂时找不到它。',
        solution: '点下面「一键修复」让盒子重新找一下；如果还是不行，刷新一下页面就行。',
        fixAction: 'rescan-item',
        snippet: JSON.stringify({ sig, owner: owner.label, dockMode: item.dockMode, snapshot: snap }, null, 2),
      });
      continue;
    }

    if (item.dockMode === 'reparent') {
      const inStage = Boolean(item.stageEl && item.stageEl.contains(el));
      if (!inStage) {
        issues.push({
          severity: 'error',
          code: 'ERR_REPARENT_DETACHED',
          title: `「${label}」自己跑出格子啦`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: `这个图标原本直接放进了盒子里，但【${owner.label}】又悄悄把它拉回别处了，所以盒子里变空、点不动。`,
          solution: '点下面「一键修复」换用更稳的「影子代点」方式就行，不会再乱跑。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, owner: owner.label, dockMode: 'reparent', inStage, snapshot: snap }, null, 2),
        });
      }

      const clipVal = String(snap.computed?.clipPath || '');
      const inlinePe = el.style?.getPropertyValue?.('pointer-events') || '';
      const inlinePePrio = el.style?.getPropertyPriority?.('pointer-events') || '';
      const hasParkedClass = el.classList?.contains?.('st-dock-parked');
      let hasInteractiveChild = false;
      if (inlinePe === 'none' && !clipVal.includes('100%') && snap.attrs.parked !== '1' && !hasParkedClass) {
        try {
          const innerTarget = resolveClickTarget(el);
          if (innerTarget && innerTarget !== el) {
            const ics = hostWin.getComputedStyle(innerTarget);
            if (ics && ics.pointerEvents !== 'none') hasInteractiveChild = true;
          }
        } catch (_) {}
      }
      const isActuallyLockedByDock =
        clipVal.includes('100%') ||
        snap.attrs.parked === '1' ||
        hasParkedClass ||
        (inlinePe === 'none' && inlinePePrio === 'important' && !hasInteractiveChild);
      if (isActuallyLockedByDock) {
        issues.push({
          severity: 'error',
          code: 'ERR_PREHIDE_CLIP_CONFLICT',
          title: `「${label}」被隐身罩住啦，暂时点不动`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: '盒子的隐藏保护还没解开，把这个图标罩住了，所以看起来隐身或者点了没反应。',
          solution: '点下面「一键修复」，马上就能帮它解锁。',
          fixAction: 'fix-reparent-clip',
          snippet: JSON.stringify({
            sig,
            owner: owner.label,
            clipPath: snap.computed?.clipPath,
            inlinePointerEvents: inlinePe,
            pointerEvents: snap.computed?.pointerEvents,
            attrs: snap.attrs,
            preHideCssRule: el.id ? `#${el.id}` : '(no id)',
          }, null, 2),
        });
      }

      if (hasFrameworkVdomMarker(el) || snap.inShadow) {
        issues.push({
          severity: 'error',
          code: 'ERR_VDOM_REPARENT_RISK',
          title: `「${label}」比较娇气，不适合直接搬进盒子`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: `【${owner.label}】使用了现代前端虚拟节点或隔离容器，直接搬走原按钮容易点不开、样子变乱甚至报错。`,
          solution: '强烈建议点下面「一键修复」，改成更安全的「影子代点」方式。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, owner: owner.label, inShadow: snap.inShadow, vdom: true, snapshot: snap }, null, 2),
        });
      }

      if (hasEmbeddedPopupOrPanel(el)) {
        issues.push({
          severity: 'warn',
          code: 'ERR_EMBEDDED_PANEL_CLIPPED',
          title: `「${label}」点开时窗口可能会被盒子挡住`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: '这个按钮和它的大窗口是连在一起的，直接塞进小格子里，展开时容易被切掉一半。',
          solution: '点下面「一键修复」改成「影子代点」，这样窗口就能完整展开啦。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, owner: owner.label, childrenCount: el.children?.length || 0, snapshot: snap }, null, 2),
        });
      }
    } else {
      // mirror 模式检查
      if (item.expandedOpen && (snap.attrs.parked === '1' || snap.computed?.pointerEvents === 'none')) {
        issues.push({
          severity: 'error',
          code: 'ERR_PARKED_POINTER_LOCK',
          title: `「${label}」已经打开，但被挡住点不了`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: '这个插件的窗口已经弹出来了，但盒子忘了放开点击权限，所以暂时操作不了。',
          solution: '点下面「一键修复」立刻解锁；如果还不行，可以把它移出盒子单独用。',
          fixAction: 'unpark-item',
          snippet: JSON.stringify({ sig, owner: owner.label, expandedOpen: item.expandedOpen, snapshot: snap }, null, 2),
        });
      }

      if (snap.computed?.display === 'none' && !item.expandedOpen) {
        issues.push({
          severity: 'warn',
          code: 'WARN_ORIGINAL_DISPLAY_NONE',
          title: `「${label}」现在自己藏起来了`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: `【${owner.label}】把自己的按钮藏起来了（可能是还没开，或者只在进入聊天页才出现），所以点它可能没反应。`,
          solution: '可以先点「测试点击」试试能不能叫醒它，或者去对应扩展/脚本设置里看看是不是关掉了。',
          fixAction: null,
          snippet: JSON.stringify({ sig, owner: owner.label, snapshot: snap }, null, 2),
        });
      }

      const innerBtn = el.tagName !== 'BUTTON' && el.tagName !== 'A'
        ? el.querySelector?.('button:not([disabled]), a[href], [role="button"]')
        : null;
      if (innerBtn && (el.children?.length || 0) > 1) {
        const reparentBlockReason = getNativeReparentBlockReason(
          el, sig, item.hostId, item.isIsland, item.autoPreset, 'reparent'
        );
        issues.push({
          severity: 'info',
          code: 'INFO_MULTI_INTERACTIVE_CHILDREN',
          title: `「${label}」里面藏着不止一个小按钮（正常小提醒）`,
          sig,
          targetName: label,
          ownerLabel: owner.label,
          reason: '这个图标里面有好几个能点的地方，平时一般都能正常打开，只是偶尔可能点偏（比如点成关闭或静音）。',
          solution: reparentBlockReason
            ? `如果平时点开都正常，直接忽略就行。当前节点保持镜像代理：${reparentBlockReason}。`
            : '如果平时点开都正常，直接忽略就行；如需调整可在单项编辑「✎」里手动切换模式。',
          fixAction: null,
          snippet: JSON.stringify({
            sig,
            owner: owner.label,
            outerTag: el.tagName,
            innerBtnTag: innerBtn.tagName,
            innerBtnId: innerBtn.id || '',
            innerBtnClass: typeof innerBtn.className === 'string' ? innerBtn.className : '',
            reparentBlockReason,
          }, null, 2),
        });
      }
    }

    if (item.lastTriggerTrace && item.lastTriggerTrace.liveTestNoResponse) {
      const reparentBlockReason = item.dockMode === 'reparent'
        ? ''
        : getNativeReparentBlockReason(el, sig, item.hostId, item.isIsland, item.autoPreset, 'reparent');
      const fixAction = item.dockMode === 'reparent'
        ? 'switch-mirror'
        : (reparentBlockReason ? 'release-item' : 'switch-reparent');
      issues.push({
        severity: 'error',
        code: 'ERR_CLICK_NO_VISIBLE_RESPONSE',
        title: `「${label}」刚才试着点了一下，好像没反应`,
        sig,
        targetName: label,
        ownerLabel: owner.label,
        reason: `用现在的「${item.dockMode === 'reparent' ? '直接放进盒子里' : '镜像代理'}」方式点完【${owner.label}】后，屏幕上没有检测到窗口变化。模拟点击不等于真实手指点击，部分插件会要求事件直接命中内部画布或原始按钮。`,
        solution: item.dockMode === 'reparent'
          ? '可以先切回「镜像代理」再测一次；如果仍无响应，使用「移出恢复」让原悬浮窗回到桌面。'
          : (reparentBlockReason
            ? `当前不允许安全地改成原生直移（${reparentBlockReason}）。建议点「移出恢复此项」恢复原悬浮窗，避免继续隐藏一个无法可靠代点的按钮。`
            : '可以点「一键修复」切换为「原生直移」再测试；若仍无响应，再移出恢复。'),
        fixAction,
        snippet: JSON.stringify({ sig, owner: owner.label, trace: item.lastTriggerTrace, snapshot: snap, reparentBlockReason }, null, 2),
      });
    }
  }

  // 2. 检测新旧双开冲突（自动点名酒馆助手里的旧版脚本名）与第三方收纳盒共存冲突
  let rootCount = 0;
  try {
    rootCount = doc.querySelectorAll ? doc.querySelectorAll(`#${ROOT_ID}`).length : 0;
  } catch (_) {}
  const legacyScriptHit = inventory.tavernScripts.find((s) =>
    s.enabled !== false && (
      /玻璃收纳盒|glass\s*storage\s*box/i.test(s.name) ||
      (typeof s.content === 'string' && s.content.includes('st-glass-dock-root'))
    )
  );
  if (rootCount > 1 || runtime.legacyDualScriptDetected || legacyScriptHit) {
    const legacyNameHint = legacyScriptHit ? `（已定位到酒馆助手脚本：「${legacyScriptHit.name}」）` : '';
    issues.push({
      severity: 'error',
      code: 'ERR_DUPLICATE_SELF_INSTANCE',
      title: `检测到「玻璃收纳盒」旧版脚本与新版扩展同时开着${legacyNameHint}`,
      sig: '',
      targetName: legacyScriptHit ? `酒馆助手脚本「${legacyScriptHit.name}」` : '全局环境',
      ownerLabel: legacyScriptHit ? `酒馆助手脚本「${legacyScriptHit.name}」` : '新旧双开冲突',
      reason: '同时开启了酒馆助手里的旧版收纳盒脚本和顶部扩展版，两边一起抢同一个按钮会导致显示错乱或按键消失。',
      solution: `请去「酒馆助手 (TavernHelper)」里关掉或删掉旧版脚本${legacyScriptHit ? `「${legacyScriptHit.name}」` : ''}，只保留顶部扩展版并刷新页面。`,
      fixAction: null,
      snippet: JSON.stringify({
        rootCount,
        legacyDualScriptDetected: Boolean(runtime.legacyDualScriptDetected),
        matchedLegacyScript: legacyScriptHit ? legacyScriptHit.name : null,
      }, null, 2),
    });
  }

  const stMateCapsuleEl = (() => {
    try {
      return doc.getElementById?.('stm-float-capsule') || doc.querySelector?.('.stm-float-capsule') || null;
    } catch (_) {
      return null;
    }
  })();
  if (stMateCapsuleEl) {
    issues.push({
      severity: 'info',
      code: 'INFO_STMATE_COEXIST_READY',
      title: '已自动开启与「SillyTavern 伴侣 (st-mate)」双开协同兼容',
      sig: '',
      targetName: 'SillyTavern 伴侣 (st-mate)',
      ownerLabel: '第三方扩展「SillyTavern 伴侣 (st-mate)」',
      reason: '已建立双向防误吸与事件豁免握手：伴侣负责翻楼与输入框底栏收纳，玻璃收纳盒负责页面悬浮球收纳；同侧边缘已自动错位避让，展开伴侣工作台或纯享阅读时悬浮球会自动让位。',
      solution: '无需卸载任一插件即可稳定共存；想把某个悬浮球转交给另一边时，在当前收纳盒点「移出 / 放出」即可自由流转。',
      fixAction: null,
      snippet: JSON.stringify({
        coexistMode: 'st-mate-handshake-active',
        capsuleHidden: Boolean(stMateCapsuleEl.hidden),
        dockOpen: Boolean(doc.body?.classList?.contains?.('stm-dock-open')),
        pureReading: Boolean(doc.body?.classList?.contains?.('stm-pure-reading')),
      }, null, 2),
    });
  }

  const conflictBoxes = [];
  for (const sel of ['.edge-panel-root', '#capture-mode-overlay', '#st-dock-manager', '.floating-dock-root']) {
    try {
      const found = doc.querySelector(sel);
      if (found && found.id !== ROOT_ID) {
        const boxOwner = attributeDomNodeOwner(found, inventory, helpers);
        conflictBoxes.push({ selector: sel, owner: boxOwner.label });
      }
    } catch (_) {}
  }
  if (conflictBoxes.length > 0) {
    const ownerStr = Array.from(new Set(conflictBoxes.map((b) => b.owner))).join('、');
    issues.push({
      severity: 'warn',
      code: 'ERR_THIRD_PARTY_DOCK_CONFLICT',
      title: `发现另一个未适配收纳插件也在同时运行（${ownerStr}）`,
      sig: '',
      targetName: ownerStr,
      ownerLabel: conflictBoxes[0].owner,
      reason: `同时开了多个悬浮球收纳插件（${ownerStr}），两边一起抢同一个小图标，容易闪烁、消失或者点不开。`,
      solution: '建议只留一个收纳盒，或者在另一个收纳插件里把冲突的图标放行。',
      fixAction: null,
      snippet: JSON.stringify({ conflictBoxes }, null, 2),
    });
  }

  // 3. 运行跨扩展/脚本/主题深度冲突自检（原生按键遮挡、误隐藏、透明点击劫持层、样式互抢、第三方报错归因）
  const envAudit = auditEnvironmentConflicts({
    doc,
    hostWin,
    orbRect: computeLiveOrbRect(),
    viewport: { vw, vh },
    rootId: ROOT_ID,
    hubOverlayId: HUB_OVERLAY_ID,
    preHideStyleEl: dom.preHideStyleEl,
    dockedItems,
    isPickMode: Boolean(runtime.isPickMode),
    pickSuppressUntil: Number(runtime.pickSuppressUntil || 0),
    reparentTrippedSigs,
    externalErrors: diagExternalErrors,
    inventory,
    helpers,
  });
  for (const envIssue of envAudit.issues) {
    issues.push(envIssue);
  }

  // 4. 检测已记住但未能恢复的悬浮窗
  const missingSaved = [];
  for (const [sig, fp] of Object.entries(state.savedBalls || {})) {
    if (state.ignored.includes(sig) || isSavedBallCoveredByDocked(sig, fp)) continue;
    missingSaved.push({ sig, label: state.customLabels[sig] || fp?.label || sig, elementId: fp?.elementId || '' });
  }
  if (missingSaved.length > 0) {
    issues.push({
      severity: 'info',
      code: 'ERR_RESTORE_MISSING',
      title: `有 ${missingSaved.length} 个以前收过的图标，这回没找到`,
      sig: missingSaved[0].sig,
      targetName: missingSaved.map((m) => m.label).slice(0, 3).join('、'),
      ownerLabel: '历史记忆记录',
      reason: '这几个插件可能在这台设备上没开、已经卸载，或者更新后换了名字。',
      solution: '如果它还在屏幕外面飘着，点顶部「+」重新收一次就行；如果已经不用了，点「一键修复」清理掉旧记录。',
      fixAction: 'prune-missing-saved',
      snippet: JSON.stringify(missingSaved.slice(0, 8), null, 2),
    });
  }

  // 4.5 无实时冲突/故障时自动消隐已恢复的历史偶发报错与已完成探针卡片
  const hasLiveDomFault = issues.some((i) => i.severity === 'error' || i.severity === 'warn');
  if (!hasLiveDomFault) {
    if (diagRuntimeErrors.length > 0) {
      const newestTs = diagRuntimeErrors.reduce((mx, e) => Math.max(mx, Number(e?.ts || 0)), 0);
      if (scanOpts.clearIfHealthy || scanOpts.autoQuiet || newestTs === 0 || (Date.now() - newestTs >= 1800)) {
        diagRuntimeErrors.length = 0;
      }
    }
    if (runtime.lastPointProbeResult && (runtime.lastPointProbeResult.fixed || !runtime.lastPointProbeResult.isDockFault)) {
      runtime.lastPointProbeResult = null;
    }
    if (
      runtime.lastIsolationTest &&
      runtime.lastIsolationTest.outcome &&
      runtime.lastIsolationTest.outcome !== 'pending-feedback' &&
      runtime.lastIsolationTest.outcome !== 'fixed-when-paused'
    ) {
      runtime.lastIsolationTest = null;
    }
  }

  // 5. 汇总玻璃收纳盒自身捕获到的运行时异常
  if (diagRuntimeErrors.length > 0) {
    const recent = diagRuntimeErrors.slice(-5).reverse();
    issues.push({
      severity: 'error',
      code: 'ERR_RUNTIME_EXCEPTION',
      title: `收纳盒记录到 ${diagRuntimeErrors.length} 条相关运行异常`,
      sig: '',
      targetName: recent[0].scope,
      ownerLabel: '玻璃收纳盒或关联节点',
      reason: `最新一条提示：${recent[0].message}`,
      solution: '点上面的「复制完整自检报告发给作者」，直接发给作者排查就行，不用自己折腾。',
      fixAction: null,
      snippet: recent.map((e) => `[${e.time}] (${e.code} @ ${e.scope}) ${e.message}${e.extra?.location ? ' @ ' + e.extra.location : ''}${e.stack ? '\n' + e.stack : ''}`).join('\n---\n'),
    });
  }

  const result = {
    scannedAt: new Date().toISOString(),
    version: SCRIPT_VERSION,
    env: {
      userAgent: sanitizeUserAgent(hostWin.navigator?.userAgent || ''),
      viewport: `${vw}x${vh}`,
      deviceProfile: getDeviceProfileKey(),
      lastPointerType: runtime.lastUserPointerType || (isPrimaryTouchDevice() ? 'touch' : 'mouse'),
      isTouch: isPrimaryTouchDevice(),
      dockedCount: dockedItems.size,
      rememberedCount: Object.keys(state.savedBalls || {}).length,
      releasedCount: releasedElements.size,
      rememberOnlyMode: state.rememberOnlyMode !== false,
    },
    inventorySummary: envAudit.inventorySummary,
    pointProbe: runtime.lastPointProbeResult || null,
    isolationTest: runtime.lastIsolationTest || null,
    issues,
    itemsSummary,
    runtimeErrors: diagRuntimeErrors.slice(-10),
    externalErrors: diagExternalErrors.slice(-10),
  };
  runtime.lastDiagResult = result;
  syncDiagBadge();
  return result;
}

function relocateOrbToSafePosition() {
  const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
  const pos = getActiveOrbPosition();
  const curOrb = computeLiveOrbRect();
  const w = curOrb.width || 24;
  const h = curOrb.height || 38;
  const shape = state.appearance?.orbShape || 'squircle';
  const margin = (shape === 'bar' || shape === 'bookmark') ? 0 : 10;
  const leftPx = pos.side === 'left' ? (offsetLeft + margin) : (offsetLeft + Math.max(margin, vw - w - margin));

  const avoidRects = [];
  try {
    const stmCap = doc.getElementById?.('stm-float-capsule') || doc.querySelector?.('.stm-float-capsule');
    const sr = stmCap && !stmCap.hidden ? stmCap.getBoundingClientRect?.() : null;
    if (sr && sr.width >= 8 && sr.height >= 8) avoidRects.push(sr);
  } catch (_) {}
  for (const ctrl of NATIVE_CRITICAL_CONTROLS) {
    try {
      const nodes = Array.from(doc.querySelectorAll(ctrl.selector)).slice(0, 3);
      for (const n of nodes) {
        const r = n.getBoundingClientRect?.();
        if (r && r.width >= 8 && r.height >= 8) avoidRects.push(r);
      }
    } catch (_) {}
  }

  let topSafeMin = 14;
  try {
    const topCandidates = [
      doc.getElementById('top-bar'),
      doc.getElementById('top-settings-holder'),
      ...(doc.querySelectorAll ? Array.from(doc.querySelectorAll('#top-settings-holder .drawer-icon, #top-bar .drawer-icon')).slice(0, 14) : []),
    ];
    for (const tc of topCandidates) {
      const tr = tc?.getBoundingClientRect?.();
      if (tr && tr.width >= 8 && tr.height >= 14 && tr.height <= 96 && (tr.bottom - offsetTop) <= 120) {
        topSafeMin = Math.max(topSafeMin, Math.round(tr.bottom - offsetTop + 8));
      }
    }
  } catch (_) {}

  const candidates = [0.48, 0.56, 0.40, 0.64, 0.34, 0.70, 0.28];
  let chosen = 0.50;
  for (const ratio of candidates) {
    if (Math.abs(ratio - pos.topRatio) < 0.04) continue;
    const topPx = offsetTop + Math.max(topSafeMin, Math.min(vh - h - 14, Math.round(ratio * vh)));
    const testRect = { left: leftPx, right: leftPx + w, top: topPx, bottom: topPx + h };
    const hit = avoidRects.some((ar) =>
      Math.min(testRect.right, ar.right) - Math.max(testRect.left, ar.left) > 0 &&
      Math.min(testRect.bottom, ar.bottom) - Math.max(testRect.top, ar.top) > 0
    );
    if (!hit) {
      chosen = ratio;
      break;
    }
  }

  saveActiveOrbPosition(pos.side, chosen);
  saveState();
  positionOrbNow();
  return true;
}

function whitelistAndRestoreNode(el, explicitSig = '') {
  let changed = false;
  if (explicitSig && dockedItems.has(explicitSig)) {
    undockElement(explicitSig, true);
    changed = true;
  }
  if (el && el.nodeType === 1) {
    for (const [sig, item] of Array.from(dockedItems.entries())) {
      if (item.el === el || item.el?.contains?.(el) || el.contains?.(item.el)) {
        undockElement(sig, true);
        changed = true;
      }
    }
    unparkEl(el);
    el.removeAttribute('data-st-dock-parked');
    el.classList.remove('st-dock-parked');
    const sig = getElementSignature(el);
    if (sig && !state.ignored.includes(sig)) {
      state.ignored.push(sig);
      changed = true;
    }
    if (el.id && state.savedBalls) {
      for (const [s, fp] of Object.entries(state.savedBalls)) {
        if (fp?.elementId === el.id || s.includes(`#${el.id}`)) {
          delete state.savedBalls[s];
          if (!state.ignored.includes(s)) state.ignored.push(s);
          changed = true;
        }
      }
    }
  }
  if (changed) {
    saveState();
    updatePreHideStyles();
  }
  return changed;
}

export function applyDiagnosticFix(issue) {
  if (!issue || !issue.fixAction) return false;
  const item = issue.sig ? dockedItems.get(issue.sig) : null;
  try {
    if (issue.fixAction === 'relocate-orb-safe') {
      const ok = relocateOrbToSafePosition();
      if (ok && runtime.lastPointProbeResult?.fixAction === 'relocate-orb-safe') {
        runtime.lastPointProbeResult.fixed = true;
      }
      return ok;
    }
    if (issue.fixAction === 'reset-pick-mode') {
      cancelPickMode();
      runtime.isPickMode = false;
      runtime.pickSuppressUntil = 0;
      if (runtime.lastPointProbeResult?.fixAction === 'reset-pick-mode') {
        runtime.lastPointProbeResult.fixed = true;
      }
      return true;
    }
    if (issue.fixAction === 'unpark-and-whitelist-native') {
      let fixedCount = 0;
      const nodes = doc.querySelectorAll
        ? Array.from(doc.querySelectorAll('#top-settings-holder .st-dock-parked, #top-settings-holder [data-st-dock-parked="1"], #top-bar .st-dock-parked, #top-bar [data-st-dock-parked="1"], #form_sheld .st-dock-parked, #form_sheld [data-st-dock-parked="1"], #send_form .st-dock-parked, #send_form [data-st-dock-parked="1"], .popup .st-dock-parked, .popup [data-st-dock-parked="1"], #dialogue_popup .st-dock-parked, #dialogue_popup [data-st-dock-parked="1"], #options .st-dock-parked, #extensionsMenu .st-dock-parked'))
        : [];
      for (const n of nodes) {
        whitelistAndRestoreNode(n);
        fixedCount++;
      }
      if (Array.isArray(issue.targetElementIds)) {
        for (const id of issue.targetElementIds) {
          const target = id ? doc.getElementById(id) : null;
          if (target) {
            whitelistAndRestoreNode(target);
            fixedCount++;
          }
        }
      }
      saveState();
      updatePreHideStyles();
      return fixedCount > 0;
    }
    if (issue.fixAction === 'unpark-and-whitelist-target') {
      const targetEl = issue.targetElementId ? doc.getElementById(issue.targetElementId) : null;
      const ok = whitelistAndRestoreNode(targetEl, issue.targetSig || issue.sig || '');
      if (ok && runtime.lastPointProbeResult) runtime.lastPointProbeResult.fixed = true;
      return ok;
    }
    if (issue.fixAction === 'switch-mirror' && item) {
      const switched = switchItemDockMode(item, 'mirror');
      if (!switched) return false;
      if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
      return true;
    }
    if (issue.fixAction === 'switch-reparent' && item) {
      const switched = switchItemDockMode(item, 'reparent');
      if (!switched) return false;
      if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
      return true;
    }
    if (issue.fixAction === 'release-item' && item) {
      undockElement(issue.sig, true);
      reparentTrippedSigs.delete(issue.sig);
      return !dockedItems.has(issue.sig);
    }
    if (issue.fixAction === 'fix-reparent-clip' && item && item.el) {
      updatePreHideStyles();
      unparkEl(item.el);
      item.el.removeAttribute('data-st-dock-parked');
      item.el.classList.remove('st-dock-parked');
      item.el.style.removeProperty('clip-path');
      item.el.style.removeProperty('-webkit-clip-path');
      item.el.style.removeProperty('pointer-events');
      return true;
    }
    if (issue.fixAction === 'unpark-item' && item && item.el) {
      unparkEl(item.el);
      return true;
    }
    if (issue.fixAction === 'rescan-item') {
      pruneDeadItems();
      restoreRememberedBalls({ force: true });
      scanFloatingElements();
      return true;
    }
    if (issue.fixAction === 'prune-missing-saved') {
      let removed = 0;
      for (const [s, fp] of Object.entries(state.savedBalls || {})) {
        if (state.ignored.includes(s) || isSavedBallCoveredByDocked(s, fp)) continue;
        delete state.savedBalls[s];
        removed++;
      }
      if (removed > 0) {
        saveState();
        updatePreHideStyles();
      }
      return removed > 0;
    }
  } catch (err) {
    recordDiagError('ERR_AUTO_FIX_FAILED', 'applyDiagnosticFix', `自动修复 ${issue.code} 失败`, err, { sig: issue.sig });
  }
  return false;
}

// ==================== 交互式排障工具 1：「指哪查哪」屏幕点击冲突探针 ====================

function reopenDiagnosticSurface(returnTo) {
  if (runtime.isCleanedUp) return;
  if (returnTo === 'hub') {
    openManagementCenter('diagnostics');
  } else {
    setPanelOpen(true);
    switchSubView('diagnostics');
  }
}

export function cancelPointConflictProbe() {
  if (activeProbeDisposer) {
    const fn = activeProbeDisposer;
    activeProbeDisposer = null;
    fn();
  }
}

export function startPointConflictProbe({ returnTo = 'panel' } = {}) {
  if (runtime.isCleanedUp) return;
  cancelPointConflictProbe();
  stopIsolationBypassTest();

  runtime.isPointProbing = true;
  if (returnTo === 'hub') {
    closeManagementCenter();
  } else {
    setPanelOpen(false);
  }

  const banner = doc.createElement('div');
  banner.className = 'st-diag-probe-banner';
  banner.setAttribute('data-st-dock-ignore', 'true');
  banner.style.cssText = [
    'position:fixed !important',
    'top:max(14px, env(safe-area-inset-top, 14px)) !important',
    'left:50% !important',
    'transform:translateX(-50%) !important',
    'z-index:2147483640 !important',
    'display:flex !important',
    'align-items:center !important',
    'gap:10px !important',
    'max-width:min(92vw, 520px) !important',
    'padding:9px 14px !important',
    'border-radius:999px !important',
    'background:rgba(20, 24, 34, 0.92) !important',
    'color:#f8fafc !important',
    'border:1px solid rgba(255,255,255,0.2) !important',
    'box-shadow:0 12px 32px rgba(0,0,0,0.35) !important',
    'font-size:12.5px !important',
    'line-height:1.4 !important',
    'pointer-events:none !important',
  ].join(';');
  banner.innerHTML = `
    <span style="flex:1;min-width:0;">请直接点一下刚才「点不动 / 没反应」的按钮位置（不会误触发原操作）</span>
    <button type="button" data-probe-cancel="1" style="pointer-events:auto !important;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(255,255,255,0.14);color:#fff;font-size:11.5px;cursor:pointer;white-space:nowrap;">取消</button>
  `;
  doc.body.appendChild(banner);

  let absorbUntil = 0;
  const onAbsorbFollowup = (ev) => {
    if (Date.now() <= absorbUntil) {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
    }
  };

  const cleanupListeners = () => {
    runtime.isPointProbing = false;
    hostWin.removeEventListener('pointerdown', onProbeDown, true);
    doc.removeEventListener('keydown', onProbeKey, true);
    if (banner.isConnected) banner.remove();
  };

  const detachFollowupAbsorberLater = () => {
    setManagedTimeout(() => {
      for (const evt of ['pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
        hostWin.removeEventListener(evt, onAbsorbFollowup, true);
      }
    }, 260);
  };

  const onProbeKey = (ev) => {
    if (ev?.key === 'Escape') {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      cancelPointConflictProbe();
      reopenDiagnosticSurface(returnTo);
    }
  };

  const onProbeDown = (ev) => {
    if (ev.target?.closest?.('[data-probe-cancel]')) {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      cancelPointConflictProbe();
      reopenDiagnosticSurface(returnTo);
      return;
    }

    const x = typeof ev.clientX === 'number' ? ev.clientX : 0;
    const y = typeof ev.clientY === 'number' ? ev.clientY : 0;
    absorbUntil = Date.now() + 240;
    for (const evt of ['pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
      hostWin.addEventListener(evt, onAbsorbFollowup, true);
    }
    ev.preventDefault?.();
    ev.stopPropagation?.();
    ev.stopImmediatePropagation?.();

    let elementsAtPoint = [];
    try {
      elementsAtPoint = typeof doc.elementsFromPoint === 'function' ? doc.elementsFromPoint(x, y) : [];
    } catch (_) {}

    const inventory = buildLiveEnvironmentInventory();
    const probeRes = analyzePointHitStack({
      x,
      y,
      elementsAtPoint,
      hostWin,
      dockedItems,
      preHideCssText: String(dom.preHideStyleEl?.textContent || ''),
      inventory,
      externalErrors: diagExternalErrors,
      helpers: getAttributionHelpers(),
    });
    runtime.lastPointProbeResult = {
      ...probeRes,
      probedAt: new Date().toISOString(),
      fixed: false,
    };

    cancelPointConflictProbe();
    detachFollowupAbsorberLater();
    setManagedTimeout(() => {
      reopenDiagnosticSurface(returnTo);
    }, 30);
  };

  hostWin.addEventListener('pointerdown', onProbeDown, true);
  doc.addEventListener('keydown', onProbeKey, true);

  activeProbeDisposer = () => {
    cleanupListeners();
    for (const evt of ['pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
      hostWin.removeEventListener(evt, onAbsorbFollowup, true);
    }
  };
}

// ==================== 交互式排障工具 2：「暂停收纳盒 8 秒」二分对比自测 ====================

export function stopIsolationBypassTest(reopenTo = null) {
  if (activeBypassDisposer) {
    const fn = activeBypassDisposer;
    activeBypassDisposer = null;
    fn(reopenTo);
  }
}

export function startIsolationBypassTest({ returnTo = 'panel', durationSec = 8 } = {}) {
  if (runtime.isCleanedUp) return;
  cancelPointConflictProbe();
  stopIsolationBypassTest();

  runtime.isIsolationTesting = true;
  if (returnTo === 'hub') {
    closeManagementCenter();
  } else {
    setPanelOpen(false);
  }

  // 临时挂起收纳盒：隐藏根容器、禁用预隐藏样式表、临时放开处于停泊态的原悬浮节点
  const prevRootDisplay = dom.rootEl ? dom.rootEl.style.display : '';
  if (dom.rootEl) dom.rootEl.style.display = 'none';
  if (dom.preHideStyleEl) dom.preHideStyleEl.disabled = true;

  const tempUnparked = new Set();
  for (const item of dockedItems.values()) {
    if (item?.dockMode !== 'reparent' && item?.el && item.el.isConnected && isElParked(item.el)) {
      unparkEl(item.el);
      tempUnparked.add(item);
    }
  }

  let remain = Math.max(3, Math.min(20, Number(durationSec) || 8));
  const banner = doc.createElement('div');
  banner.className = 'st-diag-bypass-banner';
  banner.setAttribute('data-st-dock-ignore', 'true');
  banner.style.cssText = [
    'position:fixed !important',
    'top:max(14px, env(safe-area-inset-top, 14px)) !important',
    'left:50% !important',
    'transform:translateX(-50%) !important',
    'z-index:2147483640 !important',
    'display:flex !important',
    'align-items:center !important',
    'gap:10px !important',
    'max-width:min(92vw, 520px) !important',
    'padding:9px 14px !important',
    'border-radius:999px !important',
    'background:rgba(15, 23, 42, 0.94) !important',
    'color:#f8fafc !important',
    'border:1px solid rgba(110, 231, 183, 0.4) !important',
    'box-shadow:0 12px 32px rgba(0,0,0,0.35) !important',
    'font-size:12.5px !important',
    'line-height:1.4 !important',
    'pointer-events:auto !important',
  ].join(';');

  const updateBannerText = () => {
    const labelSpan = banner.querySelector('[data-bypass-countdown]');
    if (labelSpan) {
      labelSpan.textContent = `收纳盒已临时完全暂停（剩余 ${remain}s）— 快去点一下刚才失灵的地方试试`;
    }
  };

  banner.innerHTML = `
    <span data-bypass-countdown="1" style="flex:1;min-width:0;"></span>
    <button type="button" data-bypass-restore="1" style="padding:4px 10px;border-radius:999px;border:1px solid rgba(110,231,183,0.5);background:rgba(16,185,129,0.22);color:#ecfdf5;font-size:11.5px;cursor:pointer;white-space:nowrap;">立即恢复</button>
  `;
  updateBannerText();
  doc.body.appendChild(banner);

  let stopped = false;
  const restoreAll = (reopenTarget) => {
    if (stopped) return;
    stopped = true;
    runtime.isIsolationTesting = false;
    if (banner.isConnected) banner.remove();
    if (dom.preHideStyleEl) dom.preHideStyleEl.disabled = false;
    for (const item of tempUnparked) {
      if (item?.el && item.el.isConnected && !item.expandedOpen && item.dockMode !== 'reparent') {
        parkEl(item.el);
      }
    }
    tempUnparked.clear();
    if (dom.rootEl) dom.rootEl.style.display = prevRootDisplay;

    if (reopenTarget) {
      runtime.lastIsolationTest = {
        testedAt: new Date().toISOString(),
        durationSec: Number(durationSec) || 8,
        outcome: 'pending-feedback',
      };
      reopenDiagnosticSurface(reopenTarget);
    }
  };

  banner.querySelector('[data-bypass-restore]')?.addEventListener('click', () => {
    stopIsolationBypassTest(returnTo);
  });

  const tick = () => {
    if (stopped || runtime.isCleanedUp) return;
    remain -= 1;
    if (remain <= 0) {
      stopIsolationBypassTest(returnTo);
      return;
    }
    updateBannerText();
    setManagedTimeout(tick, 1000);
  };
  setManagedTimeout(tick, 1000);

  activeBypassDisposer = (reopenTarget) => {
    restoreAll(reopenTarget);
  };
}

export function cleanupDiagnosticsTools() {
  cancelPointConflictProbe();
  stopIsolationBypassTest(null);
  runtime.showDiagInfoNotes = false;
  runtime.showDiagItemTests = false;
}

// ==================== 实时点击响应测试与报告导出 ====================

export function snapshotVisibleOverlays() {
  const set = new Set();
  const checkAndAdd = (n) => {
    if (!n || n.nodeType !== 1 || n.id === ROOT_ID || n.id === HUB_OVERLAY_ID) return;
    try {
      const cs = hostWin.getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
      const r = n.getBoundingClientRect();
      if (r.width > 120 && r.height > 80) set.add(n);
    } catch (_) {}
  };
  try {
    const nodes = doc.querySelectorAll('body > *, #movingDivs > *, [role="dialog"], [aria-modal="true"]');
    for (const n of nodes) {
      if (!n || n.id === ROOT_ID || n.id === HUB_OVERLAY_ID) continue;
      checkAndAdd(n);
      if (n.shadowRoot) {
        const srNodes = n.shadowRoot.querySelectorAll(':scope > *, [role="dialog"], [aria-modal="true"], [class*="panel" i], [class*="modal" i], [class*="drawer" i], [class*="popup" i]');
        for (const sn of srNodes) checkAndAdd(sn);
      }
    }
  } catch (_) {}
  return set;
}

export function testDockedItemTrigger(sig, onDone) {
  const item = dockedItems.get(sig);
  if (!item || !item.el || !item.el.isConnected) {
    if (typeof onDone === 'function') onDone({ ok: false, reason: '节点已脱落' });
    return;
  }
  const beforeOverlays = snapshotVisibleOverlays();
  const beforeExpanded = isElementExpandedPanel(item.el);
  const errBefore = diagRuntimeErrors.length;

  try {
    if (item.dockMode === 'reparent') {
      const t = resolveClickTarget(item.el);
      const r = t.getBoundingClientRect();
      dispatchTapSequence(t, r.left + r.width / 2 || 20, r.top + r.height / 2 || 20, item.el);
    } else {
      triggerOriginalElement(item);
    }
  } catch (err) {
    recordDiagError('ERR_LIVE_TEST_CLICK', 'testDockedItemTrigger', `测试触发 ${sig} 异常`, err, { sig });
  }

  setManagedTimeout(() => {
    const afterOverlays = snapshotVisibleOverlays();
    let newOverlayCount = 0;
    let closedOverlayCount = 0;
    for (const n of afterOverlays) {
      if (!beforeOverlays.has(n)) newOverlayCount++;
    }
    for (const n of beforeOverlays) {
      if (!afterOverlays.has(n)) closedOverlayCount++;
    }
    const afterExpanded = item.el && item.el.isConnected ? isElementExpandedPanel(item.el) : false;
    const newErrs = diagRuntimeErrors.length - errBefore;
    const responded = newOverlayCount > 0 || closedOverlayCount > 0 || afterExpanded !== beforeExpanded;
    item.lastTriggerTrace = {
      ...(item.lastTriggerTrace || {}),
      time: new Date().toISOString(),
      mode: item.dockMode,
      newOverlayCount,
      expandedChanged: afterExpanded !== beforeExpanded,
      newRuntimeErrors: newErrs,
      liveTestNoResponse: !responded,
    };
    if (typeof onDone === 'function') {
      onDone({ ok: responded, newOverlayCount, expandedChanged: afterExpanded !== beforeExpanded, newErrs });
    }
  }, 380);
}

export function buildDiagnosticReportText(res) {
  const r = res || runDiagnosticScan();
  const sevLabel = (sev) => (sev === 'error' ? '需要处理' : (sev === 'warn' ? '冲突提醒' : '环境信息'));
  const devLabel = r.env.deviceProfile === 'mobile' ? '手机' : (r.env.deviceProfile === 'tablet' ? '平板' : '电脑');
  const inv = r.inventorySummary || {};
  const lines = [
    `### 玻璃收纳盒冲突自检报告 (v${r.version})`,
    `- 自检时间：${r.scannedAt}`,
    `- 当前设备：${devLabel}（屏幕 ${r.env.viewport}，${r.env.isTouch ? '触屏' : '键鼠'}）｜盒内收纳 ${r.env.dockedCount} 项（已记住 ${r.env.rememberedCount} 项）`,
    `- 环境概览：已识别酒馆扩展 ${inv.extensionsTotal ?? 0} 个｜酒馆助手脚本 ${inv.tavernScriptsTotal ?? 0} 个｜其他脚本自身报错 ${inv.thirdPartyErrorCount ?? 0} 条`,
    '',
    `#### 一、自动冲突自检结论（共 ${r.issues.length} 条）`,
  ];
  if (r.issues.length === 0) {
    lines.push('- 未检测到收纳盒冲突、热区遮挡或节点误隐藏。');
  } else {
    r.issues.forEach((it, idx) => {
      const ownerTag = it.ownerLabel ? `［归属：${it.ownerLabel}］` : '';
      lines.push(`${idx + 1}. **【${sevLabel(it.severity)}】** ${it.title} ${ownerTag}`);
      lines.push(`   - 原因：${it.reason}`);
      lines.push(`   - 处理：${it.solution}`);
    });
  }

  if (r.pointProbe) {
    lines.push(
      '',
      `#### 二、「指哪查哪」点击位置探测结果（坐标 ${r.pointProbe.x}, ${r.pointProbe.y}）`,
      `- 结论：${r.pointProbe.verdictTitle}`,
      `- 归属方：${r.pointProbe.culpritLabel}`,
      `- 详情：${r.pointProbe.verdictReason}`
    );
  }

  if (r.isolationTest && r.isolationTest.outcome && r.isolationTest.outcome !== 'pending-feedback') {
    const isoVerdict = r.isolationTest.outcome === 'still-broken'
      ? '暂停收纳盒期间问题依然存在（已排除玻璃收纳盒冲突，系酒馆或其他扩展/脚本问题）'
      : '暂停收纳盒期间恢复正常（与收纳盒热区或收纳项存在交互重叠）';
    lines.push('', '#### 三、8 秒暂停隔离对比测试', `- 用户实测结果：${isoVerdict}`);
  }

  lines.push('', '#### 四、脱敏环境与节点技术快照（提交给开发者排查用）', '```json');
  const payload = {
    version: r.version,
    env: r.env,
    inventory: inv,
    pointProbe: r.pointProbe || null,
    isolationTest: r.isolationTest || null,
    issues: r.issues.map((it) => ({
      severity: it.severity,
      code: it.code,
      sig: it.sig,
      ownerLabel: it.ownerLabel || '',
      title: it.title,
      snippet: it.snippet,
    })),
    dockedItems: r.itemsSummary.map((it) => ({
      sig: it.sig,
      label: it.label,
      ownerLabel: it.ownerLabel || '',
      dockMode: it.dockMode,
      userMode: it.userMode,
      lastTriggerTrace: it.lastTriggerTrace,
      snapshot: it.snapshot,
    })),
    dockRuntimeErrors: r.runtimeErrors,
    thirdPartyRuntimeErrors: r.externalErrors || [],
  };
  lines.push(JSON.stringify(sanitizeForExport(payload), null, 2));
  lines.push('```');
  return redactSensitiveText(lines.join('\n'));
}

export function copyTextToClipboard(text) {
  if (hostWin.navigator?.clipboard && typeof hostWin.navigator.clipboard.writeText === 'function') {
    return hostWin.navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

export function fallbackCopy(text) {
  try {
    const ta = doc.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    doc.body.appendChild(ta);
    ta.select();
    const ok = doc.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}

let diagRenderSeq = 0;

/**
 * 支持双容器挂载：
 *  - 默认挂载于小窗 `dom.diagViewEl` (`options.inHub = false`)
 *  - 统一管理中心「诊断中心」页原地内嵌挂载 (`options.inHub = true`)，无需跳回小窗
 */
export function renderDiagnosticsPanel(targetEl = dom.diagViewEl, options = {}) {
  const container = targetEl || dom.diagViewEl;
  if (!container) return;
  const inHub = Boolean(options && options.inHub);
  const seq = ++diagRenderSeq;
  container.innerHTML = `
    <div class="st-diag-wrap">
      <div class="st-diag-summary">
        <span>正在自检扩展脚本冲突、按键遮挡与节点状态...</span>
      </div>
    </div>
  `;
  setManagedTimeout(() => {
    if ((!inHub && !runtime.isDiagOpen) || seq !== diagRenderSeq || !container.isConnected) return;
    renderDiagnosticsPanelContent(container, options);
  }, 16);
}

export function renderDiagnosticsPanelContent(targetEl = dom.diagViewEl, options = {}) {
  const container = targetEl || dom.diagViewEl;
  if (!container) return;
  const inHub = Boolean(options && options.inHub);
  const returnTo = inHub ? 'hub' : 'panel';
  const rerender = (extraOpts = {}) => renderDiagnosticsPanelContent(container, { ...options, ...extraOpts });

  const res = runDiagnosticScan({ clearIfHealthy: Boolean(options && options.clearIfHealthy) });
  const indexedIssues = res.issues.map((it, idx) => ({ it, idx, key: getDiagIssueKey(it) }));
  const activeAlerts = indexedIssues.filter(({ it }) => (it.severity === 'error' || it.severity === 'warn') && !isDiagIssueDismissed(it));
  const infoNotes = indexedIssues.filter(({ it }) => it.severity === 'info' && !isDiagIssueDismissed(it));

  if (activeAlerts.length === 0 && !options?.preserveNotesToggle) {
    runtime.showDiagInfoNotes = false;
  }

  const errCount = activeAlerts.filter(({ it }) => it.severity === 'error').length;
  const warnCount = activeAlerts.filter(({ it }) => it.severity === 'warn').length;
  const fixableIssues = activeAlerts.map(({ it }) => it).filter((i) => Boolean(i.fixAction));
  const hasFailedClickTest = res.itemsSummary.some((it) => Boolean(it.lastTriggerTrace?.liveTestNoResponse));
  const showItemTests = Boolean(runtime.showDiagItemTests || hasFailedClickTest);
  const showInfoNotes = Boolean(runtime.showDiagInfoNotes && infoNotes.length > 0);

  const inv = res.inventorySummary || {};
  const probe = runtime.lastPointProbeResult;
  const iso = runtime.lastIsolationTest;

  const renderIssueCard = ({ it, idx, key }) => `
    <div class="st-diag-card is-${it.severity}" data-diag-issue-card="${escapeAttr(it.code)}">
      <div class="st-diag-card-head">
        <span>${escapeHtml(it.title)}</span>
        <span style="display:inline-flex;align-items:center;gap:5px;flex-shrink:0;">
          <span class="st-diag-code-badge">${escapeHtml(it.severity === 'error' ? '需处理' : (it.severity === 'warn' ? '冲突提醒' : '环境备注'))}</span>
          <button type="button" class="st-chip-btn" data-diag-dismiss-key="${escapeAttr(key)}" title="关闭此条提醒" style="padding:1px 6px;font-size:10px;">关闭</button>
        </span>
      </div>
      ${it.ownerLabel ? `<div class="st-diag-muted" style="font-size:11px;">定位归属：<strong>${escapeHtml(it.ownerLabel)}</strong></div>` : ''}
      <div><strong>怎么回事：</strong>${escapeHtml(it.reason)}</div>
      <div class="st-diag-card-sol"><strong>怎么办：</strong>${escapeHtml(it.solution)}</div>
      ${it.snippet ? `
        <details style="font-size:10.5px;color:var(--dock-text-muted);">
          <summary style="cursor:pointer;user-select:none;">查看技术快照</summary>
          <pre class="st-diag-snippet" style="margin-top:4px;">${escapeHtml(it.snippet)}</pre>
        </details>
      ` : ''}
      ${it.fixAction ? `<div><button type="button" class="st-chip-btn is-active" data-diag-fix-idx="${idx}">${it.fixAction === 'release-item' ? '移出恢复此项' : '一键修复此项'}</button></div>` : ''}
    </div>
  `;

  const probeCardHtml = probe ? `
    <div class="st-diag-card ${probe.isDockFault ? 'is-error' : 'is-info'}" data-diag-probe-card="1">
      <div class="st-diag-card-head">
        <span>指哪查哪结果：${escapeHtml(probe.verdictTitle)}</span>
        <button type="button" class="st-chip-btn" data-diag-action="dismiss-probe" style="padding:2px 7px;font-size:10.5px;">关闭</button>
      </div>
      <div><strong>点击坐标与归属：</strong>(${probe.x}, ${probe.y}) · 命中归属 <strong>${escapeHtml(probe.culpritLabel)}</strong></div>
      <div><strong>怎么回事：</strong>${escapeHtml(probe.verdictReason)}</div>
      <div class="st-diag-card-sol"><strong>怎么办：</strong>${escapeHtml(probe.verdictSolution)}</div>
      ${probe.fixAction && !probe.fixed ? `
        <div>
          <button type="button" class="st-dock-primary-btn" data-diag-action="fix-probe" style="padding:5px 11px;font-size:11.5px;">
            ${probe.fixAction === 'relocate-orb-safe' ? '一键移开悬浮球避让' : (probe.fixAction === 'unpark-and-whitelist-target' ? '一键移出并永久放行' : '一键复位修复')}
          </button>
        </div>
      ` : (probe.fixed ? '<div class="st-diag-muted">已执行一键修复，现在可以去点那个按钮试试了。</div>' : '')}
    </div>
  ` : '';

  const isoCardHtml = iso ? `
    <div class="st-diag-card ${iso.outcome === 'fixed-when-paused' ? 'is-warn' : 'is-info'}">
      <div class="st-diag-card-head">
        <span>8 秒暂停对比自测</span>
        <button type="button" class="st-chip-btn" data-diag-action="dismiss-iso" style="padding:2px 7px;font-size:10.5px;">关闭</button>
      </div>
      ${iso.outcome === 'pending-feedback' ? `
        <div>刚才收纳盒已完全暂停隐藏了 ${iso.durationSec || 8} 秒。<strong>请问暂停期间，之前失灵/冲突的问题还在吗？</strong></div>
        <div class="st-diag-actions-row" style="margin-top:4px;">
          <button type="button" class="st-chip-btn" data-diag-iso-ans="still-broken">暂停时还是有问题（说明不是盒子引起的）</button>
          <button type="button" class="st-chip-btn is-active" data-diag-iso-ans="fixed-when-paused">暂停时恢复正常了（说明与盒子重叠）</button>
        </div>
      ` : (iso.outcome === 'still-broken' ? `
        <div><strong>自测结论：已 100% 排除玻璃收纳盒干扰！</strong></div>
        <div class="st-diag-card-sol">在收纳盒完全暂停隐藏期间问题依然存在，说明根因在其他第三方扩展、酒馆助手脚本或美化主题。你可以点上方「指哪查哪」直接揪出挡路脚本。</div>
      ` : `
        <div><strong>自测结论：确认与收纳盒存在位置或收纳项重叠。</strong></div>
        <div class="st-diag-card-sol">请点上方「指哪查哪」点一下那个按键，盒子会自动帮你把悬浮球挪开或把误收项加入永久放行白名单。</div>
      `)}
    </div>
  ` : '';

  const extNamesText = (inv.enabledExtensions || []).map((e) => e.title).join('、') || '未检测到第三方扩展';
  const scriptNamesText = (inv.enabledTavernScripts || []).map((s) => s.name).join('、') || '未检测到酒馆助手脚本';

  container.innerHTML = `
    <div class="st-diag-wrap">
      <div class="st-diag-summary">
        <div class="st-diag-summary-stats">
          ${errCount > 0 ? `<span class="st-diag-pill is-error">需处理 ${errCount}</span>` : ''}
          ${warnCount > 0 ? `<span class="st-diag-pill is-warn">冲突提醒 ${warnCount}</span>` : ''}
          ${errCount === 0 && warnCount === 0 ? `<span class="st-diag-pill is-ok">运行正常 · 无异常提醒</span>` : ''}
          <span class="st-diag-muted">已检 ${res.env.dockedCount} 个收纳项 · ${inv.extensionsTotal ?? 0} 个扩展</span>
        </div>
        <button type="button" class="st-dock-ghost-btn" data-diag-action="rescan" style="padding:4px 9px;font-size:11px;">重新自检</button>
      </div>

      ${activeAlerts.length === 0 ? `
        <div class="st-diag-card is-info" data-diag-healthy-card="1">
          <div class="st-diag-card-head">
            <span>自检通过：当前无冲突或报错，已自动关闭常规提醒</span>
            ${infoNotes.length > 0 ? `
              <button type="button" class="st-chip-btn" data-diag-action="toggle-info-notes" style="padding:2px 8px;font-size:10.5px;">
                ${showInfoNotes ? '收起环境备注' : `环境备注 (${infoNotes.length})`}
              </button>
            ` : ''}
          </div>
          <div class="st-diag-muted">盒内收纳项、原生按钮与共存扩展均运行正常。若后续感觉屏幕某处点不动，随时用下方「指哪查哪」点一下即可定位。</div>
        </div>
      ` : `
        <div class="st-dock-field">
          <div class="st-dock-field-row">
            <span class="st-dock-field-label">发现需要留意的冲突或异常 (${activeAlerts.length})</span>
            <button type="button" class="st-chip-btn" data-diag-action="dismiss-all-alerts" style="padding:2px 8px;font-size:10.5px;">全部关闭提醒</button>
          </div>
          <div class="st-diag-issue-list" style="margin-top:6px;">
            ${activeAlerts.map(renderIssueCard).join('')}
          </div>
        </div>
      `}

      ${showInfoNotes ? `
        <div class="st-dock-field" data-diag-info-notes-section="1">
          <div class="st-dock-field-row">
            <span class="st-dock-field-label">常规环境备注（非故障，仅供查阅）</span>
            <button type="button" class="st-chip-btn" data-diag-action="toggle-info-notes" style="padding:2px 8px;font-size:10.5px;">收起</button>
          </div>
          <div class="st-diag-issue-list" style="margin-top:6px;">
            ${infoNotes.map(renderIssueCard).join('')}
          </div>
        </div>
      ` : ''}

      ${probeCardHtml}
      ${isoCardHtml}

      <div class="st-dock-field">
        <span class="st-dock-field-label">自助排障工具</span>
        <div class="st-diag-actions-row">
          ${fixableIssues.length > 0 ? `<button type="button" class="st-dock-primary-btn" data-diag-action="fix-all" style="flex:1 1 100%;">一键自动修好可修项 (${fixableIssues.length})</button>` : ''}
          <button type="button" class="${fixableIssues.length > 0 ? 'st-dock-ghost-btn' : 'st-dock-primary-btn'}" data-diag-action="point-probe" style="flex:1;">指哪查哪</button>
          <button type="button" class="st-dock-ghost-btn" data-diag-action="isolation-test" style="flex:1;">暂停 8 秒验真凶</button>
          <button type="button" class="st-dock-ghost-btn" data-diag-action="copy-report" style="flex:1;">复制自检报告</button>
        </div>
      </div>

      ${res.itemsSummary.length > 0 ? `
        <div class="st-dock-field">
          <div class="st-dock-field-row">
            <span class="st-dock-field-label">盒内单项点击测试 (${res.itemsSummary.length})</span>
            <button type="button" class="st-chip-btn" data-diag-action="toggle-item-tests">${showItemTests ? '收起列表' : '展开测试'}</button>
          </div>
          ${showItemTests ? `
            <div class="st-diag-test-list" style="margin-top:6px;">
              ${res.itemsSummary.map((it) => `
                <div class="st-diag-test-row">
                  <div class="st-diag-test-meta" title="${escapeAttr(`${it.label} (${it.ownerLabel || it.sig})`)}">
                    <strong>${escapeHtml(it.label)}</strong>
                    <span class="st-diag-muted"> · ${it.dockMode === 'reparent' ? '原生直移' : '镜像代理'}${it.ownerLabel ? ` · ${escapeHtml(it.ownerLabel)}` : ''}</span>
                    ${it.lastTriggerTrace?.liveTestNoResponse ? '<span style="color:#ef4444;font-weight:600;"> · 未响应</span>' : ''}
                  </div>
                  <button type="button" class="st-chip-btn" data-diag-test-sig="${escapeAttr(it.sig)}">测试点击</button>
                  <button type="button" class="st-chip-btn" data-diag-toggle-sig="${escapeAttr(it.sig)}">切模式</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">已启用扩展与环境清单</span>
          <button type="button" class="st-chip-btn" data-diag-action="toggle-env">展开核对</button>
        </div>
        <div class="st-diag-card is-info" data-diag-env-box style="display:none;margin-top:6px;">
          <div><strong>已启用酒馆扩展 (${(inv.enabledExtensions || []).length})：</strong>${escapeHtml(extNamesText)}</div>
          <div><strong>已启用酒馆助手脚本 (${(inv.enabledTavernScripts || []).length})：</strong>${escapeHtml(scriptNamesText)}</div>
          <div><strong>美化/主题样式：</strong>${escapeHtml((inv.customThemes || []).join('、') || '默认样式')}</div>
          <div><strong>其他脚本自身报错数：</strong>${inv.thirdPartyErrorCount ?? 0} 条（收纳盒自身报错：${res.runtimeErrors.length} 条）</div>
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">开发者排查代码（已自动脱敏）</span>
          <button type="button" class="st-chip-btn" data-diag-action="toggle-report">展开查看</button>
        </div>
        <textarea class="st-diag-report-box" readonly data-diag-report-box style="display:none;"></textarea>
      </div>

      <div class="st-dock-field-row">
        <button type="button" class="st-dock-ghost-btn" data-diag-action="clear-errors">重置全部记录</button>
        ${!inHub ? `<button type="button" class="st-dock-primary-btn" data-diag-action="back">返回收纳盒</button>` : ''}
      </div>
    </div>
  `;

  let cachedReport = '';
  const getReport = () => {
    if (!cachedReport) cachedReport = buildDiagnosticReportText(res);
    return cachedReport;
  };

  container.querySelector('[data-diag-action="rescan"]')?.addEventListener('click', () => {
    renderDiagnosticsPanel(container, { ...options, clearIfHealthy: true });
  });
  container.querySelector('[data-diag-action="toggle-info-notes"]')?.addEventListener('click', () => {
    runtime.showDiagInfoNotes = !runtime.showDiagInfoNotes;
    rerender({ preserveNotesToggle: true });
  });
  container.querySelector('[data-diag-action="toggle-item-tests"]')?.addEventListener('click', () => {
    runtime.showDiagItemTests = !showItemTests;
    rerender({ preserveNotesToggle: true });
  });
  container.querySelector('[data-diag-action="dismiss-all-alerts"]')?.addEventListener('click', () => {
    if (!runtime.dismissedDiagKeys) runtime.dismissedDiagKeys = new Set();
    for (const { key } of activeAlerts) {
      if (key) runtime.dismissedDiagKeys.add(key);
    }
    diagRuntimeErrors.length = 0;
    syncDiagBadge();
    rerender({ clearIfHealthy: true });
  });
  container.querySelectorAll('[data-diag-dismiss-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-diag-dismiss-key');
      if (key) {
        if (!runtime.dismissedDiagKeys) runtime.dismissedDiagKeys = new Set();
        runtime.dismissedDiagKeys.add(key);
        if (key.startsWith('ERR_RUNTIME_EXCEPTION::')) diagRuntimeErrors.length = 0;
        syncDiagBadge();
        rerender({ preserveNotesToggle: true });
      }
    });
  });
  container.querySelector('[data-diag-action="point-probe"]')?.addEventListener('click', () => {
    startPointConflictProbe({ returnTo });
  });
  container.querySelector('[data-diag-action="isolation-test"]')?.addEventListener('click', () => {
    startIsolationBypassTest({ returnTo, durationSec: 8 });
  });
  container.querySelector('[data-diag-action="dismiss-probe"]')?.addEventListener('click', () => {
    runtime.lastPointProbeResult = null;
    rerender({ preserveNotesToggle: true });
  });
  container.querySelector('[data-diag-action="fix-probe"]')?.addEventListener('click', () => {
    if (runtime.lastPointProbeResult) {
      applyDiagnosticFix({
        code: runtime.lastPointProbeResult.verdictCode,
        fixAction: runtime.lastPointProbeResult.fixAction,
        targetSig: runtime.lastPointProbeResult.targetSig || '',
        targetElementId: runtime.lastPointProbeResult.targetElementId || '',
      });
      rerender({ clearIfHealthy: true });
    }
  });
  container.querySelector('[data-diag-action="dismiss-iso"]')?.addEventListener('click', () => {
    runtime.lastIsolationTest = null;
    rerender({ preserveNotesToggle: true });
  });
  container.querySelectorAll('[data-diag-iso-ans]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ans = btn.getAttribute('data-diag-iso-ans');
      if (runtime.lastIsolationTest && ans) {
        runtime.lastIsolationTest.outcome = ans;
        rerender({ preserveNotesToggle: true });
      }
    });
  });
  container.querySelector('[data-diag-action="back"]')?.addEventListener('click', () => {
    switchSubView(null);
  });
  container.querySelector('[data-diag-action="clear-errors"]')?.addEventListener('click', () => {
    diagRuntimeErrors.length = 0;
    diagExternalErrors.length = 0;
    runtime.lastPointProbeResult = null;
    runtime.lastIsolationTest = null;
    runtime.dismissedDiagKeys?.clear?.();
    runtime.showDiagInfoNotes = false;
    for (const item of dockedItems.values()) {
      if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
    }
    renderDiagnosticsPanel(container, { ...options, clearIfHealthy: true });
  });
  container.querySelector('[data-diag-action="fix-all"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn) { btn.disabled = true; btn.textContent = '正在修复...'; }
    setManagedTimeout(() => {
      for (const issue of fixableIssues) {
        applyDiagnosticFix(issue);
      }
      renderDiagnosticsPanel(container, { ...options, clearIfHealthy: true });
    }, 16);
  });
  container.querySelector('[data-diag-action="toggle-env"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const box = container.querySelector('[data-diag-env-box]');
    if (!box) return;
    const isShown = box.style.display !== 'none';
    box.style.display = isShown ? 'none' : 'flex';
    if (btn) btn.textContent = isShown ? '展开核对' : '收起清单';
  });
  container.querySelector('[data-diag-action="toggle-report"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const box = container.querySelector('[data-diag-report-box]');
    if (!box) return;
    const isShown = box.style.display !== 'none';
    if (isShown) {
      box.style.display = 'none';
      if (btn) btn.textContent = '展开查看';
    } else {
      box.value = getReport();
      box.style.display = 'block';
      if (btn) btn.textContent = '收起代码';
    }
  });
  container.querySelector('[data-diag-action="copy-report"]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const ok = await copyTextToClipboard(getReport());
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = ok ? '已复制完整自检报告 ✓' : '复制失败，请点「展开查看」手动复制';
      setManagedTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 2200);
    }
  });
  container.querySelectorAll('[data-diag-fix-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.diagFixIdx);
      const issue = res.issues[idx];
      if (issue) {
        btn.disabled = true;
        btn.textContent = '修复中...';
        setManagedTimeout(() => {
          applyDiagnosticFix(issue);
          renderDiagnosticsPanel(container, { ...options, clearIfHealthy: true });
        }, 16);
      }
    });
  });
  container.querySelectorAll('[data-diag-test-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sig = btn.dataset.diagTestSig;
      btn.disabled = true;
      btn.textContent = '测试中...';
      testDockedItemTrigger(sig, () => {
        if (inHub || runtime.isDiagOpen) renderDiagnosticsPanel(container, { ...options, preserveNotesToggle: true });
      });
    });
  });
  container.querySelectorAll('[data-diag-toggle-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sig = btn.dataset.diagToggleSig;
      const item = dockedItems.get(sig);
      if (item) {
        btn.disabled = true;
        setManagedTimeout(() => {
          switchItemDockMode(item, item.dockMode === 'reparent' ? 'mirror' : 'reparent');
          if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
          renderDiagnosticsPanel(container, { ...options, preserveNotesToggle: true });
        }, 16);
      }
    });
  });
}
