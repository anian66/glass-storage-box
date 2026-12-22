/**
 * src/diagnostics/diagnosticsCenter.js — P6 统一诊断与跨扩展冲突自检中心
 *
 * 覆盖：
 *  1. 扩展扫描诊断
 *  2. 资源索引诊断
 *  3. DOM 接管冲突检测
 *  4. 接管状态与恢复状态检查
 *  5. 监听器和观察器清理检查
 *  6. 错误日志、第三方脚本报错归因与跨扩展冲突自检
 */
import { OBJECT_TYPES } from '../core/models.js';
import { lifecycle as defaultLifecycle } from '../core/lifecycle.js';
import { registry as defaultRegistry } from '../core/registry.js';
import { backupService as defaultBackupService } from '../core/backupService.js';
import { resourceService as defaultResourceService } from '../services/resourceService.js';
import { extensionService as defaultExtensionService } from '../services/extensionService.js';
import { actionService as defaultActionService } from '../services/actionService.js';
import { auditEnvironmentConflicts } from './conflictSelfCheck.js';

export class DiagnosticsCenter {
  constructor({
    lifecycle = defaultLifecycle,
    registry = defaultRegistry,
    resourceService = defaultResourceService,
    extensionService = defaultExtensionService,
    actionService = defaultActionService,
    backupService = defaultBackupService,
    getDockedItems = () => new Map(),
    getRuntimeErrors = () => [],
    getExternalErrors = () => [],
    getEnvironmentAuditOptions = null,
  } = {}) {
    this._lifecycle = lifecycle;
    this._registry = registry;
    this._resourceService = resourceService;
    this._extensionService = extensionService;
    this._actionService = actionService;
    this._backupService = backupService;
    this._getDockedItems = getDockedItems;
    this._getRuntimeErrors = getRuntimeErrors;
    this._getExternalErrors = getExternalErrors;
    this._getEnvironmentAuditOptions = getEnvironmentAuditOptions;
  }

  runFullDiagnostics() {
    const extReport = this._extensionService.getCompatibilityReport();
    const extensions = this._registry.list({ type: OBJECT_TYPES.EXTENSION });
    const unknownEnabledExts = extensions.filter((e) => e.state.enabled === null).length;

    const resourceStats = this._resourceService.getStats();
    const conflicts = extReport.conflicts || [];

    // 接管状态与恢复状态检查
    const dockedMap = this._getDockedItems() || new Map();
    let reparentedCount = 0;
    let mirrorCount = 0;
    let missingRestoreRecordCount = 0;
    for (const item of dockedMap.values()) {
      if (item?.dockMode === 'reparent') {
        reparentedCount++;
        if (!item.reparentRecord || !item.reparentRecord.savedProps) {
          missingRestoreRecordCount++;
        }
      } else {
        mirrorCount++;
      }
    }

    const lifecycleStats = this._lifecycle.getStats();
    const cleanupHealthy = lifecycleStats.disposed
      ? (
        lifecycleStats.listeners === 0 &&
        lifecycleStats.observers === 0 &&
        lifecycleStats.timeouts === 0 &&
        lifecycleStats.intervals === 0 &&
        lifecycleStats.rafs === 0
      )
      : true;

    const actionErrors = this._actionService.getActionLog(50).filter((a) => !a.ok);
    const runtimeErrors = Array.isArray(this._getRuntimeErrors()) ? this._getRuntimeErrors() : [];
    const externalErrors = Array.isArray(this._getExternalErrors()) ? this._getExternalErrors() : [];

    let selfCheck = { issues: [], inventorySummary: null };
    if (typeof this._getEnvironmentAuditOptions === 'function') {
      try {
        const opts = this._getEnvironmentAuditOptions();
        if (opts) {
          selfCheck = auditEnvironmentConflicts({
            ...opts,
            dockedItems: dockedMap,
            externalErrors,
          });
        }
      } catch (_) {}
    }

    const hasSelfCheckErrors = selfCheck.issues.some((i) => i.severity === 'error' || i.severity === 'warn');

    const severity =
      conflicts.length > 0 || missingRestoreRecordCount > 0 || !cleanupHealthy || hasSelfCheckErrors
        ? 'warning'
        : 'healthy';

    return {
      generatedAt: Date.now(),
      severity,
      extensionScan: {
        extensionsCount: extensions.length,
        unknownEnabledCount: unknownEnabledExts,
        adapters: extReport.adapters,
      },
      resourceIndex: resourceStats,
      domConflicts: {
        count: conflicts.length,
        items: conflicts,
      },
      takeoverAndRestore: {
        totalDocked: dockedMap.size,
        reparentedCount,
        mirrorCount,
        missingRestoreRecordCount,
        recoverable: missingRestoreRecordCount === 0,
      },
      lifecycleCleanup: {
        ...lifecycleStats,
        cleanupHealthy,
      },
      backups: {
        snapshotCount: this._backupService.listSnapshots().length,
        undoDepth: this._actionService.getUndoStack().length,
      },
      errorLogs: {
        runtimeErrorCount: runtimeErrors.length,
        externalErrorCount: externalErrors.length,
        actionFailureCount: actionErrors.length,
        recentActionFailures: actionErrors.slice(0, 10),
      },
      conflictSelfCheck: selfCheck,
    };
  }
}

export const diagnosticsCenter = new DiagnosticsCenter();
