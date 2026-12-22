/**
 * src/services/dockService.js — P1/P2 业务编排服务层
 *
 * 职责：
 *  - 作为唯一允许同时连接 scanner / dockEngine / diagnostics / ui 的编排层，
 *    通过 serviceBridge 与 eventBus 绑定跨模块回调，彻底消除下层模块之间的循环依赖。
 *  - 将悬浮 UI 对象与用户自定义入口同步接入 P2 统一对象注册表（registry）与纯引用关系表（relations）。
 */
import { registerActions, clearActions } from '../core/serviceBridge.js';
import { eventBus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { relations } from '../core/relations.js';
import { createFloatingUiObject, createCustomEntryObject, FLOATING_SUBTYPES } from '../core/models.js';
import { normalizeAlias } from '../core/idGenerator.js';
import { setErrorSink } from '../core/logger.js';
import { resourceService } from './resourceService.js';
import { extensionService } from './extensionService.js';
import { ActionService } from './actionService.js';
import { backupService } from '../core/backupService.js';
import { lifecycle } from '../core/lifecycle.js';
import { DiagnosticsCenter } from '../diagnostics/diagnosticsCenter.js';
import { resolveHostContext } from '../adapters/baseAdapter.js';
import {
  hostWin,
  doc,
  state,
  runtime,
  dom,
  dockedItems,
  diagRuntimeErrors,
  diagExternalErrors,
  saveState,
  getEffectiveMode,
} from '../../modules/state.js';
import { ManagementCenterUI } from '../ui/managementCenter.js';
import {
  dockElement,
  undockElement,
  flushDirtyIcons,
  syncExpandedStates,
  reconcileReleasedElements,
  pruneDeadItems,
} from '../../modules/dockEngine.js';
import {
  insertSlotByOrder,
  updateCounts,
  updateReleasedBar,
  setPanelOpen,
  setPickMode,
  renderAppearancePanel,
  renderItemEditor,
  switchSubView,
  applyFolderFilter,
  positionOrb,
  schedulePositionOrb,
} from '../../modules/ui.js';
import {
  recordDiagError,
  renderDiagnosticsPanel,
  getEnvironmentAuditOptionsSnapshot,
} from '../../modules/diagnostics.js';

let wiredDisposer = null;
let managementCenter = null;
let actionServiceInstance = null;
let diagnosticsCenterInstance = null;

function hydrateRegistryAndRelationsFromState() {
  if (state.relations && typeof state.relations === 'object') {
    relations.fromJSON(state.relations);
  }
  if (Array.isArray(state.customEntries)) {
    for (const raw of state.customEntries) {
      if (!raw || typeof raw !== 'object') continue;
      registry.upsert(createCustomEntryObject(raw));
    }
  }
}

function persistRelationsToState() {
  state.relations = relations.toJSON();
  saveState(false);
}

export function wireDockServices() {
  if (wiredDisposer) wiredDisposer();

  hydrateRegistryAndRelationsFromState();
  const hostCtx = resolveHostContext(hostWin);
  resourceService.registerDefaultAdapters(hostCtx);
  resourceService.syncAll(hostCtx).catch(() => {});
  extensionService.scanAndSync(hostCtx).catch(() => {});
  actionServiceInstance = new ActionService({
    registry,
    resourceService,
    backupService,
    bus: eventBus,
    getStateSnapshot: () => state,
  });
  diagnosticsCenterInstance = new DiagnosticsCenter({
    lifecycle,
    registry,
    resourceService,
    extensionService,
    actionService: actionServiceInstance,
    backupService,
    getDockedItems: () => dockedItems,
    getRuntimeErrors: () => diagRuntimeErrors,
    getExternalErrors: () => diagExternalErrors,
    getEnvironmentAuditOptions: getEnvironmentAuditOptionsSnapshot,
  });
  managementCenter = new ManagementCenterUI({
    doc,
    registry,
    resourceService,
    extensionService,
    bus: eventBus,
    getTheme: getEffectiveMode,
    getAccentColor: () => state.appearance?.accentHex || '',
    mountAppearanceSettings: (hostEl, { refreshTheme } = {}) => {
      renderAppearancePanel(hostEl, { inHub: true, onAppearanceChanged: refreshTheme });
    },
    mountDiagnosticsPanel: (hostEl) => {
      renderDiagnosticsPanel(hostEl, { inHub: true });
    },
    onOpenLegacyDiagnostics: () => {
      setPanelOpen(true);
      switchSubView('diagnostics');
    },
    onOpenLegacySettings: () => {
      setPanelOpen(true);
      switchSubView('appearance');
    },
  });

  setErrorSink((scope, message, err, meta) => {
    recordDiagError('ERR_RUNTIME_EXCEPTION', scope, message, err, meta || {});
  });

  const unregisterActions = registerActions({
    // Scanner -> DockEngine
    'dock:dockElement': dockElement,
    'dock:undockElement': undockElement,
    'dock:flushDirtyIcons': flushDirtyIcons,
    'dock:syncExpandedStates': syncExpandedStates,
    'dock:reconcileReleasedElements': reconcileReleasedElements,
    'dock:pruneDeadItems': pruneDeadItems,

    // DockEngine / Scanner / Diagnostics -> UI
    'ui:insertSlotByOrder': insertSlotByOrder,
    'ui:updateCounts': updateCounts,
    'ui:updateReleasedBar': updateReleasedBar,
    'ui:setPanelOpen': setPanelOpen,
    'ui:cancelPickMode': () => setPickMode(false),
    'ui:renderItemEditor': renderItemEditor,
    'ui:switchSubView': switchSubView,
    'ui:applyFolderFilter': applyFolderFilter,
    'ui:positionOrb': positionOrb,
    'ui:schedulePositionOrb': schedulePositionOrb,

    // DockEngine -> Diagnostics
    'diag:recordError': recordDiagError,

    // P5 统一管理中心入口
    'ui:openManagementCenter': (pageId = 'overview') => managementCenter?.open(pageId),
    'ui:closeManagementCenter': () => managementCenter?.close(),

    // P6 统一动作与诊断恢复入口
    'action:execute': (req) => actionServiceInstance?.execute(req),
    'action:undo': () => actionServiceInstance?.undoLast(),
    'diag:fullReport': () => diagnosticsCenterInstance?.runFullDiagnostics(),
    'backup:create': (reason = 'manual') => backupService.createSnapshot(state, reason),
  });

  const offDocked = eventBus.on('dock:itemDocked', (item) => {
    if (!item || !item.sig) return;
    const mappedId = state.legacySigToId?.[item.sig];
    const obj = createFloatingUiObject({
      id: mappedId || undefined,
      legacySig: item.sig,
      subtype: item.isIsland ? FLOATING_SUBTYPES.ISLAND : FLOATING_SUBTYPES.BALL,
      provider: item.sourceType === 'script' ? 'tavern-helper' : 'sillytavern',
      pluginId: item.hostId || null,
      title: item.label || item.sig,
      available: Boolean(item.el && item.el.isConnected),
      dockMode: item.dockMode || 'mirror',
    });
    const registered = registry.upsert(obj, {
      aliases: [normalizeAlias('legacy', item.sig)],
    });
    if (!state.legacySigToId || typeof state.legacySigToId !== 'object') {
      state.legacySigToId = {};
    }
    if (state.legacySigToId[item.sig] !== registered.id) {
      state.legacySigToId[item.sig] = registered.id;
      if (!runtime.isBatchDocking) saveState(false);
    }
    const folderId = state.itemFolders?.[item.sig];
    if (folderId) {
      relations.addObjectToCategory(registered.id, folderId);
    }
  });

  const offUndocked = eventBus.on('dock:itemUndocked', ({ sig, removeIndex = false } = {}) => {
    if (!sig) return;
    const alias = normalizeAlias('legacy', sig);
    if (removeIndex) {
      registry.removeFromIndex(alias, { cleanRelations: true });
    } else {
      registry.markDisappeared(alias, 'undocked');
    }
  });

  const offRelations = eventBus.on('relations:changed', () => {
    persistRelationsToState();
  });
  const offCatUpdated = eventBus.on('relations:categoryUpdated', () => {
    persistRelationsToState();
  });
  const offCatDeleted = eventBus.on('relations:categoryDeleted', () => {
    persistRelationsToState();
  });

  const offHubVis = eventBus.on('hub:visibilityChanged', ({ open } = {}) => {
    if (open) {
      setPanelOpen(false);
      dom.rootEl?.setAttribute?.('data-hub-open', 'true');
    } else {
      dom.rootEl?.removeAttribute?.('data-hub-open');
    }
  });

  wiredDisposer = () => {
    unregisterActions();
    offDocked();
    offUndocked();
    offRelations();
    offCatUpdated();
    offCatDeleted();
    offHubVis();
    dom.rootEl?.removeAttribute?.('data-hub-open');
    setErrorSink(null);
    clearActions();
    resourceService.dispose();
    if (managementCenter) { managementCenter.dispose(); managementCenter = null; }
    actionServiceInstance = null;
    diagnosticsCenterInstance = null;
    extensionService.dispose();
    registry.clear();
    wiredDisposer = null;
  };

  return wiredDisposer;
}

export function disposeDockServices() {
  if (wiredDisposer) wiredDisposer();
}
