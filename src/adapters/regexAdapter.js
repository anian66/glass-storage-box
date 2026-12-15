/**
 * src/adapters/regexAdapter.js — SillyTavern 正则规则只读索引与受控跳转适配器
 */
import { BaseAdapter, normalizeAdapterContext } from './baseAdapter.js';
import { createResourceObject, RESOURCE_SUBTYPES } from '../core/models.js';

export class RegexAdapter extends BaseAdapter {
  constructor() {
    super({
      id: 'regex-adapter',
      name: '正则规则适配器',
      resourceSubtype: RESOURCE_SUBTYPES.REGEX,
    });
  }

  _readRegexList(ctx) {
    const stRegex = ctx.stContext?.extensionSettings?.regex;
    if (Array.isArray(stRegex)) return { list: stRegex, provider: 'sillytavern' };
    if (typeof ctx.tavernHelper?.getRegexes === 'function') {
      try {
        const thList = ctx.tavernHelper.getRegexes();
        if (Array.isArray(thList)) return { list: thList, provider: 'tavern-helper' };
      } catch (_) {}
    }
    return { list: [], provider: 'sillytavern' };
  }

  detect(context) {
    const ctx = normalizeAdapterContext(context);
    if (Array.isArray(ctx.stContext?.extensionSettings?.regex)) return true;
    if (typeof ctx.tavernHelper?.getRegexes === 'function') return true;
    return false;
  }

  async discover(context) {
    if (this.isDisposed) return [];
    const ctx = normalizeAdapterContext(context);
    const { list, provider } = this._readRegexList(ctx);
    const items = [];
    const seen = new Set();

    for (let i = 0; i < list.length; i++) {
      const rule = list[i];
      if (!rule || typeof rule !== 'object') continue;
      const key = String(rule.id || rule.uid || `regex_idx_${i}`).trim();
      const name = String(rule.scriptName || rule.name || key).trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);

      const enabled = typeof rule.disabled === 'boolean'
        ? !rule.disabled
        : (typeof rule.enabled === 'boolean' ? rule.enabled : true);

      items.push(createResourceObject({
        subtype: RESOURCE_SUBTYPES.REGEX,
        sourceKey: key,
        provider,
        name,
        title: name,
        description: String(rule.findRegex || '').slice(0, 120),
        available: true,
        enabled,
        capabilities: ['open', 'favorite'],
        adapter: this.id,
        extra: {
          regexId: key,
          placement: Array.isArray(rule.placement) ? [...rule.placement] : [],
          scope: rule.scope || 'global',
        },
      }));
    }

    return items;
  }

  async open(_target, context) {
    const ctx = normalizeAdapterContext(context);
    const regexContainer = ctx.doc?.getElementById?.('regex_container');
    if (regexContainer && typeof regexContainer.scrollIntoView === 'function') {
      const extBtn = ctx.doc?.getElementById?.('extensions-settings-button');
      if (extBtn && typeof extBtn.click === 'function') extBtn.click();
      regexContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { ok: true, method: 'native-regex-panel' };
    }
    return { ok: false, reason: 'regex-ui-not-found' };
  }

  async execute(action, target, payload = {}, context = {}) {
    // 严格遵守安全要求：修改和删除必须显式授权且由明确授权接口执行
    if (action === 'modify' || action === 'delete') {
      if (payload?.authorized !== true) {
        return { ok: false, reason: 'requires-explicit-authorization', action };
      }
      if (typeof payload?.authorizedExecutor !== 'function') {
        return { ok: false, reason: 'missing-official-authorized-api', action };
      }
      await payload.authorizedExecutor(target, payload);
      return { ok: true, action };
    }
    return super.execute(action, target, payload, context);
  }
}
