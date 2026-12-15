/**
 * src/ui/styles/managementCenter.css.js — 统一管理中心毛玻璃响应式样式
 * 继承 Glass Storage Box 原有毛玻璃视觉风格，支持浅色 / 深色主题与响应式布局。
 */

export const MANAGEMENT_CENTER_STYLE_ID = 'st-glass-dock-hub-style';

export const MANAGEMENT_CENTER_CSS = `
.st-hub-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(12, 14, 20, 0.42);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-sizing: border-box;
}
.st-hub-overlay[hidden] {
  display: none !important;
}
.st-hub-shell {
  --hub-bg: rgba(255, 255, 255, 0.78);
  --hub-panel: rgba(255, 255, 255, 0.56);
  --hub-border: rgba(30, 32, 40, 0.12);
  --hub-text: #1f2329;
  --hub-muted: #5c6370;
  --hub-accent: #8b5e3c;
  --hub-radius: 20px;
  width: min(1080px, 96vw);
  height: min(760px, 90vh);
  display: grid;
  grid-template-columns: 210px 1fr 290px;
  border-radius: var(--hub-radius);
  background: var(--hub-bg);
  color: var(--hub-text);
  border: 1px solid var(--hub-border);
  backdrop-filter: blur(22px) saturate(1.25);
  -webkit-backdrop-filter: blur(22px) saturate(1.25);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.24);
  overflow: hidden;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.st-hub-shell[data-theme="dark"] {
  --hub-bg: rgba(24, 27, 36, 0.84);
  --hub-panel: rgba(34, 38, 50, 0.62);
  --hub-border: rgba(255, 255, 255, 0.14);
  --hub-text: #eef1f6;
  --hub-muted: #a6b0c3;
  --hub-accent: #9db4ff;
}
.st-hub-sidebar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 10px;
  border-right: 1px solid var(--hub-border);
  background: var(--hub-panel);
  overflow-y: auto;
}
.st-hub-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px 10px;
  font-weight: 700;
  font-size: 14px;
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
}
.st-hub-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--hub-border);
}
.st-hub-search {
  flex: 1 1 180px;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--hub-border);
  background: var(--hub-panel);
  color: inherit;
  font-size: 13px;
}
.st-hub-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px;
}
.st-hub-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}
.st-hub-stat-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--hub-border);
  background: var(--hub-panel);
}
.st-hub-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 10px;
}
.st-hub-card {
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--hub-border);
  background: var(--hub-panel);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.st-hub-card.is-selected {
  outline: 2px solid var(--hub-accent);
}
.st-hub-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  background: color-mix(in srgb, var(--hub-accent) 16%, transparent);
  color: var(--hub-accent);
}
.st-hub-detail {
  border-left: 1px solid var(--hub-border);
  background: var(--hub-panel);
  padding: 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.st-hub-btn {
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid var(--hub-border);
  background: var(--hub-panel);
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
.st-hub-btn-primary {
  background: var(--hub-accent);
  color: #fff;
  border-color: transparent;
}
@media (max-width: 900px) {
  .st-hub-shell {
    grid-template-columns: 1fr;
    grid-template-rows: auto 1fr auto;
    height: 94vh;
  }
  .st-hub-sidebar {
    flex-direction: row;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--hub-border);
  }
  .st-hub-nav-btn {
    width: auto;
    white-space: nowrap;
  }
  .st-hub-detail {
    border-left: 0;
    border-top: 1px solid var(--hub-border);
    max-height: 36vh;
  }
}
`;
