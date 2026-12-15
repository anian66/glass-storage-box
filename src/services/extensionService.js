/**
 * src/services/extensionService.js — P4 第三方扩展与自定义入口编排服务
 *
 * 职责：
 *  - 扫描已安装扩展及其元数据、同步至统一对象注册表。
 *  - 调度扩展专属 Adapter、执行 DOM 来源关联与安全评估、检测重复接管冲突。
 *  - 支持用户手动登记自定义入口（不强行接管 DOM）与兼容性报告输出。
 */
import { eventBus } from '../core/eventBus.js';
import { registry as defaultRegistry } from '../core/registry.js';
import {
  OBJECT_TYPES,
  CUSTOM_ENTRY_SUBTYPES,
  createFloatingUiObject,
  createCustomEntryObject,
} from '../core/models.js';
import { normalizeAdapterContext } from '../adapters/baseAdapter.js';
import {
  ExtensionAdapterManager,
  extensionAdapterManager as defaultAdapterManager,
  COMPAT_STATUS,
} from '../adapters/extensionAdapterManager.js';
import {
  scanInstalledExtensions,
  attributeDomToExtension,
  inferFloatingUiSubtype,
} from '../scanners/extensionScanner.js';

export class ExtensionService {
  constructor({
    registry = defaultRegistry,
    adapterManager = defaultAdapterManager,
    bus = eventBus,
  } = {}) {
    this._registry = registry;
    this._adapterManager = adapterManager || new ExtensionAdapterManager();
    this._bus = bus;
  }

  get adapterManager() {
    return this._adapterManager;
  }

  registerExtensionAdapter(adapter, opts) {
    return this._adapterManager.register(adapter, opts);
  }

  enableExtensionAdapter(adapterId) {
    return this._adapterManager.enable(adapterId);
  }

  disableExtensionAdapter(adapterId) {
    return this._adapterManager.disable(adapterId);
  }

  unregisterExtensionAdapter(adapterId) {
    return this._adapterManager.unregister(adapterId);
  }

  /**
   * 扫描已安装扩展并运行所有已启用的扩展专属适配器
   */
  async scanAndSync(context = null) {
    const ctx = normalizeAdapterContext(context);
    const installed = scanInstalledExtensions(ctx);

    const prevExtIds = new Set(
      this._registry.list({ type: OBJECT_TYPES.EXTENSION }).map((x) => x.id)
    );
    const seenExtIds = new Set();

    for (const ext of installed) {
      const saved = this._registry.upsert(ext);
      seenExtIds.add(saved.id);
    }

    for (const pid of prevExtIds) {
      if (!seenExtIds.has(pid)) {
        this._registry.markDisappeared(pid, 'extension-uninstalled-or-missing');
      }
    }

    // 执行已启用的扩展专属适配器
    const adapterHits = await this._adapterManager.runEnabledAdapters(ctx);
    let adapterItemsRegistered = 0;
    for (const { adapterId, item } of adapterHits) {
      if (!item || typeof item !== 'object') continue;
      const targetKey = item.source?.sourceKey || item.id || `${adapterId}:${item.metadata?.title || 'item'}`;
      const claim = this._adapterManager.claimTarget(adapterId, targetKey, item._domEl || null);
      if (!claim.ok) continue;
      const cleanItem = { ...item };
      delete cleanItem._domEl;
      this._registry.upsert(cleanItem);
      adapterItemsRegistered++;
    }

    const summary = {
      extensionsFound: installed.length,
      adapterItemsRegistered,
      conflicts: this._adapterManager.getConflicts(),
    };
    this._bus?.emit('extensions:synced', summary);
    return summary;
  }

  /**
   * 评估并登记一个第三方扩展创建的悬浮 UI 元素：
   *  - 若来源不明或受框架/Shadow DOM 保护，自动降级为「仅记录入口 / 快捷打开（entry-only）」
   */
  inspectAndRegisterFloatingDom(el, {
    installedExtensions = null,
    adapterId = 'floating-ui-default',
    manual = false,
    title = '',
  } = {}) {
    const exts = installedExtensions || this._registry.list({ type: OBJECT_TYPES.EXTENSION });
    const attribution = attributeDomToExtension(el, exts);
    const targetKey = el?.id ? `#${el.id}` : `dom:${attribution.pluginId || 'unknown'}:${title || 'widget'}`;
    const safety = this._adapterManager.evaluateDomTakeoverSafety(el, {
      adapterId,
      targetKey,
      sourceConfidence: attribution.confidence,
      manual,
    });

    const subtype = inferFloatingUiSubtype(el);
    const obj = createFloatingUiObject({
      legacySig: targetKey,
      subtype,
      provider: attribution.pluginId ? 'sillytavern-extension' : 'unknown',
      pluginId: attribution.pluginId,
      title: title || el?.getAttribute?.('title') || el?.id || '未命名悬浮组件',
      available: true,
      dockMode: safety.recommendedMode,
      capabilities: safety.recommendedMode === 'entry-only'
        ? ['open', 'favorite']
        : ['open', 'undock', 'favorite'],
      adapter: adapterId,
      extra: {
        sourceConfidence: attribution.confidence,
        attributionReason: attribution.reason,
        compatibility: safety.compatibility,
        safetyReasons: safety.reasons,
      },
    });

    const registered = this._registry.upsert(obj);
    return {
      registered,
      attribution,
      safety,
      fallbackApplied: safety.recommendedMode === 'entry-only',
    };
  }

  /**
   * 用户手动登记自定义入口（安全降级或自定义快捷方式，不强行接管 DOM）
   */
  registerManualEntry({
    title,
    target,
    subtype = CUSTOM_ENTRY_SUBTYPES.SHORTCUT,
    description = '',
    icon = '',
    tags = [],
    categoryId = null,
  } = {}) {
    if (!title || !target) {
      return { ok: false, reason: 'title-and-target-required' };
    }
    const entry = createCustomEntryObject({
      subtype,
      target,
      title,
      description,
      icon,
      tags,
      extra: { manual: true, compatibility: COMPAT_STATUS.ENTRY_ONLY },
    });
    const saved = this._registry.upsert(entry);
    if (categoryId) {
      this._registry.relations.addObjectToCategory(saved.id, categoryId);
    }
    this._bus?.emit('extensions:manualEntryAdded', saved);
    return { ok: true, entry: saved };
  }

  removeManualEntry(id) {
    return this._registry.removeFromIndex(id, { cleanRelations: true });
  }

  getCompatibilityReport() {
    return {
      adapters: this._adapterManager.listStatuses(),
      conflicts: this._adapterManager.getConflicts(),
      extensionsCount: this._registry.list({ type: OBJECT_TYPES.EXTENSION }).length,
      manualEntriesCount: this._registry.list({ type: OBJECT_TYPES.CUSTOM_ENTRY }).length,
    };
  }

  dispose() {
    this._adapterManager.dispose();
  }
}

export const extensionService = new ExtensionService();
