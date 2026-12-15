/**
 * src/adapters/worldbookAdapter.js — SillyTavern 世界书只读索引与快捷打开适配器
 */
import { BaseAdapter, normalizeAdapterContext } from './baseAdapter.js';
import { createResourceObject, RESOURCE_SUBTYPES } from '../core/models.js';

export class WorldbookAdapter extends BaseAdapter {
  constructor() {
    super({
      id: 'worldbook-adapter',
      name: '世界书适配器',
      resourceSubtype: RESOURCE_SUBTYPES.WORLDBOOK,
    });
  }

  detect(context) {
    const ctx = normalizeAdapterContext(context);
    if (Array.isArray(ctx.stContext?.worldNames) || Array.isArray(ctx.stContext?.world_names)) return true;
    if (Array.isArray(ctx.hostWin?.world_names)) return true;
    if (ctx.doc?.getElementById?.('world_editor_select')) return true;
    return false;
  }

  async discover(context) {
    if (this.isDisposed) return [];
    const ctx = normalizeAdapterContext(context);
    const items = [];
    const seen = new Set();

    // 优先使用 SillyTavern 官方 context 暴露的世界书列表（只读）
    const rawNames =
      (Array.isArray(ctx.stContext?.worldNames) && ctx.stContext.worldNames) ||
      (Array.isArray(ctx.stContext?.world_names) && ctx.stContext.world_names) ||
      (Array.isArray(ctx.hostWin?.world_names) && ctx.hostWin.world_names) ||
      null;

    if (rawNames) {
      for (const entry of rawNames) {
        const isObj = entry && typeof entry === 'object';
        const name = String(isObj ? (entry.name || entry.title || '') : (entry || '')).trim();
        const key = String(isObj ? (entry.id || entry.file || name) : name).trim();
        if (!name || !key || seen.has(key)) continue;
        seen.add(key);
        items.push(createResourceObject({
          subtype: RESOURCE_SUBTYPES.WORLDBOOK,
          sourceKey: key,
          provider: 'sillytavern',
          name,
          title: name,
          available: true,
          capabilities: ['open', 'favorite'],
          adapter: this.id,
          extra: {
            worldKey: key,
            sourceType: 'api',
            selected: Boolean(isObj && entry.selected),
          },
        }));
      }
      return items;
    }

    // 降级：只读读取原生世界书下拉选择器 <option>
    const sel = ctx.doc?.getElementById?.('world_editor_select');
    if (sel && sel.options) {
      for (const opt of Array.from(sel.options)) {
        const val = String(opt.value ?? '').trim();
        const label = String(opt.textContent || '').trim();
        if (!label || val === '' || val === '-1') continue;
        const key = val || label;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(createResourceObject({
          subtype: RESOURCE_SUBTYPES.WORLDBOOK,
          sourceKey: key,
          provider: 'sillytavern',
          name: label,
          title: label,
          available: true,
          capabilities: ['open', 'favorite'],
          adapter: this.id,
          extra: {
            worldKey: key,
            sourceType: 'dom-select',
          },
        }));
      }
    }

    return items;
  }

  async open(target, context) {
    const ctx = normalizeAdapterContext(context);
    const worldName = target?.source?.name || target?.metadata?.title || '';

    // 优先使用官方打开接口（若存在）
    if (typeof ctx.stContext?.openWorldInfoEditor === 'function') {
      await ctx.stContext.openWorldInfoEditor(worldName);
      return { ok: true, method: 'api', target: worldName };
    }

    // 降级：点击原生世界书抽屉按钮，不篡改内部数据
    const drawerBtn = ctx.doc?.getElementById?.('WIDrawerIcon') || ctx.doc?.getElementById?.('world_button');
    if (drawerBtn && typeof drawerBtn.click === 'function') {
      drawerBtn.click();
      return { ok: true, method: 'native-drawer', target: worldName };
    }

    return { ok: false, reason: 'worldbook-ui-not-found' };
  }
}
