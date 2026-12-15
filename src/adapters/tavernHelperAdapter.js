/**
 * src/adapters/tavernHelperAdapter.js — TavernHelper（酒馆助手）脚本适配器
 *
 * 安全原则：
 *  - 仅从明确结构化接口读取脚本列表，绝不通过模糊字符串匹配推断脚本归属。
 *  - 仅在官方/酒馆助手接口明确支持时允许执行或切换脚本。
 */
import { BaseAdapter, normalizeAdapterContext } from './baseAdapter.js';
import { createResourceObject, RESOURCE_SUBTYPES } from '../core/models.js';

export class TavernHelperAdapter extends BaseAdapter {
  constructor() {
    super({
      id: 'tavern-helper-adapter',
      name: '酒馆助手脚本适配器',
      resourceSubtype: RESOURCE_SUBTYPES.TAVERN_HELPER_SCRIPT,
    });
  }

  _readStructuredScripts(ctx) {
    const th = ctx.tavernHelper;
    if (typeof th?.getScripts === 'function') {
      try {
        const res = th.getScripts();
        if (Array.isArray(res)) return { scripts: res, api: th };
      } catch (_) {}
    }
    if (typeof ctx.hostWin?.getScripts === 'function') {
      try {
        const res = ctx.hostWin.getScripts();
        if (Array.isArray(res)) return { scripts: res, api: ctx.hostWin };
      } catch (_) {}
    }
    const settingsScripts = ctx.stContext?.extensionSettings?.tavern_helper?.scripts;
    if (Array.isArray(settingsScripts)) {
      return { scripts: settingsScripts, api: th || null };
    }
    return { scripts: [], api: th || null };
  }

  detect(context) {
    const ctx = normalizeAdapterContext(context);
    if (typeof ctx.tavernHelper?.getScripts === 'function') return true;
    if (typeof ctx.hostWin?.getScripts === 'function') return true;
    if (Array.isArray(ctx.stContext?.extensionSettings?.tavern_helper?.scripts)) return true;
    return false;
  }

  async discover(context) {
    if (this.isDisposed) return [];
    const ctx = normalizeAdapterContext(context);
    const { scripts, api } = this._readStructuredScripts(ctx);
    const items = [];
    const seen = new Set();

    const canToggle = Boolean(api && typeof api.setScriptEnabled === 'function');
    const canRun = Boolean(api && typeof api.runScript === 'function');

    for (const sc of scripts) {
      // 仅接受带明确结构化 id 字段的脚本对象，拒绝模糊字符串推断
      if (!sc || typeof sc !== 'object' || typeof sc.id !== 'string' || !sc.id.trim()) continue;
      const key = sc.id.trim();
      if (seen.has(key)) continue;
      seen.add(key);

      const name = String(sc.name || sc.title || key).trim();
      const explicitScope = typeof sc.scope === 'string' && sc.scope.trim() ? sc.scope.trim() : 'unknown';
      const enabled = typeof sc.enabled === 'boolean' ? sc.enabled : null;
      const caps = ['open', 'favorite'];
      if (canToggle) caps.push('toggle');
      if (canRun) caps.push('run');

      items.push(createResourceObject({
        subtype: RESOURCE_SUBTYPES.TAVERN_HELPER_SCRIPT,
        sourceKey: key,
        provider: 'tavern-helper',
        pluginId: typeof sc.pluginId === 'string' ? sc.pluginId : null,
        name,
        title: name,
        description: String(sc.description || sc.info || '').slice(0, 160),
        available: true,
        enabled,
        capabilities: caps,
        adapter: this.id,
        extra: {
          scriptId: key,
          scope: explicitScope,
        },
      }));
    }

    return items;
  }

  async open(target, context) {
    const ctx = normalizeAdapterContext(context);
    const scriptId = target?.metadata?.extra?.scriptId || target?.source?.sourceKey;
    if (typeof ctx.tavernHelper?.openScript === 'function' && scriptId) {
      await ctx.tavernHelper.openScript(scriptId);
      return { ok: true, method: 'api', scriptId };
    }
    return { ok: false, reason: 'tavern-helper-open-api-unavailable' };
  }

  async execute(action, target, payload = {}, context = {}) {
    const ctx = normalizeAdapterContext(context);
    const scriptId = target?.metadata?.extra?.scriptId || target?.source?.sourceKey;
    if (action === 'toggle') {
      const api = ctx.tavernHelper || ctx.hostWin;
      if (!api || typeof api.setScriptEnabled !== 'function') {
        return { ok: false, reason: 'official-toggle-api-unavailable' };
      }
      if (!scriptId) return { ok: false, reason: 'missing-script-id' };
      const nextEnabled = typeof payload?.enabled === 'boolean'
        ? payload.enabled
        : !(target?.state?.enabled === true);
      await api.setScriptEnabled(scriptId, nextEnabled);
      return { ok: true, action: 'toggle', scriptId, enabled: nextEnabled };
    }
    if (action === 'run') {
      const api = ctx.tavernHelper || ctx.hostWin;
      if (!api || typeof api.runScript !== 'function') {
        return { ok: false, reason: 'official-run-api-unavailable' };
      }
      if (!scriptId) return { ok: false, reason: 'missing-script-id' };
      await api.runScript(scriptId, payload?.args);
      return { ok: true, action: 'run', scriptId };
    }
    return super.execute(action, target, payload, context);
  }
}
