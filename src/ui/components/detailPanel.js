/**
 * src/ui/components/detailPanel.js — 对象详情面板纯渲染组件
 * 展示来源、状态、能力、分类、标签与可用操作，绝不直接修改底层存储。
 */

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderDetailPanelHtml(item, { categories = [] } = {}) {
  if (!item) {
    return `<div class="st-hub-detail-empty" data-detail-empty="1">选择任意对象查看来源、状态、能力与可用操作。</div>`;
  }

  const statusText = item.state?.available ? '可用' : `不可用（${item.state?.missingReason || '离线'}）`;
  const enabledText = item.state?.enabled === null || item.state?.enabled === undefined
    ? '未知'
    : (item.state.enabled ? '已启用' : '已停用');
  const compatText = item.metadata?.extra?.compatibility || (item.state?.dockMode ? `模式: ${item.state.dockMode}` : '标准');
  const caps = Array.isArray(item.capabilities) ? item.capabilities : [];
  const tags = Array.isArray(item.metadata?.tags) ? item.metadata.tags : [];
  const itemCats = Array.isArray(item.state?.categoryIds) ? item.state.categoryIds : [];

  const capHtml = caps.map((c) => `<span class="st-hub-badge" data-cap="${esc(c)}">${esc(c)}</span>`).join(' ');
  const tagHtml = tags.length
    ? tags.map((t) => `<span class="st-hub-badge" data-tag-chip="${esc(t)}">#${esc(t)} <button type="button" data-action="remove-tag" data-tag="${esc(t)}" style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;">×</button></span>`).join(' ')
    : `<span style="color:var(--hub-muted);font-size:12px;">暂无标签</span>`;

  const catOptions = categories.map((cat) => {
    const checked = itemCats.includes(cat.id) ? 'checked' : '';
    return `<label class="st-hub-cat-item"><input type="checkbox" data-action="toggle-category" data-category-id="${esc(cat.id)}" ${checked} /> <span>${esc(cat.name)}</span></label>`;
  }).join('');

  const actionButtons = [
    caps.includes('open') ? `<button type="button" class="st-hub-btn st-hub-btn-primary" data-action="open">快捷打开</button>` : '',
    caps.includes('switch') ? `<button type="button" class="st-hub-btn" data-action="switch">安全切换</button>` : '',
    caps.includes('toggle') ? `<button type="button" class="st-hub-btn" data-action="toggle">切换启用</button>` : '',
    caps.includes('run') ? `<button type="button" class="st-hub-btn" data-action="run">运行脚本</button>` : '',
    item.type === 'floating-ui' && item.state?.available && (item.metadata?.legacySig || item.metadata?.extra?.legacySig)
      ? `<button type="button" class="st-hub-btn" data-action="release-floating">移出并不再自动收纳</button>`
      : '',
    `<button type="button" class="st-hub-btn" data-action="toggle-favorite">${item.state?.favorite ? '取消收藏' : '加入收藏'}</button>`,
    `<button type="button" class="st-hub-btn" data-action="remove-index">仅移除收纳索引</button>`,
  ].filter(Boolean).join('');

  return `
    <div class="st-hub-detail-card" data-detail-id="${esc(item.id)}">
      <div class="st-hub-detail-head">
        <div>
          <div style="font-weight:700;font-size:14.5px;">${esc(item.metadata?.title || item.id)}</div>
          <div style="font-size:11.5px;color:var(--hub-muted);margin-top:2px;">${esc(item.type)} / ${esc(item.subtype || '-')}</div>
        </div>
        <button type="button" class="st-hub-btn st-hub-detail-close" data-hub-clear-select="1">收起</button>
      </div>
      <div><strong>来源：</strong>${esc(item.source?.provider || 'unknown')}${item.source?.pluginId ? ` (${esc(item.source.pluginId)})` : ''}</div>
      <div><strong>状态：</strong>${esc(statusText)} · 启用：${esc(enabledText)} · ${esc(compatText)}</div>
      <div><strong>适配器：</strong>${esc(item.adapter || '-')}</div>
      <div><strong>能力：</strong>${capHtml || '只读'}</div>
      <div><strong>标签：</strong><div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:6px;">${tagHtml}</div></div>
      ${categories.length ? `<div><strong>所属分类（支持多选）：</strong><div class="st-hub-cat-list">${catOptions}</div></div>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">${actionButtons}</div>
    </div>
  `;
}
