/**
 * ui.js — 毛玻璃样式注入、面板 DOM 构建、文件夹与外观编辑器、手动更新面板、拖拽排序与手动拾取
 */
import {
  hostWin,
  doc,
  SCRIPT_VERSION,
  DEFAULT_UPDATE_SOURCE,
  BUILTIN_CHANGELOG,
  ROOT_ID,
  STYLE_ID,
  ICON_SHAPES,
  ICON_FROST_PRESETS,
  PRESET_ICONS,
  TINT_PRESETS,
  ORB_SHAPES,
  ORB_ICON_IDB_KEY,
  ICON_IDB_PREFIX,
  defaultAppearance,
  state,
  runtime,
  dom,
  dockedItems,
  releasedElements,
  externalEventCleanups,
  iconDataUrlCache,
  compareSemver,
  isAllowedUpdateUrl,
  saveState,
  updatePreHideStyles,
  saveIconToIdb,
  deleteIconFromIdb,
  getItemIconIdbKey,
  resolveStoredIconUrl,
  resolveEffectiveIconShape,
  isPrimaryTouchDevice,
  getActiveOrbPosition,
  saveActiveOrbPosition,
  getViewportSize,
  escapeHtml,
  escapeAttr,
  hexToRgb,
  getEffectiveMode,
  onTrackPointerType,
  setManagedTimeout,
} from './state.js';
import {
  getItemSourceType,
  isHardForbiddenZone,
  isForbiddenZone,
  isCandidateVisible,
  hasVisualIcon,
  getElementSignature,
  scanFloatingElements,
  restoreRememberedBalls,
  containsEditableInput,
  isTextHeavyContent,
  inferElementLabel,
  scheduleScan,
} from './scanner.js';
import {
  hasFrameworkVdomMarker,
  getNativeReparentBlockReason,
  switchItemDockMode,
  renderItemIcon,
  flushDirtyIcons,
  compressImageFile,
  dockElement,
  undockElement,
  reclaimAllReleased,
  reconcileReleasedElements,
  pruneDeadItems,
  refreshAllIcons,
  isElParked,
} from './dockEngine.js';
import { renderDiagnosticsPanel, syncDiagBadge, autoRefreshQuietDiagBadge, onDiagWinError, onDiagRejection } from './diagnostics.js';
import { invokeAction } from '../src/core/serviceBridge.js';

export function applyAppearanceVars() {
  if (!dom.rootEl) return;
  const ap = state.appearance;
  const mode = getEffectiveMode();
  const { r, g, b } = hexToRgb(ap.tintHex);
  const opacity = Math.max(0.2, Math.min(0.95, Number(ap.opacity) || 0.68));
  const strongOpacity = Math.min(0.96, opacity + 0.14);
  const blur = Math.max(2, Math.min(38, Number(ap.blur) || 22));
  const radius = Math.max(10, Math.min(32, Number(ap.radius) || 22));
  const cols = [3, 4, 5].includes(Number(ap.columns)) ? Number(ap.columns) : 3;
  const acc = hexToRgb(ap.accentHex || '#8b5e3c');
  // 图标卡片/输入框/诊断页代码区统一跟随外观主题、色调与圆角设置。
const tileOpacity = mode === 'dark' ? 0.09 : 0.52;
const tileHoverOpacity = mode === 'dark' ? 0.17 : 0.86;
const cardRadius = Math.max(8, Math.min(18, Math.round(radius * 0.56)));
const codeBg = mode === 'dark'
    ? `rgba(${Math.round(r * 0.25)}, ${Math.round(g * 0.25)}, ${Math.round(b * 0.25)}, 0.42)`
 : `rgba(${Math.round(r * 0.92)}, ${Math.round(g * 0.92)}, ${Math.round(b * 0.92)}, ${Math.min(0.84, opacity + 0.08).toFixed(2)})`;
  const orbShape = ORB_SHAPES.some((s) => s.id === ap.orbShape) ? ap.orbShape : 'squircle';
const orbScale = Math.max(0.75, Math.min(1.45, Number(ap.orbScale) || 1));
const orbOpacity = Math.max(0.25, Math.min(1, Number(ap.orbOpacity) || 0.86));
const iconFrostBlur = Math.max(0, Math.min(5, Number(ap.iconFrostBlur) || 0));
const iconFrostOpacity = Math.max(0, Math.min(0.65, Number(ap.iconFrostOpacity) || 0));
const iconSize = Math.max(28, Math.min(64, Number(ap.iconSize) || 46));
const iconShape = ICON_SHAPES.some((s) => s.id === ap.iconShape) ? ap.iconShape : defaultAppearance.iconShape;
const hasIconFrost = iconFrostBlur > 0.05 || iconFrostOpacity > 0.01;

dom.rootEl.setAttribute('data-theme', mode);
dom.rootEl.setAttribute('data-cols', String(cols));
dom.rootEl.setAttribute('data-icon-frost', hasIconFrost ? 'on' : 'off');
dom.rootEl.setAttribute('data-icon-shape', iconShape);
dom.rootEl.style.setProperty('--dock-bg', `rgba(${r}, ${g}, ${b}, ${opacity.toFixed(2)})`);
dom.rootEl.style.setProperty('--dock-bg-strong', `rgba(${r}, ${g}, ${b}, ${strongOpacity.toFixed(2)})`);
dom.rootEl.style.setProperty('--dock-tile-bg', `rgba(${r}, ${g}, ${b}, ${tileOpacity.toFixed(2)})`);
dom.rootEl.style.setProperty('--dock-tile-hover', `rgba(${r}, ${g}, ${b}, ${tileHoverOpacity.toFixed(2)})`);
dom.rootEl.style.setProperty('--dock-code-bg', codeBg);
dom.rootEl.style.setProperty('--dock-blur', `${blur}px`);
dom.rootEl.style.setProperty('--dock-radius', `${radius}px`);
dom.rootEl.style.setProperty('--dock-card-radius', `${cardRadius}px`);
  dom.rootEl.style.setProperty('--dock-cols', String(cols));
  dom.rootEl.style.setProperty('--dock-accent', ap.accentHex || '#8b5e3c');
  dom.rootEl.style.setProperty('--dock-accent-rgb', `${acc.r}, ${acc.g}, ${acc.b}`);
  dom.rootEl.style.setProperty('--dock-accent-soft', `rgba(${acc.r}, ${acc.g}, ${acc.b}, 0.15)`);

  // 图标毛玻璃覆层变量
  dom.rootEl.style.setProperty('--icon-frost-blur', `${iconFrostBlur.toFixed(1)}px`);
  dom.rootEl.style.setProperty('--icon-frost-hi', `${Math.min(0.78, iconFrostOpacity + 0.14).toFixed(2)}`);
  dom.rootEl.style.setProperty('--icon-frost-lo', `${Math.max(0, iconFrostOpacity * 0.52).toFixed(2)}`);
  dom.rootEl.style.setProperty('--icon-frost-rim', `${Math.min(0.88, iconFrostOpacity + 0.32).toFixed(2)}`);
  dom.rootEl.style.setProperty('--icon-frost-border', `${Math.min(0.72, iconFrostOpacity + 0.22).toFixed(2)}`);
  dom.rootEl.style.setProperty('--dock-icon-size', `${iconSize}px`);
  dom.rootEl.style.setProperty('--dock-icon-scale', (iconSize / 46).toFixed(3));

  // 主悬浮球本体尺寸、透明度与自定义颜色
  dom.rootEl.style.setProperty('--orb-scale', orbScale.toFixed(2));
  dom.rootEl.style.setProperty('--orb-opacity', orbOpacity.toFixed(2));

  if (dom.orbEl) {
    dom.orbEl.dataset.shape = orbShape;
    const customOrbHex = String(ap.orbColorHex || '').trim();
    if (/^#[0-9a-f]{3,6}$/i.test(customOrbHex)) {
      const oc = hexToRgb(customOrbHex);
      const lum = (0.299 * oc.r + 0.587 * oc.g + 0.114 * oc.b) / 255;
      const hiR = Math.min(255, oc.r + 36);
      const hiG = Math.min(255, oc.g + 36);
      const hiB = Math.min(255, oc.b + 36);
      dom.orbEl.dataset.customColor = 'true';
      dom.orbEl.style.setProperty('--orb-custom-raw', customOrbHex);
      dom.orbEl.style.setProperty('--orb-custom-rgb', `${oc.r}, ${oc.g}, ${oc.b}`);
      dom.orbEl.style.setProperty('--orb-custom-bg', `linear-gradient(150deg, rgba(${hiR}, ${hiG}, ${hiB}, 0.92), rgba(${oc.r}, ${oc.g}, ${oc.b}, 0.84))`);
      dom.orbEl.style.setProperty('--orb-custom-fg', lum > 0.56 ? '#1f2937' : '#ffffff');
    } else {
      delete dom.orbEl.dataset.customColor;
      dom.orbEl.style.removeProperty('--orb-custom-raw');
      dom.orbEl.style.removeProperty('--orb-custom-rgb');
      dom.orbEl.style.removeProperty('--orb-custom-bg');
      dom.orbEl.style.removeProperty('--orb-custom-fg');
    }
    positionOrb();
  }
  for (const [sig, item] of dockedItems.entries()) {
    if (item?.stageEl) {
      item.stageEl.dataset.shape = resolveEffectiveIconShape(state.customIcons[sig]);
    }
  }
  renderOrbIcon();
}


// ==================== 样式注入 ====================

export function injectStyles() {
  const oldStyle = doc.getElementById(STYLE_ID);
  if (oldStyle) oldStyle.remove();

  dom.styleEl = doc.createElement('style');
  dom.styleEl.id = STYLE_ID;
  dom.styleEl.textContent = `
    .st-dock-parked,
    [data-st-dock-parked="1"] {
      clip-path: inset(100%) !important;
      -webkit-clip-path: inset(100%) !important;
      pointer-events: none !important;
    }
    .st-dock-parked *,
    [data-st-dock-parked="1"] * {
      pointer-events: none !important;
    }

    @keyframes stVinylSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes stOrbBreathe {
      0%, 100% {
        box-shadow:
          0 0 0 2px rgba(var(--dock-accent-rgb), 0.24),
          0 0 14px 2px rgba(var(--dock-accent-rgb), 0.34),
          inset 0 1px 2px rgba(255, 255, 255, 0.78);
      }
      50% {
        box-shadow:
          0 0 0 7px rgba(var(--dock-accent-rgb), 0.14),
          0 0 26px 8px rgba(var(--dock-accent-rgb), 0.52),
          inset 0 1px 4px rgba(255, 255, 255, 0.92);
      }
    }

    #${ROOT_ID} {
      --dock-bg: rgba(255, 255, 255, 0.68);
      --dock-bg-strong: rgba(255, 255, 255, 0.84);
      --dock-blur: 22px;
      --dock-radius: 22px;
      --dock-cols: 3;
      --dock-tile-bg: rgba(255, 255, 255, 0.52);
      --dock-tile-hover: rgba(255, 255, 255, 0.86);
      --dock-border: rgba(255, 255, 255, 0.72);
      --dock-border-soft: rgba(120, 110, 100, 0.14);
      --dock-text: #2a2624;
      --dock-text-muted: rgba(42, 38, 36, 0.62);
      --dock-ink-rgb: 42, 38, 36;
      --dock-surface-rgb: 255, 255, 255;
      --dock-accent: #8b5e3c;
      --dock-accent-rgb: 139, 94, 60;
      --dock-accent-soft: rgba(139, 94, 60, 0.15);
      --dock-shadow: 0 12px 36px rgba(30, 24, 18, 0.16), 0 2px 8px rgba(30, 24, 18, 0.08);
      --dock-orb-shadow: 0 6px 22px rgba(30, 24, 18, 0.20), inset 0 1px 1px rgba(255, 255, 255, 0.82);
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 99950;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      -webkit-tap-highlight-color: transparent;
    }

    /* 诊断页降低自身层级，给第三方悬浮窗和弹层让位；退出后恢复。 */
    #${ROOT_ID}[data-diag-open="true"] { z-index: 900 !important; }
    #${ROOT_ID}[data-hub-open="true"] { visibility: hidden !important; pointer-events: none !important; }

    #${ROOT_ID}[data-theme="dark"] {
      --dock-tile-bg: rgba(255, 255, 255, 0.09);
      --dock-tile-hover: rgba(255, 255, 255, 0.17);
      --dock-border: rgba(255, 255, 255, 0.18);
      --dock-border-soft: rgba(255, 255, 255, 0.11);
      --dock-text: #f3f4f8;
      --dock-text-muted: rgba(243, 244, 248, 0.64);
      --dock-ink-rgb: 243, 244, 248;
      --dock-surface-rgb: 28, 30, 38;
      --dock-shadow: 0 16px 42px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.25);
      --dock-orb-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), inset 0 1px 1px rgba(255, 255, 255, 0.24);
    }

    .st-preset-icon {
      width: 42px;
      height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }
    .st-preset-vinyl {
      border-radius: 12px;
      background: linear-gradient(145deg, rgba(255, 255, 255, 0.24), rgba(0, 0, 0, 0.08));
    }
    .st-vinyl-disc {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #3a3a42 0%, #151519 48%, #0c0c0f 100%);
      border: 1px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.34);
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      animation: stVinylSpin 11s linear infinite;
    }
    .st-vinyl-grooves {
      position: absolute;
      inset: 3px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.09);
      box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.04);
    }
    .st-vinyl-center {
      width: 17px;
      height: 17px;
      border-radius: 50%;
      background: linear-gradient(135deg, #e53935, #c62828);
      overflow: hidden;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .st-vinyl-cover { width: 100%; height: 100%; object-fit: cover; display: block; }
    .st-vinyl-hole {
      position: absolute;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: #141418;
      border: 1px solid rgba(255, 255, 255, 0.45);
    }
    .st-vinyl-arm {
      position: absolute;
      top: 2px;
      right: 3px;
      width: 4px;
      height: 15px;
      border-radius: 3px;
      background: linear-gradient(180deg, #f1f3f5, #9aa0a6);
      transform: rotate(22deg);
      transform-origin: top center;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }

    /* ===== 主收纳球：4种外型 ===== */
    .st-dock-orb {
      position: fixed;
      width: calc(46px * var(--orb-scale, 1));
      height: calc(46px * var(--orb-scale, 1));
      border-radius: calc(16px * var(--orb-scale, 1));
      background: var(--dock-bg-strong);
      backdrop-filter: blur(var(--dock-blur)) saturate(175%);
      -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(175%);
      border: 1px solid var(--dock-border);
      box-shadow: var(--dock-orb-shadow);
      color: var(--dock-text);
      opacity: var(--orb-opacity, 0.86);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: grab;
      pointer-events: auto;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      overflow: visible;
      padding: 0;
      transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease, border-radius 0.28s ease, width 0.22s ease, height 0.22s ease;
      z-index: 99952;
    }
    .st-dock-orb:active { cursor: grabbing; transform: scale(0.94); }
    .st-dock-orb[data-modal-yield="true"] { pointer-events: none !important; opacity: 0.16 !important; }
    .st-dock-orb[data-stm-reading-hide="true"] { pointer-events: none !important; opacity: 0 !important; }
    .st-dock-orb.is-dragging { transition: none !important; opacity: 0.95 !important; }
    .st-dock-orb.is-idle.side-right { transform: translateX(calc(22px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.62); border-radius: 16px 6px 6px 16px; }
    .st-dock-orb.is-idle.side-left { transform: translateX(calc(-22px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.62); border-radius: 6px 16px 16px 6px; }
    @media (pointer: coarse) {
      .st-dock-orb.is-idle.side-right { transform: translateX(calc(14px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.72); }
      .st-dock-orb.is-idle.side-left { transform: translateX(calc(-14px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.72); }
      .st-dock-orb[data-shape="circle"].is-idle.side-right { transform: translateX(calc(16px * var(--orb-scale, 1))); }
      .st-dock-orb[data-shape="circle"].is-idle.side-left { transform: translateX(calc(-16px * var(--orb-scale, 1))); }
    }
    @media (hover: hover) and (pointer: fine) {
      .st-dock-orb.is-idle:hover { transform: translateX(0); opacity: var(--orb-opacity, 0.86); }
    }
    .st-dock-orb, .st-dock-slot, .st-dock-btn, .st-dock-chip, .st-update-btn {
      -webkit-tap-highlight-color: transparent;
      -webkit-touch-callout: none;
    }

    .st-dock-orb-icon { width: calc(22px * var(--orb-scale, 1)); height: calc(22px * var(--orb-scale, 1)); transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1); }
    .st-dock-orb:not([data-shape="bookmark"]).is-open .st-dock-orb-icon { transform: rotate(45deg); }
    .st-dock-orb-custom-img { width: calc(34px * var(--orb-scale, 1)); height: calc(34px * var(--orb-scale, 1)); border-radius: 11px; object-fit: cover; pointer-events: none; }

    /* 外型 2：圆形 */
    .st-dock-orb[data-shape="circle"] {
      width: calc(48px * var(--orb-scale, 1));
      height: calc(48px * var(--orb-scale, 1));
      border-radius: 50%;
    }
    .st-dock-orb[data-shape="circle"].is-idle.side-right { transform: translateX(calc(24px * var(--orb-scale, 1))); border-radius: 50%; }
    .st-dock-orb[data-shape="circle"].is-idle.side-left { transform: translateX(calc(-24px * var(--orb-scale, 1))); border-radius: 50%; }
    .st-dock-orb[data-shape="circle"] .st-dock-orb-custom-img { border-radius: 50%; }

    /* 外型 3：清新水色书签体（去除外圈气泡，仅保留镂空书签挂边） */
    .st-dock-orb[data-shape="bookmark"],
    .st-dock-orb[data-shape="bookmark"][data-custom-color="true"] {
      width: calc(24px * var(--orb-scale, 1));
      height: calc(38px * var(--orb-scale, 1));
      border-radius: 0;
      background: transparent !important;
      border: none !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      color: #36b8d4;
    }
    .st-dock-orb[data-shape="bookmark"][data-custom-color="true"] {
      color: var(--orb-custom-raw, #36b8d4) !important;
    }
    .st-dock-orb[data-shape="bookmark"]::before {
      display: none !important;
      content: none !important;
    }
    .st-dock-orb[data-shape="bookmark"].side-right {
      justify-content: flex-end;
      padding-right: 0;
      border-radius: 0;
    }
    .st-dock-orb[data-shape="bookmark"].side-left {
      justify-content: flex-start;
      padding-left: 0;
      border-radius: 0;
    }
    .st-dock-orb[data-shape="bookmark"].is-idle.side-right {
      transform: translateX(calc(10px * var(--orb-scale, 1)));
      opacity: calc(var(--orb-opacity, 0.86) * 0.74);
      border-radius: 0;
    }
    .st-dock-orb[data-shape="bookmark"].is-idle.side-left {
      transform: translateX(calc(-10px * var(--orb-scale, 1)));
      opacity: calc(var(--orb-opacity, 0.86) * 0.74);
      border-radius: 0;
    }
    .st-dock-orb[data-shape="bookmark"] .st-dock-orb-icon {
      width: calc(24px * var(--orb-scale, 1));
      height: calc(30px * var(--orb-scale, 1));
      transform-origin: 50% 50%;
      will-change: transform;
      transition: transform 0.44s cubic-bezier(0.22, 1, 0.36, 1);
      filter: drop-shadow(0 1px 2.5px rgba(14, 52, 68, 0.34)) drop-shadow(0 0 1px rgba(255, 255, 255, 0.82));
    }
    .st-dock-orb[data-shape="bookmark"].is-open .st-dock-orb-icon,
    .st-dock-orb[data-shape="bookmark"].side-right.is-open .st-dock-orb-icon {
      transform: translateX(calc(-3px * var(--orb-scale, 1))) rotate(90deg);
    }
    .st-dock-orb[data-shape="bookmark"].side-left.is-open .st-dock-orb-icon {
      transform: translateX(calc(3px * var(--orb-scale, 1))) rotate(-90deg);
    }
    .st-dock-orb[data-shape="bookmark"] .st-dock-orb-custom-img {
      width: calc(24px * var(--orb-scale, 1));
      height: calc(24px * var(--orb-scale, 1));
      border-radius: 8px;
    }

    /* 外型 4：呼吸灯体 */
    .st-dock-orb[data-shape="breathe"] {
      width: calc(46px * var(--orb-scale, 1));
      height: calc(46px * var(--orb-scale, 1));
      border-radius: 50%;
      background: radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.92), var(--dock-bg-strong) 58%, rgba(var(--dock-accent-rgb), 0.30) 100%);
      border: 1.5px solid rgba(var(--dock-accent-rgb), 0.55);
      animation: stOrbBreathe 3.2s ease-in-out infinite;
    }
    .st-dock-orb[data-shape="breathe"].is-idle.side-right { transform: translateX(calc(21px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.78); border-radius: 50%; }
    .st-dock-orb[data-shape="breathe"].is-idle.side-left { transform: translateX(calc(-21px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.78); border-radius: 50%; }
    .st-dock-orb[data-shape="breathe"] .st-dock-orb-custom-img { border-radius: 50%; }

    /* 外型 5：可贴边的竖状粗线 */
    .st-dock-orb[data-shape="bar"],
    .st-dock-orb[data-shape="bar"][data-custom-color="true"] {
      width: calc(16px * var(--orb-scale, 1));
      height: calc(38px * var(--orb-scale, 1));
      border-radius: 0;
      background: transparent !important;
      border: none !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    .st-dock-orb[data-shape="bar"].side-right {
      justify-content: flex-end;
      padding-right: 1px;
    }
    .st-dock-orb[data-shape="bar"].side-left {
      justify-content: flex-start;
      padding-left: 1px;
    }
    .st-dock-orb-bar {
      display: block;
      width: calc(6.5px * var(--orb-scale, 1));
      height: calc(27px * var(--orb-scale, 1));
      border-radius: 999px;
      background: linear-gradient(180deg, rgba(var(--dock-accent-rgb), 0.74) 0%, rgba(var(--dock-accent-rgb), 0.92) 100%);
      border: 1px solid rgba(255, 255, 255, 0.80);
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22), inset 0 1px 1px rgba(255, 255, 255, 0.72);
      backdrop-filter: blur(var(--dock-blur)) saturate(165%);
      -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(165%);
      pointer-events: none;
      transition: width 0.22s ease, height 0.22s ease, transform 0.24s ease, box-shadow 0.24s ease;
    }
    .st-dock-orb[data-shape="bar"][data-custom-color="true"] .st-dock-orb-bar {
      background: var(--orb-custom-bg) !important;
      border-color: rgba(255, 255, 255, 0.84);
    }
    .st-dock-orb[data-shape="bar"].is-open .st-dock-orb-bar {
      width: calc(8px * var(--orb-scale, 1));
      box-shadow: 0 0 12px rgba(var(--dock-accent-rgb), 0.44), inset 0 1px 1px rgba(255, 255, 255, 0.86);
    }
    .st-dock-orb[data-shape="bar"].is-idle.side-right {
      transform: translateX(calc(3.5px * var(--orb-scale, 1)));
      opacity: calc(var(--orb-opacity, 0.86) * 0.70);
      border-radius: 0;
    }
    .st-dock-orb[data-shape="bar"].is-idle.side-left {
      transform: translateX(calc(-3.5px * var(--orb-scale, 1)));
      opacity: calc(var(--orb-opacity, 0.86) * 0.70);
      border-radius: 0;
    }

    @media (hover: hover) and (pointer: fine) {
      .st-dock-orb.is-idle:hover,
      .st-dock-orb[data-shape].is-idle.side-right:hover,
      .st-dock-orb[data-shape].is-idle.side-left:hover {
        transform: translateX(0);
        opacity: var(--orb-opacity, 0.86);
      }
    }

    /* 自定义悬浮窗本体颜色（气泡型外型：圆角方形 / 圆形 / 呼吸灯体） */
    .st-dock-orb:not([data-shape="bookmark"]):not([data-shape="bar"])[data-custom-color="true"] {
      background: var(--orb-custom-bg) !important;
      color: var(--orb-custom-fg) !important;
    }

    .st-dock-badge {
      position: absolute;
      top: -5px;
      right: -5px;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--dock-accent);
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      line-height: 18px;
      text-align: center;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
      pointer-events: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .st-dock-orb[data-shape="bookmark"] .st-dock-badge,
    .st-dock-orb[data-shape="bar"] .st-dock-badge {
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      font-size: 10px;
      line-height: 16px;
      top: -5px;
    }
    .st-dock-orb[data-shape="bookmark"].side-right .st-dock-badge { right: auto; left: -2px; }
    .st-dock-orb[data-shape="bookmark"].side-left .st-dock-badge { left: auto; right: -2px; }
    .st-dock-orb[data-shape="bar"].side-right .st-dock-badge { right: 1px; left: auto; top: -7px; }
    .st-dock-orb[data-shape="bar"].side-left .st-dock-badge { left: 1px; right: auto; top: -7px; }
    .st-dock-orb.is-idle .st-dock-badge { opacity: 0; transform: scale(0.6); }

    .st-dock-panel {
      position: fixed;
      width: min(356px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
      max-height: min(520px, calc(100vh - 76px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)));
      max-height: min(520px, calc(100dvh - 76px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)));
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      display: flex;
      flex-direction: column;
      border-radius: var(--dock-radius);
      background: var(--dock-bg);
      backdrop-filter: blur(var(--dock-blur)) saturate(180%);
      -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(180%);
      border: 1px solid var(--dock-border);
      box-shadow: var(--dock-shadow);
      color: var(--dock-text);
      pointer-events: none;
      visibility: hidden;
      opacity: 0;
      transform: scale(0.92) translateY(6px);
      transition: opacity 0.24s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0.24s;
      overflow: hidden;
      z-index: 99951;
    }
    .st-dock-panel.is-open { pointer-events: auto; visibility: visible; opacity: 1; transform: scale(1) translateY(0); transition: opacity 0.24s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0s; }
    .st-dock-panel:not(.is-open) * { pointer-events: none !important; }
   /* 诊断与错误日志页完全同步美化设置的毛玻璃底色、透明度、模糊度、圆角与主题配色 */
  .st-dock-panel.is-diag-mode {
      background: var(--dock-bg);
      backdrop-filter: blur(var(--dock-blur)) saturate(180%);
      -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(180%);
      border-radius: var(--dock-radius);
      border: 1px solid var(--dock-border);
      box-shadow: var(--dock-shadow);
      color: var(--dock-text);
    }
    .st-dock-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 12px 9px 14px;
      border-bottom: 1px solid var(--dock-border-soft);
      user-select: none;
      gap: 6px;
    }
    .st-dock-title-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .st-dock-title { font-size: 14px; font-weight: 600; letter-spacing: 0.02em; white-space: nowrap; }
    .st-dock-ver-pill {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
      background: rgba(var(--dock-ink-rgb), 0.07);
      color: rgba(var(--dock-ink-rgb), 0.78);
      font-size: 11px;
      font-weight: 500;
      line-height: 1.3;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
    }
    .st-dock-ver-pill:hover {
      background: rgba(var(--dock-accent-rgb), 0.14);
      border-color: rgba(var(--dock-accent-rgb), 0.36);
      color: rgb(var(--dock-ink-rgb));
    }
    .st-dock-ver-pill.is-active {
      background: rgba(var(--dock-accent-rgb), 0.18);
      border-color: rgba(var(--dock-accent-rgb), 0.45);
      color: rgb(var(--dock-accent-rgb));
    }
    .st-dock-ver-dot {
      display: none;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #ef4444;
      box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.25);
    }
    .st-dock-ver-pill.has-update .st-dock-ver-dot {
      display: inline-block;
    }

    .st-update-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(var(--dock-ink-rgb), 0.10);
    }
    .st-update-back-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: rgba(var(--dock-ink-rgb), 0.07);
      color: rgb(var(--dock-ink-rgb));
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .st-update-back-btn:hover { background: rgba(var(--dock-ink-rgb), 0.14); }
    .st-update-title { font-size: 14px; font-weight: 600; flex: 1; }
    .st-update-tag {
      font-size: 10px;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(var(--dock-accent-rgb), 0.16);
      color: rgb(var(--dock-accent-rgb));
      font-weight: 600;
    }
    .st-update-meta {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12.5px;
      line-height: 1.5;
      color: rgba(var(--dock-ink-rgb), 0.88);
    }
    .st-update-status {
      font-size: 12px;
      color: rgba(var(--dock-ink-rgb), 0.72);
    }
    .st-update-status.is-new { color: rgb(var(--dock-accent-rgb)); font-weight: 600; }
    .st-update-status.is-err { color: #e05252; }
    .st-update-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .st-update-btn {
      flex: 0 0 auto;
      padding: 7px 14px;
      border-radius: 10px;
      border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
      background: rgba(var(--dock-ink-rgb), 0.08);
      color: rgb(var(--dock-ink-rgb));
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s ease, opacity 0.15s ease, border-color 0.15s ease;
    }
    .st-update-btn:hover:not(:disabled) {
      background: rgba(var(--dock-ink-rgb), 0.15);
    }
    .st-update-btn.is-primary:not(:disabled) {
      background: rgb(var(--dock-accent-rgb));
      border-color: rgb(var(--dock-accent-rgb));
      color: #ffffff;
    }
    .st-update-btn:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
    .st-update-config {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 9px 10px;
      border-radius: 11px;
      background: rgba(var(--dock-ink-rgb), 0.05);
      border: 1px solid rgba(var(--dock-ink-rgb), 0.09);
    }
    .st-update-source-row {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .st-update-source-input {
      flex: 1;
      min-width: 0;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
      background: rgba(var(--dock-surface-rgb), 0.65);
      color: rgb(var(--dock-ink-rgb));
      font-size: 11.5px;
      outline: none;
    }
    .st-update-source-input:focus {
      border-color: rgb(var(--dock-accent-rgb));
    }
    .st-update-divider {
      height: 1px;
      background: rgba(var(--dock-ink-rgb), 0.10);
      margin: 2px 0;
    }
    .st-update-log-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .st-update-log-ver {
      font-size: 13.5px;
      font-weight: 700;
      margin-bottom: 5px;
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .st-update-log-date {
      font-size: 11px;
      font-weight: 400;
      color: rgba(var(--dock-ink-rgb), 0.52);
    }
    .st-update-log-ul {
      margin: 0;
      padding-left: 16px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      line-height: 1.55;
      color: rgba(var(--dock-ink-rgb), 0.84);
    }
    .st-dock-count {
      font-size: 11px;
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--dock-accent-soft);
      color: var(--dock-accent);
      font-weight: 600;
    }
    .st-dock-actions { display: flex; align-items: center; gap: 2px; }
    .st-dock-btn {
      width: 29px;
      height: 29px;
      border: none;
      border-radius: 9px;
      background: transparent;
      color: var(--dock-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.18s ease, color 0.18s ease, transform 0.15s ease;
      padding: 0;
    }
    .st-dock-btn:hover { background: var(--dock-tile-hover); }
    .st-dock-btn:active { transform: scale(0.92); }
    .st-dock-btn.is-active { background: var(--dock-accent); color: #fff; }
    .st-dock-btn[data-action="diagnostics"] { position: relative; }
    .st-dock-btn[data-action="diagnostics"]::after {
      content: "";
      position: absolute;
      top: 4px;
      right: 4px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      opacity: 0;
      transform: scale(0.5);
      transition: opacity 0.2s ease, transform 0.2s ease;
      pointer-events: none;
    }
    .st-dock-btn[data-action="diagnostics"].has-diag-error::after {
      background: #ef4444;
      box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.28);
      opacity: 1;
      transform: scale(1);
    }
    .st-dock-btn[data-action="diagnostics"].has-diag-warn::after {
      background: #f59e0b;
      box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.28);
      opacity: 1;
      transform: scale(1);
    }
    .st-diag-wrap {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .st-diag-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 11px;
      border-radius: var(--dock-card-radius, 12px);
      background: var(--dock-tile-bg);
      border: 1px solid var(--dock-border-soft);
      font-size: 12px;
      color: var(--dock-text);
    }
    .st-diag-muted { color: var(--dock-text-muted); }
    .st-diag-summary-stats {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .st-diag-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
    }
    .st-diag-pill.is-error { background: rgba(239, 68, 68, 0.16); color: #dc2626; }
    .st-diag-pill.is-warn { background: rgba(245, 158, 11, 0.18); color: #b45309; }
    .st-diag-pill.is-ok { background: rgba(16, 185, 129, 0.16); color: #059669; }
    #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-error { color: #fca5a5; }
    #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-warn { color: #fcd34d; }
    #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-ok { color: #6ee7b7; }
    .st-diag-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .st-diag-issue-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .st-diag-card {
      padding: 9px 10px;
      border-radius: var(--dock-card-radius, 12px);
      background: var(--dock-tile-bg);
      border: 1px solid var(--dock-border-soft);
      border-left: 3px solid var(--dock-accent);
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--dock-text);
      transition: background 0.18s ease, border-color 0.18s ease;
    }
    .st-diag-card:hover { background: var(--dock-tile-hover); border-color: var(--dock-border); }
    .st-diag-card.is-error { border-left-color: #ef4444; }
    .st-diag-card.is-warn { border-left-color: #f59e0b; }
    .st-diag-card.is-info { border-left-color: var(--dock-accent);}
    .st-diag-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-weight: 600;
      color: var(--dock-text);
    }
    .st-diag-code-badge { white-space: nowrap; flex-shrink: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 6px;
      background: rgba(var(--dock-ink-rgb), 0.08);
      border: 1px solid var(--dock-border-soft);
      color: var(--dock-text-muted);
    }
    .st-diag-card-sol {
      padding: 5px 8px;
      border-radius: calc(var(--dock-card-radius, 12px) - 3px);
      background: var(--dock-accent-soft);
      color: var(--dock-text);
    }
    .st-diag-snippet {
      margin: 0;
      padding: 6px 8px;
      border-radius: calc(var(--dock-card-radius, 12px) - 3px);
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-code-bg, rgba(var(--dock-ink-rgb), 0.06));
      color: var(--dock-text);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      line-height: 1.45;
      max-height: 92px;
      overflow: hidden;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .st-diag-test-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .st-diag-test-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 9px;
      border-radius: var(--dock-card-radius, 12px);
      background: var(--dock-tile-bg);
      border: 1px solid var(--dock-border-soft);
      font-size: 11.5px;
      color: var(--dock-text);
      transition: background 0.18s ease, border-color 0.18s ease;
    }
    .st-diag-test-row:hover { background: var(--dock-tile-hover); border-color: var(--dock-border); }
    .st-diag-test-meta {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .st-diag-report-box {
      width: 100%;
      min-height: 120px;
      max-height: 190px;
      padding: 8px;
      border-radius: calc(var(--dock-card-radius, 12px) - 2px);
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-code-bg, rgba(var(--dock-ink-rgb), 0.06));
      color: var(--dock-text);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      line-height: 1.45;
      resize: vertical;
      box-sizing: border-box;
      user-select: text;
      -webkit-user-select: text;
    }


    .st-dock-folders {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      overflow-x: auto;
      border-bottom: 1px solid var(--dock-border-soft);
      scrollbar-width: none;
      user-select: none;
    }
    .st-dock-folders::-webkit-scrollbar { display: none; }
    .st-folder-tab {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-tile-bg);
      color: var(--dock-text);
      font-size: 11.5px;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
    }
    .st-folder-tab.is-active { background: var(--dock-accent); border-color: var(--dock-accent); color: #fff; font-weight: 600; }
    .st-folder-tab-num { font-size: 10px; opacity: 0.72; }
    .st-folder-tab-del { display: none; margin-left: 2px; font-size: 12px; line-height: 1; opacity: 0.85; }
    .st-dock-panel.is-sorting .st-folder-tab-del { display: inline; }
    .st-folder-add {
      padding: 4px 9px;
      border-radius: 999px;
      border: 1px dashed var(--dock-accent);
      background: transparent;
      color: var(--dock-accent);
      font-size: 11.5px;
      white-space: nowrap;
      cursor: pointer;
    }

    .st-dock-sort-hint {
      display: none;
      padding: 6px 12px;
      font-size: 11px;
      color: var(--dock-accent);
      background: var(--dock-accent-soft);
      border-bottom: 1px solid var(--dock-border-soft);
      text-align: center;
    }
    .st-dock-panel.is-sorting .st-dock-sort-hint { display: block; }

    .st-dock-grid {
      display: grid;
      grid-template-columns: repeat(var(--dock-cols), minmax(0, 1fr));
      gap: 10px;
      padding: 12px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      min-height: 92px;
    }
    #${ROOT_ID}[data-cols="5"] .st-dock-panel {
      width: min(94vw, 396px);
    }
    #${ROOT_ID}[data-cols="5"] .st-dock-grid {
      gap: 6px;
      padding: 10px;
      max-height: min(64vh, 430px);
    }
    #${ROOT_ID}[data-cols="5"] .st-dock-slot {
      padding: 7px 3px 6px;
      gap: 4px;
    }
    #${ROOT_ID}[data-cols="5"] .st-dock-slot-label {
      font-size: 10.5px;
    }
    .st-dock-empty {
      grid-column: 1 / -1;
      text-align: center;
      padding: 14px 10px;
      font-size: 12px;
      color: var(--dock-text-muted);
      line-height: 1.6;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .st-quick-assign-list {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
      margin-top: 2px;
    }
    .st-quick-assign-chip {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px dashed var(--dock-accent);
      background: var(--dock-tile-bg);
      color: var(--dock-text);
      font-size: 11px;
      cursor: pointer;
    }
    .st-quick-assign-chip:hover {
      background: var(--dock-accent);
      color: #fff;
      border-style: solid;
    }

    .st-dock-slot {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 10px 5px 8px;
      border-radius: 16px;
      background: var(--dock-tile-bg);
      border: 1px solid var(--dock-border-soft);
      cursor: pointer;
      transition: background 0.18s ease, transform 0.2s ease, border-color 0.18s ease;
      user-select: none;
    }
    .st-dock-slot:hover { background: var(--dock-tile-hover); border-color: var(--dock-border); }
    .st-dock-slot:active { transform: scale(0.96); }
    .st-dock-panel.is-sorting .st-dock-slot { cursor: grab; touch-action: none; border-style: dashed; border-color: var(--dock-accent); }
    .st-dock-slot.is-drag-source { opacity: 0.35; transform: scale(0.95); }

    .st-dock-slot-stage {
      width: var(--dock-icon-size, 46px);
      height: var(--dock-icon-size, 46px);
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      position: relative;
      isolation: isolate;
      pointer-events: none;
    }
    .st-dock-slot-stage .st-preset-icon {
      transform: scale(var(--dock-icon-scale, 1));
      transform-origin: center center;
    }
    .st-dock-slot-stage[data-shape="square"] {
      border-radius: 4px;
      clip-path: none;
      -webkit-clip-path: none;
    }
    .st-dock-slot-stage[data-shape="rounded"] {
      border-radius: calc(var(--dock-icon-size, 46px) * 0.30);
      clip-path: none;
      -webkit-clip-path: none;
    }
    .st-dock-slot-stage[data-shape="circle"] {
      border-radius: 50%;
      clip-path: none;
      -webkit-clip-path: none;
    }
    .st-dock-slot-stage[data-shape="diamond"] {
      border-radius: 0;
      clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
      -webkit-clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
    }
    .st-dock-slot-stage[data-shape="hexagram"] {
      border-radius: 0;
      clip-path: polygon(50% 0%, 64.4% 25%, 93.3% 25%, 78.9% 50%, 93.3% 75%, 64.4% 75%, 50% 100%, 35.6% 75%, 6.7% 75%, 21.1% 50%, 6.7% 25%, 35.6% 25%);
      -webkit-clip-path: polygon(50% 0%, 64.4% 25%, 93.3% 25%, 78.9% 50%, 93.3% 75%, 64.4% 75%, 50% 100%, 35.6% 75%, 6.7% 75%, 21.1% 50%, 6.7% 25%, 35.6% 25%);
    }
    .st-dock-slot-stage[data-shape="parallelogram"] {
      border-radius: 0;
      clip-path: polygon(18% 0%, 100% 0%, 82% 100%, 0% 100%);
      -webkit-clip-path: polygon(18% 0%, 100% 0%, 82% 100%, 0% 100%);
    }
    .st-dock-slot-stage[data-shape="raw"] {
      border-radius: 4px;
      clip-path: none;
      -webkit-clip-path: none;
    }
    #${ROOT_ID}[data-icon-frost="on"] .st-dock-slot-stage::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      z-index: 4;
      /* 仅在用户主动开启图标覆层并设置模糊值时启用；默认 0px，不增加默认渲染负担。 */
      backdrop-filter: blur(var(--icon-frost-blur, 0px));
      -webkit-backdrop-filter: blur(var(--icon-frost-blur, 0px));
      background: linear-gradient(
        145deg,
        rgba(255, 255, 255, var(--icon-frost-hi, 0)),
        rgba(255, 255, 255, var(--icon-frost-lo, 0)) 58%,
        rgba(255, 255, 255, var(--icon-frost-hi, 0))
      );
      border: 1px solid rgba(255, 255, 255, var(--icon-frost-border, 0));
      box-shadow:
        inset 0 1px 2px rgba(255, 255, 255, var(--icon-frost-rim, 0)),
        inset 0 -1px 2px rgba(0, 0, 0, 0.08);
    }
    #${ROOT_ID}[data-icon-frost="on"] .st-dock-slot-stage[data-shape="diamond"]::after,
    #${ROOT_ID}[data-icon-frost="on"] .st-dock-slot-stage[data-shape="hexagram"]::after,
    #${ROOT_ID}[data-icon-frost="on"] .st-dock-slot-stage[data-shape="parallelogram"]::after {
      border: none;
    }
    .st-dock-custom-img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block; }
    .st-dock-mirror-wrap { display: flex; align-items: center; justify-content: center; transform-origin: center center; transform: scale(calc(var(--mirror-base-scale, 1) * var(--dock-icon-scale, 1))); flex-shrink: 0; pointer-events: none; }
    .st-dock-panel.is-open .st-dock-slot-stage.is-native-reparent { pointer-events: auto !important; }
    .st-dock-native-wrap { display: flex; align-items: center; justify-content: center; transform-origin: center center; transform: scale(calc(var(--native-base-scale, 1) * var(--dock-icon-scale, 1))); flex-shrink: 0; pointer-events: none; }
    .st-dock-panel.is-open .st-dock-native-wrap { pointer-events: auto; }
      #${ROOT_ID} .st-dock-native-wrap > [data-st-dock-reparented="1"] { position: relative !important; top: auto !important; left: auto !important; right: auto !important; bottom: auto !important; margin: 0 !important; z-index: auto !important; transform: none !important; }
    .st-dock-slot { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    .st-dock-orb { touch-action: none; -webkit-tap-highlight-color: transparent; }
    .st-dock-footer { padding-bottom: max(10px, env(safe-area-inset-bottom, 0px)); }
    .st-dock-fallback-icon {
      width: 100%;
      height: 100%;
      border-radius: inherit;
      background: var(--dock-accent-soft);
      color: var(--dock-accent);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: calc(var(--dock-icon-size, 46px) * 0.36);
      font-weight: 600;
    }
    .st-dock-slot-label {
      width: 100%;
      font-size: 11px;
      line-height: 1.25;
      color: var(--dock-text);
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      opacity: 0.9;
    }

    .st-dock-slot-badge-btn {
      display: none;
      position: absolute;
      top: -5px;
      width: 20px;
      height: 20px;
      border-radius: 999px;
      border: 1px solid var(--dock-border);
      color: #fff;
      font-size: 11px;
      line-height: 18px;
      text-align: center;
      cursor: pointer;
      padding: 0;
      z-index: 3;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
    }
    .st-dock-release-btn { right: -5px; background: #d9534f; }
    .st-dock-edit-btn { left: -5px; background: var(--dock-accent); }
    .st-dock-panel.is-sorting .st-dock-slot-badge-btn { display: flex; align-items: center; justify-content: center; }

    .st-dock-released-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      padding: 7px 14px;
      font-size: 11.5px;
      color: var(--dock-text-muted);
      border-top: 1px solid var(--dock-border-soft);
      background: var(--dock-accent-soft);
      gap: 8px;
    }
    .st-dock-released-bar.is-visible { display: flex; }
    .st-dock-reclaim-btn {
      border: none;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11px;
      font-weight: 600;
      background: var(--dock-accent);
      color: #fff;
      cursor: pointer;
      white-space: nowrap;
    }

    .st-dock-subview {
      display: none;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      touch-action: pan-y;
      font-size: 12px;
    }
    .st-dock-subview.is-visible { display: flex; }
    .st-dock-field { display: flex; flex-direction: column; gap: 5px; }
    .st-dock-field-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .st-dock-field-label { font-size: 11.5px; font-weight: 600; color: var(--dock-text); }
    .st-dock-input {
      width: 100%;
      box-sizing: border-box;
      padding: 6px 9px;
      border-radius: 10px;
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-tile-bg);
      color: var(--dock-text);
      font-size: 15px;
      outline: none;
    }
    .st-dock-range { width: 100%; accent-color: var(--dock-accent); margin: 0; }
    .st-swatch-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .st-swatch {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      border: 1.5px solid var(--dock-border);
      cursor: pointer;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16);
      padding: 0;
    }
    .st-swatch.is-active { outline: 2px solid var(--dock-accent); outline-offset: 2px; }
    .st-chip-group { display: flex; flex-wrap: wrap; gap: 6px; }
    .st-chip-btn {
      padding: 5px 10px;
      border-radius: 10px;
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-tile-bg);
      color: var(--dock-text);
      font-size: 11.5px;
      cursor: pointer;
    }
    .st-chip-btn.is-active { background: var(--dock-accent); border-color: var(--dock-accent); color: #fff; }
    .st-chip-btn-add { border-style: dashed; border-color: var(--dock-accent); color: var(--dock-accent); background: transparent; }
    .st-shape-chip { display: inline-flex; align-items: center; gap: 5px; }
    .st-shape-dot {
      width: 11px;
      height: 11px;
      display: inline-block;
      flex-shrink: 0;
      background: currentColor;
      opacity: 0.85;
    }
    .st-shape-dot[data-shape-preview="square"] { border-radius: 2px; }
    .st-shape-dot[data-shape-preview="diamond"] { clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); -webkit-clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); }
    .st-shape-dot[data-shape-preview="circle"] { border-radius: 50%; }
    .st-shape-dot[data-shape-preview="hexagram"] { clip-path: polygon(50% 0%, 64.4% 25%, 93.3% 25%, 78.9% 50%, 93.3% 75%, 64.4% 75%, 50% 100%, 35.6% 75%, 6.7% 75%, 21.1% 50%, 6.7% 25%, 35.6% 25%); -webkit-clip-path: polygon(50% 0%, 64.4% 25%, 93.3% 25%, 78.9% 50%, 93.3% 75%, 64.4% 75%, 50% 100%, 35.6% 75%, 6.7% 75%, 21.1% 50%, 6.7% 25%, 35.6% 25%); }
    .st-shape-dot[data-shape-preview="parallelogram"] { clip-path: polygon(20% 0%, 100% 0%, 80% 100%, 0% 100%); -webkit-clip-path: polygon(20% 0%, 100% 0%, 80% 100%, 0% 100%); }

    .st-preset-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
    .st-preset-pick {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      padding: 6px 2px;
      border-radius: 12px;
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-tile-bg);
      cursor: pointer;
      color: var(--dock-text);
      font-size: 10px;
    }
    .st-preset-pick.is-active { border-color: var(--dock-accent); background: var(--dock-accent-soft); }
    .st-preset-pick .st-preset-icon { transform: scale(0.76); margin: -4px 0; }

    .st-dock-primary-btn {
      padding: 7px 12px;
      border-radius: 10px;
      border: none;
      background: var(--dock-accent);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .st-dock-ghost-btn {
      padding: 7px 12px;
      border-radius: 10px;
      border: 1px solid var(--dock-border-soft);
      background: var(--dock-tile-bg);
      color: var(--dock-text);
      font-size: 12px;
      cursor: pointer;
    }

    .st-dock-drag-ghost {
      position: fixed;
      z-index: 99965;
      pointer-events: none;
      border-radius: 16px;
      background: var(--dock-bg-strong);
      backdrop-filter: blur(var(--dock-blur, 22px));
      -webkit-backdrop-filter: blur(var(--dock-blur, 22px));
      border: 1.5px solid var(--dock-accent);
      box-shadow: var(--dock-shadow);
      transform: scale(1.06);
      opacity: 0.94;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 10px 6px 8px;
      color: var(--dock-text);
    }

    .st-dock-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 14px;
      border-top: 1px solid var(--dock-border-soft);
      font-size: 11.5px;
      color: var(--dock-text-muted);
      user-select: none;
      gap: 8px;
    }
    .st-dock-toggle { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
    .st-dock-toggle input { accent-color: var(--dock-accent); margin: 0; cursor: pointer; }

    .st-dock-pick-banner {
      position: fixed;
      top: 14px;
      left: 50%;
      transform: translateX(-50%);
      max-width: calc(100vw - 24px);
      padding: 9px 14px;
      border-radius: 999px;
      background: var(--dock-bg-strong);
      backdrop-filter: blur(var(--dock-blur, 22px)) saturate(160%);
      -webkit-backdrop-filter: blur(var(--dock-blur, 22px)) saturate(160%);
      border: 1px solid var(--dock-border);
      box-shadow: var(--dock-shadow);
      color: var(--dock-text);
      font-size: 12px;
      display: none;
      align-items: center;
      gap: 10px;
      pointer-events: auto;
      z-index: 99960;
      white-space: nowrap;
    }
    .st-dock-pick-banner.is-visible { display: flex; }
    .st-dock-prompt-mask {
      position: fixed;
      inset: 0;
      background: rgba(15, 18, 26, 0.42);
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: auto;
      z-index: 99968;
      padding: 16px;
    }
    .st-dock-prompt-box {
      width: min(310px, calc(100vw - 32px));
      border-radius: 18px;
      background: var(--dock-bg-strong);
      backdrop-filter: blur(var(--dock-blur, 22px)) saturate(160%);
      -webkit-backdrop-filter: blur(var(--dock-blur, 22px)) saturate(160%);
      border: 1px solid var(--dock-border);
      box-shadow: var(--dock-shadow);
      color: var(--dock-text);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .st-dock-prompt-title { font-size: 13.5px; font-weight: 600; }
    .st-dock-prompt-actions { display: flex; justify-content: flex-end; gap: 8px; }
    .st-dock-pick-text { overflow: hidden; text-overflow: ellipsis; }
    .st-dock-pick-cancel {
      border: none;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11.5px;
      background: var(--dock-accent);
      color: #fff;
      cursor: pointer;
      flex-shrink: 0;
    }
    .st-dock-pick-highlight {
      outline: 2.5px dashed #ff6b6b !important;
      outline-offset: 2px !important;
    }
  `;
  doc.head.appendChild(dom.styleEl);
}


// ==================== DOM 构建 ====================


export function renderOrbIcon() {
  if (!dom.orbEl) return;
  const customImg = resolveStoredIconUrl(state.appearance.orbCustomIcon);
  const shape = state.appearance.orbShape || 'squircle';
  let iconHtml = '';
  if (shape === 'bar') {
    iconHtml = '<span class="st-dock-orb-bar" aria-hidden="true"></span>';
  } else if (customImg) {
    iconHtml = `<img class="st-dock-orb-custom-img" src="${escapeAttr(customImg)}" alt="" />`;
  } else if (shape === 'bookmark') {
    iconHtml = `<svg class="st-dock-orb-icon" viewBox="3.5 2 17 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 3.5h12a1.2 1.2 0 0 1 1.2 1.2v15.8L12 15.8l-7.2 4.7V4.7A1.2 1.2 0 0 1 6 3.5z"></path>
    </svg>`;
  } else {
    iconHtml = `<svg class="st-dock-orb-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="4" y="4" width="6.5" height="6.5" rx="2"></rect>
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="2"></rect>
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="2"></rect>
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"></rect>
    </svg>`;
  }
  const count = dockedItems.size;
  dom.orbEl.innerHTML = `${iconHtml}<span class="st-dock-badge" style="display:${count > 0 ? 'block' : 'none'}">${count}</span>`;
  dom.badgeEl = dom.orbEl.querySelector('.st-dock-badge');
}

export function buildUI() {
  const oldRoot = doc.getElementById(ROOT_ID);
  if (oldRoot) oldRoot.remove();

  dom.rootEl = doc.createElement('div');
  dom.rootEl.id = ROOT_ID;
  dom.rootEl.setAttribute('data-st-dock-ignore', 'true');
  // 原生兼容 SillyTavern 伴侣 (st-mate) 的 isExcludedOverlaySubtree 协议，防止玻璃收纳盒自身被伴侣列为野生挂件或拖动误吸
  dom.rootEl.setAttribute('data-rm-tool-menu', 'st-glass-dock');

  dom.orbEl = doc.createElement('button');
  dom.orbEl.type = 'button';
  dom.orbEl.className = `st-dock-orb side-${getActiveOrbPosition().side}`;
  dom.orbEl.dataset.shape = state.appearance.orbShape || 'squircle';
  dom.orbEl.setAttribute('aria-label', '打开玻璃收纳盒');
  dom.orbEl.setAttribute('data-rm-tool-menu', 'st-glass-dock');
  renderOrbIcon();

  dom.panelEl = doc.createElement('div');
  dom.panelEl.className = 'st-dock-panel';
  dom.panelEl.inert = true;
  dom.panelEl.setAttribute('inert', '');
  dom.panelEl.setAttribute('aria-hidden', 'true');
  dom.panelEl.innerHTML = `
    <div class="st-dock-header">
      <div class="st-dock-title-wrap">
        <span class="st-dock-title">玻璃收纳盒</span>
        <button type="button" class="st-dock-ver-pill" data-action="updates" title="查看更新公告与热更新">
          <span>v${SCRIPT_VERSION}</span><span class="st-dock-ver-dot"></span>
        </button>
        <span class="st-dock-count">0</span>
      </div>
      <div class="st-dock-actions">
        <button type="button" class="st-dock-btn" data-action="hub" title="打开统一管理中心（世界书 / 预设 / 正则 / 脚本 / 悬浮窗）">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
            <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
            <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
            <rect x="14" y="14" width="7" height="7" rx="1.5"></rect>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="scan" title="重新扫描并同步图标">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12a9 9 0 1 1-2.64-6.36"></path>
            <polyline points="21 3 21 9 15 9"></polyline>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="pick" title="手动拾取悬浮球/灵动岛">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9"></circle>
            <line x1="12" y1="8" x2="12" y2="16"></line>
            <line x1="8" y1="12" x2="16" y2="12"></line>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="sort" title="编辑：自由排序 / 改图标 / 移出">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="5 9 2 12 5 15"></polyline>
            <polyline points="9 5 12 2 15 5"></polyline>
            <polyline points="15 19 12 22 9 19"></polyline>
            <polyline points="19 9 22 12 19 15"></polyline>
            <line x1="2" y1="12" x2="22" y2="12"></line>
            <line x1="12" y1="2" x2="12" y2="22"></line>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="diagnostics" title="错误扫描与冲突诊断">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="appearance" title="毛玻璃质感与外观美化">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle>
            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle>
            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle>
            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle>
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path>
          </svg>
        </button>
        <button type="button" class="st-dock-btn" data-action="close" title="收起">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </div>
    <div class="st-dock-folders"></div>
    <div class="st-dock-sort-hint">按住拖动排序 · 点左上 ✎ 改图标/分类 · 点右上 × 移出</div>
    <div class="st-dock-grid"></div>
    <div class="st-dock-subview" data-view="appearance"></div>
    <div class="st-dock-subview" data-view="item-editor"></div>
    <div class="st-dock-subview" data-view="updates"></div>
    <div class="st-dock-subview" data-view="diagnostics"></div>
    <div class="st-dock-released-bar">
      <span class="st-dock-released-text">已移出 0 项</span>
      <button type="button" class="st-dock-reclaim-btn">全部收回</button>
    </div>
    <div class="st-dock-footer">
      <label class="st-dock-toggle">
        <input type="checkbox" data-setting="autoCollapse" ${state.autoCollapse ? 'checked' : ''} />
        <span>点击后自动收起</span>
      </label>
      <label class="st-dock-toggle" title="勾选：贴边半隐时点两次再展开；取消勾选：点一次直接展开">
        <input type="checkbox" data-setting="doubleTapWake" ${state.doubleTapWake ? 'checked' : ''} />
        <span>点两次防误触</span>
      </label>
      <label class="st-dock-toggle">
        <input type="checkbox" data-setting="autoHide" ${state.autoHide ? 'checked' : ''} />
        <span>贴边半隐防误触</span>
      </label>
    </div>
  `;

  dom.folderBarEl = dom.panelEl.querySelector('.st-dock-folders');
  dom.gridEl = dom.panelEl.querySelector('.st-dock-grid');
  dom.countEl = dom.panelEl.querySelector('.st-dock-count');
  dom.sortBtn = dom.panelEl.querySelector('[data-action="sort"]');
  dom.themeBtn = dom.panelEl.querySelector('[data-action="appearance"]');
  dom.settingsViewEl = dom.panelEl.querySelector('[data-view="appearance"]');
  dom.itemEditorEl = dom.panelEl.querySelector('[data-view="item-editor"]');
  dom.updatesViewEl = dom.panelEl.querySelector('[data-view="updates"]');
  dom.diagViewEl = dom.panelEl.querySelector('[data-view="diagnostics"]');
  dom.diagBtn = dom.panelEl.querySelector('[data-action="diagnostics"]');
  dom.verPillBtn = dom.panelEl.querySelector('.st-dock-ver-pill');
  dom.releasedBarEl = dom.panelEl.querySelector('.st-dock-released-bar');
  dom.releasedTextEl = dom.panelEl.querySelector('.st-dock-released-text');
  dom.footerEl = dom.panelEl.querySelector('.st-dock-footer');

  dom.pickBannerEl = doc.createElement('div');
  dom.pickBannerEl.className = 'st-dock-pick-banner';
  dom.pickBannerEl.innerHTML = `
    <span class="st-dock-pick-text">连续拾取中：依次点屏幕上的悬浮窗即可收纳</span>
    <button type="button" class="st-dock-pick-cancel">完成</button>
  `;
  dom.pickTextEl = dom.pickBannerEl.querySelector('.st-dock-pick-text');

  dom.rootEl.appendChild(dom.orbEl);
  dom.rootEl.appendChild(dom.panelEl);
  dom.rootEl.appendChild(dom.pickBannerEl);
  doc.body.appendChild(dom.rootEl);

  applyAppearanceVars();
  renderFolderBar();
  updateReleasedBar();
  positionOrb();
  bindUIEvents();
  scheduleIdleHide();
}

export function updateReleasedBar() {
  if (!dom.releasedBarEl || !dom.releasedTextEl) return;
  const n = state.ignored.length;
  const showMain = !runtime.isSettingsOpen && !runtime.isUpdatesOpen && !runtime.isDiagOpen && !runtime.editingSig;
  dom.releasedBarEl.classList.toggle('is-visible', showMain && n > 0);
  if (n > 0) {
    dom.releasedTextEl.textContent = `已手动移出 ${n} 个悬浮窗`;
  }
}

// ==================== 文件夹分类栏 ====================

export function getFolderItemCount(folderId) {
  if (folderId === 'all') return dockedItems.size;
  let n = 0;
  for (const [sig, item] of dockedItems.entries()) {
    if (folderId === 'cat_script') {
      if (getItemSourceType(sig, item) === 'script') n++;
      continue;
    }
    if (folderId === 'cat_extension') {
      if (getItemSourceType(sig, item) === 'extension') n++;
      continue;
    }
    const assigned = state.itemFolders[sig];
    const validAssigned = assigned && state.folders.some((f) => f.id === assigned) ? assigned : 'default';
    if (validAssigned === folderId) n++;
  }
  return n;
}

export function assignItemSourceType(sig, sourceType) {
  if (!sig || (sourceType !== 'script' && sourceType !== 'extension')) return;
  state.itemSources[sig] = sourceType;
  const item = dockedItems.get(sig);
  if (item) item.sourceType = sourceType;
  saveState();
  renderFolderBar();
  applyFolderFilter();
}

export function assignItemToFolder(sig, folderId) {
  if (!sig) return;
  if (!folderId || folderId === 'default') {
    delete state.itemFolders[sig];
  } else {
    state.itemFolders[sig] = folderId;
  }
  saveState();
  renderFolderBar();
  applyFolderFilter();
}

let lastFolderBarKey = '';

export function showInlinePrompt(title, defaultVal = '', placeholder = '') {
  return new Promise((resolve) => {
    if (!dom.rootEl) {
      try { resolve(hostWin.prompt(title, defaultVal)); } catch (_) { resolve(null); }
      return;
    }
    const mask = doc.createElement('div');
    mask.className = 'st-dock-prompt-mask';
    const box = doc.createElement('div');
    box.className = 'st-dock-prompt-box';

    const titleEl = doc.createElement('div');
    titleEl.className = 'st-dock-prompt-title';
    titleEl.textContent = title;

    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'st-dock-input';
    input.value = String(defaultVal || '');
    input.placeholder = placeholder;
    input.maxLength = 12;

    const actions = doc.createElement('div');
    actions.className = 'st-dock-prompt-actions';
    const cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'st-dock-ghost-btn';
    cancelBtn.textContent = '取消';
    const okBtn = doc.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'st-dock-primary-btn';
    okBtn.textContent = '确定';

    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    box.appendChild(titleEl);
    box.appendChild(input);
    box.appendChild(actions);
    mask.appendChild(box);
    dom.rootEl.appendChild(mask);

    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      mask.remove();
      resolve(val);
    };
    cancelBtn.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', () => finish(input.value));
    mask.addEventListener('pointerdown', (e) => { if (e.target === mask) finish(null); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(input.value); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(null); }
    });
    setManagedTimeout(() => { try { input.focus(); input.select(); } catch (_) {} }, 20);
  });
}

export function renderFolderBar(force = false) {
  if (!dom.folderBarEl) return;

  const tabs = [
    { id: 'all', name: '全部', custom: false },
    { id: 'cat_script', name: '脚本悬浮', custom: false },
    { id: 'cat_extension', name: '扩展悬浮窗', custom: false },
    { id: 'default', name: '未分类', custom: false },
    ...state.folders.map((f) => ({ id: f.id, name: f.name, custom: true })),
  ];

  if (!tabs.some((t) => t.id === state.activeFolder)) {
    state.activeFolder = 'all';
  }

  const barKey = `${state.activeFolder}|${tabs.map((t) => `${t.id}:${t.name}:${getFolderItemCount(t.id)}`).join(',')}`;
  if (!force && barKey === lastFolderBarKey && dom.folderBarEl.children.length > 0) {
    return;
  }
  lastFolderBarKey = barKey;
  dom.folderBarEl.innerHTML = '';

  for (const tab of tabs) {
    const cnt = getFolderItemCount(tab.id);
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = `st-folder-tab${state.activeFolder === tab.id ? ' is-active' : ''}`;
    btn.dataset.folderId = tab.id;
    btn.innerHTML = `<span>${escapeHtml(tab.name)}</span><span class="st-folder-tab-num">${cnt}</span>${tab.custom ? '<span class="st-folder-tab-del" title="删除文件夹">×</span>' : ''}`;

    btn.addEventListener('click', (e) => {
      if (e.target.classList.contains('st-folder-tab-del')) {
        e.stopPropagation();
        deleteFolder(tab.id);
        return;
      }
      state.activeFolder = tab.id;
      saveState();
      renderFolderBar();
      applyFolderFilter();
    });

    if (tab.custom) {
      const promptRenameFolder = async () => {
        const next = await showInlinePrompt('重命名文件夹', tab.name, '最多 12 个字');
        if (next && next.trim()) {
          const f = state.folders.find((x) => x.id === tab.id);
          if (f) {
            f.name = next.trim().slice(0, 12);
            saveState();
            renderFolderBar();
          }
        }
      };
      btn.addEventListener('dblclick', async (e) => {
        e.stopPropagation();
        await promptRenameFolder();
      });
      let pressTimer = null;
      let pressMoved = false;
      let pressStartX = 0;
      let pressStartY = 0;
      const clearPress = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        if (e.target.closest?.('.st-folder-tab-del')) return;
        pressMoved = false;
        pressStartX = e.clientX;
        pressStartY = e.clientY;
        clearPress();
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (!pressMoved) promptRenameFolder();
        }, 520);
      });
      btn.addEventListener('pointermove', (e) => {
        if (!pressTimer) return;
        if (Math.hypot(e.clientX - pressStartX, e.clientY - pressStartY) > 10) {
          pressMoved = true;
          clearPress();
        }
      });
      btn.addEventListener('pointerup', clearPress);
      btn.addEventListener('pointercancel', clearPress);
    }

    dom.folderBarEl.appendChild(btn);
  }

  const addBtn = doc.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'st-folder-add';
  addBtn.textContent = '+ 文件夹';
  addBtn.addEventListener('click', async () => {
    const name = await showInlinePrompt('新建文件夹', '', '如：音乐、阅读、论坛');
    if (name && name.trim()) {
      const id = `f_${Date.now().toString(36)}`;
      state.folders.push({ id, name: name.trim().slice(0, 12) });
      state.activeFolder = id;
      saveState();
      renderFolderBar();
      applyFolderFilter();
    }
  });
  dom.folderBarEl.appendChild(addBtn);
}

export function deleteFolder(folderId) {
  state.folders = state.folders.filter((f) => f.id !== folderId);
  for (const sig of Object.keys(state.itemFolders)) {
    if (state.itemFolders[sig] === folderId) delete state.itemFolders[sig];
  }
  if (state.activeFolder === folderId) state.activeFolder = 'all';
  saveState();
  renderFolderBar();
  applyFolderFilter();
}

export function applyFolderFilter() {
  let visibleCount = 0;
  for (const [sig, item] of dockedItems.entries()) {
    let show = false;
    if (state.activeFolder === 'all') {
      show = true;
    } else if (state.activeFolder === 'cat_script') {
      show = getItemSourceType(sig, item) === 'script';
    } else if (state.activeFolder === 'cat_extension') {
      show = getItemSourceType(sig, item) === 'extension';
    } else {
      const assigned = state.itemFolders[sig];
      const fid = assigned && state.folders.some((f) => f.id === assigned) ? assigned : 'default';
      show = fid === state.activeFolder;
    }
    item.slotEl.style.display = show ? 'flex' : 'none';
    if (show) visibleCount++;
  }
  renderEmptyState(visibleCount);
}


// ==================== 毛玻璃外观美化 & 单项编辑器 ====================

// ==================== 自动更新与热补丁引擎 ====================

export function parseGithubRepo(rawSource) {
  const s = String(rawSource || '').trim();
  if (!s || s.endsWith('.json')) return '';
  const m = s.match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git|\/)?$/i);
  return m ? m[1] : '';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ctrl = typeof hostWin.AbortController === 'function' ? new hostWin.AbortController() : null;
  const tid = ctrl ? hostWin.setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await hostWin.fetch(url, ctrl ? { ...options, signal: ctrl.signal } : options);
  } finally {
    if (tid) hostWin.clearTimeout(tid);
  }
}

export async function resolveLatestCommitSha(repo) {
  if (!repo) return '';
  try {
    const res = await fetchWithTimeout(`https://api.github.com/repos/${repo}/commits/main?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github.v3+json' },
    }, 6000);
    if (res && res.ok) {
      const data = await res.json();
      if (data && typeof data.sha === 'string' && data.sha.length >= 7) {
        return data.sha;
      }
    }
  } catch (_) {}
  return '';
}

export function resolveManifestUrls(rawSource, commitSha = '') {
  const s = String(rawSource || '').trim();
  if (!s) return [];
  const repo = parseGithubRepo(s);
  if (repo) {
    const urls = [];
    if (commitSha) {
      // 用精确 commit SHA 锁定 jsDelivr，彻底绕过 @main 分支 24 小时旧缓存，国内外均 0 秒直达最新版！
      urls.push(`https://cdn.jsdelivr.net/gh/${repo}@${commitSha}/manifest.json`);
      urls.push(`https://fastly.jsdelivr.net/gh/${repo}@${commitSha}/manifest.json`);
      urls.push(`https://raw.githubusercontent.com/${repo}/${commitSha}/manifest.json`);
    }
    urls.push(`https://raw.githubusercontent.com/${repo}/main/manifest.json`);
    urls.push(`https://fastly.jsdelivr.net/gh/${repo}@main/manifest.json`);
    urls.push(`https://cdn.jsdelivr.net/gh/${repo}@main/manifest.json`);
    return urls;
  }
  if (isAllowedUpdateUrl(s)) {
    return [s];
  }
  return [];
}

export async function fetchFirstOk(urls, asJson = false) {
  let lastErr = null;
  for (const baseUrl of urls) {
    try {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const url = `${baseUrl}${sep}_t=${Date.now()}`;
      const res = await fetchWithTimeout(url, { cache: 'no-store' }, 8000);
      if (!res || !res.ok) throw new Error(`HTTP ${res?.status || 'ERR'}`);
      const data = asJson ? await res.json() : await res.text();
      return { data, url: baseUrl };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('网络请求失败');
}

export function syncUpdateBadge() {
  if (!dom.verPillBtn) return;
  const hasNew = compareSemver(runtime.updateRuntime.latestVersion, SCRIPT_VERSION) > 0;
  dom.verPillBtn.classList.toggle('has-update', hasNew);
  dom.verPillBtn.title = hasNew
    ? `发现新版本 v${runtime.updateRuntime.latestVersion}，点击查看更新公告`
    : `当前版本 v${SCRIPT_VERSION}，点击查看更新公告`;
}

export async function checkForUpdates() {
  const source = (state.updateSource || DEFAULT_UPDATE_SOURCE || '').trim();
  const repo = parseGithubRepo(source);
  if (!source) {
    runtime.updateRuntime.status = 'unconfigured';
    runtime.updateRuntime.latestVersion = SCRIPT_VERSION;
    runtime.updateRuntime.message = '尚未配置更新源，请在下方填写 GitHub 仓库（如 用户名/仓库名）或 manifest.json 链接。';
    syncUpdateBadge();
    if (runtime.isUpdatesOpen) renderUpdatesPanel();
    return false;
  }

  runtime.updateRuntime.status = 'checking';
  runtime.updateRuntime.message = '正在获取仓库最新版本与更新公告…';
  if (runtime.isUpdatesOpen) renderUpdatesPanel();

  try {
    const commitSha = repo ? await resolveLatestCommitSha(repo) : '';
    const manifestUrls = resolveManifestUrls(source, commitSha);
    if (manifestUrls.length === 0) throw new Error('无效的更新源格式');

    const { data: manifest } = await fetchFirstOk(manifestUrls, true);
    if (!manifest || typeof manifest.version !== 'string') {
      throw new Error('manifest.json 缺少有效的 version 字段');
    }
    const remoteVer = manifest.version.replace(/^v/i, '').trim();
    runtime.updateRuntime.latestVersion = remoteVer;
    runtime.updateRuntime.latestSha = commitSha;
    if (Array.isArray(manifest.changelog) && manifest.changelog.length > 0) {
      runtime.updateRuntime.changelog = manifest.changelog;
    }
    runtime.updateRuntime.checkedAt = Date.now();
    state.lastUpdateCheck = runtime.updateRuntime.checkedAt;
    saveState();

    const hasNewerVer = compareSemver(remoteVer, SCRIPT_VERSION) > 0;
    if (hasNewerVer) {
      runtime.updateRuntime.status = 'available';
      runtime.updateRuntime.message = `发现新版本 v${remoteVer}，请在 SillyTavern「扩展 → 管理扩展」中直接更新（已启用原生 auto_update 机制）。`;
      syncUpdateBadge();
      if (runtime.isUpdatesOpen) renderUpdatesPanel();
      return true;
    }

    runtime.updateRuntime.status = 'up-to-date';
    runtime.updateRuntime.message = commitSha
      ? `当前已是最新版本（${commitSha.slice(0, 7)}）。`
      : '当前已是最新版本。';
    syncUpdateBadge();
    if (runtime.isUpdatesOpen) renderUpdatesPanel();
    return false;
  } catch (err) {
    runtime.updateRuntime.status = 'error';
    runtime.updateRuntime.message = `检查更新失败：${err?.message || '请检查网络或更新源地址'}`;
    syncUpdateBadge();
    if (runtime.isUpdatesOpen) renderUpdatesPanel();
    return false;
  }
}

export function renderUpdatesPanel() {
  if (!dom.updatesViewEl) return;
  const hasUpdate =
    compareSemver(runtime.updateRuntime.latestVersion, SCRIPT_VERSION) > 0 ||
    runtime.updateRuntime.status === 'available';
  const isBusy = runtime.updateRuntime.status === 'checking';
  const logs = Array.isArray(runtime.updateRuntime.changelog) && runtime.updateRuntime.changelog.length > 0
    ? runtime.updateRuntime.changelog
    : BUILTIN_CHANGELOG;
  const statusCls = runtime.updateRuntime.status === 'error'
    ? 'is-err'
    : (hasUpdate ? 'is-new' : '');

  dom.updatesViewEl.innerHTML = `
    <div class="st-update-head">
      <button type="button" class="st-update-back-btn" data-update-action="back" title="返回">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
      </button>
      <span class="st-update-title">更新公告</span>
    </div>

    <div class="st-update-meta">
      <div>当前版本：<strong>v${escapeHtml(SCRIPT_VERSION)}</strong></div>
      <div>最新版本：<strong>v${escapeHtml(runtime.updateRuntime.latestVersion)}</strong></div>
      <div class="st-update-status ${statusCls}">${escapeHtml(runtime.updateRuntime.message)}</div>
    </div>

    <div class="st-update-actions">
      <button type="button" class="st-update-btn ${hasUpdate ? 'is-primary' : ''}" data-update-action="check" ${isBusy ? 'disabled' : ''}>
        ${isBusy ? '检查中…' : '检查更新'}
      </button>
    </div>

    <div class="st-update-config">
      <div class="st-update-log-date">启动时不自动外联；仅在点击「检查更新」时查询版本。实际升级请在「扩展 → 管理扩展」完成。</div>
      <div class="st-update-source-row">
        <input type="text" class="st-update-source-input" data-update-source value="${escapeAttr(state.updateSource || DEFAULT_UPDATE_SOURCE || '')}" placeholder="填 GitHub 用户名/仓库名 或 manifest.json 链接" />
        <button type="button" class="st-update-btn" data-update-action="save-source" style="padding:5px 10px;font-size:11.5px;">保存</button>
      </div>
    </div>

    <div class="st-update-divider"></div>

    <div class="st-update-log-list">
      ${logs.map((entry) => `
        <div>
          <div class="st-update-log-ver">
            <span>v${escapeHtml(String(entry.version || '').replace(/^v/i, ''))}</span>
            ${entry.date ? `<span class="st-update-log-date">${escapeHtml(entry.date)}</span>` : ''}
          </div>
          <ul class="st-update-log-ul">
            ${(Array.isArray(entry.items) ? entry.items : []).map((txt) => `<li>${escapeHtml(txt)}</li>`).join('')}
          </ul>
        </div>
      `).join('')}
    </div>
  `;

  dom.updatesViewEl.querySelector('[data-update-action="back"]')?.addEventListener('click', () => {
    switchSubView(null);
  });
  dom.updatesViewEl.querySelector('[data-update-action="check"]')?.addEventListener('click', () => {
    checkForUpdates();
  });
  dom.updatesViewEl.querySelector('[data-update-action="save-source"]')?.addEventListener('click', () => {
    const inp = dom.updatesViewEl.querySelector('[data-update-source]');
    const rawVal = (inp?.value || '').trim();
    if (rawVal && !parseGithubRepo(rawVal) && !isAllowedUpdateUrl(rawVal)) {
      runtime.updateRuntime.status = 'error';
      runtime.updateRuntime.message = '仅允许 GitHub 仓库（用户名/仓库名）或 GitHub / jsDelivr 的 HTTPS manifest.json 链接。';
      renderUpdatesPanel();
      return;
    }
    state.updateSource = rawVal || DEFAULT_UPDATE_SOURCE;
    saveState();
    checkForUpdates();
  });
}



export function switchSubView(viewName) {
  if (viewName === 'settings') viewName = 'appearance';
  runtime.isSettingsOpen = viewName === 'appearance';
  runtime.isUpdatesOpen = viewName === 'updates';
  runtime.isDiagOpen = viewName === 'diagnostics';
  if (viewName !== 'item-editor') runtime.editingSig = null;

  dom.themeBtn.classList.toggle('is-active', runtime.isSettingsOpen);
  if (dom.verPillBtn) dom.verPillBtn.classList.toggle('is-active', runtime.isUpdatesOpen);
  if (dom.diagBtn) dom.diagBtn.classList.toggle('is-active', runtime.isDiagOpen);
  const showMain = !viewName;
  dom.folderBarEl.style.display = showMain ? 'flex' : 'none';
  dom.gridEl.style.display = showMain ? 'grid' : 'none';
  dom.footerEl.style.display = showMain ? 'flex' : 'none';
  dom.settingsViewEl.classList.toggle('is-visible', viewName === 'appearance');
  dom.itemEditorEl.classList.toggle('is-visible', viewName === 'item-editor');
  if (dom.updatesViewEl) dom.updatesViewEl.classList.toggle('is-visible', viewName === 'updates');
  if (dom.diagViewEl) dom.diagViewEl.classList.toggle('is-visible', viewName === 'diagnostics');
  if (dom.panelEl) dom.panelEl.classList.toggle('is-diag-mode', runtime.isDiagOpen);
  if (dom.rootEl) {
    if (runtime.isDiagOpen) dom.rootEl.setAttribute('data-diag-open', 'true');
    else dom.rootEl.removeAttribute('data-diag-open');
  }
  updateReleasedBar();

  if (viewName === 'appearance') {
    setSortMode(false);
    renderAppearancePanel();
  } else if (viewName === 'item-editor' && runtime.editingSig) {
    renderItemEditor(runtime.editingSig);
  } else if (viewName === 'updates') {
    setSortMode(false);
    renderUpdatesPanel();
  } else if (viewName === 'diagnostics') {
    setSortMode(false);
    renderDiagnosticsPanel();
  } else if (showMain) {
    renderFolderBar();
    applyFolderFilter();
  }
}

export function renderAppearancePanel(targetEl = dom.settingsViewEl, options = {}) {
  const container = targetEl || dom.settingsViewEl;
  if (!container) return;
  const inHub = Boolean(options && options.inHub);
  const onAppearanceChanged = typeof options?.onAppearanceChanged === 'function' ? options.onAppearanceChanged : null;
  const scrollHost = inHub ? (container.closest?.('.st-hub-content') || container) : container;
  const prevScrollTop = scrollHost ? scrollHost.scrollTop : 0;
  const rerenderSelf = () => {
    renderAppearancePanel(container, options);
    onAppearanceChanged?.();
  };

  const ap = state.appearance;
  const currentOrbShape = ap.orbShape || 'squircle';
  const currentOrbScale = Number(ap.orbScale) || 1;
  const currentOrbOpacity = Number(ap.orbOpacity) || 0.86;
  const currentOrbColor = /^#[0-9a-f]{6}$/i.test(ap.orbColorHex || '') ? ap.orbColorHex : '#84deec';
  const currentFrostStyle = ap.iconFrostStyle || 'off';
  const currentFrostBlur = Number(ap.iconFrostBlur) || 0;
  const currentFrostOpacity = Number(ap.iconFrostOpacity) || 0;
  const currentIconSize = Number(ap.iconSize) || 46;
  const currentIconShape = ICON_SHAPES.some((s) => s.id === ap.iconShape) ? ap.iconShape : defaultAppearance.iconShape;
  const hubBehaviorHtml = inHub ? `
    <div class="st-dock-field">
      <span class="st-dock-field-label">收纳盒面板与悬浮球交互</span>
      <div class="st-chip-group" style="gap:10px;">
        <label class="st-dock-toggle">
          <input type="checkbox" data-ap-behavior="autoCollapse" ${state.autoCollapse ? 'checked' : ''} />
          <span>点击后自动收起</span>
        </label>
        <label class="st-dock-toggle">
          <input type="checkbox" data-ap-behavior="doubleTapWake" ${state.doubleTapWake ? 'checked' : ''} />
          <span>点两次防误触</span>
        </label>
        <label class="st-dock-toggle">
          <input type="checkbox" data-ap-behavior="autoHide" ${state.autoHide ? 'checked' : ''} />
          <span>贴边半隐防误触</span>
        </label>
      </div>
    </div>
  ` : '';
  const footerBtnsHtml = inHub ? `
    <div class="st-dock-field-row" style="margin-top:4px;">
      <button type="button" class="st-dock-ghost-btn" data-ap-reset style="width:100%;text-align:center;">重置为默认外观</button>
    </div>
  ` : `
    <div class="st-dock-field-row" style="margin-top:4px;">
      <button type="button" class="st-dock-ghost-btn" data-ap-reset>重置外观</button>
      <button type="button" class="st-dock-primary-btn" data-ap-done>完成</button>
    </div>
  `;

  container.innerHTML = `
    ${hubBehaviorHtml}
    <div class="st-dock-field">
      <span class="st-dock-field-label">启动收纳策略（防重复抓取与插件冲突）</span>
      <div class="st-chip-group">
        <button type="button" class="st-chip-btn${state.rememberOnlyMode !== false ? ' is-active' : ''}" data-remember-mode="true">仅恢复已收纳项（推荐）</button>
        <button type="button" class="st-chip-btn${state.rememberOnlyMode === false ? ' is-active' : ''}" data-remember-mode="false">自动抓取新悬浮窗</button>
      </div>
      <div style="font-size:11px;opacity:0.72;margin-top:4px;line-height:1.4;">推荐开启「仅恢复已收纳项」：刷新酒馆直接秒恢复已记住的悬浮窗；新装插件点右上角「+」拾取或「↻」扫描一次即可永久记住。</div>
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">贴边悬浮窗本体外型</span>
      <div class="st-chip-group">
        ${ORB_SHAPES.map((s) => `
          <button type="button" class="st-chip-btn${currentOrbShape === s.id ? ' is-active' : ''}" data-orb-shape="${s.id}">${s.label}</button>
        `).join('')}
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">悬浮窗本体颜色</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <input type="color" data-ap="orbColorHex" value="${escapeAttr(currentOrbColor)}" title="自定义悬浮窗本体颜色" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
          <button type="button" class="st-chip-btn${!ap.orbColorHex ? ' is-active' : ''}" data-orb-color-reset style="padding:3px 8px;font-size:11px;">跟随默认</button>
        </div>
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">悬浮窗本体大小</span>
        <span style="opacity:0.75">${Math.round(currentOrbScale * 100)}%</span>
      </div>
      <input class="st-dock-range" type="range" min="0.75" max="1.45" step="0.05" data-ap="orbScale" value="${currentOrbScale}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">悬浮窗本体透明度</span>
        <span style="opacity:0.75">${Math.round(currentOrbOpacity * 100)}%</span>
      </div>
      <input class="st-dock-range" type="range" min="0.25" max="1" step="0.05" data-ap="orbOpacity" value="${currentOrbOpacity}" />
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">盒内图标毛玻璃覆层质感</span>
      <div class="st-chip-group">
        ${ICON_FROST_PRESETS.map((p) => `
          <button type="button" class="st-chip-btn${currentFrostStyle === p.id ? ' is-active' : ''}" data-icon-frost-preset="${p.id}">${p.label}</button>
        `).join('')}
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">图标覆层高斯模糊</span>
        <span style="opacity:0.75">${currentFrostBlur.toFixed(1)}px</span>
      </div>
      <input class="st-dock-range" type="range" min="0" max="5" step="0.2" data-ap="iconFrostBlur" value="${currentFrostBlur}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">图标覆层雾白浓度</span>
        <span style="opacity:0.75">${Math.round(currentFrostOpacity * 100)}%</span>
      </div>
      <input class="st-dock-range" type="range" min="0" max="0.65" step="0.02" data-ap="iconFrostOpacity" value="${currentFrostOpacity}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">收纳盒面板毛玻璃底色</span>
        <input type="color" data-ap="tintHex" value="${escapeAttr(ap.tintHex)}" title="自定义毛玻璃底色" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
      </div>
      <div class="st-swatch-row">
        ${TINT_PRESETS.map((p) => `
          <button type="button" class="st-swatch${ap.tintHex.toLowerCase() === p.hex.toLowerCase() ? ' is-active' : ''}"
            data-preset-tint="${p.hex}" data-preset-mode="${p.mode}" data-preset-accent="${p.accent}"
            style="background:${p.hex};" title="${p.name}"></button>
        `).join('')}
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">文字与边框模式</span>
        <div class="st-chip-group">
          ${[['auto', '自动'], ['light', '浅色'], ['dark', '深色']].map(([m, label]) => `
            <button type="button" class="st-chip-btn${ap.mode === m ? ' is-active' : ''}" data-ap-mode="${m}">${label}</button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">面板毛玻璃透明度</span>
        <span style="opacity:0.75">${Math.round(ap.opacity * 100)}%</span>
      </div>
      <input class="st-dock-range" type="range" min="0.22" max="0.92" step="0.02" data-ap="opacity" value="${ap.opacity}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">面板背景磨砂模糊度</span>
        <span style="opacity:0.75">${ap.blur}px</span>
      </div>
      <input class="st-dock-range" type="range" min="4" max="36" step="1" data-ap="blur" value="${ap.blur}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">面板圆角大小</span>
        <span style="opacity:0.75">${ap.radius}px</span>
      </div>
      <input class="st-dock-range" type="range" min="10" max="32" step="1" data-ap="radius" value="${ap.radius}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">强调色（含呼吸灯光晕）</span>
        <input type="color" data-ap="accentHex" value="${escapeAttr(ap.accentHex)}" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
      </div>
    </div>
    <div class="st-dock-field">
      <span class="st-dock-field-label">盒内图标形状（默认统一为方形）</span>
      <div class="st-chip-group">
        ${ICON_SHAPES.map((s) => `
          <button type="button" class="st-chip-btn st-shape-chip${currentIconShape === s.id ? ' is-active' : ''}" data-icon-shape="${s.id}">
            <span class="st-shape-dot" data-shape-preview="${s.id}" aria-hidden="true"></span>
            <span>${s.label}</span>
            </button>
            `).join('')}
            </div>
            </div>
            
    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">盒内图标大小</span>
        <span style="opacity:0.75">${currentIconSize}px</span>
      </div>
      <input class="st-dock-range" type="range" min="28" max="64" step="2" data-ap="iconSize" value="${currentIconSize}" />
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">每行图标列数</span>
        <div class="st-chip-group">
          <button type="button" class="st-chip-btn${ap.columns === 3 ? ' is-active' : ''}" data-ap-cols="3">3 列</button>
          <button type="button" class="st-chip-btn${ap.columns === 4 ? ' is-active' : ''}" data-ap-cols="4">4 列</button>
          <button type="button" class="st-chip-btn${ap.columns === 5 ? ' is-active' : ''}" data-ap-cols="5">5×5</button>
        </div>
      </div>
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">主收纳球图标</span>
      <div class="st-dock-field-row">
        <label class="st-dock-ghost-btn" style="flex:1;text-align:center;">
          上传自定义图标
          <input type="file" accept="image/*" data-orb-upload style="display:none;" />
        </label>
        <button type="button" class="st-dock-ghost-btn" data-orb-reset>恢复默认</button>
      </div>
    </div>

    ${footerBtnsHtml}
  `;

  if (scrollHost && prevScrollTop > 0) {
    scrollHost.scrollTop = prevScrollTop;
  }

  container.querySelectorAll('[data-ap-behavior]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const key = chk.dataset.apBehavior;
      if (!key) return;
      state[key] = Boolean(chk.checked);
      saveState();
      if (dom.footerEl) {
        const syncInput = dom.footerEl.querySelector(`input[data-setting="${key}"]`);
        if (syncInput) syncInput.checked = Boolean(state[key]);
      }
      if (key === 'autoHide') {
        if (state.autoHide) scheduleIdleHide();
        else clearIdleHide();
      }
    });
  });

  container.querySelectorAll('[data-remember-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rememberOnlyMode = btn.dataset.rememberMode === 'true';
      saveState();
      rerenderSelf();
      if (!state.rememberOnlyMode) {
        scheduleScan(120);
      }
    });
  });

  container.querySelectorAll('[data-orb-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appearance.orbShape = btn.dataset.orbShape;
      saveState();
      applyAppearanceVars();
      rerenderSelf();
    });
  });

  container.querySelector('[data-orb-color-reset]')?.addEventListener('click', () => {
    state.appearance.orbColorHex = '';
    saveState();
    applyAppearanceVars();
    rerenderSelf();
  });

  container.querySelectorAll('[data-icon-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appearance.iconShape = btn.dataset.iconShape;
      saveState();
      applyAppearanceVars();
      rerenderSelf();
    });
  });

  container.querySelectorAll('[data-icon-frost-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = ICON_FROST_PRESETS.find((p) => p.id === btn.dataset.iconFrostPreset);
      if (!preset) return;
      state.appearance.iconFrostStyle = preset.id;
      state.appearance.iconFrostBlur = preset.blur;
      state.appearance.iconFrostOpacity = preset.opacity;
      saveState();
      applyAppearanceVars();
      rerenderSelf();
    });
  });

  container.querySelectorAll('[data-preset-tint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appearance.tintHex = btn.dataset.presetTint;
      state.appearance.mode = btn.dataset.presetMode;
      state.appearance.accentHex = btn.dataset.presetAccent;
      saveState();
      applyAppearanceVars();
      rerenderSelf();
    });
  });

  container.querySelectorAll('[data-ap-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appearance.mode = btn.dataset.apMode;
      saveState();
      applyAppearanceVars();
      rerenderSelf();
    });
  });

  container.querySelectorAll('[data-ap-cols]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.appearance.columns = Number(btn.dataset.apCols);
      saveState();
      applyAppearanceVars();
      if (runtime.isOpen) hostWin.requestAnimationFrame(() => { if (!runtime.isCleanedUp && runtime.isOpen) positionPanel(); });
      rerenderSelf();
    });
  });

  let apSaveTimer = null;
  const debouncedSaveState = () => {
    if (apSaveTimer) hostWin.clearTimeout(apSaveTimer);
    apSaveTimer = setManagedTimeout(() => {
      apSaveTimer = null;
      saveState();
    }, 250);
  };

  container.querySelectorAll('[data-ap]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.ap;
      state.appearance[key] = input.type === 'range' ? Number(input.value) : input.value;
      if (key === 'iconFrostBlur' || key === 'iconFrostOpacity') {
        state.appearance.iconFrostStyle = 'custom';
      }
      debouncedSaveState();
      applyAppearanceVars();
      onAppearanceChanged?.();
      if (key === 'orbColorHex') {
        container.querySelector('[data-orb-color-reset]')?.classList.remove('is-active');
      }
      const valSpan = input.closest('.st-dock-field')?.querySelector('.st-dock-field-row span:last-child');
      if (valSpan && input.type === 'range') {
        if (key === 'opacity' || key === 'orbScale' || key === 'orbOpacity' || key === 'iconFrostOpacity') {
          valSpan.textContent = `${Math.round(Number(input.value) * 100)}%`;
        } else if (key === 'iconFrostBlur') {
          valSpan.textContent = `${Number(input.value).toFixed(1)}px`;
        } else {
          valSpan.textContent = `${input.value}px`;
        }
      }
    });
  });

  const orbUpload = container.querySelector('[data-orb-upload]');
  if (orbUpload) {
    orbUpload.addEventListener('change', async () => {
      const file = orbUpload.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageFile(file, 128);
        await saveIconToIdb(ORB_ICON_IDB_KEY, dataUrl);
        state.appearance.orbCustomIcon = `${ICON_IDB_PREFIX}${ORB_ICON_IDB_KEY}`;
        saveState();
        renderOrbIcon();
      } catch (_) {}
    });
  }

  container.querySelector('[data-orb-reset]')?.addEventListener('click', () => {
    state.appearance.orbCustomIcon = '';
    deleteIconFromIdb(ORB_ICON_IDB_KEY);
    saveState();
    renderOrbIcon();
  });

  container.querySelector('[data-ap-reset]')?.addEventListener('click', () => {
    state.appearance = { ...defaultAppearance };
    deleteIconFromIdb(ORB_ICON_IDB_KEY);
    saveState();
    applyAppearanceVars();
    rerenderSelf();
  });

  container.querySelector('[data-ap-done]')?.addEventListener('click', () => {
    switchSubView(null);
  });
}

export function renderItemEditor(sig) {
  const item = dockedItems.get(sig);
  if (!item) {
    switchSubView(null);
    return;
  }

  const currentLabel = state.customLabels[sig] || item.labelEl.textContent || '悬浮项';
  const assignedFolder = state.itemFolders[sig];
  const currentFolder = assignedFolder && state.folders.some((f) => f.id === assignedFolder) ? assignedFolder : 'default';
  const currentIcon = state.customIcons[sig] || {
    type: item.isIsland && item.autoPreset ? 'preset' : 'native',
    preset: item.autoPreset || 'island',
  };
  const currentItemShape = (currentIcon.shape && currentIcon.shape !== 'inherit' && !(currentIcon.shape === 'rounded' && !currentIcon.shapeExplicit))
    ? currentIcon.shape
    : 'inherit';
  
  const preferredMode = state.itemModes?.[sig] || 'auto';
  const reparentBlockReason = getNativeReparentBlockReason(item.el, sig, item.hostId, item.isIsland, item.autoPreset, 'reparent');
  const effectiveSelectedMode = preferredMode === 'reparent' && reparentBlockReason ? 'mirror' : preferredMode;

  dom.itemEditorEl.innerHTML = `
    <div class="st-dock-field">
      <span class="st-dock-field-label">显示名称</span>
      <input type="text" class="st-dock-input" data-ed-label value="${escapeAttr(currentLabel)}" maxlength="18" />
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">收纳兼容模式（实际运行：${item.dockMode === 'reparent' ? '原生直移' : '镜像代理'}）</span>
      <div class="st-chip-group">
        ${[['auto', '自动识别'], ['reparent', '原生直移'], ['mirror', '镜像代理']].map(([m, txt]) => {
          const locked = m === 'reparent' && Boolean(reparentBlockReason);
          return `<button type="button" class="st-chip-btn${effectiveSelectedMode === m ? ' is-active' : ''}" data-ed-dock-mode="${m}" ${locked ? `disabled title="${escapeAttr(reparentBlockReason)}"` : ''}>${txt}</button>`;
        }).join('')}
      </div>
      ${reparentBlockReason ? `<div class="st-dock-hint" style="margin-top:6px;">原生直移暂不可用：${escapeHtml(reparentBlockReason)}。当前实际使用镜像代理。</div>` : ''}
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">悬浮窗分类（自动识别，可手动调整）</span>
      <div class="st-chip-group">
        <button type="button" class="st-chip-btn${getItemSourceType(sig, item) === 'script' ? ' is-active' : ''}" data-ed-source="script">脚本悬浮</button>
        <button type="button" class="st-chip-btn${getItemSourceType(sig, item) === 'extension' ? ' is-active' : ''}" data-ed-source="extension">扩展悬浮窗</button>
      </div>
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">所属自定义文件夹（点选即生效）</span>
      <div class="st-chip-group">
        <button type="button" class="st-chip-btn${currentFolder === 'default' ? ' is-active' : ''}" data-ed-folder="default">未分类</button>
        ${state.folders.map((f) => `
          <button type="button" class="st-chip-btn${currentFolder === f.id ? ' is-active' : ''}" data-ed-folder="${escapeAttr(f.id)}">${escapeHtml(f.name)}</button>
        `).join('')}
        <button type="button" class="st-chip-btn st-chip-btn-add" data-ed-new-folder>+ 新建</button>
      </div>
    </div>

    <div class="st-dock-field">
      <span class="st-dock-field-label">图标形状</span>
      <div class="st-chip-group">
        ${[
          ['inherit', '跟随美化'],
          ['square', '方形'],
          ['diamond', '棱形'],
          ['circle', '圆形'],
          ['hexagram', '六芒星形'],
          ['parallelogram', '平行四边形'],
          ['rounded', '圆角方形'],
          ['raw', '无裁切'],
          ].map(([val, txt]) => `
          <button type="button" class="st-chip-btn${currentItemShape === val ? ' is-active' : ''}" data-ed-shape="${val}">${txt}</button>
          `).join('')}
      </div>
    </div>

    <div class="st-dock-field">
      <div class="st-dock-field-row">
        <span class="st-dock-field-label">选择功能图标或上传图片</span>
        <button type="button" class="st-chip-btn${currentIcon.type === 'native' ? ' is-active' : ''}" data-ed-native>使用原生图标</button>
      </div>
      <div class="st-preset-grid">
        ${Object.entries(PRESET_ICONS).map(([key, cfg]) => `
          <button type="button" class="st-preset-pick${currentIcon.type === 'preset' && currentIcon.preset === key ? ' is-active' : ''}" data-ed-preset="${key}">
            ${cfg.render('')}
            <span>${cfg.label}</span>
          </button>
        `).join('')}
      </div>
      <label class="st-dock-ghost-btn" style="text-align:center;margin-top:4px;">
        上传本地图片作为自定义图标
        <input type="file" accept="image/*" data-ed-upload style="display:none;" />
      </label>
    </div>

    <div class="st-dock-field" style="margin-top:4px;">
      <button type="button" class="st-dock-ghost-btn" data-ed-release style="color:#d9534f;border-color:rgba(217,83,79,0.38);text-align:center;">
        移出收纳盒（保持屏幕直接显示，不再自动收纳）
      </button>
    </div>
    <div class="st-dock-field-row" style="margin-top:4px;">
      <button type="button" class="st-dock-ghost-btn" data-ed-back>返回</button>
      <button type="button" class="st-dock-primary-btn" data-ed-save>完成</button>
    </div>
  `;

  const ensureCustom = () => {
    if (!state.customIcons[sig]) {
      state.customIcons[sig] = { type: 'native' };
    }
    return state.customIcons[sig];
  };

  const labelInput = dom.itemEditorEl.querySelector('[data-ed-label]');
  if (labelInput) {
    labelInput.addEventListener('input', () => {
      const clean = labelInput.value.trim().slice(0, 18);
      if (clean) {
        state.customLabels[sig] = clean;
        item.labelEl.textContent = clean;
        item.labelEl.title = clean;
        item.slotEl.title = clean;
        saveState();
      }
    });
  }

  dom.itemEditorEl.querySelectorAll('[data-ed-dock-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchItemDockMode(item, btn.dataset.edDockMode);
      renderItemEditor(sig);
    });
  });

  dom.itemEditorEl.querySelectorAll('[data-ed-source]').forEach((btn) => {
    btn.addEventListener('click', () => {
      assignItemSourceType(sig, btn.dataset.edSource);
      renderItemEditor(sig);
    });
  });

  // 点选文件夹芯片立即归类并保存，不再丢失
  dom.itemEditorEl.querySelectorAll('[data-ed-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      assignItemToFolder(sig, btn.dataset.edFolder);
      renderItemEditor(sig);
    });
  });

  dom.itemEditorEl.querySelector('[data-ed-new-folder]')?.addEventListener('click', async () => {
    const name = await showInlinePrompt('新建文件夹', '', '输入文件夹名称');
    if (name && name.trim()) {
      const id = `f_${Date.now().toString(36)}`;
      state.folders.push({ id, name: name.trim().slice(0, 12) });
      assignItemToFolder(sig, id);
      renderItemEditor(sig);
    }
  });

  dom.itemEditorEl.querySelectorAll('[data-ed-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.edShape;
      const cfg = ensureCustom();
      if (val === 'inherit') {
        delete cfg.shape;
        delete cfg.shapeExplicit;
        } else {
        cfg.shape = val;
        cfg.shapeExplicit = true;
      }
      saveState();
      renderItemIcon(item);
      renderItemEditor(sig);
    });
  });

  dom.itemEditorEl.querySelector('[data-ed-native]')?.addEventListener('click', () => {
    const cfg = ensureCustom();
    if (cfg.iconKey) deleteIconFromIdb(cfg.iconKey);
    cfg.type = 'native';
    delete cfg.preset;
    delete cfg.dataUrl;
    delete cfg.iconKey;
    saveState();
    renderItemIcon(item);
    renderItemEditor(sig);
  });

  dom.itemEditorEl.querySelectorAll('[data-ed-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cfg = ensureCustom();
      if (cfg.iconKey) deleteIconFromIdb(cfg.iconKey);
      cfg.type = 'preset';
      cfg.preset = btn.dataset.edPreset;
      delete cfg.dataUrl;
      delete cfg.iconKey;
      saveState();
      renderItemIcon(item);
      renderItemEditor(sig);
    });
  });

  const uploadInput = dom.itemEditorEl.querySelector('[data-ed-upload]');
  if (uploadInput) {
    uploadInput.addEventListener('change', async () => {
      const file = uploadInput.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageFile(file, 128);
        const iconKey = getItemIconIdbKey(sig);
        const stored = await saveIconToIdb(iconKey, dataUrl);
        const cfg = ensureCustom();
        cfg.type = 'image';
        cfg.iconKey = iconKey;
        delete cfg.dataUrl;
        if (!stored) {
          // IndexedDB 不可用时仅在当前会话内存缓存生效，不向 localStorage 写入大体积 Base64
          iconDataUrlCache.set(iconKey, dataUrl);
        }
        saveState();
        renderItemIcon(item);
        renderItemEditor(sig);
      } catch (_) {}
    });
  }

  dom.itemEditorEl.querySelector('[data-ed-release]')?.addEventListener('click', () => {
    undockElement(sig, true);
    switchSubView(null);
  });
  dom.itemEditorEl.querySelector('[data-ed-back]')?.addEventListener('click', () => switchSubView(null));
  dom.itemEditorEl.querySelector('[data-ed-save]')?.addEventListener('click', () => {
    const nextLabel = (labelInput?.value || '').trim();
    if (nextLabel) {
      const clean = nextLabel.slice(0, 18);
      state.customLabels[sig] = clean;
      item.labelEl.textContent = clean;
      item.labelEl.title = clean;
      item.slotEl.title = clean;
    }
    saveState();
    switchSubView(null);
  });
}


// ==================== 定位与贴边半隐 ====================

export function getOrbDimensions() {
  const shape = state.appearance.orbShape || 'squircle';
  const scale = Math.max(0.75, Math.min(1.45, Number(state.appearance.orbScale) || 1));
  if (shape === 'bar') return { w: Math.round(16 * scale), h: Math.round(38 * scale), margin: 0 };
  if (shape === 'bookmark') return { w: Math.round(24 * scale), h: Math.round(38 * scale), margin: 0 };
  if (shape === 'circle') return { w: Math.round(48 * scale), h: Math.round(48 * scale), margin: 10 };
  return { w: Math.round(46 * scale), h: Math.round(46 * scale), margin: 10 };
}

let posOrbRaf = false;
export function schedulePositionOrb() {
  if (runtime.isCleanedUp || runtime.isDiagOpen || posOrbRaf) return;
  posOrbRaf = true;
  hostWin.requestAnimationFrame(() => {
    posOrbRaf = false;
    if (!runtime.isCleanedUp && !runtime.isDiagOpen) positionOrb();
  });
}

const NATIVE_DODGE_CONTROL_SELECTOR = [
  '#stm-float-capsule',
  '.stm-float-capsule',
  '[data-preset-manager-delete]',
  '[data-preset-manager-update]',
  '[data-preset-manager-new]',
  '[data-preset-manager-rename]',
  '[data-preset-manager-export]',
  '[data-preset-manager-import]',
  '#delete_oai_preset',
  '#delete_preset',
  '#openai_preset_delete',
  '#dialogue_popup_ok',
  '#dialogue_popup_cancel',
  '.popup-button-ok',
  '.popup-button-cancel',
  '#top-settings-holder .drawer-icon',
  '#top-bar .drawer-icon',
  '#rightNavHolder',
  '#persona-management-button',
  '#extensions-settings-button',
  '#user-settings-button',
].join(',');

/**
 * 联合测算酒馆顶栏与顶栏图标真实安全底边：
 * 1) 即使美化主题将 #top-settings-holder 设为 display:contents（自身高度 0），仍会读取 #top-bar 与顶栏图标真实底边；
 * 2) 过滤掉展开抽屉撑高的全屏容器（仅采信 top < 76 且 bottom <= 120 的顶栏条与顶栏按钮）。
 */
export function computeTopBarSafeMargin(offsetTop = 0, vh = 800, orbH = 46) {
  let maxBottom = 0;
  try {
    const candidates = [
      doc.getElementById('top-bar'),
      doc.getElementById('top-settings-holder'),
      ...(doc.querySelectorAll
        ? Array.from(doc.querySelectorAll('#top-settings-holder .drawer-icon, #top-bar .drawer-icon, #rightNavHolder, #persona-management-button, #extensions-settings-button, #user-settings-button')).slice(0, 18)
        : []),
    ];
    for (const el of candidates) {
      if (!el || typeof el.getBoundingClientRect !== 'function') continue;
      const cs = hostWin.getComputedStyle?.(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0)) continue;
      const r = el.getBoundingClientRect();
      if (!r || r.width < 8 || r.height < 14 || r.height > 96) continue;
      const relTop = r.top - offsetTop;
      const relBottom = r.bottom - offsetTop;
      if (relTop >= -8 && relTop < 76 && relBottom > 0 && relBottom <= 120) {
        if (relBottom > maxBottom) maxBottom = relBottom;
      }
    }
  } catch (_) {}
  if (maxBottom <= 0) return 10;
  return Math.max(10, Math.min(Math.max(10, vh - orbH - 10), Math.round(maxBottom + 6)));
}

export function healStMateClutterResidueOnSelf() {
  for (const selfEl of [dom.rootEl, dom.orbEl]) {
    if (!selfEl) continue;
    try {
      if (selfEl.dataset?.stmClutterHidden === '1' || selfEl.dataset?.stmInlineHidden === '1') {
        delete selfEl.dataset.stmClutterHidden;
        delete selfEl.dataset.stmInlineHidden;
        if (selfEl.style?.getPropertyValue?.('display') === 'none') {
          selfEl.style.removeProperty('display');
        }
      }
    } catch (_) {}
  }
}

export function syncOrbNativeModalYield() {
  if (!dom.orbEl) return;
  healStMateClutterResidueOnSelf();
  const isStmPureReading = Boolean(doc.body?.classList?.contains?.('stm-pure-reading'));
  if (isStmPureReading && !runtime.isOpen && !runtime.isPickMode) {
    dom.orbEl.setAttribute('data-stm-reading-hide', 'true');
  } else {
    dom.orbEl.removeAttribute('data-stm-reading-hide');
  }

  if (runtime.isOpen || runtime.isPickMode) {
    dom.orbEl.removeAttribute('data-modal-yield');
    return;
  }
  // 联动 SillyTavern 伴侣 (st-mate) 顶部工作台（如「连接站子」API/预设馆/世界书档案）展开态，自动半透让位不挡右上角「原生面板 ›」
  let hasActiveModal = Boolean(doc.body?.classList?.contains?.('stm-dock-open'));
  if (!hasActiveModal) {
    try {
      const modals = doc.querySelectorAll
        ? Array.from(doc.querySelectorAll('dialog[open], #dialogue_popup, .popup, .swal2-container, .stm-charlib-backdrop, .stm-cfl-backdrop, .stm-fs-editor-overlay, .stm-float-popover:not([hidden])')).slice(0, 8)
        : [];
      for (const m of modals) {
        if (!m || !m.isConnected || m.hidden) continue;
        const cs = hostWin.getComputedStyle?.(m);
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        const r = m.getBoundingClientRect?.();
        if (r && r.width > 120 && r.height > 70) {
          hasActiveModal = true;
          break;
        }
      }
    } catch (_) {}
  }
  if (hasActiveModal) dom.orbEl.setAttribute('data-modal-yield', 'true');
  else dom.orbEl.removeAttribute('data-modal-yield');
}

export function dodgeOverlappingNativeControls(leftAbs, topAbs, w, h, minTopAbs, maxTopAbs) {
  let adjustedTop = topAbs;
  try {
    if (!doc.querySelectorAll) return adjustedTop;
    const controls = Array.from(doc.querySelectorAll(NATIVE_DODGE_CONTROL_SELECTOR)).slice(0, 36);
    for (let pass = 0; pass < 3; pass++) {
      let shifted = false;
      const orbRight = leftAbs + w;
      const orbBottom = adjustedTop + h;
      for (const ctrl of controls) {
        if (!ctrl || !ctrl.isConnected || ctrl.hidden || typeof ctrl.getBoundingClientRect !== 'function') continue;
        const cs = hostWin.getComputedStyle?.(ctrl);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0)) continue;
        const isStmCapsule = ctrl.id === 'stm-float-capsule' || Boolean(ctrl.classList?.contains?.('stm-float-capsule'));
        const maxCtrlH = isStmCapsule ? 260 : 90;
        const r = ctrl.getBoundingClientRect();
        if (!r || r.width < 8 || r.height < 8 || r.width > 180 || r.height > maxCtrlH) continue;
        const pad = isStmCapsule ? 8 : 4;
        // 水平与垂直均与悬浮球热区发生交集（对伴侣悬浮胶囊留足 10px 间距上下并排不叠球）
        const hitX = Math.min(orbRight + pad, r.right) - Math.max(leftAbs - pad, r.left) > 0;
        const hitY = Math.min(orbBottom + pad, r.bottom) - Math.max(adjustedTop - pad, r.top) > 0;
        if (hitX && hitY) {
          const gap = isStmCapsule ? 10 : 8;
          const downCandidate = Math.round(r.bottom + gap);
          const upCandidate = Math.round(r.top - h - gap);
          if (downCandidate <= maxTopAbs) {
            adjustedTop = downCandidate;
            shifted = true;
            break;
          } else if (upCandidate >= minTopAbs) {
            adjustedTop = upCandidate;
            shifted = true;
            break;
          }
        }
      }
      if (!shifted) break;
    }
  } catch (_) {}
  return Math.max(minTopAbs, Math.min(maxTopAbs, adjustedTop));
}

export function positionOrb() {
  if (!dom.orbEl) return;
  syncOrbNativeModalYield();
  const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
  const { w, h, margin } = getOrbDimensions();
  const pos = getActiveOrbPosition();
  const topMargin = computeTopBarSafeMargin(offsetTop, vh, h);
  const maxTopRel = Math.max(topMargin, vh - h - 10);
  const baseTopRel = Math.max(topMargin, Math.min(maxTopRel, Math.round(pos.topRatio * vh)));
  const leftAbs = pos.side === 'left'
    ? (offsetLeft + margin)
    : (offsetLeft + Math.max(margin, vw - w - margin));
  const finalTopAbs = dodgeOverlappingNativeControls(
    leftAbs,
    offsetTop + baseTopRel,
    w,
    h,
    offsetTop + topMargin,
    offsetTop + maxTopRel
  );

  dom.orbEl.style.top = `${finalTopAbs}px`;
  dom.orbEl.style.left = `${leftAbs}px`;
  dom.orbEl.style.right = 'auto';
  if (pos.side === 'left') {
    dom.orbEl.classList.add('side-left');
    dom.orbEl.classList.remove('side-right');
  } else {
    dom.orbEl.classList.add('side-right');
    dom.orbEl.classList.remove('side-left');
  }
  if (runtime.isOpen) positionPanel();
}

export function positionPanel() {
  if (!dom.panelEl || !dom.orbEl) return;
  const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
  const activeSide = getActiveOrbPosition().side;
  const orbRect = dom.orbEl.getBoundingClientRect();
  const cols = Number(state.appearance.columns) || 3;
  const defaultW = cols === 5 ? Math.min(396, Math.round(vw * 0.94)) : Math.min(356, vw - 24);
  const panelWidth = Math.min(dom.panelEl.offsetWidth || defaultW, vw - 16);
  const panelHeight = Math.min(dom.panelEl.offsetHeight || Math.min(520, vh - 76), vh - 24);
  const gap = 12;

  let left;
  let top;
  const orbRelLeft = orbRect.left - offsetLeft;
  const orbRelRight = orbRect.right - offsetLeft;
  const orbRelTop = orbRect.top - offsetTop;
  const orbRelBottom = orbRect.bottom - offsetTop;
  const fitsLeftOfOrb = activeSide === 'right' && orbRelLeft >= panelWidth + gap + 8;
  const fitsRightOfOrb = activeSide === 'left' && (vw - orbRelRight) >= panelWidth + gap + 8;

  if (fitsLeftOfOrb) {
    left = offsetLeft + orbRelLeft - panelWidth - gap;
    top = offsetTop + Math.max(14, Math.min(vh - panelHeight - 14, orbRelTop - 20));
  } else if (fitsRightOfOrb) {
    left = offsetLeft + orbRelRight + gap;
    top = offsetTop + Math.max(14, Math.min(vh - panelHeight - 14, orbRelTop - 20));
  } else {
    // 窄屏/手机端水平放不下并排：居中显示面板，并在垂直方向避开悬浮球（优先放球下方或球上方）
    left = offsetLeft + Math.max(8, Math.round((vw - panelWidth) / 2));
    const spaceBelow = vh - orbRelBottom - gap - 12;
    const spaceAbove = orbRelTop - gap - 12;
    if (spaceBelow >= Math.min(panelHeight, 260) || spaceBelow >= spaceAbove) {
      top = offsetTop + Math.min(orbRelBottom + gap, Math.max(12, vh - panelHeight - 12));
    } else {
      top = offsetTop + Math.max(12, orbRelTop - panelHeight - gap);
    }
  }

  dom.panelEl.style.left = `${Math.round(left)}px`;
  dom.panelEl.style.top = `${Math.round(top)}px`;
}

export function clearIdleHide() {
  if (runtime.idleTimer) {
    hostWin.clearTimeout(runtime.idleTimer);
    runtime.idleTimer = null;
  }
  if (dom.orbEl) dom.orbEl.classList.remove('is-idle');
}

export function scheduleIdleHide() {
  if (runtime.idleTimer) hostWin.clearTimeout(runtime.idleTimer);
  if (!dom.orbEl) return;
  if (!state.autoHide || runtime.isOpen || runtime.isPickMode) {
    dom.orbEl.classList.remove('is-idle');
    return;
  }
  runtime.idleTimer = hostWin.setTimeout(() => {
    if (!runtime.isCleanedUp && dom.orbEl && !runtime.isOpen && !runtime.isPickMode && state.autoHide) {
      dom.orbEl.classList.add('is-idle');
    }
  }, 2400);
}


export function setPanelOpen(open) {
  if (open && runtime.isPickMode) {
    setPickMode(false);
  }
  runtime.isOpen = open;
  dom.orbEl.classList.toggle('is-open', open);
  dom.panelEl.classList.toggle('is-open', open);
  dom.panelEl.inert = !open;
  if (open) {
    dom.panelEl.removeAttribute('inert');
    dom.panelEl.removeAttribute('aria-hidden');
  } else {
    dom.panelEl.setAttribute('inert', '');
    dom.panelEl.setAttribute('aria-hidden', 'true');
  }
  if (open) {
    clearIdleHide();
    // 遵循 rememberOnlyMode 策略：仅恢复模式下点开面板不再触发全页盲扫与同步回流
    if (state.rememberOnlyMode === false || !state.hasCompletedFirstScan) {
      scanFloatingElements();
    } else {
      pruneDeadItems();
      reconcileReleasedElements();
    }
    flushDirtyIcons();
    positionPanel();
    renderFolderBar();
    applyFolderFilter();
    updateReleasedBar();
    autoRefreshQuietDiagBadge();
  } else {
    setSortMode(false);
    switchSubView(null);
    scheduleIdleHide();
  }
}

export function setSortMode(sorting) {
  runtime.isSortMode = sorting;
  dom.panelEl.classList.toggle('is-sorting', sorting);
  dom.sortBtn.classList.toggle('is-active', sorting);
  if (sorting && (runtime.isSettingsOpen || runtime.isUpdatesOpen || runtime.isDiagOpen || runtime.editingSig)) {
    switchSubView(null);
  }
}


// ==================== 收纳、清理与兼容 Shadow DOM 浅层扫描 ====================

export function updateCounts() {
  if (runtime.isCleanedUp || !dom.countEl) return;
  const count = dockedItems.size;
  dom.countEl.textContent = String(count);
  if (dom.badgeEl) {
    dom.badgeEl.textContent = String(count);
    dom.badgeEl.style.display = count > 0 ? 'block' : 'none';
  }
  renderFolderBar();
  applyFolderFilter();
  updateReleasedBar();
}

export function renderEmptyState(visibleCount = dockedItems.size) {
  if (!dom.gridEl) return;
  const existingEmpty = dom.gridEl.querySelector('.st-dock-empty');
  if (visibleCount > 0) {
    if (existingEmpty) existingEmpty.remove();
    return;
  }

  if (existingEmpty) existingEmpty.remove();
  const empty = doc.createElement('div');
  empty.className = 'st-dock-empty';

  if (dockedItems.size === 0) {
    empty.textContent = '暂未收纳到悬浮窗。可点右上角「刷新」重新扫描，或点「+」手动拾取。';
  } else if (state.activeFolder === 'cat_script' || state.activeFolder === 'cat_extension') {
    const targetType = state.activeFolder === 'cat_extension' ? 'extension' : 'script';
    const tip = doc.createElement('div');
    tip.textContent =
      targetType === 'extension'
        ? '暂未识别到扩展悬浮窗。若已有扩展被归入了脚本悬浮，可点下方一键移入：'
        : '暂无脚本悬浮窗，可点下方一键归入脚本悬浮：';
    empty.appendChild(tip);

    const list = doc.createElement('div');
    list.className = 'st-quick-assign-list';
    for (const [sig, item] of dockedItems.entries()) {
      const chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = 'st-quick-assign-chip';
      chip.textContent = `+ ${item.labelEl.textContent || '悬浮项'}`;
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        assignItemSourceType(sig, targetType);
      });
      list.appendChild(chip);
    }
    empty.appendChild(list);
  } else if (state.activeFolder !== 'all' && state.activeFolder !== 'default') {
    const tip = doc.createElement('div');
    tip.textContent = '当前文件夹为空，点击下方悬浮窗即可一键归类进来：';
    empty.appendChild(tip);

    const list = doc.createElement('div');
    list.className = 'st-quick-assign-list';
    for (const [sig, item] of dockedItems.entries()) {
      const chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = 'st-quick-assign-chip';
      chip.textContent = `+ ${item.labelEl.textContent || '悬浮项'}`;
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        assignItemToFolder(sig, state.activeFolder);
      });
      list.appendChild(chip);
    }
    empty.appendChild(list);
  } else {
    empty.textContent = '当前分类暂无悬浮窗。可在编辑模式下点左上角 ✎ 重新归类。';
  }
  dom.gridEl.appendChild(empty);
}

export function insertSlotByOrder(slotEl, sig) {
  const empty = dom.gridEl.querySelector('.st-dock-empty');
  if (empty) empty.remove();

  const targetIdx = state.order.indexOf(sig);
  const existingSlots = Array.from(dom.gridEl.querySelectorAll('.st-dock-slot'));
  for (const s of existingSlots) {
    const idx = state.order.indexOf(s.dataset.sig);
    if (idx > targetIdx && targetIdx !== -1) {
      dom.gridEl.insertBefore(slotEl, s);
      return;
    }
  }
  dom.gridEl.appendChild(slotEl);
}


// ==================== 拖拽自由排序 ====================

let sortDrag = null;
let sortMoveRaf = false;
let sortLastEvent = null;

export function onGridPointerDown(e) {
  if (!runtime.isSortMode) return;
  if (e.target.closest('.st-dock-slot-badge-btn')) return;

  const slot = e.target.closest('.st-dock-slot');
  if (!slot) return;

  e.preventDefault();
  const rect = slot.getBoundingClientRect();

  const ghost = doc.createElement('div');
  ghost.className = 'st-dock-drag-ghost';
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;

  const iconClone = slot.querySelector('.st-dock-slot-stage')?.cloneNode(true);
  if (iconClone) ghost.appendChild(iconClone);
  const ghostLabel = doc.createElement('div');
  ghostLabel.className = 'st-dock-slot-label';
  ghostLabel.textContent = slot.querySelector('.st-dock-slot-label')?.textContent || '';
  ghost.appendChild(ghostLabel);
  dom.rootEl.appendChild(ghost);

  slot.classList.add('is-drag-source');

  sortDrag = { slot, ghost, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };

  hostWin.addEventListener('pointermove', onSortPointerMove, { passive: false });
  hostWin.addEventListener('pointerup', onSortPointerUp);
  hostWin.addEventListener('pointercancel', onSortPointerUp);
}

export function onSortPointerMove(e) {
  if (!sortDrag) return;
  e.preventDefault();
  sortLastEvent = { clientX: e.clientX, clientY: e.clientY };
  if (sortMoveRaf) return;
  sortMoveRaf = true;
  hostWin.requestAnimationFrame(() => {
    sortMoveRaf = false;
    if (!sortDrag || !sortLastEvent) return;
    const { slot, ghost, offsetX, offsetY } = sortDrag;
    const { clientX, clientY } = sortLastEvent;
    ghost.style.left = `${clientX - offsetX}px`;
    ghost.style.top = `${clientY - offsetY}px`;

    const slots = Array.from(dom.gridEl.querySelectorAll('.st-dock-slot')).filter((s) => s.style.display !== 'none');
    for (const target of slots) {
      if (target === slot) continue;
      const r = target.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const all = Array.from(dom.gridEl.children);
        const srcIdx = all.indexOf(slot);
        const dstIdx = all.indexOf(target);
        if (srcIdx < dstIdx) dom.gridEl.insertBefore(slot, target.nextSibling);
        else dom.gridEl.insertBefore(slot, target);
        break;
      }
    }
  });
}

export function onSortPointerUp() {
  if (!sortDrag) return;
  sortDrag.slot.classList.remove('is-drag-source');
  sortDrag.ghost.remove();
  sortDrag = null;

  hostWin.removeEventListener('pointermove', onSortPointerMove);
  hostWin.removeEventListener('pointerup', onSortPointerUp);
  hostWin.removeEventListener('pointercancel', onSortPointerUp);

  // 仅对当前在线项做原位重排，完整保留离线/未加载悬浮窗在 state.order 中的排序位置
  const onlineOrder = Array.from(dom.gridEl.querySelectorAll('.st-dock-slot')).map((s) => s.dataset.sig).filter(Boolean);
  const onlineSet = new Set(onlineOrder);
  let cursor = 0;
  const merged = (state.order || []).map((sig) => (onlineSet.has(sig) ? onlineOrder[cursor++] : sig));
  while (cursor < onlineOrder.length) {
    merged.push(onlineOrder[cursor++]);
  }
  state.order = merged;
  saveState();
}

// ==================== 手动拾取模式 ====================

export const PICK_BLOCK_EVENTS = ['pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

export function showPickBannerMessage(msg, temporary = true) {
  if (!dom.pickTextEl) return;
  dom.pickTextEl.textContent = msg;
  if (runtime.pickHintTimer) hostWin.clearTimeout(runtime.pickHintTimer);
  if (temporary) {
    runtime.pickHintTimer = hostWin.setTimeout(() => {
      if (runtime.isPickMode && dom.pickTextEl) {
        dom.pickTextEl.textContent = '点一下屏幕上的悬浮球或灵动岛即可收纳';
      }
    }, 2200);
  }
}

export function isEventInsideDock(e) {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
  for (const node of path) {
    if (node && node.id === ROOT_ID) return true;
  }
  return false;
}

export function resolveComposedTarget(e) {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
  for (const node of path) {
    if (node && node.nodeType === 1) return node;
  }
  return e.target;
}

export function findPickableFloatingTarget(rawTarget) {
  if (!rawTarget || rawTarget.nodeType !== 1) return null;
  if (isForbiddenZone(rawTarget)) return null;

  const vw = hostWin.innerWidth;
  const vh = hostWin.innerHeight;
  const isPickableBounds = (node) => {
    if (!node || isForbiddenZone(node)) return false;
    const r = node.getBoundingClientRect();
    return (
      r.width >= 16 &&
      r.height >= 16 &&
      r.width <= Math.min(420, vw * 0.9) &&
      r.height <= Math.min(260, vh * 0.45) &&
      !isTextHeavyContent(node)
    );
  };

  let curr = rawTarget;
  let prev = null;
  let bestPickable = isPickableBounds(rawTarget) ? rawTarget : null;

  for (let i = 0; i < 16 && curr && curr.nodeType === 1; i++) {
    if (isHardForbiddenZone(curr)) return null;
    const hasInput = containsEditableInput(curr);
    const style = hostWin.getComputedStyle(curr);
    const isFixedLike = style.position === 'fixed' || style.position === 'sticky';

    if (!hasInput && !isFixedLike && isPickableBounds(curr)) {
      bestPickable = curr;
    }

    // 若命中含输入框的根节点（如悬浮球与隐藏面板同挂一个根节点），不收纳根节点，改收纳被点中的子元素
    if (hasInput) {
      const cand = (prev && isPickableBounds(prev)) ? prev : bestPickable;
      if (cand) {
        if (isFixedLike) return cand;
        const candPos = hostWin.getComputedStyle(cand).position;
        if (candPos === 'fixed' || candPos === 'sticky' || candPos === 'absolute') {
          return cand;
        }
      }
      if (isFixedLike) {
        return cand || null;
      }
    } else if (isFixedLike) {
      const cand = (prev && isPickableBounds(prev)) ? prev : bestPickable;
      // 若外层是 pointer-events:none 的 fixed 空壳 / React·Vue 全屏 Portal 遮罩 / 影子 DOM 外壳，返回内部真正可点击的子按钮
      if ((style.pointerEvents === 'none' || Boolean(curr.shadowRoot)) && cand) {
        return cand;
      }
      if (isPickableBounds(curr)) {
        return curr;
      }
      if (cand) {
        return cand;
      }
      return null;
    }

    prev = curr;
    if (curr.parentElement) {
      curr = curr.parentElement;
    } else {
      const rn = curr.getRootNode?.();
      if (rn && rn.host) {
        curr = rn.host;
      } else {
        break;
      }
    }
  }
  return null;
}

export function hitTestReleasedElement(clientX, clientY) {
  if (releasedElements.size === 0) return null;
  const pad = 6;
  for (const [sig, el] of releasedElements.entries()) {
    if (!el || !el.isConnected) continue;
    try {
      const r = el.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8 &&
          clientX >= r.left - pad && clientX <= r.right + pad &&
          clientY >= r.top - pad && clientY <= r.bottom + pad) {
        return { sig, el };
      }
    } catch (_) {}
  }
  return null;
}

let pickHoverRaf = false;
let pickHoverLast = null;

export function onPickHover(e) {
  if (!runtime.isPickMode || isEventInsideDock(e)) return;
  pickHoverLast = { x: e.clientX, y: e.clientY, target: resolveComposedTarget(e) };
  if (pickHoverRaf) return;
  pickHoverRaf = true;
  hostWin.requestAnimationFrame(() => {
    pickHoverRaf = false;
    if (!runtime.isPickMode || !pickHoverLast) return;
    const { x, y, target } = pickHoverLast;
    const releasedHit = hitTestReleasedElement(x, y);
    const candidate = releasedHit ? releasedHit.el : findPickableFloatingTarget(target);
    if (runtime.highlightedEl && runtime.highlightedEl !== candidate) {
      runtime.highlightedEl.classList.remove('st-dock-pick-highlight');
      runtime.highlightedEl = null;
    }
    if (candidate) {
      runtime.highlightedEl = candidate;
      runtime.highlightedEl.classList.add('st-dock-pick-highlight');
    }
  });
}

export function onPickSuppressEvent(e) {
  if (!runtime.isPickMode) {
    if (e.type !== 'click' || Date.now() > runtime.pickSuppressUntil) return;
  }
  if (isEventInsideDock(e)) return;
  e.preventDefault();
  e.stopPropagation();
  if (typeof e.stopImmediatePropagation === 'function') {
    e.stopImmediatePropagation();
  }
}

export function onPickPointerDown(e) {
  if (!runtime.isPickMode) {
    return;
  }
  if (isEventInsideDock(e)) return;

  e.preventDefault();
  e.stopPropagation();
  if (typeof e.stopImmediatePropagation === 'function') {
    e.stopImmediatePropagation();
  }
  runtime.pickSuppressUntil = Date.now() + 180;

  const rawTarget = resolveComposedTarget(e);
  const releasedHit = hitTestReleasedElement(e.clientX, e.clientY);
  let target = releasedHit ? releasedHit.el : findPickableFloatingTarget(rawTarget);
  if (!target && typeof doc.elementsFromPoint === 'function') {
    try {
      for (const elAt of doc.elementsFromPoint(e.clientX, e.clientY)) {
        if (!elAt || (elAt.closest && elAt.closest(`#${ROOT_ID}`))) continue;
        const cand = findPickableFloatingTarget(elAt);
        if (cand) { target = cand; break; }
      }
    } catch (_) {}
  }
  if (target) {
    // 若手动拾取命中了已移出的悬浮窗（或其子节点/父节点），先清除其忽略标记再重新收纳
    for (const [rSig, rEl] of Array.from(releasedElements.entries())) {
      if (rEl === target || (rEl?.contains && rEl.contains(target)) || (target.contains && target.contains(rEl))) {
        releasedElements.delete(rSig);
        state.ignored = state.ignored.filter((s) => s !== rSig);
      }
    }
  }

  if (!target) {
    showPickBannerMessage('只能拾取悬浮球/灵动岛，无法收纳聊天正文或编辑区', true);
    return;
  }

  if (runtime.highlightedEl) {
    runtime.highlightedEl.classList.remove('st-dock-pick-highlight');
    runtime.highlightedEl = null;
  }

  const rootNode = target.getRootNode?.();
  const hostId = rootNode && rootNode.host ? rootNode.host.id || '' : '';
  const ok = dockElement(target, true, { hostId });
  if (ok) {
    runtime.pickSessionCount++;
    const pickedName = inferElementLabel(target, getElementSignature(target, hostId));
    showPickBannerMessage(`已收 ${runtime.pickSessionCount} 个（${pickedName}）· 继续点下一个或点「完成」`, false);
  } else {
    showPickBannerMessage('该悬浮窗已在收纳盒中，可继续点其他悬浮窗或点「完成」', false);
  }
}

export function setPickMode(active) {
  const wasActive = runtime.isPickMode;
  const pickedTotal = runtime.pickSessionCount;
  runtime.isPickMode = active;
  if (dom.pickBannerEl) dom.pickBannerEl.classList.toggle('is-visible', active);
  if (active) {
    runtime.pickSessionCount = 0;
    showPickBannerMessage('连续拾取中：依次点屏幕上的悬浮窗即可收纳，选完点「完成」', false);
    setPanelOpen(false);
    clearIdleHide();
    hostWin.addEventListener('pointerover', onPickHover, true);
    hostWin.addEventListener('pointerdown', onPickPointerDown, true);
    for (const evt of PICK_BLOCK_EVENTS) {
      hostWin.addEventListener(evt, onPickSuppressEvent, { capture: true, passive: false });
    }
  } else {
    if (runtime.highlightedEl) {
      runtime.highlightedEl.classList.remove('st-dock-pick-highlight');
      runtime.highlightedEl = null;
    }
    hostWin.removeEventListener('pointerover', onPickHover, true);
    hostWin.removeEventListener('pointerdown', onPickPointerDown, true);
    for (const evt of PICK_BLOCK_EVENTS) {
      if (evt !== 'click') {
        hostWin.removeEventListener(evt, onPickSuppressEvent, true);
      }
    }
    if (wasActive && pickedTotal > 0) {
      setManagedTimeout(() => {
        if (!runtime.isCleanedUp && !runtime.isPickMode) setPanelOpen(true);
      }, 60);
    }
    setManagedTimeout(() => {
      if (!runtime.isPickMode) {
        hostWin.removeEventListener('click', onPickSuppressEvent, true);
      }
    }, 180);
    scheduleIdleHide();
  }
}

// ==================== 事件绑定 ====================

export function bindUIEvents() {
  let orbDrag = null;
  let lastOrbPointerHandledAt = 0;

  const activateOrbTap = (wasIdle) => {
    if (wasIdle && Boolean(state.doubleTapWake)) {
      clearIdleHide();
      scheduleIdleHide();
    } else {
      clearIdleHide();
      setPanelOpen(!runtime.isOpen);
    }
  };

  dom.orbEl.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    if (orbDrag && orbDrag.pointerId !== undefined && e.pointerId !== orbDrag.pointerId) return;
    const wasIdle = dom.orbEl.classList.contains('is-idle');
    clearIdleHide();
    const rect = dom.orbEl.getBoundingClientRect();
    orbDrag = {
      pointerId: e.pointerId,
      pointerType: e.pointerType || runtime.lastUserPointerType || (isPrimaryTouchDevice() ? 'touch' : 'mouse'),
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
      moved: false,
      wasIdle,
    };
    try { dom.orbEl.setPointerCapture(e.pointerId); } catch (_) {}
  });

  dom.orbEl.addEventListener('pointermove', (e) => {
    if (!orbDrag) return;
    if (orbDrag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== orbDrag.pointerId) return;
    const dx = e.clientX - orbDrag.startX;
    const dy = e.clientY - orbDrag.startY;
    const dragThreshold = (e.pointerType === 'touch' || orbDrag.pointerType === 'touch') ? 14 : 6;
    if (!orbDrag.moved && Math.hypot(dx, dy) > dragThreshold) {
      orbDrag.moved = true;
      dom.orbEl.classList.add('is-dragging');
    }
    if (orbDrag.moved) {
      const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
      const { w, h } = getOrbDimensions();
      const topSafe = computeTopBarSafeMargin(offsetTop, vh, h);
      dom.orbEl.style.left = `${Math.max(offsetLeft, Math.min(offsetLeft + vw - w, orbDrag.origLeft + dx))}px`;
      dom.orbEl.style.top = `${Math.max(offsetTop + topSafe, Math.min(offsetTop + vh - h - 8, orbDrag.origTop + dy))}px`;
    }
  });

  const commitOrbDragPosition = () => {
    const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
    const { h } = getOrbDimensions();
    const topSafe = computeTopBarSafeMargin(offsetTop, vh, h);
    const minRatio = Math.min(0.85, Math.max(0.02, topSafe / Math.max(1, vh)));
    const rect = dom.orbEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2 - offsetLeft;
    const nextSide = centerX < vw / 2 ? 'left' : 'right';
    const nextRatio = Math.max(minRatio, Math.min(0.92, (rect.top - offsetTop) / Math.max(1, vh)));
    saveActiveOrbPosition(nextSide, nextRatio);
    saveState();
    positionOrb();
    scheduleIdleHide();
  };

  dom.orbEl.addEventListener('pointerup', (e) => {
    if (!orbDrag) return;
    if (orbDrag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== orbDrag.pointerId) return;
    const wasMoved = orbDrag.moved;
    const wasIdle = orbDrag.wasIdle;
    try { dom.orbEl.releasePointerCapture(e.pointerId); } catch (_) {}
    orbDrag = null;
    lastOrbPointerHandledAt = Date.now();
    dom.orbEl.classList.remove('is-dragging');

    if (wasMoved) {
      commitOrbDragPosition();
    } else {
      activateOrbTap(wasIdle);
    }
  });

  dom.orbEl.addEventListener('pointercancel', (e) => {
    if (!orbDrag) return;
    if (orbDrag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== orbDrag.pointerId) return;
    const wasMoved = Boolean(orbDrag.moved);
    orbDrag = null;
    dom.orbEl.classList.remove('is-dragging');
    if (wasMoved) {
      lastOrbPointerHandledAt = Date.now();
      commitOrbDragPosition();
    } else {
      scheduleIdleHide();
    }
  });

  dom.orbEl.addEventListener('click', () => {
    if (orbDrag || Date.now() - lastOrbPointerHandledAt <= 350) return;
    lastOrbPointerHandledAt = Date.now();
    activateOrbTap(dom.orbEl.classList.contains('is-idle'));
  });

  if (dom.verPillBtn) {
    dom.verPillBtn.addEventListener('click', () => {
      switchSubView(runtime.isUpdatesOpen ? null : 'updates');
    });
  }

  dom.panelEl.querySelector('.st-dock-actions').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'hub') {
      setPanelOpen(false);
      invokeAction('ui:openManagementCenter', 'overview');
    } else if (action === 'scan') {
      restoreRememberedBalls({ force: true });
      scanFloatingElements();
      state.hasCompletedFirstScan = true;
      saveState();
      refreshAllIcons();
    } else if (action === 'pick') {
      setPickMode(true);
    } else if (action === 'sort') {
      setSortMode(!runtime.isSortMode);
    } else if (action === 'diagnostics') {
      switchSubView(runtime.isDiagOpen ? null : 'diagnostics');
    } else if (action === 'appearance') {
      switchSubView(runtime.isSettingsOpen ? null : 'appearance');
    } else if (action === 'close') {
      setPanelOpen(false);
    }
  });

  dom.panelEl.querySelector('.st-dock-reclaim-btn')?.addEventListener('click', () => {
    reclaimAllReleased();
  });

  dom.panelEl.querySelector('.st-dock-footer').addEventListener('change', (e) => {
    const input = e.target;
    const key = input.dataset?.setting;
    if (!key) return;
    state[key] = Boolean(input.checked);
    saveState();
    if (key === 'autoHide') {
      if (state.autoHide) scheduleIdleHide();
      else clearIdleHide();
    }
  });

  dom.gridEl.addEventListener('pointerdown', onGridPointerDown);
  dom.pickBannerEl.querySelector('.st-dock-pick-cancel').addEventListener('click', () => setPickMode(false));

  // PC 鼠标滚轮横向滚动分类栏
  dom.folderBarEl.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      dom.folderBarEl.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });

  // 不传入 { signal } 选项对象，兼容旧版 iOS Safari / Android WebView（cleanup() 中已显式 removeEventListener）
  const onNativeDrawerOrModalSync = (ev) => {
    if (runtime.isCleanedUp) return;
    const t = ev?.target;
    if (t && t.closest && t.closest(`#${ROOT_ID}`)) return;
    schedulePositionOrb();
    setManagedTimeout(() => {
      if (!runtime.isCleanedUp) schedulePositionOrb();
    }, 200);
  };
  doc.addEventListener('click', onNativeDrawerOrModalSync, { capture: true, passive: true });
  doc.addEventListener('pointerup', onNativeDrawerOrModalSync, { capture: true, passive: true });
  externalEventCleanups.push(() => {
    try { doc.removeEventListener('click', onNativeDrawerOrModalSync, true); } catch (_) {}
    try { doc.removeEventListener('pointerup', onNativeDrawerOrModalSync, true); } catch (_) {}
  });
  doc.addEventListener('pointerdown', onTrackPointerType, { capture: true, passive: true });
  // 捕获阶段检测面板外部点击：点伴侣收纳球或任何阻止冒泡的外部挂件时自动收起本面板，避免双弹窗叠压
  doc.addEventListener('pointerdown', onOutsidePointerDown, { capture: true, passive: true });
  doc.addEventListener('keydown', onKeyDown, false);
  hostWin.addEventListener('error', onDiagWinError, false);
  hostWin.addEventListener('unhandledrejection', onDiagRejection, false);
  hostWin.addEventListener('resize', schedulePositionOrb, false);
  hostWin.addEventListener('orientationchange', schedulePositionOrb, false);
  hostWin.visualViewport?.addEventListener('resize', schedulePositionOrb, false);
  hostWin.visualViewport?.addEventListener('scroll', schedulePositionOrb, false);
}

export function onKeyDown(e) {
  if (e.key !== 'Escape') return;
  if (runtime.isPickMode) {
    setPickMode(false);
  } else if (runtime.isSettingsOpen || runtime.isUpdatesOpen || runtime.isDiagOpen || runtime.editingSig) {
    switchSubView(null);
  } else if (runtime.isSortMode) {
    setSortMode(false);
  } else if (runtime.isOpen) {
    setPanelOpen(false);
  }
}

let pendingDismissClickCleanup = null;

function clearPendingDismissClickSuppressor() {
  if (pendingDismissClickCleanup) {
    const fn = pendingDismissClickCleanup;
    pendingDismissClickCleanup = null;
    fn();
  }
}

export function onOutsidePointerDown(e) {
  if (!runtime.isOpen || runtime.isPickMode) return;
  const el = e?.target?.nodeType === 1 ? e.target : e?.target?.parentElement;
  if (el && el.closest && (el.closest(`#${ROOT_ID}`) || el.closest('#st-glass-dock-hub-overlay'))) return;

  // 若用户在 #chat 正文空白/文字处轻触以关闭收纳盒面板，拦截本次配套 click 冒泡，防止误触发伴侣 (st-mate) 的「轻触正文进入全屏纯享阅读」导致顶底栏与悬浮球突然隐身
  const inChat = Boolean(el?.closest?.('#chat'));
  const hitInteractive = Boolean(
    el?.closest?.(
      'a[href], button, input, textarea, select, label, summary, iframe, video, audio, canvas, [contenteditable="true"], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], .mes_buttons, .mes_edit_buttons, .swipe_left, .swipe_right, [data-rm-tool-menu], .stm-float-capsule, .stm-float-popover'
    )
  );
  if (inChat && !hitInteractive && (doc.body?.classList?.contains?.('stm-tap-pure-enabled') || doc.getElementById?.('stm-float-capsule'))) {
    clearPendingDismissClickSuppressor();
    const swallowOnce = (ev) => {
      clearPendingDismissClickSuppressor();
      try { ev.stopPropagation?.(); } catch (_) {}
      try { ev.stopImmediatePropagation?.(); } catch (_) {}
    };
    doc.addEventListener('click', swallowOnce, true);
    const timer = setManagedTimeout(() => {
      clearPendingDismissClickSuppressor();
    }, 420);
    pendingDismissClickCleanup = () => {
      try { doc.removeEventListener('click', swallowOnce, true); } catch (_) {}
      try { hostWin.clearTimeout(timer); } catch (_) {}
    };
  }

  setPanelOpen(false);
}



export function cancelSortDrag() {
  hostWin.removeEventListener('pointermove', onSortPointerMove);
  hostWin.removeEventListener('pointerup', onSortPointerUp);
  hostWin.removeEventListener('pointercancel', onSortPointerUp);
  if (sortDrag) {
    try { sortDrag.slot?.classList?.remove('is-drag-source'); } catch (_) {}
    try { sortDrag.ghost?.remove(); } catch (_) {}
    sortDrag = null;
  }
}

