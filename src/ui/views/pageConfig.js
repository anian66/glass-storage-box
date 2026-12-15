/**
 * src/ui/views/pageConfig.js — P5 统一管理 UI 12 个标准页面定义
 */

export const HUB_PAGES = Object.freeze([
  { id: 'overview', label: '总览', icon: '⊞' },
  { id: 'extensions', label: '第三方扩展', icon: '🧩' },
  { id: 'floating-ui', label: '悬浮 UI 收纳', icon: '🫧' },
  { id: 'worldbooks', label: '世界书', icon: '📖' },
  { id: 'presets', label: '预设', icon: '🎛️' },
  { id: 'regex', label: '正则规则', icon: '✨' },
  { id: 'scripts', label: 'TavernHelper 脚本', icon: '📜' },
  { id: 'custom-entries', label: '自定义入口', icon: '📌' },
  { id: 'categories', label: '文件夹与分类', icon: '🗂️' },
  { id: 'search', label: '全局搜索', icon: '🔍' },
  { id: 'diagnostics', label: '诊断中心', icon: '🩺' },
  { id: 'settings', label: '设置', icon: '⚙️' },
]);

export const HUB_PAGE_IDS = Object.freeze(HUB_PAGES.map((p) => p.id));

export const SORT_MODES = Object.freeze([
  { id: 'favorite-first', label: '收藏优先' },
  { id: 'recent', label: '最近使用' },
  { id: 'title-asc', label: '名称 A-Z' },
  { id: 'title-desc', label: '名称 Z-A' },
]);
