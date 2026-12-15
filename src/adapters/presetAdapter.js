/**
 * src/adapters/presetAdapter.js — SillyTavern 预设只读索引与官方安全切换适配器
 */
import { BaseAdapter, normalizeAdapterContext } from './baseAdapter.js';
import { createResourceObject, RESOURCE_SUBTYPES } from '../core/models.js';

export class PresetAdapter extends BaseAdapter {
  constructor() {
    super({
      id: 'preset-adapter',
      name: '预设适配器',
      resourceSubtype: RESOURCE_SUBTYPES.PRESET,
    });
  }

  _getPresetManager(ctx) {
    try {
      if (typeof ctx.stContext?.getPresetManager === 'function') {
        return ctx.stContext.getPresetManager() || null;
      }
    } catch (_) {}
    return null;
  }

  detect(context) {
    const ctx = normalizeAdapterContext(context);
    if (this._getPresetManager(ctx)) return true;
    if (ctx.doc?.getElementById?.('settings_preset_openai')) return true;
    return false;
  }

  async discover(context) {
    if (this.isDisposed) return [];
    const ctx = normalizeAdapterContext(context);
    const items = [];
    const seen = new Set();

    const pm = this._getPresetManager(ctx);
    if (pm && typeof pm.getAllPresets === 'function') {
      const activeName = typeof pm.getSelectedPresetName === 'function'
        ? String(pm.getSelectedPresetName() || '').trim()
        : '';
      const rawPresets = pm.getAllPresets() || [];
      const canSwitch = typeof pm.selectPreset === 'function';

      for (const entry of rawPresets) {
        const isObj = entry && typeof entry === 'object';
        const name = String(isObj ? (entry.name || entry.title || '') : (entry || '')).trim();
        const key = String(isObj ? (entry.id || name) : name).trim();
        if (!name || !key || seen.has(key)) continue;
        seen.add(key);
        const isActive = Boolean(activeName && (name === activeName || key === activeName));
        items.push(createResourceObject({
          subtype: RESOURCE_SUBTYPES.PRESET,
          sourceKey: key,
          provider: 'sillytavern',
          name,
          title: name,
          available: true,
          enabled: isActive,
          capabilities: canSwitch ? ['open', 'switch', 'favorite'] : ['open', 'favorite'],
          adapter: this.id,
          extra: {
            presetKey: key,
            isActive,
            apiId: pm.apiId || 'default',
            sourceType: 'preset-manager',
          },
        }));
      }
      return items;
    }

    // 降级：只读读取原生预设下拉列表（不直接篡改内部对象）
    const sel = ctx.doc?.getElementById?.('settings_preset_openai');
    if (sel && sel.options) {
      const selectedVal = String(sel.value ?? '');
      for (const opt of Array.from(sel.options)) {
        const val = String(opt.value ?? '').trim();
        const label = String(opt.textContent || '').trim();
        if (!label) continue;
        const key = val || label;
        if (seen.has(key)) continue;
        seen.add(key);
        const isActive = Boolean(val && val === selectedVal);
        items.push(createResourceObject({
          subtype: RESOURCE_SUBTYPES.PRESET,
          sourceKey: key,
          provider: 'sillytavern',
          name: label,
          title: label,
          available: true,
          enabled: isActive,
          capabilities: ['open', 'favorite'],
          adapter: this.id,
          extra: {
            presetKey: key,
            isActive,
            sourceType: 'dom-select',
          },
        }));
      }
    }

    return items;
  }

  async open(_target, context) {
    const ctx = normalizeAdapterContext(context);
    const btn = ctx.doc?.getElementById?.('ai-config-button') || ctx.doc?.getElementById?.('leftNavDrawerIcon');
    if (btn && typeof btn.click === 'function') {
      btn.click();
      return { ok: true, method: 'native-drawer' };
    }
    return { ok: false, reason: 'preset-ui-not-found' };
  }

  async execute(action, target, payload = {}, context = {}) {
    if (action === 'switch') {
      const ctx = normalizeAdapterContext(context);
      const pm = this._getPresetManager(ctx);
      if (!pm || typeof pm.selectPreset !== 'function') {
        return { ok: false, reason: 'official-switch-api-unavailable' };
      }
      const presetKey = target?.metadata?.extra?.presetKey || target?.source?.sourceKey || target?.source?.name;
      if (!presetKey) return { ok: false, reason: 'missing-preset-key' };
      await pm.selectPreset(presetKey);
      return { ok: true, action: 'switch', preset: presetKey };
    }
    return super.execute(action, target, payload, context);
  }
}
