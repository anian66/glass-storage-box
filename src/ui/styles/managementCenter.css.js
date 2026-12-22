/**
 * src/ui/styles/managementCenter.css.js — 统一管理中心毛玻璃响应式样式
 * 继承 Glass Storage Box 原有毛玻璃视觉风格，支持浅色 / 深色主题、移动端全屏防裁切与宿主样式隔离。
 */

export const MANAGEMENT_CENTER_STYLE_ID = 'st-glass-dock-hub-style';

export const MANAGEMENT_CENTER_CSS = `
.st-hub-overlay {
  position: fixed !important;
  top: var(--hub-vv-top, 0px) !important;
  left: var(--hub-vv-left, 0px) !important;
  right: auto !important;
  bottom: auto !important;
  width: var(--hub-vv-width, 100vw) !important;
  height: var(--hub-vv-height, 100vh) !important;
  height: var(--hub-vv-height, 100dvh) !important;
  margin: 0 !important;
  z-index: 2147483000 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px));
  background: rgba(10, 12, 18, 0.58);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: auto !important;
  -webkit-tap-highlight-color: transparent;
}
.st-hub-overlay[hidden] {
  display: none !important;
}
.st-hub-shell,
.st-hub-shell * {
  box-sizing: border-box;
}
.st-hub-shell {
  --hub-bg: rgba(246, 248, 252, 0.96);
  --hub-panel: rgba(255, 255, 255, 0.92);
  --hub-card-bg: rgba(255, 255, 255, 0.98);
  --hub-border: rgba(30, 34, 44, 0.14);
  --hub-text: #1f2329;
  --hub-muted: #5c6370;
  --hub-accent: #8b5e3c;
  --hub-radius: 20px;
  --dock-ink-rgb: 31, 35, 41;
  --dock-text: var(--hub-text);
  --dock-text-muted: var(--hub-muted);
  --dock-border: var(--hub-border);
  --dock-border-soft: var(--hub-border);
  --dock-tile-bg: var(--hub-card-bg);
  --dock-tile-hover: var(--hub-panel);
  --dock-accent: var(--hub-accent);
  --dock-accent-soft: color-mix(in srgb, var(--hub-accent) 14%, transparent);
  width: min(1080px, 100%);
  height: min(760px, 100%);
  max-width: 100%;
  max-height: 100%;
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr) 290px;
  grid-template-rows: minmax(0, 1fr);
  border-radius: var(--hub-radius);
  background: var(--hub-bg);
  color: var(--hub-text);
  border: 1px solid var(--hub-border);
  backdrop-filter: blur(22px) saturate(1.25);
  -webkit-backdrop-filter: blur(22px) saturate(1.25);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
  overflow: hidden;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.45;
  text-align: left;
}
.st-hub-shell[data-theme="dark"] {
  --hub-bg: rgba(20, 23, 32, 0.96);
  --hub-panel: rgba(30, 34, 46, 0.92);
  --hub-card-bg: rgba(36, 41, 56, 0.96);
  --hub-border: rgba(255, 255, 255, 0.15);
  --hub-text: #eef1f6;
  --hub-muted: #a6b0c3;
  --hub-accent: #9db4ff;
  --dock-ink-rgb: 238, 241, 246;
}
.st-hub-shell[data-theme="dark"] .st-diag-pill.is-error { color: #fca5a5; }
.st-hub-shell[data-theme="dark"] .st-diag-pill.is-warn { color: #fcd34d; }
.st-hub-shell[data-theme="dark"] .st-diag-pill.is-ok { color: #6ee7b7; }
.st-hub-shell button {
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  line-height: 1.3;
  margin: 0;
}
.st-hub-shell input[type="search"] {
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  margin: 0;
  min-height: 36px;
  line-height: 1.35;
}
.st-hub-shell input[type="checkbox"] {
  appearance: auto !important;
  -webkit-appearance: checkbox !important;
  width: 15px !important;
  height: 15px !important;
  min-width: 15px !important;
  min-height: 15px !important;
  margin: 0 !important;
  padding: 0 !important;
  accent-color: var(--hub-accent);
  cursor: pointer;
  flex-shrink: 0;
}
.st-hub-sidebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 10px;
  border-right: 1px solid var(--hub-border);
  background: var(--hub-panel);
  min-height: 0;
  overflow: hidden;
}
.st-hub-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 6px 8px;
  font-weight: 700;
  font-size: 14px;
  flex-shrink: 0;
}
.st-hub-nav-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none; -ms-overflow-style: none;
}
.st-hub-nav-list::-webkit-scrollbar {
  display: none;
}
.st-hub-nav-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  flex-shrink: 0;
}
.st-hub-nav-btn.is-active {
  background: color-mix(in srgb, var(--hub-accent) 18%, transparent);
  color: var(--hub-accent);
  font-weight: 600;
}
.st-hub-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.st-hub-topbar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--hub-border);
  flex-shrink: 0;
}
.st-hub-search {
  flex: 1 1 auto;
  min-width: 0;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
  color: inherit;
  font-size: 13px;
}
.st-hub-content {
  flex: 1 1 0%;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 12px 14px;
}
.st-hub-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.st-hub-stat-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
}
.st-hub-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
}
.st-hub-card {
  padding: 11px 12px;
  border-radius: 13px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.st-hub-card.is-selected {
  outline: 2px solid var(--hub-accent);
}
.st-hub-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: color-mix(in srgb, var(--hub-accent) 16%, transparent);
  color: var(--hub-accent);
}
.st-hub-detail {
  border-left: 1px solid var(--hub-border);
  background: var(--hub-panel);
  padding: 14px;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.st-hub-detail-empty {
  color: var(--hub-muted);
  font-size: 12.5px;
  line-height: 1.5;
  padding: 8px 2px;
}
.st-hub-detail-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.st-hub-detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.st-hub-detail-close {
  display: none;
  flex-shrink: 0;
}
.st-hub-cat-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.st-hub-cat-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 8px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
  font-size: 12px;
  cursor: pointer;
}
.st-hub-btn {
  padding: 6px 11px;
  border-radius: 9px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
  color: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.st-hub-btn-primary {
  background: var(--hub-accent);
  color: #fff;
  border-color: transparent;
}
.st-hub-settings-wrap,
.st-hub-diagnostics-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 720px;
}
.st-hub-settings-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 13px;
  border: 1px solid var(--hub-border);
  background: var(--hub-card-bg);
}
.st-hub-appearance-host,
.st-hub-diagnostics-host {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--hub-border);
  background: var(--hub-panel);
}
.st-hub-shell input[type="range"].st-dock-range {
  width: 100% !important;
  margin: 2px 0 !important;
  accent-color: var(--hub-accent);
  cursor: pointer;
}
.st-hub-shell input[type="color"] {
  width: 30px !important;
  height: 24px !important;
  min-width: 30px !important;
  min-height: 24px !important;
  padding: 0 !important;
  border: 1px solid var(--hub-border) !important;
  border-radius: 6px !important;
  background: transparent !important;
  cursor: pointer;
}
@media (max-width: 900px) {
  .st-hub-overlay {
    padding: max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px));
  }
  .st-hub-shell {
    width: 100%;
    height: 100%;
    max-height: 100%;
    border-radius: 18px;
    display: flex;
    flex-direction: column;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
  .st-hub-sidebar {
    flex: 0 0 auto;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px 8px;
    border-right: 0;
    border-bottom: 1px solid var(--hub-border);
    overflow: visible;
  }
  .st-hub-brand {
    padding: 0 2px 2px;
  }
  .st-hub-nav-list {
    flex-direction: row;
    flex: 0 0 auto;
    overflow-x: auto;
    overflow-y: hidden;
    gap: 6px;
    padding-bottom: 2px;
  }
  .st-hub-nav-btn {
    width: auto;
    padding: 6px 11px;
    white-space: nowrap;
    border: 1px solid var(--hub-border);
    background: var(--hub-card-bg);
  }
  .st-hub-main {
    flex: 1 1 0%;
    min-height: 0;
  }
  .st-hub-card-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .st-hub-shell:not([data-has-selection="1"]) .st-hub-detail {
    display: none;
  }
  .st-hub-shell[data-has-selection="1"] .st-hub-detail {
    flex: 0 0 auto;
    max-height: 44%;
    border-left: 0;
    border-top: 1px solid var(--hub-border);
    background: var(--hub-bg);
    box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.14);
    padding: 12px 14px;
  }
  .st-hub-detail-close {
    display: inline-flex;
    align-items: center;
  }
}
`;
