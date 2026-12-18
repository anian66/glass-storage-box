/**
 * diagnostics.js — 错误捕获（来源过滤 + 敏感脱敏）、冲突诊断扫描与报告导出引擎
 */
import {
  hostWin,
  doc,
  ROOT_ID,
  SCRIPT_VERSION,
  DIAG_MAX_ERRORS,
  state,
  runtime,
  dom,
  dockedItems,
  releasedElements,
  diagRuntimeErrors,
  saveState,
  updatePreHideStyles,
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
} from './scanner.js';
import {
  hasFrameworkVdomMarker,
  getNativeReparentBlockReason,
  hasEmbeddedPopupOrPanel,
  resolveClickTarget,
  dispatchTapSequence,
  triggerOriginalElement,
  switchItemDockMode,
  unparkEl,
  pruneDeadItems,
  undockElement,
} from './dockEngine.js';
import { invokeAction } from '../src/core/serviceBridge.js';
const switchSubView = (...args) => invokeAction('ui:switchSubView', ...args);

const DOCK_ORIGIN_RE = /(st_floating_dock|glass-storage-box|st-glass-dock|st-dock|modules\/(?:state|scanner|dockEngine|ui|diagnostics)\.js)/i;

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

/**
 * 来源过滤：仅记录与玻璃收纳盒自身或当前已收纳元素直接相关的错误，忽略酒馆及其他无关插件的页面报错。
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

export function onDiagWinError(ev) {
  if (runtime.isCleanedUp) return;
  try {
    const msg = ev?.message || 'Script error';
    const file = ev?.filename || '';
    const stack = ev?.error?.stack ? String(ev.error.stack) : '';
    if (!isDockRelatedError(file, stack, msg)) return;
    const loc = file ? `${redactSensitiveText(file)}:${ev?.lineno || 0}:${ev?.colno || 0}` : '';
    recordDiagError('ERR_PAGE_RUNTIME', 'window.error', msg, ev?.error || null, { location: loc });
  } catch (_) {}
}

export function onDiagRejection(ev) {
  if (runtime.isCleanedUp) return;
  try {
    const reason = ev?.reason;
    const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
    const stack = reason && reason.stack ? String(reason.stack) : '';
    if (!isDockRelatedError('', stack, msg)) return;
    recordDiagError('ERR_PROMISE_REJECTION', 'unhandledrejection', msg, reason instanceof Error ? reason : null);
  } catch (_) {}
}

export function syncDiagBadge() {
  if (!dom.diagBtn) return;
  const hasErr = diagRuntimeErrors.length > 0 || Boolean(runtime.lastDiagResult && runtime.lastDiagResult.issues.some((x) => x.severity === 'error'));
  const hasWarn = Boolean(runtime.lastDiagResult && runtime.lastDiagResult.issues.some((x) => x.severity === 'warn'));
  dom.diagBtn.classList.toggle('has-diag-error', hasErr);
  dom.diagBtn.classList.toggle('has-diag-warn', !hasErr && hasWarn);
}

// ==================== v2.0.5 内置错误扫描与冲突诊断引擎 ====================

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

export function runDiagnosticScan() {
  const issues = [];
  const itemsSummary = [];
  const { vw, vh } = getViewportSize();

  // 1. 逐项扫描已收纳悬浮窗
  for (const [sig, item] of dockedItems.entries()) {
    const el = item.el;
    const label = item.labelEl?.textContent || sig;
    const snap = describeElSnapshot(el);
    itemsSummary.push({
      sig,
      label,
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
        reason: '这个小插件刚刚被关掉、删掉，或者自己刷新变了样子，盒子暂时找不到它。',
        solution: '点下面「一键修复」让盒子重新找一下；如果还是不行，刷新一下页面就行。',
        fixAction: 'rescan-item',
        snippet: JSON.stringify({ sig, dockMode: item.dockMode, snapshot: snap }, null, 2),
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
          reason: '这个图标原本直接放进了盒子里，但原插件又悄悄把它拉回别处了，所以盒子里变空、点不动。',
          solution: '点下面「一键修复」换用更稳的「影子代点」方式就行，不会再乱跑。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, dockMode: 'reparent', inStage, snapshot: snap }, null, 2),
        });
      }

      const clipVal = String(snap.computed?.clipPath || '');
      const inlinePe = el.style?.getPropertyValue?.('pointer-events') || '';
      const inlinePePrio = el.style?.getPropertyPriority?.('pointer-events') || '';
      const hasParkedClass = el.classList?.contains?.('st-dock-parked');
      // 仅在真正被收纳盒停泊属性/预隐藏 clip-path/收纳盒施加的 !important 内联 pointer-events:none 锁死时才报错；
      // 不把原插件自身外壳（如 om-fab-main 外层非 !important 的 pointer-events:none、内层按钮可点击）误报为锁死！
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
          reason: '盒子的隐藏保护还没解开，把这个图标罩住了，所以看起来隐身或者点了没反应。',
          solution: '点下面「一键修复」，马上就能帮它解锁。',
          fixAction: 'fix-reparent-clip',
          snippet: JSON.stringify({
            sig,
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
          reason: '这个插件直接搬走原按钮容易点不开、样子变乱甚至报错。',
          solution: '强烈建议点下面「一键修复」，改成更安全的「影子代点」方式。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, inShadow: snap.inShadow, vdom: true, snapshot: snap }, null, 2),
        });
      }

      if (hasEmbeddedPopupOrPanel(el)) {
        issues.push({
          severity: 'warn',
          code: 'ERR_EMBEDDED_PANEL_CLIPPED',
          title: `「${label}」点开时窗口可能会被盒子挡住`,
          sig,
          targetName: label,
          reason: '这个按钮和它的大窗口是连在一起的，直接塞进小格子里，展开时容易被切掉一半。',
          solution: '点下面「一键修复」改成「影子代点」，这样窗口就能完整展开啦。',
          fixAction: 'switch-mirror',
          snippet: JSON.stringify({ sig, childrenCount: el.children?.length || 0, snapshot: snap }, null, 2),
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
          reason: '这个插件的窗口已经弹出来了，但盒子忘了放开点击权限，所以暂时操作不了。',
          solution: '点下面「一键修复」立刻解锁；如果还不行，可以把它移出盒子单独用。',
          fixAction: 'unpark-item',
          snippet: JSON.stringify({ sig, expandedOpen: item.expandedOpen, snapshot: snap }, null, 2),
        });
      }

      if (snap.computed?.display === 'none' && !item.expandedOpen) {
        issues.push({
          severity: 'warn',
          code: 'WARN_ORIGINAL_DISPLAY_NONE',
          title: `「${label}」现在自己藏起来了`,
          sig,
          targetName: label,
          reason: '原插件把自己的按钮藏起来了（可能是还没开，或者只在聊天页才出现），所以点它可能没反应。',
          solution: '可以先点「测试点击」试试能不能叫醒它，或者去扩展设置看看是不是关掉了。',
          fixAction: null,
          snippet: JSON.stringify({ sig, snapshot: snap }, null, 2),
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
          reason: '这个图标里面有好几个能点的地方，平时一般都能正常打开，只是偶尔可能点偏（比如点成关闭或静音）。',
          solution: reparentBlockReason
            ? `如果平时点开都正常，直接忽略就行。当前节点不适合原生直移：${reparentBlockReason}。`
            : '如果点开位置不对，可以一键切换为「原生直移」再测试；正常使用时无需处理。',
          fixAction: reparentBlockReason ? null : 'switch-reparent',
          snippet: JSON.stringify({
            sig,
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
        reason: `用现在的「${item.dockMode === 'reparent' ? '直接放进盒子里' : '镜像代理'}」方式点完后，屏幕上没有检测到窗口变化。模拟点击不等于真实手指点击，部分插件会要求事件直接命中内部画布或原始按钮。`,
        solution: item.dockMode === 'reparent'
          ? '可以先切回「镜像代理」再测一次；如果仍无响应，使用「移出恢复」让原悬浮窗回到桌面。'
          : (reparentBlockReason
            ? `当前不允许安全地改成原生直移（${reparentBlockReason}）。建议点「一键修复」移出并恢复原悬浮窗，避免继续隐藏一个无法可靠代点的按钮。`
            : '可以点「一键修复」切换为「原生直移」再测试；若仍无响应，再移出恢复。'),
        fixAction,
        snippet: JSON.stringify({ sig, trace: item.lastTriggerTrace, snapshot: snap, reparentBlockReason }, null, 2),
      });
    }
  }

  // 2. 检测新旧双开冲突与第三方收纳盒共存冲突
  let rootCount = 0;
  try {
    rootCount = doc.querySelectorAll ? doc.querySelectorAll(`#${ROOT_ID}`).length : 0;
  } catch (_) {}
  if (rootCount > 1 || runtime.legacyDualScriptDetected) {
    issues.push({
      severity: 'error',
      code: 'ERR_DUPLICATE_SELF_INSTANCE',
      title: '检测到「玻璃收纳盒」旧版脚本与新版扩展同时开着',
      sig: '',
      targetName: '全局环境',
      reason: '同时开启了酒馆助手里的旧版收纳盒脚本和顶部扩展版，两边一起抢同一个按钮会导致显示错乱或按键消失。',
      solution: '请去「酒馆助手 (TavernHelper)」里关掉或删掉旧版玻璃收纳盒脚本，只保留扩展版并刷新页面。',
      fixAction: null,
      snippet: JSON.stringify({ rootCount, legacyDualScriptDetected: Boolean(runtime.legacyDualScriptDetected) }, null, 2),
    });
  }
  const conflictBoxes = [];
  for (const sel of ['.edge-panel-root', '#capture-mode-overlay', '#st-dock-manager', '.floating-dock-root']) {
    try {
      const found = doc.querySelector(sel);
      if (found && found.id !== ROOT_ID) conflictBoxes.push(sel);
    } catch (_) {}
  }
  if (conflictBoxes.length > 0) {
    issues.push({
      severity: 'warn',
      code: 'ERR_THIRD_PARTY_DOCK_CONFLICT',
      title: `发现别的收纳盒也在同时开着，可能会抢图标打架`,
      sig: '',
      targetName: '全局环境',
      reason: '同时开了好几个悬浮球收纳插件，大家一起抢同一个小图标，容易闪烁、消失或者点不开。',
      solution: '建议只留一个收纳盒，或者在另一个收纳插件里把冲突的图标放行。',
      fixAction: null,
      snippet: JSON.stringify({ conflictSelectors: conflictBoxes }, null, 2),
    });
  }

  // 3. 检测已记住但未能恢复的悬浮窗（自动排除与已收纳项同 ID 或互为父子的重复历史指纹）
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
      reason: '这几个插件可能在这台设备上没开、已经卸载，或者更新后换了名字。',
      solution: '如果它还在屏幕外面飘着，点顶部「+」重新收一次就行；如果已经不用了，点「一键修复」清理掉旧记录。',
      fixAction: 'prune-missing-saved',
      snippet: JSON.stringify(missingSaved.slice(0, 8), null, 2),
    });
  }

  // 4. 汇总捕获到的运行时异常
  if (diagRuntimeErrors.length > 0) {
    const recent = diagRuntimeErrors.slice(-5).reverse();
    issues.push({
      severity: 'error',
      code: 'ERR_RUNTIME_EXCEPTION',
      title: `刚才记下了 ${diagRuntimeErrors.length} 条运行小报错`,
      sig: '',
      targetName: recent[0].scope,
      reason: `最新一条提示：${recent[0].message}`,
      solution: '点上面的「复制错误报告给开发者」，直接发给作者排查就行，不用自己折腾。',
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
    issues,
    itemsSummary,
    runtimeErrors: diagRuntimeErrors.slice(-10),
  };
  runtime.lastDiagResult = result;
  syncDiagBadge();
  return result;
}

export function applyDiagnosticFix(issue) {
  if (!issue || !issue.fixAction) return false;
  const item = issue.sig ? dockedItems.get(issue.sig) : null;
  try {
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

export function snapshotVisibleOverlays() {
  const set = new Set();
  const checkAndAdd = (n) => {
    if (!n || n.nodeType !== 1 || n.id === ROOT_ID) return;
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
      if (!n || n.id === ROOT_ID) continue;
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
  const sevLabel = (sev) => (sev === 'error' ? '需要处理' : (sev === 'warn' ? '小注意' : '小提醒'));
  const devLabel = r.env.deviceProfile === 'mobile' ? '手机' : (r.env.deviceProfile === 'tablet' ? '平板' : '电脑');
  const lines = [
    `### 玻璃收纳盒体检报告 (v${r.version})`,
    `- 体检时间：${r.scannedAt}`,
    `- 当前设备：${devLabel}（屏幕 ${r.env.viewport}，${r.env.isTouch ? '触屏' : '键鼠'}）｜盒里收了 ${r.env.dockedCount} 个图标（共记住 ${r.env.rememberedCount} 个）`,
    '',
    `#### 一、体检结论（共 ${r.issues.length} 条）`,
  ];
  if (r.issues.length === 0) {
    lines.push('- 太棒啦！盒里所有小图标都很健康，没有发现冲突。如果还有哪个点不开，点一下它的「测试点击」或换一种模式试试就行。');
  } else {
    r.issues.forEach((it, idx) => {
      lines.push(`${idx + 1}. **【${sevLabel(it.severity)}】** ${it.title}`);
      lines.push(`   - 怎么回事：${it.reason}`);
      lines.push(`   - 怎么办：${it.solution}`);
    });
  }
  lines.push('', '#### 二、错误代码与节点快照（请完整复制提交给开发者）', '```json');
  const payload = {
    version: r.version,
    env: r.env,
    issues: r.issues.map((it) => ({
      severity: it.severity,
      code: it.code,
      sig: it.sig,
      title: it.title,
      snippet: it.snippet,
    })),
    dockedItems: r.itemsSummary.map((it) => ({
      sig: it.sig,
      label: it.label,
      dockMode: it.dockMode,
      userMode: it.userMode,
      lastTriggerTrace: it.lastTriggerTrace,
      snapshot: it.snapshot,
    })),
    runtimeErrors: r.runtimeErrors,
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

export function renderDiagnosticsPanel() {
  if (!dom.diagViewEl) return;
  const seq = ++diagRenderSeq;
  dom.diagViewEl.innerHTML = `
    <div class="st-diag-wrap">
      <div class="st-diag-summary">
        <span>正在扫描已收纳悬浮窗与样式冲突...</span>
      </div>
    </div>
  `;
  setManagedTimeout(() => {
    if (!runtime.isDiagOpen || seq !== diagRenderSeq || !dom.diagViewEl) return;
    renderDiagnosticsPanelContent();
  }, 16);
}

export function renderDiagnosticsPanelContent() {
  if (!dom.diagViewEl) return;
  const res = runDiagnosticScan();
  const errCount = res.issues.filter((i) => i.severity === 'error').length;
  const warnCount = res.issues.filter((i) => i.severity === 'warn').length;
  const fixableIssues = res.issues.filter((i) => Boolean(i.fixAction));

  dom.diagViewEl.innerHTML = `
    <div class="st-diag-wrap">
      <div class="st-diag-summary">
        <div class="st-diag-summary-stats">
          ${errCount > 0 ? `<span class="st-diag-pill is-error">需处理 ${errCount}</span>` : ''}
          ${warnCount > 0 ? `<span class="st-diag-pill is-warn">小注意 ${warnCount}</span>` : ''}
          ${errCount === 0 && warnCount === 0 ? `<span class="st-diag-pill is-ok">一切正常</span>` : ''}
          <span class="st-diag-muted">共检查 ${res.env.dockedCount} 个图标</span>
        </div>
        <button type="button" class="st-dock-ghost-btn" data-diag-action="rescan" style="padding:4px 9px;font-size:11px;">重新体检</button>
      </div>

      <div class="st-diag-actions-row">
        ${fixableIssues.length > 0 ? `<button type="button" class="st-dock-primary-btn" data-diag-action="fix-all" style="flex:1;">一键帮我修好 (${fixableIssues.length})</button>` : ''}
        <button type="button" class="st-dock-ghost-btn" data-diag-action="copy-report" style="flex:1;">复制体检报告给作者</button>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">体检结果</span>
        <div class="st-diag-issue-list">
          ${res.issues.length === 0 ? `
            <div class="st-diag-card is-info">
              <div class="st-diag-card-head"><span>太棒啦！所有小图标都很健康</span></div>
              <div>如果还有哪个图标收进盒子后点不开，点下面对应项的「测试点击」，盒子会自动帮你查清楚原因。</div>
            </div>
          ` : res.issues.map((it, idx) => `
            <div class="st-diag-card is-${it.severity}">
              <div class="st-diag-card-head">
                <span>${escapeHtml(it.title)}</span>
                <span class="st-diag-code-badge">${escapeHtml(it.severity === 'error' ? '需处理' : (it.severity === 'warn' ? '小注意' : '小提醒'))}</span>
              </div>
              <div><strong>怎么回事：</strong>${escapeHtml(it.reason)}</div>
              <div class="st-diag-card-sol"><strong>怎么办：</strong>${escapeHtml(it.solution)}</div>
              ${it.snippet ? `<pre class="st-diag-snippet">${escapeHtml(it.snippet)}</pre>` : ''}
              ${it.fixAction ? `<div><button type="button" class="st-chip-btn is-active" data-diag-fix-idx="${idx}">${it.fixAction === 'release-item' ? '移出恢复此项' : '一键修复此项'}</button></div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>

      ${res.itemsSummary.length > 0 ? `
        <div class="st-dock-field">
          <span class="st-dock-field-label">单项实时点击测试（排查「点不动/无响应」）</span>
          <div class="st-diag-test-list">
            ${res.itemsSummary.map((it) => `
              <div class="st-diag-test-row">
                <div class="st-diag-test-meta" title="${escapeAttr(it.sig)}">
                  <strong>${escapeHtml(it.label)}</strong>
                  <span class="st-diag-muted"> · ${it.dockMode === 'reparent' ? '原生直移' : '镜像代理'}</span>
                  ${it.lastTriggerTrace?.liveTestNoResponse ? '<span style="color:#ef4444;font-weight:600;"> · 未响应</span>' : ''}
                </div>
                <button type="button" class="st-chip-btn" data-diag-test-sig="${escapeAttr(it.sig)}">测试点击</button>
                <button type="button" class="st-chip-btn" data-diag-toggle-sig="${escapeAttr(it.sig)}">切模式</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">开发者排查代码（提交 Issue 用）</span>
          <button type="button" class="st-chip-btn" data-diag-action="toggle-report">展开查看</button>
        </div>
        <textarea class="st-diag-report-box" readonly data-diag-report-box style="display:none;"></textarea>
      </div>

      <div class="st-dock-field-row">
        <button type="button" class="st-dock-ghost-btn" data-diag-action="clear-errors">清空错误日志</button>
        <button type="button" class="st-dock-primary-btn" data-diag-action="back">返回收纳盒</button>
      </div>
    </div>
  `;

  let cachedReport = '';
  const getReport = () => {
    if (!cachedReport) cachedReport = buildDiagnosticReportText(res);
    return cachedReport;
  };

  dom.diagViewEl.querySelector('[data-diag-action="rescan"]')?.addEventListener('click', () => {
    renderDiagnosticsPanel();
  });
  dom.diagViewEl.querySelector('[data-diag-action="back"]')?.addEventListener('click', () => {
    switchSubView(null);
  });
  dom.diagViewEl.querySelector('[data-diag-action="clear-errors"]')?.addEventListener('click', () => {
    diagRuntimeErrors.length = 0;
    for (const item of dockedItems.values()) {
      if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
    }
    renderDiagnosticsPanel();
  });
  dom.diagViewEl.querySelector('[data-diag-action="fix-all"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn) { btn.disabled = true; btn.textContent = '正在修复...'; }
    setManagedTimeout(() => {
      for (const issue of fixableIssues) {
        applyDiagnosticFix(issue);
      }
      renderDiagnosticsPanel();
    }, 16);
  });
  dom.diagViewEl.querySelector('[data-diag-action="toggle-report"]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const box = dom.diagViewEl.querySelector('[data-diag-report-box]');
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
  dom.diagViewEl.querySelector('[data-diag-action="copy-report"]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const ok = await copyTextToClipboard(getReport());
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = ok ? '已复制诊断报告 ✓' : '复制失败，请点「展开查看」手动复制';
      setManagedTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 2200);
    }
  });
  dom.diagViewEl.querySelectorAll('[data-diag-fix-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.diagFixIdx);
      const issue = res.issues[idx];
      if (issue) {
        btn.disabled = true;
        btn.textContent = '修复中...';
        setManagedTimeout(() => {
          applyDiagnosticFix(issue);
          renderDiagnosticsPanel();
        }, 16);
      }
    });
  });
  dom.diagViewEl.querySelectorAll('[data-diag-test-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sig = btn.dataset.diagTestSig;
      btn.disabled = true;
      btn.textContent = '测试中...';
      testDockedItemTrigger(sig, () => {
        if (runtime.isDiagOpen) renderDiagnosticsPanel();
      });
    });
  });
  dom.diagViewEl.querySelectorAll('[data-diag-toggle-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sig = btn.dataset.diagToggleSig;
      const item = dockedItems.get(sig);
      if (item) {
        btn.disabled = true;
        setManagedTimeout(() => {
          switchItemDockMode(item, item.dockMode === 'reparent' ? 'mirror' : 'reparent');
          if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
          renderDiagnosticsPanel();
        }, 16);
      }
    });
  });
}

