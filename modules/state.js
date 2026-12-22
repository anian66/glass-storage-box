/**
 * state.js — 宿主环境、持久化状态、IndexedDB 图标库与共享运行时上下文
 */

import { CURRENT_SCHEMA_VERSION } from '../src/core/migrations.js';
import { loadMigratedState, writeJsonStorage, removeStorageKey } from '../src/core/storage.js';
import { eventBus } from '../src/core/eventBus.js';

export { CURRENT_SCHEMA_VERSION };

export const hostWin = (() => {
  try {
    if (window.parent && window.parent !== window && window.parent.document) {
      return window.parent;
    }
  } catch (_) {}
  return window;
})();

export const doc = hostWin.document;

export const myFrame = (() => {
  try {
    return window.frameElement || null;
  } catch (_) {
    return null;
  }
})();

export const PREHIDE_STYLE_ID = 'st-glass-dock-prehide-style';
export const DIAG_MAX_ERRORS = 25;
export const DIAG_MAX_EXTERNAL_ERRORS = 15;
export const REMEMBERED_RESTORE_TIMEOUT_MS = 60000;
export const CLONE_MAX_NODES = 120;

// 跨模块弱耦合回调钩子（避免初始化期循环依赖）
export const hooks = {
  renderOrbIcon: null,
  renderItemIcon: null,
};

// 共享集合（各模块读写同一实例）
export const dockedItems = new Map();
export const releasedElements = new Map();
export const injectedShadowRoots = new Set();
export const containerObservers = new Map();
export const elementStyleObservers = new Map();
export const extraObservers = new Set();
export let watchedExtRoots = new WeakSet();

// 新入口热重载时替换整个 WeakSet，兼容旧版无法枚举/清理的观察器标记。
export function resetWatchedExtRoots() {
  watchedExtRoots = new WeakSet();
}
export const diagRuntimeErrors = [];
export const diagExternalErrors = [];
export const managedTimers = new Set();
export const externalEventCleanups = [];

// 共享可变运行时标志
export const runtime = {
  bootTime: 0,
  restoreWindowUntil: 0,
  preHidePrunedAfterTimeout: false,
  isCleanedUp: false,
  isBatchDocking: false,
  isOpen: false,
  isSortMode: false,
  isPickMode: false,
  pickSessionCount: 0,
  pickSuppressUntil: 0,
  isSettingsOpen: false,
  isUpdatesOpen: false,
  isDiagOpen: false,
  editingSig: null,
  lastDiagResult: null,
  lastPointProbeResult: null,
  lastIsolationTest: null,
  dismissedDiagKeys: new Set(),
  showDiagInfoNotes: false,
  showDiagItemTests: false,
  isPointProbing: false,
  isIsolationTesting: false,
  isScanning: false,
  isInternalReparenting: false,
  isRestoringRemembered: false,
  restoreRanThisFrame: false,
  restoreScheduledRaf: false,
  lastRestoreRunAt: 0,
  lastUserPointerType: '',
  cachedScriptMeta: null,
  cachedScriptMetaAt: 0,
  uiAbortController: null,
  idleTimer: null,
  scanTimer: null,
  heartbeatTimer: null,
  pickHintTimer: null,
  scriptVarSyncTimer: null,
  bodyObserver: null,
  htmlObserver: null,
  frameObserver: null,
  expandedResizeObserver: null,
  highlightedEl: null,
  iconDbPromise: null,
  iconDbInstance: null,
  hasWarnedStorageQuota: false,
  updateRuntime: null,
};

// 共享 UI DOM 引用
export const dom = {
  styleEl: null,
  preHideStyleEl: null,
  rootEl: null,
  orbEl: null,
  badgeEl: null,
  panelEl: null,
  folderBarEl: null,
  gridEl: null,
  countEl: null,
  sortBtn: null,
  themeBtn: null,
  settingsViewEl: null,
  itemEditorEl: null,
  releasedBarEl: null,
  releasedTextEl: null,
  footerEl: null,
  pickBannerEl: null,
  pickTextEl: null,
  updatesViewEl: null,
  diagViewEl: null,
  diagBtn: null,
  verPillBtn: null,
};

export function setManagedTimeout(fn, delay) {
  const id = hostWin.setTimeout(() => {
    managedTimers.delete(id);
    if (!runtime.isCleanedUp) fn();
  }, delay);
  managedTimers.add(id);
  return id;
}

export const SCRIPT_VERSION = '3.0.12';
export const LEGACY_HOTPATCH_KEY = 'st_glass_storage_box_hotpatch_v1';
export const DEFAULT_UPDATE_SOURCE = 'anian66/glass-storage-box'; // 可填 GitHub 仓库（如 "用户名/仓库名"）或 manifest.json 直链
export const BUILTIN_CHANGELOG = [
  {
    version: '3.0.12',
    date: '2026-12-22',
    items: [
      '优化：诊断中心新增「无故障自动静默」机制，自检无真实冲突时自动关闭全部常规提醒卡片、折叠单项测试列表并熄灭顶栏红黄角标，恢复清爽单卡状态。',
      '修复：启动稳定与开盒时若实时检测已无故障则自动清退历史偶发报错残留，过滤酒馆本体 i18n 控制台噪音，并为提醒卡片支持单项一键关闭与技术代码折叠。',
    ],
  },
  {
    version: '3.0.11',
    date: '2026-12-22',
    items: [
      '修复：点击聊天正文空白处关闭收纳盒面板时自动吸收该次收起点击，防止误触发伴侣 (st-mate) 纯享阅读导致顶底栏与悬浮球突然隐身；同时自动清洗历史残留的 stm-* 内部轨迹签名。',
      '修复：冲突自检排除酒馆原生 #bg1 等负层级背景层的透明遮罩误报，修正酒馆本体 scripts/i18n.js 报错误归因给 translate 扩展的问题，并增强缩写前缀扩展归属识别。',
    ],
  },
  {
    version: '3.0.10',
    date: '2026-12-22',
    items: [
      '新增：深度兼容 SillyTavern 伴侣 (st-mate)，接入原生防误吸与合成点击豁免协议，双向分管悬浮球与底栏翻楼且支持移出自由流转。',
      '修复：同侧边缘自动与伴侣悬浮胶囊错位避让不叠球，并联动伴侣顶部工作台、收纳仓弹窗及纯享阅读模式自动让位放行点击。',
    ],
  },
  {
    version: '3.0.9',
    date: '2026-12-22',
    items: [
      '修复：悬浮球默认采用零位移镜像停泊并启用面板与停泊节点 inert 触控隔离，根治悬浮球坐标篡改乱飞与后台穿透误触自动放歌。',
      '修复：音乐胶囊点击避开播放/切歌/歌词子键、防进度动画熔断脱管，稳定动态计数指纹并兼容伴侣收纳仓共存防抢球。',
    ],
  },
  {
    version: '3.0.8',
    date: '2026-12-22',
    items: [
      '修复：多节点联合测算顶栏与顶栏图标真实高度（兼容 display:contents 美化主题与拖拽边界），彻底杜绝右上角按键被热区遮挡。',
      '修复：补齐 [data-preset-manager-*] 原生预设删除垃圾桶保护、自动清洗历史误收脏缓存，并在预设抽屉或确认弹窗展开重叠时悬浮球自动让位。',
    ],
  },
  {
    version: '3.0.7',
    date: '2026-12-22',
    items: [
      '新增：诊断中心升级跨扩展/脚本冲突自检引擎，自动排查按键遮挡、误隐藏、透明浮层与第三方脚本报错归属，并直接内嵌至统一管理中心。',
      '新增：支持「指哪查哪」屏幕点击冲突探测与「暂停 8 秒对比自测」，无需打开控制台即可定位具体冲突插件并一键自助修复或导出脱敏报告。',
    ],
  },
  {
    version: '3.0.6',
    date: '2026-12-21',
    items: [
      '修复：悬浮球与贴边外型动态避让 SillyTavern 顶栏高度，并收紧 bar/bookmark 透明热区（16px/24px），避免遮挡酒馆右上角按键。',
      '修复：收紧自动扫描规则与增量探测策略，补齐顶栏/预设/删除按钮/弹窗保护，防止误收影响预设删除垃圾桶等原生按键。',
      '修复：退出拾取模式立即解除全局阻塞监听，仅保留短时 click 防误触，并在打开面板时自动复位残留拾取态。',
    ],
  },
  {
    version: '3.0.5',
    date: '2026-12-19',
    items: [
      '新增：书签体展开收纳盒时增加丝滑转向动画，书签尾角平滑转向左侧面板方向。',
      '修复：竖状粗线外型缩短为原长度的二分之一，贴边比例更精巧协调。',
    ],
  },
  {
    version: '3.0.4',
    date: '2026-12-19',
    items: [
      '新增：悬浮窗本体新增可贴边的「竖状粗线」外型，满足极简贴边收纳需求。',
      '修复：书签体外型去除外圈气泡与侧边短条，仅保留镂空书签贴边悬挂显示。',
    ],
  },
  {
    version: '3.0.3',
    date: '2026-12-19',
    items: [
      '新增：管理中心设置页直接内嵌完整毛玻璃外观与策略设置，仅在小窗口点调色盘时显示小窗版。',
      '修复：顶部横向功能栏切换末置位页面时保持当前滚动位置，不再自动弹回最前面。',
    ],
  },
  {
    version: '3.0.2',
    date: '2026-12-19',
    items: [
      '新增：管理中心支持移动端详情抽屉一键收起，打开期间自动隐藏底层悬浮球与主面板防透底。',
      '修复：彻底修复 TT 酒馆及移动端打开管理中心时半屏截断、顶栏被推出屏幕外及选框变形的问题。',
    ],
  },
  {
    version: '3.0.1',
    date: '2026-12-19',
    items: [
      '新增：单项编辑与管理中心可直接把悬浮球移出并不再自动收纳，同时自检新旧双开冲突。',
      '修复：大幅优化手机触屏点按灵敏度、盒内脚本点击失灵、工具栏按键误吞与自动更新地址。',
    ],
  },
  {
    version: '3.0.0',
    date: '2026-12-14',
    items: [
      '新增：升级为统一管理中心，能一站管世界书、预设、正则、脚本和悬浮球，还加了备份恢复与权限保护。',
      '修复：修好模块互相缠绕和卸载残留监听的问题，升级老数据更稳、不怕丢设置。',
    ],
  },
  {
    version: '2.3.6',
    date: '2026-12-10',
    items: [
      '新增：适配 TT 酒馆，避开它自带的流式小条和系统浮窗。',
      '修复：修好 TT 酒馆后加载悬浮球漏收，以及智绘姬「选择操作」弹窗选项消失点不了的问题。',
    ],
  },
  {
    version: '2.3.5',
    date: '2026-12-10',
    items: [
      '新增：盒内图标默认方形，可换棱形、圆形、六芒星、平行四边形；日志页同步毛玻璃外观。',
      '修复：修好世界书切换器显示不全、关盒子后误触空白处、部分新装悬浮球漏收及盒内点不开的问题。',
  ],
},
  {
    version: '2.3.4',
    date: '2026-12-10',
    items: [
      '【构画面板防误收】将 #sp-modal-root 及其 Shadow DOM 子树识别为插件工作面板，不再把面板内部的工具按钮、视图切换按钮误当成独立悬浮窗；自动清理 2.3.3 及更早版本已经误记住的面板按钮并恢复原节点。',
      '【修复外观设置未生效】图标覆层模糊值现在真正应用 backdrop-filter；诊断卡片、输入框与悬浮提示面板同步自定义色调；拖拽影子/拾取横幅/提示框统一跟随背景模糊设置。',
      '【补齐外观选项】增加面板圆角调节滑块，实时更新主面板与诊断页；保留原有配置并在新版本启动时继续兼容。',
    ],
  },
  {
    version: '2.3.3',
    date: '2026-12-10',
    items: [
      '【诊断面板不透底】诊断页背景根据外观设置的主题、色调与透明度强度合成为不透明底色，避免打开第三方悬浮窗时透出底层页面。',
      '【诊断层级让位】诊断页打开时降低收纳盒根层级，避免诊断面板压住第三方悬浮球弹出的窗口；退出诊断页自动恢复原层级。',
      '【明确移出恢复动作】Shadow DOM 等无法安全直移的镜像节点，诊断按钮明确显示「移出恢复此项」，避免误以为可以通过模拟点击修复。',
    ],
  },
  {
    version: '2.3.2',
    date: '2026-12-10',
    items: [
      '【修复 Canvas/Video 点击目标】镜像代理识别到内部 Canvas/Video 时，将合成触控/指针事件派发到实际媒体节点本身；事件继续向上冒泡，兼容监听绑定在画布、视频或外层容器上的插件。',
      '【修复模式切换假成功】原生直移遇到 Canvas、Video、Iframe、Shadow DOM、嵌入面板或框架硬护栏时，明确阻止切换并返回原因；编辑器显示实际运行模式，不再把未生效的偏好误报为已切换。',
      '【诊断建议校准】镜像点击无响应时，仅在原生直移确实安全可用时推荐切换；受保护节点提供移出恢复选项，避免一键修复反复写入无效模式。',
    ],
  },
  {
    version: '2.3.1',
    date: '2026-12-10',
    items: [
      '【增量扫描限流】每帧最多处理 32 个新增节点，单节点检测异常不会中断同批其他候选；观察器单批超限时触发兜底流程，清理时取消未执行的帧任务，降低卡顿与漏检风险。',
      '【动态扩展捕获】自动抓取模式启动时挂接已有扩展根节点；#movingDivs 增加受限子树监听，补齐外壳先创建、悬浮窗后插入时的漏检。',
      '【观察器生命周期】根观察器过期、熔断或节点失联时清除监听标记并取消旧定时器；核心容器高频熔断后短暂停止并重连；热重载重置旧版遗留标记，记忆恢复模式也会重新挂接观察器。',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-10',
    items: [
      '【架构重构】拆分为 ES Modules（state.js / scanner.js / dockEngine.js / ui.js / diagnostics.js），由 st_floating_dock.js 统一编排加载。',
      '【稳定性止血】修复 cleanup() 漏删拖拽排序监听、为 hasPendingRememberedBalls() 增加 60s 启动超时退出、彻底清理 containerObservers/extraObservers 内存泄漏、为 cloneNodeWithStyles() 增加总节点数上限。',
      '【根治跨插件冲突】移除 installStyleProxyLock() 对 el.style 的 Object.defineProperty 劫持改用高优先级 CSS 级联锁定；将 hasFrameworkVdomMarker() 提升为不可被用户模式绕过的硬护栏；用 ResizeObserver + 低频保底心跳替代 1.2s 高频回流。',
      '【安全与隐私收口】诊断错误捕获增加来源过滤与敏感信息脱敏、使用 DOMPurify + 严格白名单加固 SVG 克隆、关闭启动自动外联检查更新改为纯手动触发。',
    ],
  },
  {
    version: '2.2.3',
    date: '2026-12-10',
    items: [
      '【精简体检标题与修复标签换行】移除「（大白话说明）」「宝宝也能看懂的」等冗余标注，并修复右侧状态徽章（如「需处理」）自动换行错位问题。',
      '【优化测试点击判定】实时点击测试同时识别窗口打开与收起变化，避免测试已展开的插件窗口时误报无响应。',
    ],
  },
  {
    version: '2.2.2',
    date: '2026-12-10',
    items: [
      '【诊断报告全面改为大白话宝宝简介】将诊断中心面板与导出的错误报告全部改写为零技术术语的通俗人话（一眼看懂「怎么回事」和「点哪里解决」），同时完整保留底部给开发者排查用的专业 JSON 技术快照。',
    ],
  },
  {
    version: '2.2.1',
    date: '2026-12-10',
    items: [
      '【彻底消除 om-fab-main 外壳型直移误报锁死】ERR_PREHIDE_CLIP_CONFLICT 在仅检测到内联 pointer-events: none 但无 clip-path/停泊标记时，自动校验内部可点击子按钮（resolveClickTarget）是否可交互，不再将自带 pointer-events: none !important 的外壳容器误报为锁死。',
      '【彻底修复 Living Japan 等复合面板容器误收与直移裁切】将复合容器自动下钻（如 div#living-japan-floating-control -> button#living-japan-open）前置至 dockElement 入口覆盖即时拦截路径，并将内嵌面板防裁切护栏提升至 userMode 之前。',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-10',
    items: [
      '【全平台混合输入事件引擎（Android / iOS / iPadOS / macOS / PC）】不再仅凭 maxTouchPoints 一刀切判定触控，改为实时感知每次交互的真实 pointerType（touch / mouse / pen）：iPad 外接键鼠、Windows 触控本鼠标点击与 macOS Safari 统一走标准 pointer+mouse+click 链，手机/平板手指点按才走防双击反转触控链。',
      '【iOS / iPadOS / macOS Safari 深度兼容】为 IndexedDB 打开增加 1500ms 超时降级保护（避免 iOS 隐私模式或 WKWebView 挂起）；补全 orientationchange 横竖屏/分屏重算、全触控控件 -webkit-touch-callout: none / -webkit-tap-highlight-color: transparent 防长按弹出系统菜单，以及触控设备下悬停态粘滞防护。',
      '【跨设备同步一致性增强】buildBallFingerprint 过滤各端响应式/主题类名（mobile/desktop/tablet/ios/android/dark/light/sp-day 等）消除多端指纹漂移；按设备形态（mobile / tablet / desktop）独立记忆悬浮球停靠位置；installDragNeutralizer 补齐 blur 失焦复位防止切后台手势锁死。',
    ],
  },
  {
    version: '2.1.3',
    date: '2026-12-10',
    items: [
      '【修复 Shadow DOM 悬浮窗（如「构画」）实时点击测试误报无响应】snapshotVisibleOverlays() 新增穿透顶层 ShadowRoot 检测弹窗/面板变化，不再漏检在 Shadow DOM 内部展开的面板。',
      '【修复外壳型悬浮球（如 om-fab-main）直移误报锁死】ERR_PREHIDE_CLIP_CONFLICT 仅将带 !important 的内联 pointer-events: none 判定为收纳盒锁定，不再把插件自身外壳内联 pointer-events: none 误报为冲突。',
      '【修复复合面板容器误收与长文本标签溢出（如 Living Japan）】当恢复或收纳到包含内嵌面板与显式触发按钮（如 #living-japan-open）的复合外层容器时自动下钻到触发按钮，并限制 inferElementLabel 文本长度（>36 字视为面板正文而非按钮名）。',
      '【修复视频/Canvas 桌宠（如 st-chatu8-fab）被旧配置锁定在直移模式失效】将 Canvas / Video 像素级桌宠强制镜像护栏提升至 userMode 之前，彻底避免旧配置强制直移导致无法点击。',
    ],
  },
  {
    version: '2.1.2',
    date: '2026-12-10',
    items: [
      '【修复父子重复指纹恢复顺序导致误收外层面板容器】restoreRememberedBalls() 先收集本轮命中的所有候选节点，若多个已记住指纹互为父子包含关系（如 div#living-japan-floating-control 包含 button#living-japan-open），优先收纳更精准的内层触发按钮并跳过外层复合面板容器，彻底避免整块面板文本被误收与 INFO_MULTI_INTERACTIVE_CHILDREN 告警。',
    ],
  },
  {
    version: '2.1.1',
    date: '2026-12-10',
    items: [
      '【修复外壳型悬浮球点击无响应（如 om-fab-main）】增强 resolveClickTarget：当外层 DIV 自身为 pointer-events: none 外壳或不含原生 <button> 时，自动下钻定位内部可点击子按钮（如 #om-fab-main-btn、cursor: pointer 或带框架点击事件的子节点），彻底解决事件只派发到外壳不触发内部按钮的问题。',
      '【消除重复/父子指纹导致的假性缺失告警】新增 isSavedBallCoveredByDocked 判定：若已记住指纹对应的节点与当前已收纳项同 ID 或互为父子容器（如 living-japan-floating-control 与 living-japan-open、om-fab-main-btn 与 om-fab-main），不再误报 ERR_RESTORE_MISSING 或空转心跳恢复；同时为真正失效的旧指纹提供「一键清理失效指纹」修复项。',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-10',
    items: [
      '【止血卡死：恢复防重冷却与节点搬移熔断】为 restoreRememberedBalls() 增加单帧防重与 300ms 冷却节流，并移除全页 img[src] 兜底扫描；在 mountNativeReparent / unmountNativeReparent 的 finally 前调用 takeRecords() 清空自发变更队列，并为原生直移加入频率熔断器（高频往返自动降级为镜像代理）。',
      '【降低冲突：触控取消补全与样式守护异步化】为 installDragNeutralizer 补齐 pointercancel / touchcancel 监听与清理，防止移动端手势中断导致状态锁死；将 watchDockedElementStyle 的展开检测改为 requestAnimationFrame 异步执行，并在内部属性/样式写入后调用 takeRecords() 消除自激循环。',
      '【安全与架构收口】彻底移除高危的 localStorage + new Function 热补丁机制（改用 SillyTavern 原生扩展 auto_update 机制更新，保留只读版本检查与更新公告）；将 Base64 自定义图标迁移至 IndexedDB 存储并自动迁移旧配置，彻底释放 localStorage 空间。',
    ],
  },
  {
    version: '2.0.9',
    date: '2026-12-10',
    items: [
      '【彻底根治整页卡死（致命死循环修复）】修复 v2.0.5~2.0.8 中脚本重建同签名原生直移节点时，unmountNativeReparent 把旧节点放回 document.body 触发 bodyObserver -> tryImmediateRebind -> dockElement 无限互相弹跳（乒乓死循环）导致整个浏览器标签页彻底卡死的致命 Bug；同时为原生直移挂载/卸载加入 isInternalReparenting 重入锁。',
      '【修复灵动岛/横条悬浮窗被误判为已展开】还原 isExpandedDimensions 仅在常规大面板（>180×120）或非灵动岛悬浮球展开为长条菜单时才判定展开，防止横条灵动岛反复自动解除隐藏。',
    ],
  },
  {
    version: '2.0.8',
    date: '2026-12-10',
    items: [
      '【新增样式守护 MutationObserver 频率熔断器】当某个第三方插件高频改写悬浮球 style/class 与收纳盒互搏（500ms 内超过 12 次）时，自动断开该节点的样式守护防止整个页面卡死，并在诊断中心记录 ERR_STYLE_OBSERVER_LOOP 精准指出冲突插件；同时在诊断页打开期间暂停样式守护回调。',
    ],
  },
  {
    version: '2.0.7',
    date: '2026-12-10',
    items: [
      '【彻底修复移动端在诊断页下滑滚动时卡死】诊断页打开时自动关闭面板实时 backdrop-filter 毛玻璃重绘（改用高清晰底色，返回主网格自动恢复毛玻璃），并移除嵌套横向滚动与 contain 冲突，彻底解决手机端浏览器滚动毛玻璃长列表时的 GPU 合成器死锁。',
      '【视口滚动定位节流】为 visualViewport scroll/resize 监听器加入 requestAnimationFrame 节流，并在诊断页滚动期间跳过面板重排，消除手机地址栏伸缩触发的连续同步回流。',
    ],
  },
  {
    version: '2.0.6',
    date: '2026-12-10',
    items: [
      '【彻底修复打开诊断页或点击一键修复时页面卡死】为 hasLargeVisibleChild 增加单次最多 45 个节点的严格遍历预算并跳过 SVG/叶子节点，消除多悬浮窗下的同步回流风暴；诊断扫描与一键修复改为异步分帧执行（不再阻塞点击线程），开发者完整 JSON 报告改为按需展开/复制生成，大幅降低移动端内存与渲染开销。',
      '【修复诊断中心误报 om-fab-main 等外壳型悬浮球】ERR_PREHIDE_CLIP_CONFLICT 改为精准检测收纳盒自身的停泊属性、clip-path: inset(100%) 或内联 pointer-events: none，不再把原插件自身外壳 CSS 的 pointer-events: none 误判为锁死。',
      '【优化移动端诊断面板滚动流畅度】为 .st-dock-subview 补齐 flex: 1 / min-height: 0 / -webkit-overflow-scrolling: touch，且诊断页打开期间暂停后台心跳展开检测，避免前后台互抢主线程。',
    ],
  },
  {
    version: '2.0.5',
    date: '2026-12-10',
    items: [
      '【彻底修复盒内部分悬浮窗无法使用】修复镜像停泊态派发点击时未移除 data-st-dock-parked="1" 导致 pointer-events: none !important 锁死的致命问题，同时修复二次唤醒（needSecondTap）在停泊锁死态触发的问题。',
      '【彻底修复原生直移模式点击失效与隐身】修复原生直移点击被 slotEl stopPropagation() 截断导致 document/body 事件委托插件完全无响应的问题；修复 CSS 预隐藏规则误裁切原生直移节点的问题；修复脚本重建 DOM 时直移状态撕裂的问题；原生直移节点点击后若在原地展开为面板将自动切入镜像模式避免被 46px 槽位裁切。',
      '【优化点击目标识别、防双击反转与窄条展开判定】resolveClickTarget 不再误点悬浮球内部的关闭/辅助小按钮；触控镜像点击在 touchend 已触发展开/DOM 变更时自动跳过冗余 click 避免打开瞬间关闭；放宽展开面板判定以兼容竖向菜单与横向迷你工具条。',
      '【新增内置「错误扫描与诊断中心」】顶部新增诊断扫描按钮，一键扫描所有已收纳悬浮窗的样式裁切冲突、直移脱轨、VDOM/复合面板风险、层级压制、点击目标误判、恢复丢失与运行时报错，给出明确原因与解决建议，支持单项实时点击测试、一键自动修复与一键复制结构化错误报告提交开发者排查。',
    ],
  },
  {
    version: '2.0.4',
    date: '2026-12-09',
    items: [
      '【热更新校验兼容换行符差异】SHA-256 完整性校验同时兼容原始字节与统一换行符（LF + 去除首尾空白）后的哈希，彻底解决 GitHub 网页版自动补末尾换行符或 Windows CRLF 转换导致热更新校验误报失败的问题。',
    ],
  },
  {
    version: '2.0.3',
    date: '2026-12-09',
    items: [
      '【彻底修复盒内功能无法打开】修复停泊态 pointer-events: none 导致 resolveClickTarget 误把点击重定向到父容器的致命问题；触发点击期间同步临时恢复 pointer-events 并补全移动端 mousedown/mouseup/click 完整事件链；优化原生直移拖拽拦截阈值（>6px 才拦截），避免微抖吞点击。',
      '【彻底修复刷新后扩展掉出收纳盒】指纹引擎新增图标特征（imgToken）、拆分稳定类名降级匹配、无 ID Shadow DOM 遍历与签名漂移复用（preferredSig），并移除心跳 30 轮后放弃恢复的硬限制，晚加载与动态类名扩展刷新后也能持续自动归位。',
      '【彻底消除使用中反复闪烁】重构样式守护与展开判定：watchDockedElementStyle 发现节点已展开时立即放行而非反手强行隐藏；为面板展开/收起加入保护窗口与 2 次连续防抖确认，彻底消除插件动画或切标签时的闪现与打架。',
    ],
  },
  {
    version: '2.0.2',
    date: '2026-12-09',
    items: [
      '【全机型与旧版移动端内核兼容】为面板高度补齐 100vh 降级回退（修复 iOS ≤15.3 / Android 旧 WebView 面板撑爆）；移除不兼容旧内核的 addEventListener({ signal }) 传参；用内置毛玻璃输入弹窗替代原生 prompt()，彻底解决 iOS PWA 与套壳 WebView 无法新建/重命名文件夹的问题。',
      '【触控拖拽与点击去重优化】统一悬浮球拖拽与定位使用 visualViewport 坐标系，解决软键盘与地址栏伸缩导致的飞屏错位；pointercancel 时保留已拖拽位置；优化移动端镜像点击派发，防止 TouchEvent 与 MouseEvent 叠加触发双击，并禁用已隐藏原悬浮球的幽灵误触（pointer-events: none）。',
      '【跨插件与多版本酒馆兼容增强】扩展 VDOM 框架识别（新增 Alpine / Lit / Preact / Solid / Web Components 自动切入镜像防破坏）；新增动态 ID / 哈希类名插件的标题兜底指纹恢复；将 z-index 降至合理区间（99950~99965）避免压制第三方插件弹窗；页面切后台时自动暂停心跳轮询降低手机耗电。',
    ],
  },
  {
    version: '2.0.1',
    date: '2026-12-09',
    items: [
      '【安全加固：热更新完整性与白名单】默认关闭启动静默自动执行热补丁（改为检查提示 + 手动确认）；强制 HTTPS 与 GitHub / jsDelivr 域名白名单，禁止 manifest.scriptUrl 跨源指向任意站点，并新增 SHA-256 哈希完整性校验。',
      '【安全加固：XSS / SVG / 选择器与反序列化防护】完善属性转义、为动态图片与封面链接增加安全协议白名单、克隆第三方 SVG 时自动剥离 script/foreignObject 与事件属性；配置加载改为显式字段白名单并防护原型污染，CSS 选择器优先使用原生 CSS.escape()。',
      '【稳定性优化】补全 SillyTavern eventSource / eventOn / jQuery 事件监听与启动/延迟定时器的热卸载清理逻辑，消除热重载残留；捕获 localStorage 配额溢出并给出明确提示，兼容 manifest.sha256 检测同版本补丁。',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-08',
    items: [
      '【收纳一次永久记住】重构启动与持久化引擎：采用「四维指纹（ID / script_id / 类名 / 标题）」+ localStorage 与酒馆脚本变量双写备份。默认开启「仅恢复已收纳项（防冲突）」，刷新酒馆不再全页盲扫重抓，直接秒级精准恢复已记住的悬浮窗；新装插件只需点一次「+」或「↻」即可永久记住。',
      '【双模智能适配架构】融合原生 DOM 直移与非侵入镜像双引擎：对独立 JS / jQuery 悬浮球自动启用「原生直移 + 样式属性代理锁 + 拖拽免疫」，点击即 100% 浏览器原生 isTrusted 事件，彻底解决盒内功能失效与闪烁；对 React / Vue / Svelte / Shadow DOM / 作用域父容器（如 Living Japan）及画布桌宠（如 Chatu8）自动切入「非侵入镜像代理」，避免 VDOM 崩溃与样式丢失；支持在单项编辑「✎」中随时切换模式。',
      '【跨插件冲突隔离 & 移动端深度优化】内置第三方收纳盒（如 .edge-panel-root / #capture-mode-overlay）与弹窗隔离盾、AbortController 零残留热卸载、iOS/移动端 touch-action 与安全区/软键盘视口适配，绝不监听 #chat 聊天区，兼顾流畅度与未来扩展兼容性。',
    ],
  },
  {
    version: '1.0.8',
    date: '2026-12-08',
    items: [
      '接入酒馆助手（TavernHelper.getScriptTrees）与 SillyTavern 原生上下文（SillyTavern.getContext）元数据桥接：直接反查已启用脚本与扩展的真实原版名称，彻底解决新导入脚本/扩展被改名或显示代码 ID 的问题。',
      '融合 arrive.js / ElementGetter 持续到达监听模式：会话中途新导入或新启用的扩展、脚本一挂载即在 0ms 微任务内同步检测并收纳，消除首次露头闪烁与漏收。',
      '监听 SillyTavern 原生 eventSource（SETTINGS_UPDATED / APP_READY / CHAT_CHANGED），启用新扩展或切换配置后即时同步收纳与刷新真实名称。',
    ],
  },
  {
    version: '1.0.7',
    date: '2026-12-08',
    items: [
      '优化原版名称识别：自动关联读取酒馆扩展面板（#extensions_settings / #extensions_settings2）里的真实插件/扩展原名，不再把无 title 的悬浮球显示成 om-fab-main / st-chatu8-fab 这类代码 ID；同时仅去除“点击打开/打开”等动词提示前缀，完整保留插件自身原名。',
      '升级手动拾取为「连续拾取模式」：点一次「+」后可连续点击收纳多个悬浮窗，顶部实时提示已收纳数量与名称，全部选完再点「完成」统一返回收纳盒，无需反复开关拾取。',
    ],
  },
  {
    version: '1.0.6',
    date: '2026-12-08',
    items: [
      '引入三层零延迟捕获引擎（参考 ElementGetter / 样式预隐藏架构），彻底解决刷新页面后晚加载扩展收纳慢的问题：',
      '1) 启动 0ms 注入已知已收纳扩展 ID 的 CSS 预隐藏规则，晚加载扩展一挂载即瞬时隐身无闪烁；',
      '2) 定向监听 #movingDivs、#sheld 及每个新增扩展独立根容器的异步渲染（绝不监听 #chat 聊天区，零卡顿）；',
      '3) 新增节点改为增量单节点即时扫描（下一帧 <16ms 内秒收），不再傻等 2.4~6 秒的心跳轮询。',
    ],
  },
  {
    version: '1.0.5',
    date: '2026-12-08',
    items: [
      '保留所有插件、脚本与扩展的原版名称：移除内置强制改名、前后缀裁剪、10 字截断和预设图标替名逻辑；按原节点属性、原可见文字、父节点标题及扩展目录原名原样保留，仅在用户手动编辑重命名时覆盖。',
    ],
  },
  {
    version: '1.0.4',
    date: '2026-12-08',
    items: [
      '重构热更新拉取架构（SHA 锁定 CDN）：检查更新时先从 GitHub API 获取最新 commit SHA，再用 @<sha> 锁定 jsDelivr / Fastly / Raw 镜像拉取，彻底解决 jsDelivr @main 分支缓存长达 24 小时导致无法拉取新版脚本的问题；同版本号提交新补丁时也支持一键热覆盖，更新完成后自动原地热重载并刷新界面。',
      '修复 5×5 网格及窄屏模式下收纳面板与主悬浮球本体重合遮挡关闭按钮的问题：面板定位改为按实际渲染宽度计算，桌面端自动留足间距，窄屏端自动避让到悬浮球上方或下方。',
    ],
  },
  {
    version: '1.0.3',
    date: '2026-12-08',
    items: [
      '大幅提速多悬浮窗启动与展开：扫描收纳改为批量更新状态与懒渲染图标（面板未展开时不重复克隆 DOM），并新增已收纳节点 style/class 零延迟防闪烁守护，防止 React/Vue/定时器改写样式导致反复闪烁。',
      '全面增强 React / Vue / Svelte / Tailwind 等第三方框架插件适配：支持 Tailwind fixed 类与 3 层嵌套根容器自动发现，手动拾取穿透全屏 Portal 遮罩，优化点击事件派发（按设备区分鼠标/触控并确保合成 click 触发）。',
      '外观美化新增「5×5」图标格子排列，一屏最多展示 25 个悬浮窗图标。',
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-08',
    items: [
      '修复将悬浮窗移出收纳盒后，使用「+」手动拾取无法单独收回的问题（优先按坐标命中已移出列表，同时将拾取向上追溯层级放宽至 16 层以兼容深层 SVG 图标）。',
      '在底部「点击后自动收起」与「贴边半隐防误触」之间新增「点两次防误触」开关：勾选为半隐时点两次再展开，取消勾选则点一次直接展开。',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-08',
    items: [
      '修复部分扩展只收纳了内部图标而未收纳外层可点击按钮导致的“盒内点不开、原位置还能点、名字变化”问题：自动向上归位到外层按钮，并同步继承父容器标题。',
      '彻底消除从收纳盒内点击打开插件/脚本时的屏幕闪现：触发点击期间保持原悬浮球零闪烁隐藏，仅在节点自身真正展开为面板时才放行显示。',
      '增强预设更新编辑器等深层/较高悬浮工具条的自动识别与手动拾取（手动拾取高度上限放宽至 260px），并瘦身 JSON 体积提升各机型导入成功率。',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-08',
    items: [
      '新增版本标签与「更新公告」面板，支持在线检查更新、手动热更新与启动静默热补丁，无需重新导入 JSON。',
      '采用内联 !important 级联隐藏，彻底适配 Living Japan 等使用 all: initial !important 的扩展悬浮窗，并在盒内居中完整显示小鸟图标。',
      '支持独立 <canvas> 桌宠/Live2D、含 editor 命名按钮、含隐藏输入框的根节点下钻与手动拾取、Shadow DOM 固定宿主继承及带图标 48 字上限。',
    ],
  },
];

export function compareSemver(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export const ALLOWED_UPDATE_HOSTS = new Set([
  'github.com',
  'raw.githubusercontent.com',
  'cdn.jsdelivr.net',
  'fastly.jsdelivr.net',
]);

export function isAllowedUpdateUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (u.protocol !== 'https:') return false;
    return ALLOWED_UPDATE_HOSTS.has(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

// 安全收口：已移除高危的 localStorage + new Function 热补丁机制（SillyTavern 扩展原生自带 auto_update）。
// 启动时仅静默清理旧版本遗留的热补丁缓存，释放 localStorage 空间。
removeStorageKey(hostWin?.localStorage, LEGACY_HOTPATCH_KEY);


runtime.updateRuntime = {
  status: 'idle', // idle | checking | up-to-date | available | error | unconfigured
  latestVersion: SCRIPT_VERSION,
  latestSha: '',
  message: '更新检查已改为纯手动触发（启动时不外联），点击「检查更新」查看最新版本与更新公告。',
  changelog: BUILTIN_CHANGELOG,
  checkedAt: 0,
};

export const STORAGE_KEY = 'st_glass_storage_box_v4';
export const ROOT_ID = 'st-glass-dock-root';

export const EXCLUDED_IDS = new Set([
  ROOT_ID,
  'st-glass-dock-hub-overlay',
  'top-bar',
  'top-settings-holder',
  'options',
  'extensionsMenu',
  'delete_oai_preset',
  'delete_preset',
  'openai_preset_delete',
  'settings_preset_openai',
  'openai_preset_select',
  'dialogue_popup_ok',
  'dialogue_popup_cancel',
  'persona-management-button',
  'extensions-settings-button',
  'user-settings-button',
  'sys-settings-button',
  'ai-config-button',
  'WI-SP-button',
  'backgrounds-button',
  'rightNavHolder',
  'leftNavHolder',
  'options_button',
  'extensionsMenuButton',
  'send_but',
  'sheld',
  'chat',
  'form_sheld',
  'send_form',
  'left-nav-panel',
  'right-nav-panel',
  'movingDivs',
  'dialogue_popup',
  'shadow_popup',
  'toast-container',
  'loading_spinner',
  'bg1',
  'bg_custom',
  'curtain',
  'preloader',
  'scroll_to_bottom',
  'chat_scroll_to_bottom',
  'world_popup',
  'character_popup',
  'extensions_settings',
  'extensions_settings2',
  'capture-mode-overlay',
  'stm-float-capsule',
  'stm-float-popover',
  'stm-float-quick-jump',
  'stm-float-pick-banner',
  'stm-settings-dialog',
  'tt-embedded-runtime-iframe-parking-lot',
  'tauritavern-perf-hud',
  'tt-startup-status-overlay',
  'tt-startup-failure',
]);
export const STYLE_ID = 'st-glass-dock-style';
export const SHADOW_STYLE_ATTR = 'data-st-dock-shadow-style';

export const defaultAppearance = {
  mode: 'auto',
  tintHex: '#ffffff',
  opacity: 0.68,
  blur: 22,
  accentHex: '#8b5e3c',
  radius: 22,
  columns: 3,
  orbShape: 'squircle', // 'squircle' | 'circle' | 'bookmark' | 'breathe' | 'bar'
  orbColorHex: '',      // 空字符串表示跟随外型默认色；设置后自定义悬浮球本体颜色
  orbScale: 1,          // 0.75 ~ 1.45 悬浮球本体缩放大小
  orbOpacity: 0.86,     // 0.25 ~ 1.0 悬浮球本体透明度
  orbCustomIcon: '',
  iconFrostStyle: 'off', // 'off' | 'mist' | 'frost' | 'crystal'
  iconFrostBlur: 0,      // 0 ~ 5 px 图标毛玻璃覆层高斯模糊度
  iconFrostOpacity: 0,   // 0 ~ 0.65 图标毛玻璃覆层雾白浓度
  iconSize: 46,          // 28 ~ 64 px 盒内图标大小
  iconShape: 'square',   // 'square' | 'diamond' | 'circle' | 'hexagram' | 'parallelogram'
};

export const ICON_SHAPES = [
  { id: 'square', label: '方形' },
  { id: 'diamond', label: '棱形' },
  { id: 'circle', label: '圆形' },
  { id: 'hexagram', label: '六芒星形' },
  { id: 'parallelogram', label: '平行四边形' },
];
export const ICON_FROST_PRESETS = [
  { id: 'off', label: '关闭', blur: 0, opacity: 0 },
  { id: 'mist', label: '轻雾', blur: 1.0, opacity: 0.16 },
  { id: 'frost', label: '柔霜', blur: 2.0, opacity: 0.30 },
  { id: 'crystal', label: '冰透', blur: 3.2, opacity: 0.42 },
];

export const defaultState = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  side: 'right',
  topRatio: 0.42,
  devicePositions: {},
  autoHide: true,
  autoCollapse: true,
  doubleTapWake: false,
  activeFolder: 'all',
  folders: [],
  itemFolders: {},
  itemSources: {}, // sig -> 'script' | 'extension'（自动识别，也可在编辑里手动切换）
  order: [],
  ignored: [],
  manualSelectors: [],
  customLabels: {},
  customIcons: {},
  rememberOnlyMode: true,
  hasCompletedFirstScan: false,
  lastHealVersion: '',
  savedBalls: {},
  itemModes: {},
  legacySigToId: {},
  relations: { categories: {}, tags: {}, favorites: [], recents: [] },
  customEntries: [],
  updateSource: DEFAULT_UPDATE_SOURCE,
  lastUpdateCheck: 0,
  appearance: { ...defaultAppearance },
};

export function sanitizeManualSelectors(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((sig) => {
    if (typeof sig !== 'string' || !sig) return false;
    if (/(le-block|st-local-editor|mes_text|mes_block)/i.test(sig)) return false;
    if (sig === 'div' || sig === 'span' || sig === 'p') return false;
    if (/\[txt=.*[，。！？；：“”‘’…,.!?;]/.test(sig)) return false;
    return true;
  });
}

export function sanitizePlainRecord(obj, maxEntries = 300) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  let count = 0;
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    out[key] = obj[key];
    if (++count >= maxEntries) break;
  }
  return out;
}

export function sanitizeUpdateSource(rawSource) {
  const s = String(rawSource || '').trim();
  if (!s || /^(?:https?:\/\/github\.com\/)?anian66\/Glass-Storage-Box-3\.0(?:\.git|\/)?$/i.test(s)) {
    return DEFAULT_UPDATE_SOURCE;
  }
  if (/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git|\/)?$/i.test(s)) {
    return s;
  }
  if (isAllowedUpdateUrl(s)) return s;
  return DEFAULT_UPDATE_SOURCE;
}

export function sanitizeAppearance(rawAp) {
  const ap = rawAp && typeof rawAp === 'object' && !Array.isArray(rawAp) ? rawAp : {};
  const validHex = (val, fallback) => (typeof val === 'string' && /^#[0-9a-f]{3,6}$/i.test(val.trim()) ? val.trim() : fallback);
  const numIn = (val, min, max, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  return {
    mode: ['auto', 'light', 'dark'].includes(ap.mode) ? ap.mode : defaultAppearance.mode,
    tintHex: validHex(ap.tintHex, defaultAppearance.tintHex),
    opacity: numIn(ap.opacity, 0.2, 0.95, defaultAppearance.opacity),
    blur: numIn(ap.blur, 2, 38, defaultAppearance.blur),
    accentHex: validHex(ap.accentHex, defaultAppearance.accentHex),
    radius: numIn(ap.radius, 10, 32, defaultAppearance.radius),
    columns: [3, 4, 5].includes(Number(ap.columns)) ? Number(ap.columns) : defaultAppearance.columns,
    orbShape: ['squircle', 'circle', 'bookmark', 'breathe', 'bar'].includes(ap.orbShape) ? ap.orbShape : defaultAppearance.orbShape,
    orbColorHex: typeof ap.orbColorHex === 'string' && /^#[0-9a-f]{3,6}$/i.test(ap.orbColorHex.trim()) ? ap.orbColorHex.trim() : '',
    orbScale: numIn(ap.orbScale, 0.75, 1.45, defaultAppearance.orbScale),
    orbOpacity: numIn(ap.orbOpacity, 0.25, 1, defaultAppearance.orbOpacity),
    orbCustomIcon: typeof ap.orbCustomIcon === 'string' && (isIdbIconRef(ap.orbCustomIcon) || isSafeImageUrl(ap.orbCustomIcon)) ? ap.orbCustomIcon : '',
    iconFrostStyle: ['off', 'mist', 'frost', 'crystal', 'custom'].includes(ap.iconFrostStyle) ? ap.iconFrostStyle : defaultAppearance.iconFrostStyle,
    iconFrostBlur: numIn(ap.iconFrostBlur, 0, 5, defaultAppearance.iconFrostBlur),
    iconFrostOpacity: numIn(ap.iconFrostOpacity, 0, 0.65, defaultAppearance.iconFrostOpacity),
    iconSize: numIn(ap.iconSize, 28, 64, defaultAppearance.iconSize),
    iconShape: ICON_SHAPES.some((s) => s.id === ap.iconShape) ? ap.iconShape : defaultAppearance.iconShape,
  };
}

export function resolveEffectiveIconShape(custom) {
  const globalShape = ICON_SHAPES.some((s) => s.id === state.appearance.iconShape)
    ? state.appearance.iconShape
    : defaultAppearance.iconShape;
if (!custom || !custom.shape || custom.shape === 'inherit') return globalShape;
  if (custom.shape === 'rounded' && !custom.shapeExplicit) return globalShape;
  return custom.shape;
}

export const ICON_IDB_NAME = 'st_glass_storage_box_icons_v1';
export const ICON_IDB_STORE = 'icons';
export const ICON_IDB_PREFIX = 'idb:';
export const ORB_ICON_IDB_KEY = 'orb';
export const iconDataUrlCache = new Map();

export function isIdbIconRef(val) {
  return typeof val === 'string' && val.startsWith(ICON_IDB_PREFIX) && val.length > ICON_IDB_PREFIX.length && val.length <= 260;
}

export function isBase64ImageDataUrl(val) {
  return typeof val === 'string' && /^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(val.trim());
}

export function getItemIconIdbKey(sig) {
  return `item:${sig}`;
}

export function openIconDb() {
  if (runtime.iconDbInstance) return Promise.resolve(runtime.iconDbInstance);
  if (runtime.iconDbPromise) return runtime.iconDbPromise;
  const idb = hostWin.indexedDB;
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  runtime.iconDbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db) => {
      if (settled) return;
      settled = true;
      if (openTimer) {
        try { hostWin.clearTimeout(openTimer); } catch (_) {}
        openTimer = null;
      }
      if (!db) runtime.iconDbPromise = null;
      resolve(db);
    };
    // iOS Safari 隐私模式 / 部分 WKWebView 下 indexedDB.open 可能无响应挂起，增加 1500ms 超时熔断降级
    let openTimer = hostWin.setTimeout(() => finish(null), 1500);
    try {
      const req = idb.open(ICON_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(ICON_IDB_STORE)) {
            db.createObjectStore(ICON_IDB_STORE);
          }
        } catch (_) {}
      };
      req.onsuccess = () => {
        const db = req.result;
        if (settled) {
          try { db.close(); } catch (_) {}
          return;
        }
        runtime.iconDbInstance = db;
        db.onclose = () => {
          if (runtime.iconDbInstance === db) {
            runtime.iconDbInstance = null;
            runtime.iconDbPromise = null;
          }
        };
        finish(db);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch (_) {
      finish(null);
    }
  });
  return runtime.iconDbPromise;
}

export async function saveIconToIdb(key, dataUrl) {
  if (!key || !isSafeImageUrl(dataUrl)) return false;
  iconDataUrlCache.set(key, dataUrl);
  const db = await openIconDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ICON_IDB_STORE, 'readwrite');
      tx.objectStore(ICON_IDB_STORE).put(dataUrl, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

export async function deleteIconFromIdb(key) {
  if (!key) return false;
  iconDataUrlCache.delete(key);
  const db = await openIconDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ICON_IDB_STORE, 'readwrite');
      tx.objectStore(ICON_IDB_STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

export async function loadAllIconsFromIdb() {
  const db = await openIconDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ICON_IDB_STORE, 'readonly');
      const store = tx.objectStore(ICON_IDB_STORE);
      const req = store.openCursor();
      req.onsuccess = (ev) => {
        const cursor = ev.target.result;
        if (cursor) {
          const k = String(cursor.key || '');
          const v = cursor.value;
          if (k && typeof v === 'string' && isSafeImageUrl(v)) {
            iconDataUrlCache.set(k, v);
          }
          cursor.continue();
        } else {
          resolve(true);
        }
      };
      req.onerror = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

export function resolveStoredIconUrl(rawVal) {
  if (typeof rawVal !== 'string' || !rawVal) return '';
  if (isIdbIconRef(rawVal)) {
    const key = rawVal.slice(ICON_IDB_PREFIX.length);
    const cached = iconDataUrlCache.get(key) || '';
    return cached && isSafeImageUrl(cached) ? cached : '';
  }
  return isSafeImageUrl(rawVal) ? rawVal : '';
}

export function resolveItemCustomIconUrl(sig, custom) {
  if (!custom || custom.type !== 'image') return '';
  if (typeof custom.iconKey === 'string' && custom.iconKey) {
    const cached = iconDataUrlCache.get(custom.iconKey) || '';
    if (cached && isSafeImageUrl(cached)) return cached;
  }
  if (typeof custom.dataUrl === 'string' && custom.dataUrl) {
    return resolveStoredIconUrl(custom.dataUrl);
  }
  const fallbackCached = iconDataUrlCache.get(getItemIconIdbKey(sig)) || '';
  return fallbackCached && isSafeImageUrl(fallbackCached) ? fallbackCached : '';
}

export async function hydrateAndMigrateIconsFromIdb() {
  try {
    await loadAllIconsFromIdb();
    let migrated = false;

    if (isBase64ImageDataUrl(state.appearance.orbCustomIcon)) {
      const rawOrb = state.appearance.orbCustomIcon;
      iconDataUrlCache.set(ORB_ICON_IDB_KEY, rawOrb);
      const ok = await saveIconToIdb(ORB_ICON_IDB_KEY, rawOrb);
      if (ok) {
        state.appearance.orbCustomIcon = `${ICON_IDB_PREFIX}${ORB_ICON_IDB_KEY}`;
        migrated = true;
      }
    }

    for (const [sig, cfg] of Object.entries(state.customIcons || {})) {
      if (!cfg || typeof cfg !== 'object') continue;
      if (cfg.type === 'image' && isBase64ImageDataUrl(cfg.dataUrl)) {
        const key = getItemIconIdbKey(sig);
        const rawData = cfg.dataUrl;
        iconDataUrlCache.set(key, rawData);
        const ok = await saveIconToIdb(key, rawData);
        if (ok) {
          cfg.iconKey = key;
          delete cfg.dataUrl;
          migrated = true;
        }
      }
    }

    if (migrated) {
      saveState(false);
    }

    if (!runtime.isCleanedUp) {
      hooks.renderOrbIcon?.();
      for (const item of dockedItems.values()) {
        if (state.customIcons[item.sig]?.type === 'image') {
          if (runtime.isOpen) hooks.renderItemIcon?.(item);
          else item.iconDirty = true;
        }
      }
    }
  } catch (_) {}
}

export function isSafeImageUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || s.length > 2 * 1024 * 1024) return false;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return true;
  if (/^(?:\/|\.\.?\/)[^\s"'<>]+$/.test(s)) return true;
  try {
    const u = new URL(s, hostWin.location?.href || 'https://localhost/');
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'blob:';
  } catch (_) {
    return false;
  }
}

export function normalizeLoadedState(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      return { ...defaultState, appearance: { ...defaultAppearance } };
    }
    const cleanFolders = Array.isArray(p.folders)
      ? p.folders
        .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
        .slice(0, 40)
        .map((f) => ({ id: f.id.slice(0, 40), name: f.name.trim().slice(0, 12) }))
      : [];
    const cleanOrder = Array.isArray(p.order) ? p.order.filter((s) => typeof s === 'string' && s.length <= 200) : [];
    const cleanIgnored = Array.isArray(p.ignored) ? p.ignored.filter((s) => typeof s === 'string' && s.length <= 200) : [];
    const cleanSavedBalls = sanitizePlainRecord(p.savedBalls);
    const rawDevPos = sanitizePlainRecord(p.devicePositions, 8);
    const cleanDevicePositions = {};
    for (const k of ['mobile', 'tablet', 'desktop']) {
      const dp = rawDevPos[k];
      if (dp && typeof dp === 'object') {
        cleanDevicePositions[k] = {
          side: dp.side === 'left' ? 'left' : 'right',
          topRatio: Number.isFinite(Number(dp.topRatio)) ? Math.max(0.02, Math.min(0.92, Number(dp.topRatio))) : defaultState.topRatio,
        };
      }
    }
    return {
      side: p.side === 'left' ? 'left' : 'right',
      topRatio: Number.isFinite(Number(p.topRatio)) ? Math.max(0.02, Math.min(0.92, Number(p.topRatio))) : defaultState.topRatio,
      devicePositions: cleanDevicePositions,
      autoHide: typeof p.autoHide === 'boolean' ? p.autoHide : defaultState.autoHide,
      autoCollapse: typeof p.autoCollapse === 'boolean' ? p.autoCollapse : defaultState.autoCollapse,
      doubleTapWake: typeof p.doubleTapWake === 'boolean' ? p.doubleTapWake : defaultState.doubleTapWake,
      activeFolder: typeof p.activeFolder === 'string' ? p.activeFolder.slice(0, 40) : 'all',
      folders: cleanFolders,
      itemFolders: sanitizePlainRecord(p.itemFolders),
      itemSources: sanitizePlainRecord(p.itemSources),
      order: cleanOrder,
      ignored: cleanIgnored,
      manualSelectors: sanitizeManualSelectors(p.manualSelectors),
      customLabels: sanitizePlainRecord(p.customLabels),
      customIcons: sanitizePlainRecord(p.customIcons),
      rememberOnlyMode: typeof p.rememberOnlyMode === 'boolean' ? p.rememberOnlyMode : true,
      hasCompletedFirstScan: Boolean(p.hasCompletedFirstScan || cleanOrder.length > 0 || Object.keys(cleanSavedBalls).length > 0),
      lastHealVersion: typeof p.lastHealVersion === 'string' ? p.lastHealVersion.slice(0, 24) : '',
      savedBalls: cleanSavedBalls,
      itemModes: sanitizePlainRecord(p.itemModes),
      legacySigToId: sanitizePlainRecord(p.legacySigToId, 500),
      relations: (p.relations && typeof p.relations === 'object' && !Array.isArray(p.relations))
        ? p.relations
        : { categories: {}, tags: {}, favorites: [], recents: [] },
      customEntries: Array.isArray(p.customEntries) ? p.customEntries.slice(0, 200) : [],
      updateSource: sanitizeUpdateSource(p.updateSource),
      lastUpdateCheck: Number.isFinite(Number(p.lastUpdateCheck)) ? Number(p.lastUpdateCheck) : 0,
      schemaVersion: Number.isInteger(Number(p.schemaVersion)) ? Number(p.schemaVersion) : CURRENT_SCHEMA_VERSION,
      appearance: sanitizeAppearance(p.appearance),
    };
}

export function loadState() {
  try {
    const res = loadMigratedState(hostWin.localStorage, STORAGE_KEY, normalizeLoadedState);
    return res.state;
  } catch (_) {
    return { ...defaultState, appearance: { ...defaultAppearance } };
  }
}

export const state = loadState();

export function updatePreHideStyles({ onlyDocked = false } = {}) {
  try {
    const knownIds = new Set();
    if (onlyDocked) {
      for (const item of dockedItems.values()) {
        const elId = item?.el?.id;
        if (!item?.hostId && elId && /^[A-Za-z_][A-Za-z0-9_-]{2,60}$/.test(elId) && !EXCLUDED_IDS.has(elId)) {
          knownIds.add(elId);
        }
      }
    } else {
      const allKnown = [...(state.order || []), ...(state.manualSelectors || [])];
      for (const sig of allKnown) {
        if (typeof sig !== 'string' || state.ignored.includes(sig)) continue;
        // 仅提取明确带 #id 且非 Shadow Host 的顶层安全 ID（如 button#living-japan-open / div#st-chatu8-fab）
        if (sig.startsWith('host#')) continue;
        const m = sig.match(/#([A-Za-z_][A-Za-z0-9_-]{2,60})$/);
        if (m && m[1] && !EXCLUDED_IDS.has(m[1]) && !/^stm-/i.test(m[1])) {
          knownIds.add(m[1]);
        }
      }
      for (const [sig, fp] of Object.entries(state.savedBalls || {})) {
        if (state.ignored.includes(sig) || !fp || fp.hostId) continue;
        if (fp.elementId && /^[A-Za-z_][A-Za-z0-9_-]{2,60}$/.test(fp.elementId) && !EXCLUDED_IDS.has(fp.elementId) && !/^stm-/i.test(fp.elementId)) {
          knownIds.add(fp.elementId);
        }
      }
    }
    if (knownIds.size === 0) {
      if (dom.preHideStyleEl && dom.preHideStyleEl.isConnected) dom.preHideStyleEl.remove();
      dom.preHideStyleEl = null;
      return;
    }
    if (!dom.preHideStyleEl || !dom.preHideStyleEl.isConnected) {
      const old = doc.getElementById(PREHIDE_STYLE_ID);
      if (old) old.remove();
      dom.preHideStyleEl = doc.createElement('style');
      dom.preHideStyleEl.id = PREHIDE_STYLE_ID;
      (doc.head || doc.documentElement).appendChild(dom.preHideStyleEl);
    }
    const selectors = Array.from(knownIds).map((id) => `#${id}:not([data-st-dock-open="1"]):not([data-st-dock-reparented="1"])`).join(',\n');
    dom.preHideStyleEl.textContent = `${selectors} { clip-path: inset(100%) !important; -webkit-clip-path: inset(100%) !important; pointer-events: none !important; }`;
  } catch (_) {}
}

export function getOwnScriptId() {
  try {
    if (typeof globalThis.getScriptId === 'function') return String(globalThis.getScriptId() || '');
  } catch (_) {}
  try {
    if (typeof hostWin.getScriptId === 'function') return String(hostWin.getScriptId() || '');
  } catch (_) {}
  return '';
}

export function syncStateToScriptVars() {
  if (runtime.scriptVarSyncTimer) hostWin.clearTimeout(runtime.scriptVarSyncTimer);
  runtime.scriptVarSyncTimer = hostWin.setTimeout(() => {
    runtime.scriptVarSyncTimer = null;
    try {
      const sid = getOwnScriptId();
      const replacer = typeof globalThis.replaceVariables === 'function' ? globalThis.replaceVariables : hostWin.replaceVariables;
      const getter = typeof globalThis.getVariables === 'function' ? globalThis.getVariables : hostWin.getVariables;
      if (!sid || typeof replacer !== 'function') return;
      const currentVars = typeof getter === 'function' ? (getter({ type: 'script', script_id: sid }) || {}) : {};
      replacer({
        ...currentVars,
        glass_dock_backup_v2: {
          savedBalls: state.savedBalls,
          order: state.order,
          ignored: state.ignored,
          manualSelectors: state.manualSelectors,
          itemModes: state.itemModes,
          rememberOnlyMode: state.rememberOnlyMode,
          hasCompletedFirstScan: state.hasCompletedFirstScan,
        },
      }, { type: 'script', script_id: sid });
    } catch (_) {}
  }, 450);
}

export function hydrateStateFromScriptVars() {
  try {
    if (Object.keys(state.savedBalls || {}).length > 0 || (state.order || []).length > 0) return false;
    const sid = getOwnScriptId();
    const getter = typeof globalThis.getVariables === 'function' ? globalThis.getVariables : hostWin.getVariables;
    if (!sid || typeof getter !== 'function') return false;
    const vars = getter({ type: 'script', script_id: sid });
    const bak = vars && vars.glass_dock_backup_v2;
    if (!bak || typeof bak !== 'object') return false;
    if (bak.savedBalls && typeof bak.savedBalls === 'object') state.savedBalls = sanitizePlainRecord(bak.savedBalls);
    if (Array.isArray(bak.order)) state.order = bak.order.filter((s) => typeof s === 'string' && s.length <= 200);
    if (Array.isArray(bak.ignored)) state.ignored = bak.ignored.filter((s) => typeof s === 'string' && s.length <= 200);
    if (Array.isArray(bak.manualSelectors)) state.manualSelectors = sanitizeManualSelectors(bak.manualSelectors);
    if (bak.itemModes && typeof bak.itemModes === 'object') state.itemModes = sanitizePlainRecord(bak.itemModes);
    if (typeof bak.rememberOnlyMode === 'boolean') state.rememberOnlyMode = bak.rememberOnlyMode;
    if (bak.hasCompletedFirstScan) state.hasCompletedFirstScan = true;
    saveState(false);
    return true;
  } catch (_) {
    return false;
  }
}

export function saveState(syncVars = true) {
  const res = writeJsonStorage(hostWin.localStorage, STORAGE_KEY, state);
  if (!res.ok && res.quotaExceeded && !runtime.hasWarnedStorageQuota) {
    runtime.hasWarnedStorageQuota = true;
    console.warn('[玻璃收纳盒] localStorage 存储空间已满，部分配置可能无法保存，建议清理冗余配置数据。', res.error);
  }
  if (syncVars) syncStateToScriptVars();
  eventBus.emit('state:saved', { syncVars });
}

// ==================== 预设功能图标库 ====================

let presetSvgUid = 0;
function nextSvgId(prefix) {
  presetSvgUid = (presetSvgUid + 1) % 1000000;
  return `${prefix}_${presetSvgUid}`;
}

export const PRESET_ICONS = {
  music: {
    label: '黑胶唱片',
    render(coverUrl = '') {
      const safeCover = isSafeImageUrl(coverUrl) ? coverUrl : '';
      const centerHtml = safeCover
        ? `<img class="st-vinyl-cover" src="${escapeAttr(safeCover)}" alt="" />`
        : `<span class="st-vinyl-label"></span>`;
      return `
        <div class="st-preset-icon st-preset-vinyl" aria-hidden="true">
          <div class="st-vinyl-disc">
            <div class="st-vinyl-grooves"></div>
            <div class="st-vinyl-center">${centerHtml}<span class="st-vinyl-hole"></span></div>
          </div>
          <div class="st-vinyl-arm"></div>
        </div>
      `;
    },
  },
  book: {
    label: '翻开的书',
    render() {
      const gid = nextSvgId('stBookBg');
      return `
        <div class="st-preset-icon st-preset-book" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <defs>
              <linearGradient id="${gid}" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#f7efe2"/>
                <stop offset="100%" stop-color="#e8d6bc"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#${gid})"/>
            <path d="M22 14.5C19.2 12.6 14.8 12.2 10.5 13.4V29.8C14.8 28.6 19.2 29 22 31C24.8 29 29.2 28.6 33.5 29.8V13.4C29.2 12.2 24.8 12.6 22 14.5Z" fill="#fffdf9" stroke="#8b5e3c" stroke-width="1.8" stroke-linejoin="round"/>
            <path d="M22 14.5V31" stroke="#b38867" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M13.8 17.5H18.5M13.8 21.2H18.5M13.8 24.8H17.2" stroke="#c4a484" stroke-width="1.4" stroke-linecap="round"/>
            <path d="M25.5 17.5H30.2M25.5 21.2H30.2M25.5 24.8H28.8" stroke="#c4a484" stroke-width="1.4" stroke-linecap="round"/>
            <path d="M27.8 12.8V19.6L29.5 18.2L31.2 19.6V13" fill="#d96b52"/>
          </svg>
        </div>
      `;
    },
  },
  forum: {
    label: '社区论坛',
    render() {
      const gid = nextSvgId('stForumBg');
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <defs>
              <linearGradient id="${gid}" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#6b9cff"/>
                <stop offset="100%" stop-color="#4e6ef2"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#${gid})"/>
            <path d="M11 15.5C11 13.567 12.567 12 14.5 12H26.5C28.433 12 30 13.567 30 15.5V22.5C30 24.433 28.433 26 26.5 26H19L14 29.8V26H14.5C12.567 26 11 24.433 11 22.5V15.5Z" fill="#ffffff"/>
            <circle cx="16.8" cy="19" r="1.5" fill="#4e6ef2"/>
            <circle cx="20.8" cy="19" r="1.5" fill="#4e6ef2"/>
            <circle cx="24.8" cy="19" r="1.5" fill="#4e6ef2"/>
            <path d="M31.5 19.5H32.5C33.88 19.5 35 20.62 35 22V27.2C35 28.58 33.88 29.7 32.5 29.7H31.8V32.4L28.5 29.7H23.5" stroke="rgba(255,255,255,0.88)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
      `;
    },
  },
  island: {
    label: '灵动岛',
    render() {
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <rect x="2" y="2" width="40" height="40" rx="12" fill="#18191e"/>
            <rect x="7" y="15.5" width="30" height="13" rx="6.5" fill="#2b2d36" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
            <circle cx="13.5" cy="22" r="3" fill="#7aa2ff"/>
            <rect x="20" y="19.5" width="2.2" height="5" rx="1.1" fill="#ffffff" opacity="0.7"/>
            <rect x="24" y="18" width="2.2" height="8" rx="1.1" fill="#ffffff"/>
            <rect x="28" y="20" width="2.2" height="4" rx="1.1" fill="#ffffff" opacity="0.75"/>
          </svg>
        </div>
      `;
    },
  },
  phone: {
    label: '手机终端',
    render() {
      const gid = nextSvgId('stPhoneBg');
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <defs>
              <linearGradient id="${gid}" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#e3eafc"/>
                <stop offset="100%" stop-color="#c3d2f8"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#${gid})"/>
            <rect x="13.5" y="8.5" width="17" height="27" rx="4" fill="#23262f" stroke="#ffffff" stroke-width="1.6"/>
            <rect x="19" y="11" width="6" height="1.6" rx="0.8" fill="#525866"/>
            <circle cx="22" cy="32.2" r="1.2" fill="#9ca3af"/>
          </svg>
        </div>
      `;
    },
  },
  game: {
    label: '娱乐游戏',
    render() {
      const gid = nextSvgId('stGameBg');
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <defs>
              <linearGradient id="${gid}" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#a18cd1"/>
                <stop offset="100%" stop-color="#7668c7"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#${gid})"/>
            <path d="M14.5 16.5H29.5C32.2 16.5 34 18.8 33.4 21.8L32.4 26.6C32 28.5 29.8 29.4 28.3 28.2L25.8 26.2H18.2L15.7 28.2C14.2 29.4 12 28.5 11.6 26.6L10.6 21.8C10 18.8 11.8 16.5 14.5 16.5Z" fill="#ffffff"/>
            <path d="M16.5 19.6V23.4M14.6 21.5H18.4" stroke="#7668c7" stroke-width="1.7" stroke-linecap="round"/>
            <circle cx="26.5" cy="20.5" r="1.2" fill="#e86f8c"/>
            <circle cx="29" cy="22.5" r="1.2" fill="#5b8def"/>
          </svg>
        </div>
      `;
    },
  },
  data: {
    label: '状态记忆',
    render() {
      const gid = nextSvgId('stDataBg');
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <defs>
              <linearGradient id="${gid}" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#56c7a8"/>
                <stop offset="100%" stop-color="#2c9e84"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#${gid})"/>
            <ellipse cx="22" cy="14.5" rx="9.5" ry="3.8" fill="#ffffff"/>
            <path d="M12.5 14.5V21.5C12.5 23.6 16.75 25.3 22 25.3C27.25 25.3 31.5 23.6 31.5 21.5V14.5" stroke="#ffffff" stroke-width="2"/>
            <path d="M12.5 21.5V28.5C12.5 30.6 16.75 32.3 22 32.3C27.25 32.3 31.5 30.6 31.5 28.5V21.5" stroke="#ffffff" stroke-width="2"/>
          </svg>
        </div>
      `;
    },
  },
  tool: {
    label: '工具设置',
    render() {
      return `
        <div class="st-preset-icon" aria-hidden="true">
          <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
            <rect x="2" y="2" width="40" height="40" rx="12" fill="#2d2926"/>
            <path d="M13 16H31M13 22H31M13 28H31" stroke="#e4c395" stroke-width="2" stroke-linecap="round"/>
            <circle cx="18" cy="16" r="2.4" fill="#2d2926" stroke="#e4c395" stroke-width="2"/>
            <circle cx="26" cy="22" r="2.4" fill="#2d2926" stroke="#e4c395" stroke-width="2"/>
            <circle cx="20" cy="28" r="2.4" fill="#2d2926" stroke="#e4c395" stroke-width="2"/>
          </svg>
        </div>
      `;
    },
  },
};

export const TINT_PRESETS = [
  { name: '霜白', hex: '#ffffff', mode: 'light', accent: '#8b5e3c' },
  { name: '暖杏', hex: '#fbf5ec', mode: 'light', accent: '#9a6b44' },
  { name: '樱雾', hex: '#fff0f5', mode: 'light', accent: '#d16b8c' },
  { name: '冰蓝', hex: '#eef6ff', mode: 'light', accent: '#4a7fd4' },
  { name: '薄荷', hex: '#eefaf4', mode: 'light', accent: '#369b7a' },
  { name: '暮紫', hex: '#f4f0ff', mode: 'light', accent: '#7c64d4' },
  { name: '曜黑', hex: '#1b1d26', mode: 'dark', accent: '#9db4ff' },
];

export const ORB_SHAPES = [
  { id: 'squircle', label: '圆角方形' },
  { id: 'circle', label: '圆形' },
  { id: 'bookmark', label: '清新水色书签体' },
  { id: 'breathe', label: '呼吸灯体' },
  { id: 'bar', label: '竖状粗线' },
];

// ==================== 基础工具 ====================

export function onTrackPointerType(e) {
  if (e && typeof e.pointerType === 'string' && e.pointerType) {
    runtime.lastUserPointerType = e.pointerType;
  }
}

export function isPrimaryTouchDevice() {
  try {
    const coarse = Boolean(hostWin.matchMedia && hostWin.matchMedia('(pointer: coarse)').matches);
    const fine = Boolean(hostWin.matchMedia && hostWin.matchMedia('(pointer: fine)').matches);
    if (coarse && !fine) return true;
    if (fine && !coarse) return false;
  } catch (_) {}
  return ('ontouchstart' in hostWin) && ((hostWin.navigator?.maxTouchPoints || 0) > 0);
}

export function getDeviceProfileKey() {
  const { vw } = getViewportSize();
  if (vw < 768) return 'mobile';
  if (vw < 1180 && (isPrimaryTouchDevice() || ((hostWin.navigator?.maxTouchPoints || 0) > 1))) return 'tablet';
  return 'desktop';
}

export function getActiveOrbPosition() {
  const profile = getDeviceProfileKey();
  const dp = state.devicePositions && state.devicePositions[profile];
  if (dp && (dp.side === 'left' || dp.side === 'right') && Number.isFinite(Number(dp.topRatio))) {
    return { side: dp.side, topRatio: Math.max(0.02, Math.min(0.92, Number(dp.topRatio))) };
  }
  return {
    side: state.side === 'left' ? 'left' : 'right',
    topRatio: Number.isFinite(Number(state.topRatio)) ? Math.max(0.02, Math.min(0.92, Number(state.topRatio))) : defaultState.topRatio,
  };
}

export function saveActiveOrbPosition(side, topRatio) {
  const cleanSide = side === 'left' ? 'left' : 'right';
  const cleanRatio = Number.isFinite(Number(topRatio)) ? Math.max(0.02, Math.min(0.92, Number(topRatio))) : defaultState.topRatio;
  state.side = cleanSide;
  state.topRatio = cleanRatio;
  if (!state.devicePositions || typeof state.devicePositions !== 'object') {
    state.devicePositions = {};
  }
  state.devicePositions[getDeviceProfileKey()] = { side: cleanSide, topRatio: cleanRatio };
}

export function getViewportSize() {
  const vv = hostWin.visualViewport;
  const vw = (vv && vv.width) ? Math.round(vv.width) : (hostWin.innerWidth || doc.documentElement.clientWidth || 390);
  const vh = (vv && vv.height) ? Math.round(vv.height) : (hostWin.innerHeight || doc.documentElement.clientHeight || 844);
  const offsetTop = (vv && vv.offsetTop) ? Math.round(vv.offsetTop) : 0;
  const offsetLeft = (vv && vv.offsetLeft) ? Math.round(vv.offsetLeft) : 0;
  return { vw, vh, offsetTop, offsetLeft };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(str) {
  return escapeHtml(str);
}

export function hexToRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, 'f').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function detectAutoMode() {
  try {
    const bg = hostWin.getComputedStyle(doc.body).backgroundColor || '';
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (match) {
      const lum = (0.299 * Number(match[1]) + 0.587 * Number(match[2]) + 0.114 * Number(match[3])) / 255;
      return lum > 0.55 ? 'light' : 'dark';
    }
  } catch (_) {}
  return hostWin.matchMedia && hostWin.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

export function getEffectiveMode() {
  if (state.appearance.mode === 'light' || state.appearance.mode === 'dark') {
    return state.appearance.mode;
  }
  const { r, g, b } = hexToRgb(state.appearance.tintHex);
  const tintLum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (state.appearance.tintHex.toLowerCase() !== '#ffffff') {
    return tintLum > 0.52 ? 'light' : 'dark';
  }
  return detectAutoMode();
}

