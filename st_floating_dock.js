/**
 * 玻璃收纳盒 v2.2.3 (SillyTavern 悬浮球 & 灵动岛双模毛玻璃收纳框架)
 * 适用环境：酒馆助手 (JS-Slash-Runner) 全局脚本
 * 核心特性：
 *  1. 固定脚本 ID，导入新版 JSON 直接覆盖升级旧版并保留个人配置
 *  2. 解决通过收纳盒触发部分脚本异常的问题（隔离事件冒泡避免触发点击外部自动关闭，异步保活可见窗口期）
 *  3. 解决使用脚本时悬浮窗被移出收纳盒的问题（脚本打开面板期间临时隐藏原悬浮球不再误判为卸载）
 *  4. 升级文件夹分类体验：点击文件夹芯片即时生效、标签实时显示数量、支持在空文件夹内一键归类现有悬浮窗
 *  5. 新增主收纳球 4 种外型：圆角方形、圆形、清新水色书签体、呼吸灯体
 */
(() => {
  'use strict';

  const hostWin = (() => {
    try {
      if (window.parent && window.parent !== window && window.parent.document) {
        return window.parent;
      }
    } catch (_) {}
    return window;
  })();
  const doc = hostWin.document;
  const myFrame = (() => {
    try {
      return window.frameElement || null;
    } catch (_) {
      return null;
    }
  })();

  // 若旧实例仍在运行，立即无损清理（支持酒馆助手覆盖替换与热重载）
  if (typeof hostWin.__stGlassDockCleanup === 'function') {
    try {
      hostWin.__stGlassDockCleanup();
    } catch (_) {}
  }

  const SCRIPT_VERSION = '2.2.3';
  const LEGACY_HOTPATCH_KEY = 'st_glass_storage_box_hotpatch_v1';
  const DEFAULT_UPDATE_SOURCE = 'anian66/glass-storage-box'; // 可填 GitHub 仓库（如 "用户名/仓库名"）或 manifest.json 直链
  const BUILTIN_CHANGELOG = [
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

  function compareSemver(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  const ALLOWED_UPDATE_HOSTS = new Set([
    'github.com',
    'raw.githubusercontent.com',
    'cdn.jsdelivr.net',
    'fastly.jsdelivr.net',
  ]);

  function isAllowedUpdateUrl(urlStr) {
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
  try {
    hostWin.localStorage.removeItem(LEGACY_HOTPATCH_KEY);
  } catch (_) {}

  const STORAGE_KEY = 'st_glass_storage_box_v4';
  const ROOT_ID = 'st-glass-dock-root';
  const STYLE_ID = 'st-glass-dock-style';
  const SHADOW_STYLE_ATTR = 'data-st-dock-shadow-style';

  const defaultAppearance = {
    mode: 'auto',
    tintHex: '#ffffff',
    opacity: 0.68,
    blur: 22,
    accentHex: '#8b5e3c',
    radius: 22,
    columns: 3,
    orbShape: 'squircle', // 'squircle' | 'circle' | 'bookmark' | 'breathe'
    orbColorHex: '',      // 空字符串表示跟随外型默认色；设置后自定义悬浮球本体颜色
    orbScale: 1,          // 0.75 ~ 1.45 悬浮球本体缩放大小
    orbOpacity: 0.86,     // 0.25 ~ 1.0 悬浮球本体透明度
    orbCustomIcon: '',
    iconFrostStyle: 'off', // 'off' | 'mist' | 'frost' | 'crystal'
    iconFrostBlur: 0,      // 0 ~ 5 px 图标毛玻璃覆层高斯模糊度
    iconFrostOpacity: 0,   // 0 ~ 0.65 图标毛玻璃覆层雾白浓度
    iconSize: 46,          // 28 ~ 64 px 盒内图标大小
  };

  const ICON_FROST_PRESETS = [
    { id: 'off', label: '关闭', blur: 0, opacity: 0 },
    { id: 'mist', label: '轻雾', blur: 1.0, opacity: 0.16 },
    { id: 'frost', label: '柔霜', blur: 2.0, opacity: 0.30 },
    { id: 'crystal', label: '冰透', blur: 3.2, opacity: 0.42 },
  ];

  const defaultState = {
    side: 'right',
    topRatio: 0.42,
    devicePositions: {},
    autoHide: true,
    autoCollapse: true,
    doubleTapWake: true,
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
    savedBalls: {},
    itemModes: {},
    updateSource: DEFAULT_UPDATE_SOURCE,
    lastUpdateCheck: 0,
    appearance: { ...defaultAppearance },
  };

  function sanitizeManualSelectors(list) {
    if (!Array.isArray(list)) return [];
    return list.filter((sig) => {
      if (typeof sig !== 'string' || !sig) return false;
      if (/(le-block|st-local-editor|mes_text|mes_block)/i.test(sig)) return false;
      if (sig === 'div' || sig === 'span' || sig === 'p') return false;
      if (/\[txt=.*[，。！？；：“”‘’…,.!?;]/.test(sig)) return false;
      return true;
    });
  }

  function sanitizePlainRecord(obj, maxEntries = 300) {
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

  function sanitizeUpdateSource(rawSource) {
    const s = String(rawSource || '').trim();
    if (!s) return DEFAULT_UPDATE_SOURCE;
    if (/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git|\/)?$/i.test(s)) {
      return s;
    }
    if (isAllowedUpdateUrl(s)) return s;
    return DEFAULT_UPDATE_SOURCE;
  }

  function sanitizeAppearance(rawAp) {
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
      orbShape: ['squircle', 'circle', 'bookmark', 'breathe'].includes(ap.orbShape) ? ap.orbShape : defaultAppearance.orbShape,
      orbColorHex: typeof ap.orbColorHex === 'string' && /^#[0-9a-f]{3,6}$/i.test(ap.orbColorHex.trim()) ? ap.orbColorHex.trim() : '',
      orbScale: numIn(ap.orbScale, 0.75, 1.45, defaultAppearance.orbScale),
      orbOpacity: numIn(ap.orbOpacity, 0.25, 1, defaultAppearance.orbOpacity),
      orbCustomIcon: typeof ap.orbCustomIcon === 'string' && (isIdbIconRef(ap.orbCustomIcon) || isSafeImageUrl(ap.orbCustomIcon)) ? ap.orbCustomIcon : '',
      iconFrostStyle: ['off', 'mist', 'frost', 'crystal', 'custom'].includes(ap.iconFrostStyle) ? ap.iconFrostStyle : defaultAppearance.iconFrostStyle,
      iconFrostBlur: numIn(ap.iconFrostBlur, 0, 5, defaultAppearance.iconFrostBlur),
      iconFrostOpacity: numIn(ap.iconFrostOpacity, 0, 0.65, defaultAppearance.iconFrostOpacity),
      iconSize: numIn(ap.iconSize, 28, 64, defaultAppearance.iconSize),
    };
  }

  const ICON_IDB_NAME = 'st_glass_storage_box_icons_v1';
  const ICON_IDB_STORE = 'icons';
  const ICON_IDB_PREFIX = 'idb:';
  const ORB_ICON_IDB_KEY = 'orb';
  const iconDataUrlCache = new Map();
  let iconDbPromise = null;
  let iconDbInstance = null;

  function isIdbIconRef(val) {
    return typeof val === 'string' && val.startsWith(ICON_IDB_PREFIX) && val.length > ICON_IDB_PREFIX.length && val.length <= 260;
  }

  function isBase64ImageDataUrl(val) {
    return typeof val === 'string' && /^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(val.trim());
  }

  function getItemIconIdbKey(sig) {
    return `item:${sig}`;
  }

  function openIconDb() {
    if (iconDbInstance) return Promise.resolve(iconDbInstance);
    if (iconDbPromise) return iconDbPromise;
    const idb = hostWin.indexedDB;
    if (!idb || typeof idb.open !== 'function') {
      return Promise.resolve(null);
    }
    iconDbPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db) => {
        if (settled) return;
        settled = true;
        if (openTimer) {
          try { hostWin.clearTimeout(openTimer); } catch (_) {}
          openTimer = null;
        }
        if (!db) iconDbPromise = null;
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
          iconDbInstance = db;
          db.onclose = () => {
            if (iconDbInstance === db) {
              iconDbInstance = null;
              iconDbPromise = null;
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
    return iconDbPromise;
  }

  async function saveIconToIdb(key, dataUrl) {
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

  async function deleteIconFromIdb(key) {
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

  async function loadAllIconsFromIdb() {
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

  function resolveStoredIconUrl(rawVal) {
    if (typeof rawVal !== 'string' || !rawVal) return '';
    if (isIdbIconRef(rawVal)) {
      const key = rawVal.slice(ICON_IDB_PREFIX.length);
      const cached = iconDataUrlCache.get(key) || '';
      return cached && isSafeImageUrl(cached) ? cached : '';
    }
    return isSafeImageUrl(rawVal) ? rawVal : '';
  }

  function resolveItemCustomIconUrl(sig, custom) {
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

  async function hydrateAndMigrateIconsFromIdb() {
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

      if (!isCleanedUp) {
        renderOrbIcon();
        for (const item of dockedItems.values()) {
          if (state.customIcons[item.sig]?.type === 'image') {
            if (isOpen) renderItemIcon(item);
            else item.iconDirty = true;
          }
        }
      }
    } catch (_) {}
  }

  function isSafeImageUrl(rawUrl) {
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

  function loadState() {
    try {
      const raw = hostWin.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState, appearance: { ...defaultAppearance } };
      const p = JSON.parse(raw);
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
        savedBalls: cleanSavedBalls,
        itemModes: sanitizePlainRecord(p.itemModes),
        updateSource: sanitizeUpdateSource(p.updateSource),
        lastUpdateCheck: Number.isFinite(Number(p.lastUpdateCheck)) ? Number(p.lastUpdateCheck) : 0,
        appearance: sanitizeAppearance(p.appearance),
      };
    } catch (_) {
      return { ...defaultState, appearance: { ...defaultAppearance } };
    }
  }

  let state = loadState();

  function updatePreHideStyles() {
    try {
      const knownIds = new Set();
      const allKnown = [...(state.order || []), ...(state.manualSelectors || [])];
      for (const sig of allKnown) {
        if (typeof sig !== 'string' || state.ignored.includes(sig)) continue;
        // 仅提取明确带 #id 且非 Shadow Host 的顶层安全 ID（如 button#living-japan-open / div#st-chatu8-fab）
        if (sig.startsWith('host#')) continue;
        const m = sig.match(/#([A-Za-z_][A-Za-z0-9_-]{2,60})$/);
        if (m && m[1] && !EXCLUDED_IDS.has(m[1])) {
          knownIds.add(m[1]);
        }
      }
      for (const [sig, fp] of Object.entries(state.savedBalls || {})) {
        if (state.ignored.includes(sig) || !fp || fp.hostId) continue;
        if (fp.elementId && /^[A-Za-z_][A-Za-z0-9_-]{2,60}$/.test(fp.elementId) && !EXCLUDED_IDS.has(fp.elementId)) {
          knownIds.add(fp.elementId);
        }
      }
      if (knownIds.size === 0) {
        if (preHideStyleEl && preHideStyleEl.isConnected) preHideStyleEl.remove();
        preHideStyleEl = null;
        return;
      }
      if (!preHideStyleEl || !preHideStyleEl.isConnected) {
        const old = doc.getElementById(PREHIDE_STYLE_ID);
        if (old) old.remove();
        preHideStyleEl = doc.createElement('style');
        preHideStyleEl.id = PREHIDE_STYLE_ID;
        (doc.head || doc.documentElement).appendChild(preHideStyleEl);
      }
      const selectors = Array.from(knownIds).map((id) => `#${id}:not([data-st-dock-open="1"]):not([data-st-dock-reparented="1"])`).join(',\n');
      preHideStyleEl.textContent = `${selectors} { clip-path: inset(100%) !important; -webkit-clip-path: inset(100%) !important; }`;
    } catch (_) {}
  }

  let scriptVarSyncTimer = null;
  function getOwnScriptId() {
    try {
      if (typeof getScriptId === 'function') return String(getScriptId() || '');
    } catch (_) {}
    try {
      if (typeof hostWin.getScriptId === 'function') return String(hostWin.getScriptId() || '');
    } catch (_) {}
    return '';
  }

  function syncStateToScriptVars() {
    if (scriptVarSyncTimer) hostWin.clearTimeout(scriptVarSyncTimer);
    scriptVarSyncTimer = hostWin.setTimeout(() => {
      scriptVarSyncTimer = null;
      try {
        const sid = getOwnScriptId();
        const replacer = typeof replaceVariables === 'function' ? replaceVariables : hostWin.replaceVariables;
        const getter = typeof getVariables === 'function' ? getVariables : hostWin.getVariables;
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

  function hydrateStateFromScriptVars() {
    try {
      if (Object.keys(state.savedBalls || {}).length > 0 || (state.order || []).length > 0) return false;
      const sid = getOwnScriptId();
      const getter = typeof getVariables === 'function' ? getVariables : hostWin.getVariables;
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

  let hasWarnedStorageQuota = false;
  function saveState(syncVars = true) {
    try {
      hostWin.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      if (!hasWarnedStorageQuota && (err?.name === 'QuotaExceededError' || err?.code === 22)) {
        hasWarnedStorageQuota = true;
        console.warn('[玻璃收纳盒] localStorage 存储空间已满，部分配置可能无法保存，建议清理冗余配置数据。', err);
      }
    }
    if (syncVars) syncStateToScriptVars();
  }

  // ==================== 预设功能图标库 ====================

  const PRESET_ICONS = {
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
        return `
          <div class="st-preset-icon st-preset-book" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
              <defs>
                <linearGradient id="stBookBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#f7efe2"/>
                  <stop offset="100%" stop-color="#e8d6bc"/>
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#stBookBg)"/>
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
        return `
          <div class="st-preset-icon" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
              <defs>
                <linearGradient id="stForumBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#6b9cff"/>
                  <stop offset="100%" stop-color="#4e6ef2"/>
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#stForumBg)"/>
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
        return `
          <div class="st-preset-icon" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
              <defs>
                <linearGradient id="stPhoneBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#e3eafc"/>
                  <stop offset="100%" stop-color="#c3d2f8"/>
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#stPhoneBg)"/>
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
        return `
          <div class="st-preset-icon" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
              <defs>
                <linearGradient id="stGameBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#a18cd1"/>
                  <stop offset="100%" stop-color="#7668c7"/>
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#stGameBg)"/>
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
        return `
          <div class="st-preset-icon" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="42" height="42" fill="none">
              <defs>
                <linearGradient id="stDataBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#56c7a8"/>
                  <stop offset="100%" stop-color="#2c9e84"/>
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#stDataBg)"/>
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

  const TINT_PRESETS = [
    { name: '霜白', hex: '#ffffff', mode: 'light', accent: '#8b5e3c' },
    { name: '暖杏', hex: '#fbf5ec', mode: 'light', accent: '#9a6b44' },
    { name: '樱雾', hex: '#fff0f5', mode: 'light', accent: '#d16b8c' },
    { name: '冰蓝', hex: '#eef6ff', mode: 'light', accent: '#4a7fd4' },
    { name: '薄荷', hex: '#eefaf4', mode: 'light', accent: '#369b7a' },
    { name: '暮紫', hex: '#f4f0ff', mode: 'light', accent: '#7c64d4' },
    { name: '曜黑', hex: '#1b1d26', mode: 'dark', accent: '#9db4ff' },
  ];

  const ORB_SHAPES = [
    { id: 'squircle', label: '圆角方形' },
    { id: 'circle', label: '圆形' },
    { id: 'bookmark', label: '清新水色书签体' },
    { id: 'breathe', label: '呼吸灯体' },
  ];

  const EXCLUDED_IDS = new Set([
    ROOT_ID,
    'top-bar',
    'top-settings-holder',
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
  ]);

  const EXCLUDED_TAGS = new Set([
    'SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'IFRAME', 'HTML', 'HEAD', 'BODY', 'TEMPLATE',
    'INPUT', 'TEXTAREA', 'SELECT', 'FORM', 'P', 'ARTICLE', 'PRE', 'CODE', 'DIALOG', 'AUDIO', 'VIDEO',
  ]);

  const EXCLUDED_ROLES = new Set([
    'dialog', 'alertdialog', 'status', 'alert', 'log', 'tooltip', 'menu', 'listbox', 'textbox', 'separator', 'slider',
  ]);

  const FORBIDDEN_ANCESTOR_SELECTOR = [
    `#${ROOT_ID}`,
    '#chat',
    '#form_sheld',
    '#send_form',
    '#top-bar',
    '#top-settings-holder',
    '#left-nav-panel',
    '#right-nav-panel',
    '#dialogue_popup',
    '#shadow_popup',
    '#toast-container',
    '#extensions_settings',
    '#extensions_settings2',
    '.mes',
    '.mes_block',
    '.mes_text',
    '.st-local-editor-container',
    '.le-block',
    '.edge-panel-root',
    '.capture-mode-overlay',
    '#capture-mode-overlay',
    '.captured-balls-container',
    '.swal2-container',
    '.popup',
    '.drawer-content',
    '[data-st-dock-ignore="true"]',
  ].join(',');

  const EXCLUDED_TOKEN_RE = /(drawer-content|toast|toastr|swal|sweet-alert|banner|context-?menu|backdrop|inline-?edit|local-?edit|partial-?edit|le-block|mes_text|mes_block|resize-handle|page-nav|edge-panel-root|capture-mode-overlay|captured-balls-container)/i;

  const ACTION_BTN_TEXT_RE = /^(×|✕|✖|x|close|关闭|取消|确认|保存|确定|ok|cancel)$/i;

  // 原生 CSS 选择器定向直查（<0.3ms，不遍历全 DOM）：捕获深层嵌套在扩展根容器内的悬浮球/FAB/灵动岛
  const TARGETED_FLOATING_SELECTOR = [
    '[style*="position: fixed" i]',
    '[style*="position:fixed" i]',
    '[id*="fab" i]',
    '[id*="float" i]',
    '[id*="ball" i]',
    '[id*="island" i]',
    '[id*="orb" i]',
    '[id*="bubble" i]',
    '[id*="pet" i]',
    '[id*="mascot" i]',
    '[id*="toggle" i]',
    '[id*="trigger" i]',
    '[class*="fab" i]',
    '[class*="float-btn" i]',
    '[class*="floating-btn" i]',
    '[class*="floating-ball" i]',
    '[class*="float-ball" i]',
    '[class*="floating-widget" i]',
    '[class*="rd-island" i]',
    '[class*="launcher" i]',
    '[id*="preset" i]',
    '[id*="editor" i]',
    '[class*="floating" i]',
    '[class~="fixed"]',
    '[data-floating]',
  ].join(',');

  // 已收纳项：sig -> { sig, el, slotEl, stageEl, labelEl, isIsland, autoPreset, hostId, expandedOpen }
  const dockedItems = new Map();
  const releasedElements = new Map();
  const injectedShadowRoots = new Set();
  const containerObservers = new Map();
  const elementStyleObservers = new Map();
  const extraObservers = [];
  const watchedExtRoots = new WeakSet();
  let preHideStyleEl = null;
  const PREHIDE_STYLE_ID = 'st-glass-dock-prehide-style';
  let isBatchDocking = false;

  let isOpen = false;
  let isSortMode = false;
  let isPickMode = false;
  let pickSessionCount = 0;
  let pickSuppressUntil = 0;
  let isSettingsOpen = false;
  let isUpdatesOpen = false;
  let isDiagOpen = false;
  let editingSig = null;
  let updatesViewEl = null;
  let diagViewEl = null;
  let diagBtn = null;
  let verPillBtn = null;
  const DIAG_MAX_ERRORS = 25;
  const diagRuntimeErrors = [];
  let lastDiagResult = null;

  function recordDiagError(code, scope, message, err = null, extra = null) {
    try {
      const stack = err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : '';
      const errMsg = err && err.message ? String(err.message) : String(message || 'Unknown error');
      const entry = {
        time: new Date().toISOString(),
        code: String(code || 'ERR_RUNTIME_EXCEPTION'),
        scope: String(scope || 'dock'),
        message: errMsg.slice(0, 260),
        stack: stack.slice(0, 800),
        extra: extra || null,
      };
      diagRuntimeErrors.push(entry);
      if (diagRuntimeErrors.length > DIAG_MAX_ERRORS) {
        diagRuntimeErrors.splice(0, diagRuntimeErrors.length - DIAG_MAX_ERRORS);
      }
      syncDiagBadge();
    } catch (_) {}
  }

  function onDiagWinError(ev) {
    if (isCleanedUp) return;
    try {
      const msg = ev?.message || 'Script error';
      const file = ev?.filename || '';
      const loc = file ? `${file}:${ev?.lineno || 0}:${ev?.colno || 0}` : '';
      recordDiagError('ERR_PAGE_RUNTIME', 'window.error', msg, ev?.error || null, { location: loc });
    } catch (_) {}
  }

  function onDiagRejection(ev) {
    if (isCleanedUp) return;
    try {
      const reason = ev?.reason;
      const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
      recordDiagError('ERR_PROMISE_REJECTION', 'unhandledrejection', msg, reason instanceof Error ? reason : null);
    } catch (_) {}
  }

  function syncDiagBadge() {
    if (!diagBtn) return;
    const hasErr = diagRuntimeErrors.length > 0 || Boolean(lastDiagResult && lastDiagResult.issues.some((x) => x.severity === 'error'));
    const hasWarn = Boolean(lastDiagResult && lastDiagResult.issues.some((x) => x.severity === 'warn'));
    diagBtn.classList.toggle('has-diag-error', hasErr);
    diagBtn.classList.toggle('has-diag-warn', !hasErr && hasWarn);
  }
  let updateCheckTimer = null;

  const managedTimers = new Set();
  const externalEventCleanups = [];
  function setManagedTimeout(fn, delay) {
    const id = hostWin.setTimeout(() => {
      managedTimers.delete(id);
      if (!isCleanedUp) fn();
    }, delay);
    managedTimers.add(id);
    return id;
  }

  let updateRuntime = {
    status: 'idle', // idle | checking | up-to-date | available | error | unconfigured
    latestVersion: SCRIPT_VERSION,
    latestSha: '',
    message: '点击「检查更新」查看最新版本与更新公告（实际更新由 SillyTavern 原生扩展管理完成）。',
    changelog: BUILTIN_CHANGELOG,
    checkedAt: 0,
  };
  let isScanning = false;
  let isCleanedUp = false;
  let idleTimer = null;
  let scanTimer = null;
  let heartbeatTimer = null;
  let pickHintTimer = null;
  let bodyObserver = null;
  let htmlObserver = null;
  let frameObserver = null;

  // ==================== 基础工具 ====================

  let lastUserPointerType = '';
  function onTrackPointerType(e) {
    if (e && typeof e.pointerType === 'string' && e.pointerType) {
      lastUserPointerType = e.pointerType;
    }
  }

  function isPrimaryTouchDevice() {
    try {
      const coarse = Boolean(hostWin.matchMedia && hostWin.matchMedia('(pointer: coarse)').matches);
      const fine = Boolean(hostWin.matchMedia && hostWin.matchMedia('(pointer: fine)').matches);
      if (coarse && !fine) return true;
      if (fine && !coarse) return false;
    } catch (_) {}
    return ('ontouchstart' in hostWin) && ((hostWin.navigator?.maxTouchPoints || 0) > 0);
  }

  function getDeviceProfileKey() {
    const { vw } = getViewportSize();
    if (vw < 768) return 'mobile';
    if (vw < 1180 && (isPrimaryTouchDevice() || ((hostWin.navigator?.maxTouchPoints || 0) > 1))) return 'tablet';
    return 'desktop';
  }

  function getActiveOrbPosition() {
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

  function saveActiveOrbPosition(side, topRatio) {
    const cleanSide = side === 'left' ? 'left' : 'right';
    const cleanRatio = Number.isFinite(Number(topRatio)) ? Math.max(0.02, Math.min(0.92, Number(topRatio))) : defaultState.topRatio;
    state.side = cleanSide;
    state.topRatio = cleanRatio;
    if (!state.devicePositions || typeof state.devicePositions !== 'object') {
      state.devicePositions = {};
    }
    state.devicePositions[getDeviceProfileKey()] = { side: cleanSide, topRatio: cleanRatio };
  }

  function getViewportSize() {
    const vv = hostWin.visualViewport;
    const vw = (vv && vv.width) ? Math.round(vv.width) : (hostWin.innerWidth || doc.documentElement.clientWidth || 390);
    const vh = (vv && vv.height) ? Math.round(vv.height) : (hostWin.innerHeight || doc.documentElement.clientHeight || 844);
    const offsetTop = (vv && vv.offsetTop) ? Math.round(vv.offsetTop) : 0;
    const offsetLeft = (vv && vv.offsetLeft) ? Math.round(vv.offsetLeft) : 0;
    return { vw, vh, offsetTop, offsetLeft };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#ffffff').replace('#', '').trim();
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, 'f').slice(0, 6);
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function detectAutoMode() {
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

  function getEffectiveMode() {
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

  function applyAppearanceVars() {
    if (!rootEl) return;
    const ap = state.appearance;
    const mode = getEffectiveMode();
    const { r, g, b } = hexToRgb(ap.tintHex);
    const opacity = Math.max(0.2, Math.min(0.95, Number(ap.opacity) || 0.68));
    const strongOpacity = Math.min(0.96, opacity + 0.14);
    const blur = Math.max(2, Math.min(38, Number(ap.blur) || 22));
    const radius = Math.max(10, Math.min(32, Number(ap.radius) || 22));
    const cols = [3, 4, 5].includes(Number(ap.columns)) ? Number(ap.columns) : 3;
    const acc = hexToRgb(ap.accentHex || '#8b5e3c');
    const orbShape = ORB_SHAPES.some((s) => s.id === ap.orbShape) ? ap.orbShape : 'squircle';
    const orbScale = Math.max(0.75, Math.min(1.45, Number(ap.orbScale) || 1));
    const orbOpacity = Math.max(0.25, Math.min(1, Number(ap.orbOpacity) || 0.86));
    const iconFrostBlur = Math.max(0, Math.min(5, Number(ap.iconFrostBlur) || 0));
    const iconFrostOpacity = Math.max(0, Math.min(0.65, Number(ap.iconFrostOpacity) || 0));
    const iconSize = Math.max(28, Math.min(64, Number(ap.iconSize) || 46));
    const hasIconFrost = iconFrostBlur > 0.05 || iconFrostOpacity > 0.01;

    rootEl.setAttribute('data-theme', mode);
    rootEl.setAttribute('data-cols', String(cols));
    rootEl.setAttribute('data-icon-frost', hasIconFrost ? 'on' : 'off');
    rootEl.style.setProperty('--dock-bg', `rgba(${r}, ${g}, ${b}, ${opacity.toFixed(2)})`);
    rootEl.style.setProperty('--dock-bg-strong', `rgba(${r}, ${g}, ${b}, ${strongOpacity.toFixed(2)})`);
    rootEl.style.setProperty('--dock-blur', `${blur}px`);
    rootEl.style.setProperty('--dock-radius', `${radius}px`);
    rootEl.style.setProperty('--dock-cols', String(cols));
    rootEl.style.setProperty('--dock-accent', ap.accentHex || '#8b5e3c');
    rootEl.style.setProperty('--dock-accent-rgb', `${acc.r}, ${acc.g}, ${acc.b}`);
    rootEl.style.setProperty('--dock-accent-soft', `rgba(${acc.r}, ${acc.g}, ${acc.b}, 0.15)`);

    // 图标毛玻璃覆层变量
    rootEl.style.setProperty('--icon-frost-blur', `${iconFrostBlur.toFixed(1)}px`);
    rootEl.style.setProperty('--icon-frost-hi', `${Math.min(0.78, iconFrostOpacity + 0.14).toFixed(2)}`);
    rootEl.style.setProperty('--icon-frost-lo', `${Math.max(0, iconFrostOpacity * 0.52).toFixed(2)}`);
    rootEl.style.setProperty('--icon-frost-rim', `${Math.min(0.88, iconFrostOpacity + 0.32).toFixed(2)}`);
    rootEl.style.setProperty('--icon-frost-border', `${Math.min(0.72, iconFrostOpacity + 0.22).toFixed(2)}`);
    rootEl.style.setProperty('--dock-icon-size', `${iconSize}px`);
    rootEl.style.setProperty('--dock-icon-scale', (iconSize / 46).toFixed(3));

    // 主悬浮球本体尺寸、透明度与自定义颜色
    rootEl.style.setProperty('--orb-scale', orbScale.toFixed(2));
    rootEl.style.setProperty('--orb-opacity', orbOpacity.toFixed(2));

    if (orbEl) {
      orbEl.dataset.shape = orbShape;
      const customOrbHex = String(ap.orbColorHex || '').trim();
      if (/^#[0-9a-f]{3,6}$/i.test(customOrbHex)) {
        const oc = hexToRgb(customOrbHex);
        const lum = (0.299 * oc.r + 0.587 * oc.g + 0.114 * oc.b) / 255;
        const hiR = Math.min(255, oc.r + 36);
        const hiG = Math.min(255, oc.g + 36);
        const hiB = Math.min(255, oc.b + 36);
        orbEl.dataset.customColor = 'true';
        orbEl.style.setProperty('--orb-custom-bg', `linear-gradient(150deg, rgba(${hiR}, ${hiG}, ${hiB}, 0.92), rgba(${oc.r}, ${oc.g}, ${oc.b}, 0.84))`);
        orbEl.style.setProperty('--orb-custom-fg', lum > 0.56 ? '#1f2937' : '#ffffff');
      } else {
        delete orbEl.dataset.customColor;
        orbEl.style.removeProperty('--orb-custom-bg');
        orbEl.style.removeProperty('--orb-custom-fg');
      }
      positionOrb();
    }

    renderOrbIcon();
  }

  function watchDockedElementStyle(el) {
    if (!el || el.nodeType !== 1 || elementStyleObservers.has(el)) return;
    try {
      let winStart = 0;
      let hitCount = 0;
      let rafScheduled = false;
      const obs = new MutationObserver(() => {
        if (isCleanedUp || !el.isConnected || isDiagOpen) return;
        const now = Date.now();
        if (now - winStart > 500) {
          winStart = now;
          hitCount = 1;
        } else {
          hitCount++;
          if (hitCount > 12) {
            // 频率熔断：防止与第三方插件的 MutationObserver / 滚动样式写入陷入死循环卡死页面
            try { obs.disconnect(); } catch (_) {}
            elementStyleObservers.delete(el);
            const sig = el.dataset?.stDockSig || el.id || el.tagName;
            recordDiagError(
              'ERR_STYLE_OBSERVER_LOOP',
              'watchDockedElementStyle',
              `检测到「${sig}」高频修改样式（500ms 内 >12 次），已自动熔断样式守护防止页面卡死`,
              null,
              { sig, tag: el.tagName, id: el.id || '' }
            );
            return;
          }
        }
        if (rafScheduled) return;
        rafScheduled = true;
        hostWin.requestAnimationFrame(() => {
          rafScheduled = false;
          if (isCleanedUp || !el.isConnected || isDiagOpen || elementStyleObservers.get(el) !== obs) return;
          const sig = el.dataset?.stDockSig;
          const item = sig ? dockedItems.get(sig) : null;
          if (!item || item.el !== el || item.expandedOpen || item.isDispatchingClick) return;
          // 展开检测在 rAF 异步执行，避免在 MutationObserver 微任务中触发同步回流；内部写入后立即 takeRecords() 消除自激
          if (isElementExpandedPanel(el)) {
            item.expandedOpen = true;
            item.collapseMissCount = 0;
            item.expandGraceUntil = Date.now() + 900;
            unparkEl(el);
            try { obs.takeRecords(); } catch (_) {}
            return;
          }
          const curClip = el.style?.getPropertyValue?.('clip-path') || '';
          const curPrio = el.style?.getPropertyPriority?.('clip-path') || '';
          if (curClip !== 'inset(100%)' || curPrio !== 'important' || el.getAttribute('data-st-dock-parked') !== '1') {
            el.removeAttribute('data-st-dock-open');
            el.classList.add('st-dock-parked');
            el.setAttribute('data-st-dock-parked', '1');
            try {
              el.style.setProperty('clip-path', 'inset(100%)', 'important');
              el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
              el.style.setProperty('pointer-events', 'none', 'important');
            } catch (_) {}
            try { obs.takeRecords(); } catch (_) {}
          }
        });
      });
      obs.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'data-st-dock-parked'] });
      elementStyleObservers.set(el, obs);
    } catch (_) {}
  }

  function watchDockedContainer(el) {
    watchDockedElementStyle(el);
    const parent = el?.parentNode;
    if (!parent || parent === doc.body || parent === doc.documentElement) return;
    if (containerObservers.has(parent)) return;
    try {
      const hostId = parent.host ? parent.host.id || '' : '';
      const obs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (!m.addedNodes || m.addedNodes.length === 0) continue;
          for (const added of m.addedNodes) {
            if (!added || added.nodeType !== 1) continue;
            const sig = getElementSignature(added, hostId);
            if (sig && dockedItems.has(sig)) {
              dockElement(added, false, { hostId });
            }
          }
        }
      });
      obs.observe(parent, { childList: true, subtree: false });
      containerObservers.set(parent, obs);
    } catch (_) {}
  }

  const savedInlineClipMap = new WeakMap();

  function parkEl(el) {
    if (!el || el.nodeType !== 1) return;
    ensureParkedStyleInRoot(el);
    watchDockedContainer(el);
    if (!savedInlineClipMap.has(el)) {
      savedInlineClipMap.set(el, {
        clip: el.style?.getPropertyValue?.('clip-path') || '',
        clipPrio: el.style?.getPropertyPriority?.('clip-path') || '',
        wkClip: el.style?.getPropertyValue?.('-webkit-clip-path') || '',
        wkClipPrio: el.style?.getPropertyPriority?.('-webkit-clip-path') || '',
        pe: el.style?.getPropertyValue?.('pointer-events') || '',
        pePrio: el.style?.getPropertyPriority?.('pointer-events') || '',
      });
    }
    el.removeAttribute('data-st-dock-open');
    el.classList.add('st-dock-parked');
    el.setAttribute('data-st-dock-parked', '1');
    try {
      // 内联 !important 优先级高于一切样式表规则（含 all: initial !important），同时禁用已隐藏原位的幽灵触控误触（不影响程序派发 dispatchEvent）
      el.style.setProperty('clip-path', 'inset(100%)', 'important');
      el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
    } catch (_) {}
    try { elementStyleObservers.get(el)?.takeRecords?.(); } catch (_) {}
  }

  function unparkEl(el) {
    if (!el || el.nodeType !== 1) return;
    el.classList.remove('st-dock-parked');
    el.removeAttribute('data-st-dock-parked');
    el.setAttribute('data-st-dock-open', '1');
    try {
      const prev = savedInlineClipMap.get(el);
      savedInlineClipMap.delete(el);
      if (prev && prev.clip) {
        el.style.setProperty('clip-path', prev.clip, prev.clipPrio);
      } else {
        el.style.removeProperty('clip-path');
      }
      if (prev && prev.wkClip) {
        el.style.setProperty('-webkit-clip-path', prev.wkClip, prev.wkClipPrio);
      } else {
        el.style.removeProperty('-webkit-clip-path');
      }
      if (prev && prev.pe) {
        el.style.setProperty('pointer-events', prev.pe, prev.pePrio);
      } else {
        el.style.removeProperty('pointer-events');
      }
    } catch (_) {}
    try { elementStyleObservers.get(el)?.takeRecords?.(); } catch (_) {}
  }

  function isElParked(el) {
    if (!el || el.nodeType !== 1) return false;
    return el.classList.contains('st-dock-parked') || el.getAttribute('data-st-dock-parked') === '1' || el.getAttribute('data-st-dock-reparented') === '1';
  }

  // ==================== v2.0 双模智能适配引擎（原生直移 + 样式代理锁 + 拖拽免疫） ====================

  const LOCKED_STYLE_PROPS = [
    'position', 'top', 'left', 'right', 'bottom',
    'z-index', 'zIndex', 'transform',
    'margin', 'margin-top', 'marginTop', 'margin-left', 'marginLeft', 'margin-right', 'marginRight', 'margin-bottom', 'marginBottom',
  ];
  const LOCKED_STYLE_SET = new Set(LOCKED_STYLE_PROPS.map((p) => p.toLowerCase()));
  const styleProxyBypass = new WeakSet();
  const styleProxyCleanupMap = new WeakMap();
  const dragNeutralizerMap = new WeakMap();
  const nativeReparentMetaMap = new WeakMap();
  let uiAbortController = null;
  let isInternalReparenting = false;

  function withStyleProxyBypass(el, fn) {
    styleProxyBypass.add(el);
    try {
      return fn();
    } finally {
      styleProxyBypass.delete(el);
    }
  }

  function installStyleProxyLock(el) {
    if (!el || !el.style || styleProxyCleanupMap.has(el)) return;
    const st = el.style;
    const origSetProp = typeof st.setProperty === 'function' ? st.setProperty.bind(st) : null;
    const origRemProp = typeof st.removeProperty === 'function' ? st.removeProperty.bind(st) : null;
    const definedKeys = [];

    try {
      if (origSetProp) {
        st.setProperty = function (prop, val, prio) {
          if (!styleProxyBypass.has(el) && LOCKED_STYLE_SET.has(String(prop || '').toLowerCase())) {
            return;
          }
          return origSetProp(prop, val, prio);
        };
      }
      if (origRemProp) {
        st.removeProperty = function (prop) {
          if (!styleProxyBypass.has(el) && LOCKED_STYLE_SET.has(String(prop || '').toLowerCase())) {
            return '';
          }
          return origRemProp(prop);
        };
      }

      const camelProps = ['position', 'top', 'left', 'right', 'bottom', 'zIndex', 'transform', 'margin'];
      for (const prop of camelProps) {
        const cssProp = prop === 'zIndex' ? 'z-index' : prop;
        try {
          Object.defineProperty(st, prop, {
            configurable: true,
            enumerable: true,
            get() {
              return origSetProp ? st.getPropertyValue(cssProp) : '';
            },
            set(v) {
              if (!styleProxyBypass.has(el)) return;
              if (origSetProp) origSetProp(cssProp, String(v ?? ''), 'important');
            },
          });
          definedKeys.push(prop);
        } catch (_) {}
      }
    } catch (_) {}

    styleProxyCleanupMap.set(el, () => {
      try {
        for (const k of definedKeys) {
          try { delete st[k]; } catch (_) {}
        }
        try { delete st.setProperty; } catch (_) {}
        try { delete st.removeProperty; } catch (_) {}
      } catch (_) {}
    });
  }

  function removeStyleProxyLock(el) {
    const cleaner = styleProxyCleanupMap.get(el);
    if (cleaner) {
      cleaner();
      styleProxyCleanupMap.delete(el);
    }
  }

  function installDragNeutralizer(el) {
    if (!el || dragNeutralizerMap.has(el)) return false;
    let hadDraggable = false;
    try {
      const jq = hostWin.$ || window.$;
      if (typeof jq === 'function') {
        const $el = jq(el);
        if ($el && typeof $el.data === 'function' && $el.data('ui-draggable') && typeof $el.draggable === 'function') {
          $el.draggable('disable');
          hadDraggable = true;
        }
      }
    } catch (_) {}

    let pointerActive = false;
    let downX = 0;
    let downY = 0;
    const getPt = (e) => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
      return { x: Number(t?.clientX) || 0, y: Number(t?.clientY) || 0 };
    };
    const onDown = (e) => {
      pointerActive = true;
      const pt = getPt(e);
      downX = pt.x;
      downY = pt.y;
    };
    const onUp = () => { pointerActive = false; };
    const onBlockDrag = (e) => {
      if (e.type === 'dragstart') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (pointerActive) {
        const pt = getPt(e);
        if (Math.hypot(pt.x - downX, pt.y - downY) > 6) {
          e.stopPropagation();
        }
      }
    };

    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('mousedown', onDown, true);
    el.addEventListener('touchstart', onDown, { capture: true, passive: true });
    hostWin.addEventListener('pointerup', onUp, true);
    hostWin.addEventListener('pointercancel', onUp, true);
    hostWin.addEventListener('mouseup', onUp, true);
    hostWin.addEventListener('touchend', onUp, true);
    hostWin.addEventListener('touchcancel', onUp, true);
    hostWin.addEventListener('blur', onUp, false);
    el.addEventListener('dragstart', onBlockDrag, true);
    el.addEventListener('mousemove', onBlockDrag, true);
    el.addEventListener('touchmove', onBlockDrag, { capture: true, passive: true });
    el.addEventListener('pointermove', onBlockDrag, true);

    dragNeutralizerMap.set(el, {
      hadDraggable,
      cleanup() {
        el.removeEventListener('pointerdown', onDown, true);
        el.removeEventListener('mousedown', onDown, true);
        el.removeEventListener('touchstart', onDown, true);
        hostWin.removeEventListener('pointerup', onUp, true);
        hostWin.removeEventListener('pointercancel', onUp, true);
        hostWin.removeEventListener('mouseup', onUp, true);
        hostWin.removeEventListener('touchend', onUp, true);
        hostWin.removeEventListener('touchcancel', onUp, true);
        hostWin.removeEventListener('blur', onUp, false);
        el.removeEventListener('dragstart', onBlockDrag, true);
        el.removeEventListener('mousemove', onBlockDrag, true);
        el.removeEventListener('touchmove', onBlockDrag, true);
        el.removeEventListener('pointermove', onBlockDrag, true);
        if (hadDraggable) {
          try {
            const jq = hostWin.$ || window.$;
            if (typeof jq === 'function') {
              const $el = jq(el);
              if ($el && typeof $el.draggable === 'function') $el.draggable('enable');
            }
          } catch (_) {}
        }
      },
    });
    return hadDraggable;
  }

  function removeDragNeutralizer(el) {
    const rec = dragNeutralizerMap.get(el);
    if (rec) {
      rec.cleanup();
      dragNeutralizerMap.delete(el);
    }
  }

  function hasFrameworkVdomMarker(el) {
    if (!el || el.nodeType !== 1) return false;
    const checkNode = (n) => {
      if (!n) return false;
      if (n.tagName && n.tagName.includes('-')) return true;
      if (n.hasAttribute && (n.hasAttribute('data-v-app') || n.hasAttribute('data-reactroot') || n.hasAttribute('x-data'))) return true;
      try {
        for (const k of Object.keys(n)) {
          if (/^(__reactFiber|__reactProps|__reactContainer|__vueParentComponent|__vue__|__vnode|_vtc|__svelte|__ngContext__|_x_dataStack|_\$litPart\$|\$\$click|__k$)/.test(k)) {
            return true;
          }
        }
      } catch (_) {}
      return false;
    };
    if (checkNode(el)) return true;
    const p = el.parentElement;
    if (p && p !== doc.body && p !== doc.documentElement) {
      if (p.id === 'app' || p.id === 'root' || checkNode(p)) return true;
    }
    return false;
  }

  function hasEmbeddedPopupOrPanel(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.children && el.children.length > 8) return true;
    if (hasLargeVisibleChild(el, 0)) return true;
    try {
      if (el.querySelector && el.querySelector('[role="dialog"], [aria-modal="true"], [class*="panel" i], [class*="modal" i], [class*="drawer" i], [class*="popup" i]')) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  const REPARENT_BREAKER_WINDOW_MS = 1000;
  const REPARENT_BREAKER_MAX_OPS = 6;
  const reparentFreqMap = new Map();
  const reparentTrippedSigs = new Set();

  function drainReparentObserverRecords() {
    try { bodyObserver?.takeRecords?.(); } catch (_) {}
    try { htmlObserver?.takeRecords?.(); } catch (_) {}
    for (const obs of containerObservers.values()) {
      try { obs?.takeRecords?.(); } catch (_) {}
    }
    for (const obs of extraObservers) {
      try { obs?.takeRecords?.(); } catch (_) {}
    }
  }

  function checkReparentCircuitBreaker(sig, scope, el) {
    if (!sig || isCleanedUp) return false;
    if (reparentTrippedSigs.has(sig)) return true;
    const now = Date.now();
    let rec = reparentFreqMap.get(sig);
    if (!rec || now - rec.winStart > REPARENT_BREAKER_WINDOW_MS) {
      rec = { winStart: now, count: 1 };
      reparentFreqMap.set(sig, rec);
      return false;
    }
    rec.count += 1;
    if (rec.count > REPARENT_BREAKER_MAX_OPS) {
      reparentTrippedSigs.add(sig);
      state.itemModes[sig] = 'mirror';
      saveState();
      recordDiagError(
        'ERR_REPARENT_LOOP',
        scope,
        `检测到「${sig}」节点搬移频率过高（${REPARENT_BREAKER_WINDOW_MS}ms 内 >${REPARENT_BREAKER_MAX_OPS} 次），已触发熔断并自动降级为镜像代理模式`,
        null,
        { sig, tag: el?.tagName || '', id: el?.id || '' }
      );
      return true;
    }
    return false;
  }

  function shouldUseNativeReparent(el, sig, hostId = '', isIsland = false, autoPreset = null) {
    if (reparentTrippedSigs.has(sig)) return false;
    const userMode = state.itemModes && state.itemModes[sig];
    if (userMode === 'mirror') return false;

    const custom = state.customIcons && state.customIcons[sig];
    const hasCustomOverlayIcon =
      (custom && (custom.type === 'image' || custom.type === 'preset')) ||
      (isIsland && autoPreset && PRESET_ICONS[autoPreset] && (!custom || custom.type !== 'native'));
    if (hasCustomOverlayIcon) return false;

    // Shadow DOM 节点不可跨根直移（会丢失 Shadow 内部样式表）
    if (hostId || (el.getRootNode && el.getRootNode() !== doc)) return false;
    // Canvas / Video 像素级桌宠（如 st-chatu8-fab 视频模式外壳带 pointer-events: none）必须保持镜像代理
    if (el.id === 'st-chatu8-fab' || el.tagName === 'CANVAS' || el.tagName === 'VIDEO') return false;
    if (el.querySelector && el.querySelector('video, canvas')) return false;

    // 球与面板合一的复合容器不可直移，防止弹出面板被 46px 图标格裁切（优先于旧配置）
    if (hasEmbeddedPopupOrPanel(el)) return false;

    if (userMode === 'reparent') return true;

    // 自动模式安全护栏：
    // 1. React / Vue / Svelte / Angular 等 VDOM 托管节点不直移，防止框架 removeChild 报错
    if (hasFrameworkVdomMarker(el)) return false;
    // 4. 位于带 ID 父容器（如 #living-japan-floating-control / #sheld / #movingDivs）内的子节点不直移，防止祖先作用域 CSS 失效
    const p = el.parentElement;
    if (p && p !== doc.body && p !== doc.documentElement) {
      if (p.id || (p.className && typeof p.className === 'string' && p.className.trim())) {
        return false;
      }
    }
    return true;
  }

  function mountNativeReparent(item) {
    const { el, stageEl, sig } = item;
    if (!el || !stageEl || !el.isConnected) return false;
    if (checkReparentCircuitBreaker(sig, 'mountNativeReparent', el)) {
      item.dockMode = 'mirror';
      parkEl(el);
      if (isOpen) renderItemIcon(item);
      else item.iconDirty = true;
      return false;
    }

    // 无论之前是否带停泊标记，直移前一律彻底清除停泊类/属性与内联 clip-path/pointer-events，防止盒内隐身或无法点击
    if (isElParked(el) || el.hasAttribute('data-st-dock-parked') || el.classList.contains('st-dock-parked')) {
      unparkEl(el);
    }
    el.removeAttribute('data-st-dock-parked');
    el.classList.remove('st-dock-parked');
    try {
      if (el.style.getPropertyValue('clip-path') === 'inset(100%)') el.style.removeProperty('clip-path');
      if (el.style.getPropertyValue('-webkit-clip-path') === 'inset(100%)') el.style.removeProperty('-webkit-clip-path');
      if (el.style.getPropertyValue('pointer-events') === 'none') el.style.removeProperty('pointer-events');
    } catch (_) {}
    const sObs = elementStyleObservers.get(el);
    if (sObs) {
      try { sObs.disconnect(); } catch (_) {}
      elementStyleObservers.delete(el);
    }

    let origW = 44;
    let origH = 44;
    try {
      const rect = el.getBoundingClientRect();
      origW = Math.max(20, Math.min(160, rect.width || 44));
      origH = Math.max(20, Math.min(160, rect.height || 44));
    } catch (_) {}

    const record = {
      originalParent: el.parentNode,
      originalNextSibling: el.nextSibling,
      originalCssText: el.style ? el.style.cssText : '',
      origW,
      origH,
    };
    item.reparentRecord = record;
    nativeReparentMetaMap.set(el, record);

    const maxBox = 44;
    const scale = Math.min(maxBox / origW, maxBox / origH, 1);

    const custom = state.customIcons[sig];
    stageEl.dataset.shape = custom?.shape || 'rounded';
    stageEl.classList.add('is-native-reparent');
    stageEl.innerHTML = '';

    const wrap = doc.createElement('div');
    wrap.className = 'st-dock-native-wrap';
    wrap.style.width = `${origW}px`;
    wrap.style.height = `${origH}px`;
    wrap.style.setProperty('--native-base-scale', scale.toFixed(3));

    isInternalReparenting = true;
    try {
      wrap.appendChild(el);
      stageEl.appendChild(wrap);
    } finally {
      drainReparentObserverRecords();
      isInternalReparenting = false;
    }

    el.setAttribute('data-st-dock-reparented', '1');
    withStyleProxyBypass(el, () => {
      try {
        el.style.setProperty('position', 'relative', 'important');
        el.style.setProperty('top', 'auto', 'important');
        el.style.setProperty('left', 'auto', 'important');
        el.style.setProperty('right', 'auto', 'important');
        el.style.setProperty('bottom', 'auto', 'important');
        el.style.setProperty('margin', '0', 'important');
        el.style.setProperty('z-index', 'auto', 'important');
        el.style.setProperty('transform', 'none', 'important');
      } catch (_) {}
    });

    installStyleProxyLock(el);
    installDragNeutralizer(el);
    item.dockMode = 'reparent';
    item.iconDirty = false;
    return true;
  }

  function unmountNativeReparent(item) {
    const { el, stageEl, reparentRecord } = item;
    if (!el || !reparentRecord) return;
    if (!isCleanedUp && checkReparentCircuitBreaker(item.sig, 'unmountNativeReparent', el)) {
      // 熔断触发后记录并阻止后续反复直移；若当前节点仍在槽位内则完成本次安全归位
      if (!stageEl || !stageEl.contains(el)) return;
    }

    removeDragNeutralizer(el);
    removeStyleProxyLock(el);
    el.removeAttribute('data-st-dock-reparented');

    try {
      if (el.style) el.style.cssText = reparentRecord.originalCssText || '';
    } catch (_) {}

    isInternalReparenting = true;
    try {
      const { originalParent, originalNextSibling } = reparentRecord;
      if (originalParent && originalParent.isConnected) {
        if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
          originalParent.insertBefore(el, originalNextSibling);
        } else {
          originalParent.appendChild(el);
        }
      } else if (doc.body) {
        doc.body.appendChild(el);
      }
    } catch (_) {
      try { doc.body.appendChild(el); } catch (__) {}
    } finally {
      drainReparentObserverRecords();
      isInternalReparenting = false;
    }

    if (stageEl) {
      stageEl.classList.remove('is-native-reparent');
    }
    nativeReparentMetaMap.delete(el);
    item.reparentRecord = null;
  }

  function switchItemDockMode(item, targetMode) {
    if (!item || !item.el || !item.el.isConnected) return;
    if (targetMode === 'reparent') {
      reparentTrippedSigs.delete(item.sig);
      reparentFreqMap.delete(item.sig);
    }
    state.itemModes[item.sig] = targetMode;
    saveState();

    const wantReparent = shouldUseNativeReparent(item.el, item.sig, item.hostId, item.isIsland, item.autoPreset);
    if (wantReparent && item.dockMode !== 'reparent') {
      mountNativeReparent(item);
    } else if (!wantReparent && item.dockMode === 'reparent') {
      unmountNativeReparent(item);
      item.dockMode = 'mirror';
      parkEl(item.el);
      renderItemIcon(item);
    }
  }

  // ==================== v2.0 四维指纹记忆与精准恢复引擎 ====================

  function cssEscapeSimple(str) {
    const s = String(str || '');
    if (hostWin.CSS && typeof hostWin.CSS.escape === 'function') {
      return hostWin.CSS.escape(s);
    }
    return s.replace(/([\\!"#$%&'()*+,./:;<=>?@[\]^`{|}~\s])/g, '\\$1');
  }

  const GENERIC_UTILITY_CLASS_RE = /^(fixed|absolute|relative|sticky|flex|inline-flex|grid|block|inline-block|hidden|visible|rounded|rounded-.*|shadow|shadow-.*|border|border-.*|bg-.*|text-.*|p-\d.*|px-.*|py-.*|m-\d.*|w-\d.*|h-\d.*|z-\d.*|items-.*|justify-.*|gap-.*|cursor-.*|transition.*|duration-.*|opacity-.*|fa|fas|far|fab|fa-solid|fa-regular|fa-brands|btn|button|icon|menu_button)$/i;

  function extractElementImgToken(el) {
    try {
      const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
      if (!img) return '';
      const src = String(img.getAttribute('src') || img.currentSrc || '');
      if (!src) return '';
      if (src.startsWith('data:')) return src.slice(0, 48);
      const extMatch = src.match(/\/scripts\/extensions\/(?:third-party\/)?([^?#]+)/i);
      if (extMatch && extMatch[1]) return extMatch[1].slice(0, 80);
      return src.split('?')[0].split('/').slice(-2).join('/').slice(0, 64);
    } catch (_) {
      return '';
    }
  }

  function buildBallFingerprint(el, sig, hostId = '', sourceType = 'extension') {
    if (!el || el.nodeType !== 1) return null;
    const scriptId = el.getAttribute('script_id') || el.closest?.('[script_id]')?.getAttribute?.('script_id') || '';
    const elementId = el.id || '';
    const classes = Array.from(el.classList || [])
      .filter((c) => c && !c.startsWith('st-dock-') && !/^(active|open|hover|focus|show|hide|visible|hidden|dragging|is-|has-|mobile|desktop|tablet|touch|ios|ipad|android|mac|win|compact|narrow|wide|dark|light|day|night|sp-day|sp-night|sp-forced-day|sp-forced-night)$/i.test(c) && !/^(is-|has-)/i.test(c))
      .slice(0, 5);
    const stableClasses = classes.filter((c) => !GENERIC_UTILITY_CLASS_RE.test(c)).slice(0, 3);
    const chosenClasses = stableClasses.length > 0 ? stableClasses : classes.slice(0, 3);
    const classSelector = chosenClasses.length > 0 ? `.${chosenClasses.map(cssEscapeSimple).join('.')}` : '';
    const title = (el.getAttribute('title') || el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 24) || '').trim();
    const imgToken = extractElementImgToken(el);
    return {
      sig,
      tag: el.tagName.toLowerCase(),
      scriptId,
      elementId,
      classes: chosenClasses,
      classSelector,
      title,
      imgToken,
      hostId: hostId || '',
      sourceType: sourceType || 'extension',
    };
  }

  function findInShadowRoot(sr, fp, hostId) {
    if (!sr) return null;
    if (fp.elementId) {
      const byId = sr.getElementById ? sr.getElementById(fp.elementId) : sr.querySelector(`#${cssEscapeSimple(fp.elementId)}`);
      if (byId && !isHardForbiddenZone(byId)) return byId;
    }
    if (fp.classSelector) {
      try {
        const list = Array.from(sr.querySelectorAll(fp.classSelector)).filter((n) => !isHardForbiddenZone(n));
        if (list.length === 1) return list[0];
        for (const cand of list) {
          if (getElementSignature(cand, hostId) === fp.sig) return cand;
        }
      } catch (_) {}
    }
    for (const sc of Array.from(sr.children || [])) {
      if (getElementSignature(sc, hostId) === fp.sig) return sc;
      for (const gsc of Array.from(sc.children || [])) {
        if (getElementSignature(gsc, hostId) === fp.sig) return gsc;
      }
    }
    return null;
  }

  function findElementByFingerprint(fp) {
    if (!fp) return null;
    // 1. Shadow DOM 宿主直查（含已知 hostId 及无 ID Shadow 宿主兜底扫描）
    if (fp.hostId) {
      const host = doc.getElementById(fp.hostId);
      const found = findInShadowRoot(host && host.shadowRoot, fp, fp.hostId);
      if (found) return found;
    }

    // 2. 精确 ID 直查（O(1)）
    if (fp.elementId && !EXCLUDED_IDS.has(fp.elementId)) {
      const byId = doc.getElementById(fp.elementId);
      if (byId && !isHardForbiddenZone(byId)) return byId;
    }

    // 3. 酒馆助手 script_id 属性直查
    if (fp.scriptId) {
      try {
        const byScript = doc.querySelector(`[script_id="${cssEscapeSimple(fp.scriptId)}"]`);
        if (byScript && !isHardForbiddenZone(byScript)) return byScript;
      } catch (_) {}
    }

    // 4. 稳定类名选择器（完整组合 -> 单类名逐级降级）+ 签名/标题/图标校验
    const matchFromList = (list) => {
      if (list.length === 0) return null;
      if (list.length === 1) return list[0];
      for (const cand of list) {
        if (getElementSignature(cand) === fp.sig) return cand;
      }
      if (fp.imgToken) {
        for (const cand of list) {
          if (extractElementImgToken(cand) === fp.imgToken) return cand;
        }
      }
      if (fp.title) {
        for (const cand of list) {
          const ct = (cand.getAttribute('title') || cand.getAttribute('aria-label') || (cand.textContent || '').trim()).trim();
          if (ct && (ct === fp.title || ct.startsWith(fp.title.slice(0, 8)))) return cand;
        }
      }
      return null;
    };

    if (fp.classSelector) {
      try {
        const list = Array.from(doc.querySelectorAll(fp.classSelector)).filter((n) => !isHardForbiddenZone(n) && !isElParked(n));
        const hit = matchFromList(list);
        if (hit) return hit;
      } catch (_) {}
    }

    if (Array.isArray(fp.classes) && fp.classes.length > 0) {
      for (const cls of fp.classes) {
        if (!cls || GENERIC_UTILITY_CLASS_RE.test(cls)) continue;
        try {
          const list = Array.from(doc.querySelectorAll(`.${cssEscapeSimple(cls)}`)).filter((n) => !isHardForbiddenZone(n) && !isElParked(n));
          const hit = matchFromList(list);
          if (hit) return hit;
        } catch (_) {}
      }
    }

    // 6. 动态 ID / 哈希类名插件兜底：按稳定 title / aria-label 匹配
    if (fp.title && fp.title.length >= 2) {
      try {
        const escapedTitle = cssEscapeSimple(fp.title);
        const byTitle = doc.querySelectorAll(`[title="${escapedTitle}"], [aria-label="${escapedTitle}"]`);
        for (const cand of byTitle) {
          if (!cand || isHardForbiddenZone(cand) || isElParked(cand)) continue;
          const pos = hostWin.getComputedStyle(cand).position;
          if (pos === 'fixed' || pos === 'sticky' || (cand.parentElement && hostWin.getComputedStyle(cand.parentElement).position === 'fixed')) {
            return cand;
          }
        }
      } catch (_) {}
    }

    // 7. 无 ID 的 Shadow DOM 宿主兜底遍历
    try {
      for (const child of Array.from(doc.body?.children || [])) {
        if (child && child.shadowRoot && child.id !== ROOT_ID) {
          const found = findInShadowRoot(child.shadowRoot, fp, child.id || '');
          if (found) return found;
        }
      }
    } catch (_) {}

    return null;
  }

  function isSavedBallCoveredByDocked(sig, fp) {
    if (dockedItems.has(sig)) return true;
    if (!fp || dockedItems.size === 0) return false;
    const fpId = typeof fp.elementId === 'string' ? fp.elementId : '';
    let fpEl = null;
    if (fpId) {
      try { fpEl = doc.getElementById(fpId); } catch (_) { fpEl = null; }
    }
    for (const item of dockedItems.values()) {
      const el = item?.el;
      if (!el || !el.isConnected) continue;
      if (fpId && el.id === fpId) return true;
      if (fpEl && (fpEl === el || fpEl.contains(el) || el.contains(fpEl))) return true;
    }
    return false;
  }

  function hasPendingRememberedBalls() {
    const entries = Object.entries(state.savedBalls || {});
    if (entries.length === 0) return false;
    for (const [sig, fp] of entries) {
      if (!state.ignored.includes(sig) && !isSavedBallCoveredByDocked(sig, fp)) return true;
    }
    return false;
  }

  const RESTORE_COOLDOWN_MS = 300;
  let isRestoringRemembered = false;
  let restoreRanThisFrame = false;
  let restoreScheduledRaf = false;
  let lastRestoreRunAt = 0;

  function scheduleRestoreRememberedBalls() {
    if (isCleanedUp || restoreScheduledRaf || !hasPendingRememberedBalls()) return;
    restoreScheduledRaf = true;
    hostWin.requestAnimationFrame(() => {
      restoreScheduledRaf = false;
      if (!isCleanedUp) restoreRememberedBalls();
    });
  }

  function restoreRememberedBalls({ force = false } = {}) {
    if (isCleanedUp || isRestoringRemembered) return 0;
    const now = Date.now();
    if (!force && (restoreRanThisFrame || (now - lastRestoreRunAt < RESTORE_COOLDOWN_MS))) {
      return 0;
    }
    const entries = Object.entries(state.savedBalls || {});
    if (entries.length === 0) return 0;

    isRestoringRemembered = true;
    restoreRanThisFrame = true;
    lastRestoreRunAt = now;
    hostWin.requestAnimationFrame(() => {
      restoreRanThisFrame = false;
    });

    let pending = 0;
    const beforeCount = dockedItems.size;
    isBatchDocking = true;
    try {
      const matchedCandidates = [];
      for (const [sig, fp] of entries) {
        if (!fp || state.ignored.includes(sig) || isSavedBallCoveredByDocked(sig, fp)) continue;
        let found = findElementByFingerprint(fp);
        // 若旧指纹指向复合面板外层容器（如 div#living-japan-floating-control），自动下钻至其内部显式触发按钮（如 button#living-japan-open）
        let effectiveSig = sig;
        if (found && found.isConnected && found.tagName === 'DIV' && hasEmbeddedPopupOrPanel(found)) {
          try {
            const innerTrigger = found.querySelector('button[id*="open" i], button[id*="fab" i], button[id*="toggle" i]');
            if (innerTrigger && isCandidateVisible(innerTrigger) && !isHardForbiddenZone(innerTrigger)) {
              const tSig = getElementSignature(innerTrigger, fp.hostId || '');
              if (tSig) {
                found = innerTrigger;
                effectiveSig = tSig;
              }
            }
          } catch (_) {}
        }
        if (found && found.isConnected && !isElParked(found) && found.getAttribute('data-st-dock-reparented') !== '1') {
          matchedCandidates.push({ sig: effectiveSig, fp, el: found });
        } else {
          pending++;
        }
      }
      // 若多个已记住指纹在本轮命中了互为父子包含关系的 DOM 节点（如外层复合容器与内层真实按钮），优先收纳内层精准按钮，跳过外层容器
      const filteredCandidates = matchedCandidates.filter((cand) => {
        return !matchedCandidates.some((other) => other !== cand && other.el !== cand.el && cand.el.contains(other.el));
      });
      for (const { sig, fp, el: found } of filteredCandidates) {
        if (isSavedBallCoveredByDocked(sig, fp)) continue;
        const ok = dockElement(found, false, { hostId: fp.hostId || '', forceSourceType: fp.sourceType || '', fromRestore: true, preferredSig: sig });
        if (!ok && !isSavedBallCoveredByDocked(sig, fp)) pending++;
      }
    } finally {
      isBatchDocking = false;
      isRestoringRemembered = false;
    }
    if (dockedItems.size !== beforeCount) {
      saveState();
      updatePreHideStyles();
      updateCounts();
      if (isOpen) flushDirtyIcons();
    }
    return pending;
  }

  function isElementReparented(el) {
    return Boolean(el && el.nodeType === 1 && el.getAttribute('data-st-dock-reparented') === '1');
  }


  function ensureParkedStyleInRoot(el) {
    const root = el.getRootNode?.();
    if (!root || root === doc) return;
    if (root.querySelector && root.querySelector(`style[${SHADOW_STYLE_ATTR}]`)) return;
    try {
      const st = doc.createElement('style');
      st.setAttribute(SHADOW_STYLE_ATTR, 'true');
      st.textContent = `.st-dock-parked, [data-st-dock-parked="1"] { clip-path: inset(100%) !important; -webkit-clip-path: inset(100%) !important; }`;
      root.appendChild(st);
      injectedShadowRoots.add(root);
    } catch (_) {}
  }

  function isHardForbiddenZone(el) {
    if (!el || el.nodeType !== 1) return true;
    if (EXCLUDED_TAGS.has(el.tagName)) return true;
    if (el.id && EXCLUDED_IDS.has(el.id)) return true;
    if (el.getAttribute('data-st-dock-ignore') === 'true' || el.hasAttribute('data-st-dock-ignore')) return true;
    const ownSid = getOwnScriptId();
    if (ownSid && el.getAttribute('script_id') === ownSid) return true;
    if (el.isContentEditable) return true;

    try {
      if (el.closest && el.closest(FORBIDDEN_ANCESTOR_SELECTOR)) return true;
    } catch (_) {}

    const rootNode = el.getRootNode?.();
    if (rootNode && rootNode.host) {
      try {
        if (rootNode.host.closest && rootNode.host.closest(FORBIDDEN_ANCESTOR_SELECTOR)) return true;
      } catch (_) {}
    }

    if (el.querySelector && el.querySelector('.st-local-editor-container, .le-block')) {
      return true;
    }

    return false;
  }

  function containsEditableInput(el) {
    if (!el || el.nodeType !== 1 || !el.querySelector) return false;
    return Boolean(el.querySelector('textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable="true"], [contenteditable=""]'));
  }

  function isForbiddenZone(el) {
    if (isHardForbiddenZone(el)) return true;
    if (containsEditableInput(el)) return true;
    return false;
  }

  function hasVisualIcon(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'IMG' || el.tagName === 'SVG' || el.tagName === 'CANVAS') return true;
    if (el.querySelector && el.querySelector('img, svg, canvas, i, [class*="icon"], [class*="fa-"]')) return true;
    try {
      const cs = hostWin.getComputedStyle(el);
      if (cs && cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    } catch (_) {}
    return false;
  }

  function isTextHeavyContent(el) {
    const visibleText = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
    const maxLen = hasVisualIcon(el) ? 48 : 26;
    if (visibleText.length > maxLen) return true;
    const withoutVer = visibleText.replace(/v?\d+(?:\.\d+)+/gi, '');
    if (withoutVer.length > 8 && /[，。！？；：“”‘’…,.!?;]/.test(withoutVer)) return true;
    return false;
  }

  function isExcludedElement(el) {
    if (isForbiddenZone(el)) return true;
    if (el.getAttribute('aria-modal') === 'true') return true;

    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role && EXCLUDED_ROLES.has(role)) return true;

    const idAndCls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
    if (EXCLUDED_TOKEN_RE.test(idAndCls)) return true;

    const txt = (el.textContent || '').trim();
    if (txt && ACTION_BTN_TEXT_RE.test(txt) && !el.querySelector('img')) return true;

    return false;
  }

  function getElementSignature(el, hostId = '') {
    if (!el || el.nodeType !== 1) return '';
    if (el.dataset && el.dataset.stDockSig) return el.dataset.stDockSig;

    const parts = [];
    if (hostId) parts.push(`host#${hostId}>`);
    parts.push(el.tagName.toLowerCase());

    if (el.id && !/^\d+$/.test(el.id) && el.id.length < 64) {
      parts.push(`#${el.id}`);
    } else {
      const cls = typeof el.className === 'string'
        ? el.className
            .trim()
            .split(/\s+/)
            .filter((c) => c && !c.startsWith('st-dock-') && !/^\d+$/.test(c))
            .slice(0, 3)
            .join('.')
        : '';
      if (cls) parts.push(`.${cls}`);

      const title = el.getAttribute('title') || el.getAttribute('aria-label') || '';
      if (title) parts.push(`[t=${title.trim().split('·')[0].trim().slice(0, 18)}]`);

      const img = el.tagName === 'IMG' ? el : el.querySelector('img');
      if (img && img.getAttribute('src')) {
        const src = img.getAttribute('src');
        const token = src.startsWith('data:') ? src.slice(0, 42) : src.split('/').pop().slice(0, 32);
        parts.push(`[img=${token}]`);
      } else {
        const txt = (el.textContent || '').trim().replace(/\s+/g, '').slice(0, 10);
        if (txt) parts.push(`[txt=${txt}]`);
      }
    }
    return parts.join('');
  }

  // 自动区分“酒馆助手脚本悬浮窗”与“SillyTavern 扩展自带悬浮窗”
  function detectSourceCategory(el, hostId = '') {
    try {
      // 1. 若图片资源直接来自 SillyTavern 扩展目录，明确为扩展悬浮窗
      const imgs = el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll?.('img') || []);
      for (const img of imgs) {
        const src = String(img.getAttribute('src') || img.currentSrc || '');
        if (/\/scripts\/extensions\/|\/third-party\//i.test(src)) {
          return 'extension';
        }
      }

      // 2. 若挂载在 SillyTavern 扩展浮动容器 #movingDivs 内，判定为扩展悬浮窗
      if (el.closest && el.closest('#movingDivs')) {
        return 'extension';
      }

      const raw = [
        hostId,
        el.id || '',
        typeof el.className === 'string' ? el.className : '',
        el.getAttribute('title') || '',
        el.getAttribute('aria-label') || '',
        el.dataset?.name || '',
        el.dataset?.extension || '',
        (el.textContent || '').slice(0, 30),
      ].join(' ').toLowerCase();

      // 3. 明确属于酒馆助手脚本的常见特征（含 Shadow DOM 挂载在 <html> 的脚本）
      const isKnownScript = /(tm-ball|脚本管理|pocket-phone|rd-island|rainday|twintail|双马尾|yuyuan|芋圆|limao|狸猫|预设快照|snapshot|slash-runner|tavern-helper|js-slash)/i.test(raw);
      if (isKnownScript) return 'script';

      const rootNode = el.getRootNode?.();
      if (rootNode && rootNode.host && rootNode.host.parentElement === doc.documentElement) {
        return 'script';
      }

      // 4. 常见 SillyTavern 扩展悬浮窗特征（st-*、ext-*、qr--、chatu8、memory/summary/tracker/expression/tts/lwb 等）
      const isKnownExtension = /(^|\s)(st-|ext[-_]|qr--|lwb[-_]|xb[-_]|ct[-_]|om[-_]|fab[-_]|amily|chatu|outfit|littlewhitebox|extension|third-party|memory[-_]|summary[-_]|tracker[-_]|expression|live2d|vrm[-_]|tts[-_]|translate|world[-_]?info|gallery[-_]|vn[-_])/i.test(raw)
        || /(st-chatu|om-fab|outfit|living[-_\s]?japan|extension|扩展|衣橱|换装|插件面板|记忆表格|总结|立绘|语音|翻译|世界书悬浮)/i.test(raw);
      if (isKnownExtension) return 'extension';
    } catch (_) {}
    return 'script';
  }

  function getItemSourceType(sig, item) {
    const saved = state.itemSources[sig];
    if (saved === 'script' || saved === 'extension') return saved;
    return item?.sourceType || 'script';
  }

  function detectFunctionalPreset(el, hostId = '') {
    const rawText = [
      hostId,
      el.id || '',
      typeof el.className === 'string' ? el.className : '',
      el.getAttribute('title') || '',
      el.getAttribute('aria-label') || '',
      el.dataset?.name || '',
      el.dataset?.tooltip || '',
      (el.textContent || '').slice(0, 40),
    ].join(' ').toLowerCase();

    if (el.classList.contains('rd-island60') || rawText.includes('rainday') || rawText.includes('island-wave')) {
      return 'music';
    }
    if (
      el.querySelector('audio') ||
      /(music|audio|player|song|vinyl|netease|spotify|lyric|track|waveform|音乐|听歌|播放|唱片|网易云|歌单|电台)/.test(rawText)
    ) {
      return 'music';
    }
    if (/(book|read|novel|epub|chapter|library|shelf|阅读|读书|一起读|看书|小说|书架|电子书)/.test(rawText)) {
      return 'book';
    }
    if (/(forum|bbs|weibo|twitter|social|post|feed|moments|community|论坛|社区|贴吧|微博|朋友圈|动态|小黑盒)/.test(rawText)) {
      return 'forum';
    }
    if (/(phone|mobile|wechat|qq|sms|狸猫|芋圆|手机|聊天机)/.test(rawText)) {
      return 'phone';
    }
    if (/(game|rpg|gacha|dice|quest|游戏|抽卡|跑团|娱乐)/.test(rawText)) {
      return 'game';
    }
    if (/(memory|database|status|hud|stat|world|记忆|数据|状态|变量|世界书)/.test(rawText)) {
      return 'data';
    }
    if (/(preset|setting|config|script|manager|snapshot|tool|预设|设置|脚本|快照|工具)/.test(rawText)) {
      return 'tool';
    }
    if (/(island|dynamic|pill|灵动岛|胶囊)/.test(rawText)) {
      return 'island';
    }

    const rect = el.getBoundingClientRect();
    if (rect.width >= 120 && rect.height >= 24 && rect.height <= 80 && rect.width / Math.max(1, rect.height) >= 1.8) {
      return el.querySelectorAll('svg rect, svg line, svg path, i').length >= 4 ? 'music' : 'island';
    }
    return null;
  }

  function extractExtensionDirName(el) {
    try {
      const imgs = el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll?.('img') || []);
      for (const img of imgs) {
        const src = img.currentSrc || img.src || img.getAttribute?.('src') || '';
        const m = src.match(/\/scripts\/extensions\/(?:third-party\/)?([^/?#]+)/i);
        if (m && m[1]) return decodeURIComponent(m[1]);
      }
    } catch (_) {}
    return '';
  }

  function stripTooltipActionPrefix(str) {
    const s = String(str || '').trim().replace(/\s+/g, ' ');
    if (!s) return '';
    // 仅去掉提示语开头的“点击打开/点击展开/点击显示/打开/切换”动词，保留插件/脚本本身原名
    const stripped = s.replace(/^(?:请)?(?:点击|轻点|按此)?(?:打开|展开|显示|切换|唤出|呼出|开启)\s*/, '').trim();
    return stripped || s;
  }

  function findMatchingExtensionDrawerTitle(el) {
    try {
      const parent = el.parentElement && el.parentElement !== doc.body ? el.parentElement : null;
      const rawTokens = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${parent?.id || ''}`.toLowerCase();
      const parts = rawTokens
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2 && !['st', 'fab', 'btn', 'button', 'main', 'open', 'float', 'floating', 'ball', 'icon', 'dock', 'parked', 'wrap', 'wrapper', 'container', 'control', 'root', 'panel', 'toggle', 'trigger', 'fixed', 'active', 'show', 'hide', 'mode', 'video', 'widget'].includes(t));
      if (parts.length === 0) return '';

      const drawers = doc.querySelectorAll('#extensions_settings .inline-drawer, #extensions_settings2 .inline-drawer');
      if (!drawers || drawers.length === 0) return '';

      for (const drawer of drawers) {
        const header = drawer.querySelector?.('.inline-drawer-header');
        if (!header) continue;
        const drawerTitle = (header.innerText || header.textContent || '').trim().replace(/\s+/g, ' ');
        if (!drawerTitle) continue;
        const drawerHaystack = `${drawer.id || ''} ${typeof drawer.className === 'string' ? drawer.className : ''} ${drawer.parentElement?.id || ''} ${drawerTitle}`.toLowerCase();
        // 检查扩展设置抽屉或其内部带 id 元素是否与悬浮球共享核心标识（如 chatu8 / om- / living-japan）
        const matched = parts.some((tok) => {
          if (tok.length >= 3 && drawerHaystack.includes(tok)) return true;
          if (tok.length === 2 && drawer.querySelector && drawer.querySelector(`[id^="${cssEscapeSimple(tok)}-"], [id^="${cssEscapeSimple(tok)}_"]`)) return true;
          return false;
        });
        if (matched) return drawerTitle;
      }
    } catch (_) {}
    return '';
  }

  let cachedScriptMeta = null;
  let cachedScriptMetaAt = 0;

  function getTavernScriptEntries() {
    const now = Date.now();
    if (cachedScriptMeta && now - cachedScriptMetaAt < 5000) return cachedScriptMeta;
    const list = [];
    try {
      const th = hostWin.TavernHelper || (typeof TavernHelper !== 'undefined' ? TavernHelper : null);
      if (th && typeof th.getScriptTrees === 'function') {
        const walk = (nodes) => {
          if (!Array.isArray(nodes)) return;
          for (const n of nodes) {
            if (!n) continue;
            if (n.type === 'script' && n.name && typeof n.content === 'string') {
              list.push({ name: String(n.name).trim(), content: n.content });
            }
            if (Array.isArray(n.scripts)) walk(n.scripts);
            if (Array.isArray(n.children)) walk(n.children);
          }
        };
        const trees = th.getScriptTrees();
        if (Array.isArray(trees)) {
          walk(trees);
        } else if (trees && typeof trees === 'object') {
          Object.values(trees).forEach((v) => walk(v));
        }
      }
    } catch (_) {}
    cachedScriptMeta = list;
    cachedScriptMetaAt = now;
    return list;
  }

  function findMatchingTavernScriptName(el) {
    try {
      const scripts = getTavernScriptEntries();
      if (!scripts || scripts.length === 0) return '';
      const parent = el.parentElement && el.parentElement !== doc.body ? el.parentElement : null;
      const idCandidates = [el.id, parent?.id].filter((s) => typeof s === 'string' && s.length >= 3);
      for (const id of idCandidates) {
        const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && s.content.includes(id));
        if (hit) return hit.name;
      }
      const clsList = (typeof el.className === 'string' ? el.className : '')
        .split(/\s+/)
        .filter((c) => c.length >= 5 && !c.startsWith('st-dock-') && !['fixed', 'rounded', 'button', 'active'].includes(c));
      for (const cls of clsList) {
        const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && s.content.includes(cls));
        if (hit) return hit.name;
      }
    } catch (_) {}
    return '';
  }

  function inferElementLabel(el, sig) {
    // 仅在用户主动通过 ✎ 重命名时使用自定义名；其余优先使用插件/扩展/脚本自身的真实原名
    if (state.customLabels[sig]) return state.customLabels[sig];

    const parent = el.parentElement && el.parentElement !== doc.body && el.parentElement !== doc.documentElement
      ? el.parentElement
      : null;

    const visibleText = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
    const meaningfulText = visibleText && visibleText.length <= 36 && /[\u4e00-\u9fffA-Za-z0-9]/.test(visibleText) ? visibleText : '';

    // 0. 优先读取酒馆助手脚本列表（TavernHelper.getScriptTrees）里的真实脚本原名，绝不改名
    const realScriptName = findMatchingTavernScriptName(el);
    if (realScriptName) return realScriptName;

    // 1. 先检查节点自身、子图标与父节点的显式名称/提示（仅去掉“点击打开/打开”等动词前缀）
    const explicitCandidates = [
      el.dataset?.name,
      el.dataset?.title,
      el.dataset?.label,
      el.getAttribute?.('aria-label'),
      el.getAttribute?.('title'),
      el.dataset?.tooltip,
      meaningfulText,
      el.querySelector?.('img')?.getAttribute?.('alt'),
      el.querySelector?.('[aria-label]')?.getAttribute?.('aria-label'),
      el.querySelector?.('[title]')?.getAttribute?.('title'),
      parent?.dataset?.name,
      parent?.dataset?.title,
      parent?.getAttribute?.('aria-label'),
      parent?.getAttribute?.('title'),
      parent?.dataset?.tooltip,
    ];
    for (const raw of explicitCandidates) {
      if (typeof raw !== 'string') continue;
      const clean = stripTooltipActionPrefix(raw);
      if (clean.length > 0) return clean;
    }

    // 2. 若悬浮球本身无 title/文字（如 om-fab-main-btn、st-chatu8-fab），从酒馆扩展面板读取真实原版扩展名或扩展目录名
    const drawerTitle = findMatchingExtensionDrawerTitle(el);
    if (drawerTitle) return drawerTitle;

    const extDir = extractExtensionDirName(el);
    if (extDir) return extDir;

    // 3. 最后兜底使用原始 ID
    for (const fallback of [el.id, parent?.id]) {
      if (typeof fallback === 'string' && fallback.trim()) return fallback.trim();
    }
    return '悬浮项';
  }

  // 仅用于“扫描新候选”时的可见性检查
  function isCandidateVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.hidden) return false;
    if (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.opacity === '0') {
      return false;
    }
    try {
      const cs = hostWin.getComputedStyle(el);
      if (cs.display === 'none') return false;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return false;
    } catch (_) {
      return false;
    }
    return true;
  }

  // 已收纳项存活判定：只要 DOM 节点仍在页面中（isConnected），即便脚本打开面板时临时把原悬浮球设为 display:none / hidden，也保留在收纳盒内！
  // 只有当脚本真正被关闭/卸载（DOM 节点被移除）时，才移出收纳盒。
  function isDockedElementAlive(el) {
    return Boolean(el && el.isConnected);
  }

  function isExpandedDimensions(w, h) {
    // 常规大面板 (>180x120) 或竖向展开工具栏/菜单 (>=44x220)；不误判横向灵动岛/迷你播放器条
    if (w > 180 && h > 120) return true;
    if (w >= 44 && h >= 220) return true;
    return false;
  }

  const SKIP_EXPAND_CHECK_TAGS = new Set([
    'SVG', 'PATH', 'G', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'DEFS', 'USE', 'SYMBOL',
    'STYLE', 'SCRIPT', 'LINK', 'META', 'BR', 'HR', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'TEXTAREA', 'OPTION',
  ]);

  function hasLargeVisibleChild(node, depth = 0, budget = { count: 0, max: 45 }) {
    if (!node || depth > 3 || budget.count >= budget.max) return false;
    const childList = [];
    if (node.children && node.children.length > 0) {
      const len = Math.min(node.children.length, 24);
      for (let i = 0; i < len; i++) childList.push(node.children[i]);
    }
    if (node.shadowRoot && node.shadowRoot.children && node.shadowRoot.children.length > 0) {
      const slen = Math.min(node.shadowRoot.children.length, 12);
      for (let i = 0; i < slen; i++) childList.push(node.shadowRoot.children[i]);
    }
    if (childList.length === 0) return false;
    const { vw, vh } = getViewportSize();
    for (const ch of childList) {
      if (budget.count >= budget.max) return false;
      if (!ch || ch.nodeType !== 1) continue;
      const tag = ch.tagName ? ch.tagName.toUpperCase() : '';
      if (SKIP_EXPAND_CHECK_TAGS.has(tag)) continue;
      budget.count++;
      if (ch.hidden || ch.style?.display === 'none') continue;
      let r;
      try { r = ch.getBoundingClientRect(); } catch (_) { continue; }
      if (!r || (r.width === 0 && r.height === 0)) continue;
      const inViewport = r.right > 10 && r.left < vw - 10 && r.bottom > 10 && r.top < vh - 10;
      if (inViewport && isExpandedDimensions(r.width, r.height)) {
        try {
          const cs = hostWin.getComputedStyle(ch);
          if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) !== 0) {
            return true;
          }
        } catch (_) {}
      }
      if (depth < 3 && budget.count < budget.max && hasLargeVisibleChild(ch, depth + 1, budget)) return true;
    }
    return false;
  }

  function isElementExpandedPanel(el) {
    try {
      const rect = el.getBoundingClientRect();
      if (isExpandedDimensions(rect.width, rect.height)) return true;
      if (hasLargeVisibleChild(el, 0)) return true;
    } catch (_) {}
    return false;
  }

  function syncExpandedStates() {
    const now = Date.now();
    for (const item of dockedItems.values()) {
      if (item.dockMode === 'reparent') continue;
      const { el } = item;
      if (!el || !el.isConnected || item.isDispatchingClick) continue;
      const expanded = isElementExpandedPanel(el);
      if (expanded) {
        item.collapseMissCount = 0;
        if (!item.expandedOpen) {
          item.expandedOpen = true;
          item.expandGraceUntil = now + 900;
          unparkEl(el);
        }
      } else if (item.expandedOpen) {
        // 保护期内不提前收起，且需连续 2 轮确认才重新停泊，防止插件切换标签/动画瞬间闪烁
        if (item.expandGraceUntil && now < item.expandGraceUntil) continue;
        item.collapseMissCount = (item.collapseMissCount || 0) + 1;
        if (item.collapseMissCount >= 2) {
          item.expandedOpen = false;
          item.collapseMissCount = 0;
          parkEl(el);
        }
      } else if (!isElParked(el)) {
        parkEl(el);
      }
    }
  }

  function classifyFloatingCandidate(el, inShadow = false, inheritedFixed = false) {
    if (isExcludedElement(el)) return null;
    if (isElParked(el)) return null;
    if (el.hidden) return null;

    const style = hostWin.getComputedStyle(el);
    if (!inheritedFixed && style.position !== 'fixed') return null;
    if (inheritedFixed && !['fixed', 'absolute', 'relative', 'static'].includes(style.position)) return null;
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return null;
    }
    const idClsCheck = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
    const isCanvasHitTestFab =
      el.id === 'st-chatu8-fab' ||
      ((el.tagName === 'CANVAS' || Boolean(el.querySelector && el.querySelector('canvas'))) && /(fab|mascot|pet|chibi|live2d|avatar|float|ball|chatu)/i.test(idClsCheck));
    if (style.pointerEvents === 'none' && !isCanvasHitTestFab) return null;
    if (isTextHeavyContent(el)) return null;

    const rect = el.getBoundingClientRect();
    const vw = hostWin.innerWidth;
    const vh = hostWin.innerHeight;

    if (rect.width >= 20 && rect.height >= 20 && rect.width <= 160 && rect.height <= 165) {
      if (rect.width <= vw * 0.45 && rect.height <= vh * 0.36) {
        const isButtonLike =
          el.tagName === 'BUTTON' ||
          el.tagName === 'A' ||
          el.tagName === 'IMG' ||
          el.tagName === 'CANVAS' ||
          el.getAttribute('role') === 'button' ||
          style.cursor === 'pointer' ||
          style.cursor === 'grab' ||
          style.cursor === 'move' ||
          Boolean(el.querySelector('img, svg, i, button, video, canvas')) ||
          (style.backgroundImage && style.backgroundImage !== 'none') ||
          parseFloat(style.borderTopLeftRadius) >= 8;
        if (isButtonLike) {
          return { isIsland: false };
        }
      }
    }

    if (
      rect.width >= 115 &&
      rect.width <= Math.min(360, vw * 0.85) &&
      rect.height >= 24 &&
      rect.height <= 78
    ) {
      const br = parseFloat(style.borderTopLeftRadius) || 0;
      const idCls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
      const hasIslandHint = /(island|launcher|dynamic|pill|player|music|audio|book|read|灵动|播放|音乐|阅读)/i.test(idCls);
      const isInteractiveTrigger =
        el.tagName === 'BUTTON' ||
        el.getAttribute('role') === 'button' ||
        style.cursor === 'pointer' ||
        style.cursor === 'grab' ||
        style.cursor === 'move' ||
        Boolean(el.querySelector && el.querySelector('button, img, svg, i')) ||
        hasIslandHint;
      if (!isInteractiveTrigger) return null;

      if (hasIslandHint || (inShadow && br >= 14) || br >= 16) {
        return { isIsland: true };
      }
    }

    return null;
  }

  // ==================== 图标渲染引擎 ====================

  function parsePseudoContent(raw) {
    if (!raw || raw === 'none' || raw === 'normal' || raw === '""' || raw === "''") return '';
    return raw.replace(/^["']|["']$/g, '');
  }

  function clonePseudoElement(srcEl, pseudoName) {
    try {
      const ps = hostWin.getComputedStyle(srcEl, pseudoName);
      const text = parsePseudoContent(ps.content);
      const hasBg = ps.backgroundImage && ps.backgroundImage !== 'none';
      if (!text && !hasBg) return null;

      const span = doc.createElement('span');
      if (text) span.textContent = text;
      span.style.fontFamily = ps.fontFamily;
      span.style.fontSize = ps.fontSize;
      span.style.fontWeight = ps.fontWeight;
      span.style.fontStyle = ps.fontStyle;
      span.style.color = ps.color;
      span.style.lineHeight = ps.lineHeight;
      span.style.visibility = 'visible';
      span.style.opacity = '1';
      if (hasBg) {
        span.style.display = 'inline-block';
        span.style.width = ps.width !== 'auto' ? ps.width : '100%';
        span.style.height = ps.height !== 'auto' ? ps.height : '100%';
        span.style.backgroundImage = ps.backgroundImage;
        span.style.backgroundSize = ps.backgroundSize;
        span.style.backgroundPosition = ps.backgroundPosition;
        span.style.backgroundRepeat = ps.backgroundRepeat;
      }
      return span;
    } catch (_) {
      return null;
    }
  }

  function cloneNodeWithStyles(srcNode, depth = 0) {
    if (depth > 5) return null;
    if (srcNode.nodeType === 3) return doc.createTextNode(srcNode.textContent || '');
    if (srcNode.nodeType !== 1) return null;

    const tag = srcNode.tagName.toUpperCase();
    if (['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE'].includes(tag)) return null;

    const cs = hostWin.getComputedStyle(srcNode);
    if (cs.display === 'none') return null;

    if (tag === 'VIDEO') {
      try {
        const poster = srcNode.getAttribute('poster');
        const img = doc.createElement('img');
        if (poster) {
          img.src = poster;
        } else if (srcNode.videoWidth > 0 && srcNode.videoHeight > 0) {
          const cv = doc.createElement('canvas');
          cv.width = Math.min(96, srcNode.videoWidth);
          cv.height = Math.min(96, srcNode.videoHeight);
          cv.getContext('2d').drawImage(srcNode, 0, 0, cv.width, cv.height);
          img.src = cv.toDataURL('image/png');
        } else {
          return null;
        }
        const r = srcNode.getBoundingClientRect();
        img.style.width = `${r.width || 44}px`;
        img.style.height = `${r.height || 44}px`;
        img.style.objectFit = 'cover';
        img.style.borderRadius = cs.borderRadius;
        img.style.display = 'block';
        return img;
      } catch (_) {
        return null;
      }
    }

    if (tag === 'CANVAS') {
      try {
        const img = doc.createElement('img');
        img.src = srcNode.toDataURL();
        const r = srcNode.getBoundingClientRect();
        img.style.width = `${r.width || 36}px`;
        img.style.height = `${r.height || 36}px`;
        img.style.objectFit = 'contain';
        img.style.display = 'block';
        return img;
      } catch (_) {
        return null;
      }
    }

    if (srcNode instanceof hostWin.SVGElement || tag === 'SVG') {
      const svgClone = srcNode.cloneNode(true);
      try {
        svgClone.querySelectorAll?.('script, foreignObject, iframe, object, embed').forEach((n) => n.remove());
        const stripDangerousAttrs = (node) => {
          if (!node || !node.attributes) return;
          for (const attr of Array.from(node.attributes)) {
            const name = attr.name.toLowerCase();
            if (name.startsWith('on')) {
              node.removeAttribute(attr.name);
            } else if ((name === 'href' || name === 'xlink:href') && /^\s*javascript:/i.test(attr.value || '')) {
              node.removeAttribute(attr.name);
            }
          }
        };
        stripDangerousAttrs(svgClone);
        svgClone.querySelectorAll?.('*').forEach(stripDangerousAttrs);
      } catch (_) {}
      const r = srcNode.getBoundingClientRect();
      if (tag === 'SVG') {
        svgClone.style.width = `${Math.max(14, r.width || 24)}px`;
        svgClone.style.height = `${Math.max(14, r.height || 24)}px`;
        svgClone.style.position = 'static';
        svgClone.style.left = 'auto';
        svgClone.style.right = 'auto';
        svgClone.style.top = 'auto';
        svgClone.style.bottom = 'auto';
        svgClone.style.color = cs.color;
        svgClone.style.fill = cs.fill;
        svgClone.style.stroke = cs.stroke;
        svgClone.style.display = 'block';
        svgClone.style.visibility = 'visible';
        svgClone.style.opacity = '1';
        svgClone.style.flexShrink = '0';
      }
      return svgClone;
    }

    if (tag === 'IMG') {
      const imgClone = doc.createElement('img');
      imgClone.src = srcNode.currentSrc || srcNode.src || srcNode.getAttribute('src') || '';
      imgClone.alt = srcNode.alt || '';
      const r = srcNode.getBoundingClientRect();
      imgClone.style.width = r.width > 0 ? `${r.width}px` : (cs.width !== 'auto' ? cs.width : '100%');
      imgClone.style.height = r.height > 0 ? `${r.height}px` : (cs.height !== 'auto' ? cs.height : '100%');
      imgClone.style.objectFit = cs.objectFit || 'contain';
      imgClone.style.borderRadius = cs.borderRadius;
      imgClone.style.display = 'block';
      imgClone.style.visibility = 'visible';
      imgClone.style.opacity = '1';
      imgClone.draggable = false;
      return imgClone;
    }

    const clone = doc.createElement(tag === 'I' || tag === 'SPAN' ? tag.toLowerCase() : 'div');
    const r = srcNode.getBoundingClientRect();
    const styleProps = [
      'display', 'alignItems', 'justifyContent', 'flexDirection', 'gap',
      'backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat',
      'borderRadius', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
      'color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'textAlign',
      'padding', 'boxSizing', 'overflow', 'filter',
    ];
    for (const prop of styleProps) {
      try {
        const val = cs[prop];
        if (val && val !== 'none' && val !== 'normal' && val !== 'auto') {
          clone.style[prop] = val;
        }
      } catch (_) {}
    }
    clone.style.visibility = 'visible';
    clone.style.opacity = '1';

    if (depth === 0) {
      clone.style.position = 'relative';
      clone.style.width = `${Math.max(24, Math.round(r.width || 42))}px`;
      clone.style.height = `${Math.max(24, Math.round(r.height || 42))}px`;
      clone.style.margin = '0';
      clone.style.display = cs.display === 'inline' ? 'inline-flex' : (cs.display || 'flex');
      if (!cs.alignItems || cs.alignItems === 'normal') clone.style.alignItems = 'center';
      if (!cs.justifyContent || cs.justifyContent === 'normal') clone.style.justifyContent = 'center';
    } else {
      if (cs.position === 'absolute') {
        clone.style.position = 'absolute';
        clone.style.top = cs.top;
        clone.style.left = cs.left;
        clone.style.right = cs.right;
        clone.style.bottom = cs.bottom;
      }
      if (r.width > 0 && r.height > 0 && (cs.backgroundImage !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.position === 'absolute')) {
        clone.style.width = `${Math.round(r.width)}px`;
        clone.style.height = `${Math.round(r.height)}px`;
      }
    }

    const beforeEl = clonePseudoElement(srcNode, '::before');
    if (beforeEl) clone.appendChild(beforeEl);
    for (const child of srcNode.childNodes) {
      const childClone = cloneNodeWithStyles(child, depth + 1);
      if (childClone) clone.appendChild(childClone);
    }
    const afterEl = clonePseudoElement(srcNode, '::after');
    if (afterEl) clone.appendChild(afterEl);

    return clone;
  }

  function extractAlbumCoverUrl(el) {
    try {
      const img = el.querySelector('img');
      const candidate = img && (img.currentSrc || img.src);
      if (candidate && isSafeImageUrl(candidate)) return candidate;
    } catch (_) {}
    return '';
  }

  function renderItemIcon(item) {
    const { sig, el, stageEl, isIsland, autoPreset } = item;
    if (!stageEl) return;

    const custom = state.customIcons[sig];
    const shape = custom?.shape || 'rounded';
    stageEl.dataset.shape = shape;

    // 若当前处于原生直移模式，且用户未设置自定义图片/预设覆盖，保留真节点不被 innerHTML 清空
    const wantsCustomOverlay =
      (custom && (custom.type === 'image' || custom.type === 'preset')) ||
      (isIsland && autoPreset && PRESET_ICONS[autoPreset] && (!custom || custom.type !== 'native'));
    if (item.dockMode === 'reparent') {
      if (wantsCustomOverlay) {
        unmountNativeReparent(item);
        item.dockMode = 'mirror';
        if (el && el.isConnected) parkEl(el);
      } else {
        if (el && el.isConnected && !stageEl.contains(el)) {
          mountNativeReparent(item);
        }
        return;
      }
    }

    stageEl.innerHTML = '';

    const customImgUrl = resolveItemCustomIconUrl(sig, custom);
    if (custom && custom.type === 'image' && customImgUrl) {
      const img = doc.createElement('img');
      img.className = 'st-dock-custom-img';
      img.src = customImgUrl;
      img.alt = '';
      img.draggable = false;
      stageEl.appendChild(img);
      return;
    }

    const presetKey =
      custom && custom.type === 'preset' && PRESET_ICONS[custom.preset]
        ? custom.preset
        : (isIsland && autoPreset && PRESET_ICONS[autoPreset] ? autoPreset : null);

    if (presetKey && (!custom || custom.type !== 'native')) {
      const coverUrl = presetKey === 'music' && el && el.isConnected ? extractAlbumCoverUrl(el) : '';
      stageEl.innerHTML = PRESET_ICONS[presetKey].render(coverUrl);
      return;
    }

    if (el && el.isConnected && isCandidateVisible(el)) {
      let mirror = null;
      let origW = 44;
      let origH = 44;
      try {
        const rect = el.getBoundingClientRect();
        origW = Math.max(20, rect.width || 44);
        origH = Math.max(20, rect.height || 44);
        // 兼容贴边半隐后按钮变窄但内部 SVG 仍为完整尺寸的情况（如 Living Japan）
        const innerSvg = el.querySelector?.('svg');
        if (innerSvg) {
          const sr = innerSvg.getBoundingClientRect();
          if (sr.width > origW && sr.width <= 120) origW = sr.width;
          if (sr.height > origH && sr.height <= 120) origH = sr.height;
        }
        mirror = cloneNodeWithStyles(el, 0);
      } catch (_) {
        mirror = null;
      }

      if (mirror) {
        const maxBox = 44;
        const scale = Math.min(maxBox / origW, maxBox / origH, 1);
        const wrap = doc.createElement('div');
        wrap.className = 'st-dock-mirror-wrap';
        wrap.style.width = `${origW}px`;
        wrap.style.height = `${origH}px`;
        wrap.style.setProperty('--mirror-base-scale', scale.toFixed(3));
        wrap.appendChild(mirror);
        stageEl.appendChild(wrap);
        return;
      }
    }

    // 若元素当前临时隐藏（如面板正打开），保留已有渲染内容避免闪烁成单字
    if (stageEl.childNodes.length === 0) {
      const fallback = doc.createElement('div');
      fallback.className = 'st-dock-fallback-icon';
      fallback.textContent = (inferElementLabel(el, sig, autoPreset) || '浮').slice(0, 1);
      stageEl.appendChild(fallback);
    }
  }

  function resolveClickTarget(el) {
    if (!el) return el;
    let selfPointerNone = false;
    // 若元素处于收纳盒停泊态（由收纳盒施加的 pointer-events: none），绝不能因此错误跳转到父容器！
    if (!isElParked(el)) {
      try {
        const cs = hostWin.getComputedStyle(el);
        selfPointerNone = Boolean(cs && cs.pointerEvents === 'none');
      } catch (_) {}
    }
    if (!selfPointerNone && (el.tagName === 'BUTTON' || el.tagName === 'A')) return el;
    // 若容器自身可交互且已绑定显式点击回调或框架事件属性，直接触发容器本身，避免误点内部关闭/辅助小按钮
    if (!selfPointerNone && (typeof el.onclick === 'function' || hasFrameworkClickProps(el))) return el;

    const isSecondaryBtn = (cand, elArea) => {
      try {
        const r = cand.getBoundingClientRect();
        const area = r.width * r.height;
        const hint = `${cand.id || ''} ${typeof cand.className === 'string' ? cand.className : ''} ${cand.getAttribute?.('aria-label') || ''} ${cand.title || ''} ${(cand.textContent || '').trim()}`;
        return elArea > 0 && area / elArea < 0.45 && /(close|dismiss|hide|mute|remove|del|×|✕|✖)/i.test(hint);
      } catch (_) {
        return false;
      }
    };

    let elArea = 1;
    try {
      const er = el.getBoundingClientRect();
      elArea = Math.max(1, er.width * er.height);
    } catch (_) {}

    const innerBtn = el.querySelector?.('button:not([disabled]), a[href], [role="button"]');
    if (innerBtn && isCandidateVisible(innerBtn) && !isSecondaryBtn(innerBtn, elArea)) {
      return innerBtn;
    }

    // 兼容 DIV/SPAN 外壳型悬浮球（如 div#om-fab-main 内嵌 div#om-fab-main-btn）：下钻查找真实可点击子元素
    try {
      const descendants = el.querySelectorAll ? Array.from(el.querySelectorAll('*')).slice(0, 24) : [];
      let bestCand = null;
      let bestScore = -1;
      for (const child of descendants) {
        if (!child || child.nodeType !== 1 || !isCandidateVisible(child)) continue;
        if (isSecondaryBtn(child, elArea)) continue;
        const ccs = hostWin.getComputedStyle(child);
        if (!ccs || ccs.pointerEvents === 'none') continue;
        let score = 0;
        if (typeof child.onclick === 'function' || hasFrameworkClickProps(child)) score += 6;
        const idCls = `${child.id || ''} ${typeof child.className === 'string' ? child.className : ''}`;
        if (/(?:^|[-_])(btn|button|fab|trigger|toggle|open|handle|orb)(?:$|[-_])/i.test(idCls)) score += 4;
        if (ccs.cursor === 'pointer') score += 3;
        if (selfPointerNone) score += 2;
        if (score > bestScore && score >= 3) {
          bestScore = score;
          bestCand = child;
        }
      }
      if (bestCand) return bestCand;
    } catch (_) {}

    if (selfPointerNone && el.parentElement && el.parentElement !== doc.body) {
      try {
        const pcs = hostWin.getComputedStyle(el.parentElement);
        if (pcs && pcs.pointerEvents !== 'none') return el.parentElement;
      } catch (_) {}
    }
    return el;
  }

  function createTouchObj(target, cx, cy) {
    try {
      if (typeof hostWin.Touch === 'function') {
        return new hostWin.Touch({
          identifier: Date.now() % 10000,
          target,
          clientX: cx,
          clientY: cy,
          screenX: cx,
          screenY: cy,
          pageX: cx + (hostWin.scrollX || 0),
          pageY: cy + (hostWin.scrollY || 0),
          radiusX: 4,
          radiusY: 4,
          force: 1,
        });
      }
    } catch (_) {}
    return null;
  }

  // 仅针对脚本管理器 / Avatar Studio 等带 tmDock 贴边唤醒机制的悬浮球，绝不误伤小手机脚本
  function snapshotEdgeSleepState(el) {
    const tmDock = el.dataset?.tmDock || '';
    return {
      isEdgeSleeping: Boolean(tmDock),
      sig: tmDock,
    };
  }

  function hasFrameworkClickProps(node) {
    if (!node) return false;
    try {
      const keys = Object.keys(node);
      if (keys.some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$') || k.startsWith('__vue') || k === '_vei' || k.startsWith('__svelte'))) {
        return true;
      }
    } catch (_) {}
    return node.tagName === 'BUTTON' || node.tagName === 'A' || node.getAttribute?.('role') === 'button' || typeof node.onclick === 'function';
  }

  function dispatchTapSequence(target, cx, cy, ownerEl = null, pointerType = '') {
    const resolvedType = pointerType || lastUserPointerType || (isPrimaryTouchDevice() ? 'touch' : 'mouse');
    const isTouchInput = resolvedType === 'touch';
    const pType = isTouchInput ? 'touch' : (resolvedType === 'pen' ? 'pen' : 'mouse');
    const baseOpts = { bubbles: true, cancelable: true, composed: true, view: hostWin, clientX: cx, clientY: cy, button: 0, detail: 1 };
    const dispatched = [];
    const checkEl = ownerEl || target;
    const beforeExpanded = checkEl ? isElementExpandedPanel(checkEl) : false;
    const beforeBodyChildCount = doc.body ? doc.body.children.length : 0;

    let pointerHandled = false;
    if (typeof hostWin.PointerEvent === 'function') {
      try {
        const pd = new hostWin.PointerEvent('pointerdown', {
          ...baseOpts, pointerId: 1, pointerType: pType, isPrimary: true, buttons: 1,
        });
        target.dispatchEvent(pd);
        dispatched.push('pointerdown');
      } catch (_) {}
    }

    let touchHandled = false;
    let touchTriggeredChange = false;
    if (isTouchInput) {
      const touch = createTouchObj(target, cx, cy);
      if (touch && typeof hostWin.TouchEvent === 'function') {
        try {
          target.dispatchEvent(new hostWin.TouchEvent('touchstart', {
            bubbles: true, cancelable: true, composed: true,
            touches: [touch], targetTouches: [touch], changedTouches: [touch],
          }));
          dispatched.push('touchstart');
          const endEv = new hostWin.TouchEvent('touchend', {
            bubbles: true, cancelable: true, composed: true,
            touches: [], targetTouches: [], changedTouches: [touch],
          });
          const notPrevented = target.dispatchEvent(endEv);
          dispatched.push('touchend');
          if (!notPrevented || endEv.defaultPrevented) {
            touchHandled = true;
          }
          const afterBodyChildCount = doc.body ? doc.body.children.length : 0;
          const afterExpanded = checkEl ? isElementExpandedPanel(checkEl) : false;
          if (afterBodyChildCount !== beforeBodyChildCount || afterExpanded !== beforeExpanded) {
            touchTriggeredChange = true;
          }
        } catch (_) {}
      }
    }

    if (typeof hostWin.PointerEvent === 'function') {
      try {
        const pu = new hostWin.PointerEvent('pointerup', {
          ...baseOpts, pointerId: 1, pointerType: pType, isPrimary: true, buttons: 0,
        });
        const notPrevented = target.dispatchEvent(pu);
        dispatched.push('pointerup');
        if (!notPrevented || pu.defaultPrevented) pointerHandled = true;
      } catch (_) {}
    }

    // 防止移动端 touchend 已触发展开/挂载弹窗后，紧接着派发 click 导致「打开瞬间又关闭」（双击反转）
    let clickPrevented = false;
    if (!touchTriggeredChange && (!touchHandled || hasFrameworkClickProps(target))) {
      try { target.dispatchEvent(new hostWin.MouseEvent('mousedown', { ...baseOpts, buttons: 1 })); dispatched.push('mousedown'); } catch (_) {}
      try { target.dispatchEvent(new hostWin.MouseEvent('mouseup', { ...baseOpts, buttons: 0 })); dispatched.push('mouseup'); } catch (_) {}
      try {
        const clickEv = new hostWin.MouseEvent('click', baseOpts);
        const ok = target.dispatchEvent(clickEv);
        dispatched.push('click');
        if (!ok || clickEv.defaultPrevented) clickPrevented = true;
      } catch (_) {
        if (typeof target.click === 'function') {
          target.click();
          dispatched.push('el.click()');
        }
      }
    }
    return { clickPrevented, dispatched, touchHandled, touchTriggeredChange, pointerHandled };
  }

  function unlockPointerForDispatch(el) {
    const prevPe = savedInlineClipMap.get(el);
    try {
      // 关键修复：必须同时移除 .st-dock-parked 与 data-st-dock-parked="1"，否则属性选择器 [data-st-dock-parked="1"] 仍会强制 pointer-events: none !important
      el.classList.remove('st-dock-parked');
      el.removeAttribute('data-st-dock-parked');
      if (prevPe && prevPe.pe) {
        el.style.setProperty('pointer-events', prevPe.pe, prevPe.pePrio);
      } else {
        el.style.removeProperty('pointer-events');
      }
      // 派发期间仅靠内联 clip-path 保持视觉隐身防闪烁，同时让 pointer-events 100% 恢复正常
      el.style.setProperty('clip-path', 'inset(100%)', 'important');
      el.style.setProperty('-webkit-clip-path', 'inset(100%)', 'important');
    } catch (_) {}
  }

  function triggerOriginalElement(item, pointerType = '') {
    const el = item?.el;
    if (!el || !el.isConnected) return;

    let needSecondTap = false;
    let target = el;
    let cx = 20;
    let cy = 20;
    const errCountBefore = diagRuntimeErrors.length;
    const expandedBefore = isElementExpandedPanel(el);
    let dispatchMeta = null;

    item.isDispatchingClick = true;
    unlockPointerForDispatch(el);

    try {
      const beforeSleep = snapshotEdgeSleepState(el);
      target = resolveClickTarget(el);
      const rect = target.getBoundingClientRect();
      cx = rect.left + rect.width / 2 || 20;
      cy = rect.top + rect.height * 0.55 || 20;

      // 若是视频/Canvas 像素级点击检测型悬浮小人（如 st-chatu8 视频模式），自动定位画布上的非透明像素坐标
      const hitCanvas = target.querySelector?.('canvas');
      if (hitCanvas && hitCanvas.width > 0 && hitCanvas.height > 0) {
        try {
          const ctx = hitCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            const cr = hitCanvas.getBoundingClientRect();
            const cw = hitCanvas.width;
            const ch = hitCanvas.height;
            const samples = [
              [0.5, 0.55], [0.5, 0.45], [0.5, 0.65], [0.5, 0.35],
              [0.4, 0.55], [0.6, 0.55], [0.5, 0.75], [0.5, 0.25],
            ];
            for (const [rx, ry] of samples) {
              const px = Math.min(cw - 1, Math.max(0, Math.floor(cw * rx)));
              const py = Math.min(ch - 1, Math.max(0, Math.floor(ch * ry)));
              const alpha = ctx.getImageData(px, py, 1, 1).data[3];
              if (alpha > 20) {
                cx = cr.left + cr.width * rx;
                cy = cr.top + cr.height * ry;
                break;
              }
            }
          }
        } catch (_) {}
      }

      dispatchMeta = dispatchTapSequence(target, cx, cy, el, pointerType);

      if (beforeSleep.isEdgeSleeping && dispatchMeta.clickPrevented) {
        const afterSleep = snapshotEdgeSleepState(el);
        if (afterSleep.sig !== beforeSleep.sig) {
          needSecondTap = true;
        }
      }
    } catch (err) {
      recordDiagError('ERR_TRIGGER_DISPATCH', 'triggerOriginalElement', `触发悬浮窗 ${item.sig} 失败`, err, { sig: item.sig });
    } finally {
      const checkPark = () => {
        if (isCleanedUp || !el.isConnected) return;
        if (isElementExpandedPanel(el)) {
          item.expandedOpen = true;
          item.collapseMissCount = 0;
          item.expandGraceUntil = Date.now() + 900;
          unparkEl(el);
        } else if (!item.expandedOpen) {
          parkEl(el);
        }
      };

      const finishParking = () => {
        item.isDispatchingClick = false;
        if (isElementExpandedPanel(el)) {
          item.expandedOpen = true;
          item.collapseMissCount = 0;
          item.expandGraceUntil = Date.now() + 900;
          unparkEl(el);
        } else {
          parkEl(el);
        }
        setManagedTimeout(checkPark, 80);
        setManagedTimeout(checkPark, 260);
        setManagedTimeout(checkPark, 560);
      };

      item.lastTriggerTrace = {
        time: new Date().toISOString(),
        mode: item.dockMode,
        targetTag: target?.tagName || '',
        targetId: target?.id || '',
        coords: [Math.round(cx), Math.round(cy)],
        dispatched: dispatchMeta?.dispatched || [],
        needSecondTap,
        expandedBefore,
        expandedAfter: isElementExpandedPanel(el),
        newRuntimeErrors: diagRuntimeErrors.length - errCountBefore,
      };

      if (needSecondTap) {
        // 二次唤醒点击期间同样保持 isDispatchingClick 与 pointer-events 解锁状态
        setManagedTimeout(() => {
          if (!isCleanedUp && el.isConnected) {
            try {
              unlockPointerForDispatch(el);
              dispatchTapSequence(target, cx, cy, el, pointerType);
            } catch (err) {
              recordDiagError('ERR_TRIGGER_SECOND_TAP', 'triggerOriginalElement', `二次唤醒 ${item.sig} 失败`, err, { sig: item.sig });
            }
          }
          finishParking();
        }, 30);
      } else {
        finishParking();
      }
    }
  }

  function compressImageFile(file, maxSize = 128) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const canvas = doc.createElement('canvas');
          const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try {
            const webp = canvas.toDataURL('image/webp', 0.86);
            resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
          } catch (_) {
            resolve(canvas.toDataURL('image/png'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ==================== 样式注入 ====================

  function injectStyles() {
    const oldStyle = doc.getElementById(STYLE_ID);
    if (oldStyle) oldStyle.remove();

    styleEl = doc.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = `
      .st-dock-parked,
      [data-st-dock-parked="1"] {
        clip-path: inset(100%) !important;
        -webkit-clip-path: inset(100%) !important;
        pointer-events: none !important;
      }

      @keyframes stVinylSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      @keyframes stOrbBreathe {
        0%, 100% {
          box-shadow:
            0 0 0 2px rgba(var(--dock-accent-rgb), 0.24),
            0 0 14px 2px rgba(var(--dock-accent-rgb), 0.34),
            inset 0 1px 2px rgba(255, 255, 255, 0.78);
        }
        50% {
          box-shadow:
            0 0 0 7px rgba(var(--dock-accent-rgb), 0.14),
            0 0 26px 8px rgba(var(--dock-accent-rgb), 0.52),
            inset 0 1px 4px rgba(255, 255, 255, 0.92);
        }
      }

      #${ROOT_ID} {
        --dock-bg: rgba(255, 255, 255, 0.68);
        --dock-bg-strong: rgba(255, 255, 255, 0.84);
        --dock-blur: 22px;
        --dock-radius: 22px;
        --dock-cols: 3;
        --dock-tile-bg: rgba(255, 255, 255, 0.52);
        --dock-tile-hover: rgba(255, 255, 255, 0.86);
        --dock-border: rgba(255, 255, 255, 0.72);
        --dock-border-soft: rgba(120, 110, 100, 0.14);
        --dock-text: #2a2624;
        --dock-text-muted: rgba(42, 38, 36, 0.62);
        --dock-accent: #8b5e3c;
        --dock-accent-rgb: 139, 94, 60;
        --dock-accent-soft: rgba(139, 94, 60, 0.15);
        --dock-shadow: 0 12px 36px rgba(30, 24, 18, 0.16), 0 2px 8px rgba(30, 24, 18, 0.08);
        --dock-orb-shadow: 0 6px 22px rgba(30, 24, 18, 0.20), inset 0 1px 1px rgba(255, 255, 255, 0.82);
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 99950;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
        -webkit-tap-highlight-color: transparent;
      }

      #${ROOT_ID}[data-theme="dark"] {
        --dock-tile-bg: rgba(255, 255, 255, 0.09);
        --dock-tile-hover: rgba(255, 255, 255, 0.17);
        --dock-border: rgba(255, 255, 255, 0.18);
        --dock-border-soft: rgba(255, 255, 255, 0.11);
        --dock-text: #f3f4f8;
        --dock-text-muted: rgba(243, 244, 248, 0.64);
        --dock-shadow: 0 16px 42px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.25);
        --dock-orb-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), inset 0 1px 1px rgba(255, 255, 255, 0.24);
      }

      .st-preset-icon {
        width: 42px;
        height: 42px;
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
      }
      .st-preset-vinyl {
        border-radius: 12px;
        background: linear-gradient(145deg, rgba(255, 255, 255, 0.24), rgba(0, 0, 0, 0.08));
      }
      .st-vinyl-disc {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 30%, #3a3a42 0%, #151519 48%, #0c0c0f 100%);
        border: 1px solid rgba(255, 255, 255, 0.18);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.34);
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
        animation: stVinylSpin 11s linear infinite;
      }
      .st-vinyl-grooves {
        position: absolute;
        inset: 3px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.09);
        box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.04);
      }
      .st-vinyl-center {
        width: 17px;
        height: 17px;
        border-radius: 50%;
        background: linear-gradient(135deg, #e53935, #c62828);
        overflow: hidden;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .st-vinyl-cover { width: 100%; height: 100%; object-fit: cover; display: block; }
      .st-vinyl-hole {
        position: absolute;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: #141418;
        border: 1px solid rgba(255, 255, 255, 0.45);
      }
      .st-vinyl-arm {
        position: absolute;
        top: 2px;
        right: 3px;
        width: 4px;
        height: 15px;
        border-radius: 3px;
        background: linear-gradient(180deg, #f1f3f5, #9aa0a6);
        transform: rotate(22deg);
        transform-origin: top center;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
      }

      /* ===== 主收纳球：4种外型 ===== */
      .st-dock-orb {
        position: fixed;
        width: calc(46px * var(--orb-scale, 1));
        height: calc(46px * var(--orb-scale, 1));
        border-radius: calc(16px * var(--orb-scale, 1));
        background: var(--dock-bg-strong);
        backdrop-filter: blur(var(--dock-blur)) saturate(175%);
        -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(175%);
        border: 1px solid var(--dock-border);
        box-shadow: var(--dock-orb-shadow);
        color: var(--dock-text);
        opacity: var(--orb-opacity, 0.86);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: grab;
        pointer-events: auto;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        overflow: visible;
        padding: 0;
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease, border-radius 0.28s ease, width 0.22s ease, height 0.22s ease;
        z-index: 99952;
      }
      .st-dock-orb:active { cursor: grabbing; transform: scale(0.94); }
      .st-dock-orb.is-dragging { transition: none !important; opacity: 0.95 !important; }
      .st-dock-orb.is-idle.side-right { transform: translateX(calc(22px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.62); border-radius: 16px 6px 6px 16px; }
      .st-dock-orb.is-idle.side-left { transform: translateX(calc(-22px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.62); border-radius: 6px 16px 16px 6px; }
      @media (hover: hover) and (pointer: fine) {
        .st-dock-orb.is-idle:hover { transform: translateX(0); opacity: var(--orb-opacity, 0.86); }
      }
      .st-dock-orb, .st-dock-slot, .st-dock-btn, .st-dock-chip, .st-update-btn {
        -webkit-tap-highlight-color: transparent;
        -webkit-touch-callout: none;
      }

      /* 外型 2：圆形 */
      .st-dock-orb[data-shape="circle"] {
        width: calc(48px * var(--orb-scale, 1));
        height: calc(48px * var(--orb-scale, 1));
        border-radius: 50%;
      }
      .st-dock-orb[data-shape="circle"].is-idle.side-right { transform: translateX(calc(24px * var(--orb-scale, 1))); border-radius: 50%; }
      .st-dock-orb[data-shape="circle"].is-idle.side-left { transform: translateX(calc(-24px * var(--orb-scale, 1))); border-radius: 50%; }
      .st-dock-orb[data-shape="circle"] .st-dock-orb-custom-img { border-radius: 50%; }

      /* 外型 3：清新水色书签体 */
      .st-dock-orb[data-shape="bookmark"] {
        width: calc(34px * var(--orb-scale, 1));
        height: calc(58px * var(--orb-scale, 1));
        background: linear-gradient(155deg, rgba(212, 248, 252, 0.88) 0%, rgba(132, 222, 236, 0.76) 55%, rgba(92, 198, 224, 0.82) 100%);
        border: 1px solid rgba(255, 255, 255, 0.88);
        box-shadow: 0 8px 22px rgba(42, 152, 178, 0.26), inset 0 1px 2px rgba(255, 255, 255, 0.92);
        color: #145b6e;
      }
      .st-dock-orb[data-shape="bookmark"].side-right { border-radius: calc(17px * var(--orb-scale, 1)) 5px 5px calc(17px * var(--orb-scale, 1)); }
      .st-dock-orb[data-shape="bookmark"].side-left { border-radius: 5px calc(17px * var(--orb-scale, 1)) calc(17px * var(--orb-scale, 1)) 5px; }
      .st-dock-orb[data-shape="bookmark"]::before {
        content: "";
        position: absolute;
        width: calc(4px * var(--orb-scale, 1));
        height: calc(18px * var(--orb-scale, 1));
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.72);
        pointer-events: none;
      }
      .st-dock-orb[data-shape="bookmark"].side-right::before { left: 4px; }
      .st-dock-orb[data-shape="bookmark"].side-left::before { right: 4px; }
      .st-dock-orb[data-shape="bookmark"].is-idle.side-right { transform: translateX(calc(14px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.74); }
      .st-dock-orb[data-shape="bookmark"].is-idle.side-left { transform: translateX(calc(-14px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.74); }
      .st-dock-orb[data-shape="bookmark"] .st-dock-orb-icon { width: calc(17px * var(--orb-scale, 1)); height: calc(17px * var(--orb-scale, 1)); }
      .st-dock-orb[data-shape="bookmark"] .st-dock-orb-custom-img { width: calc(24px * var(--orb-scale, 1)); height: calc(24px * var(--orb-scale, 1)); border-radius: 8px; }

      /* 外型 4：呼吸灯体 */
      .st-dock-orb[data-shape="breathe"] {
        width: calc(46px * var(--orb-scale, 1));
        height: calc(46px * var(--orb-scale, 1));
        border-radius: 50%;
        background: radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.92), var(--dock-bg-strong) 58%, rgba(var(--dock-accent-rgb), 0.30) 100%);
        border: 1.5px solid rgba(var(--dock-accent-rgb), 0.55);
        animation: stOrbBreathe 3.2s ease-in-out infinite;
      }
      .st-dock-orb[data-shape="breathe"].is-idle.side-right { transform: translateX(calc(21px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.78); border-radius: 50%; }
      .st-dock-orb[data-shape="breathe"].is-idle.side-left { transform: translateX(calc(-21px * var(--orb-scale, 1))); opacity: calc(var(--orb-opacity, 0.86) * 0.78); border-radius: 50%; }
      .st-dock-orb[data-shape="breathe"] .st-dock-orb-custom-img { border-radius: 50%; }

      /* 自定义悬浮窗本体颜色（适用于全部 4 种外型） */
      .st-dock-orb[data-custom-color="true"] {
        background: var(--orb-custom-bg) !important;
        color: var(--orb-custom-fg) !important;
      }

      .st-dock-orb-icon { width: calc(22px * var(--orb-scale, 1)); height: calc(22px * var(--orb-scale, 1)); transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1); }
      .st-dock-orb.is-open .st-dock-orb-icon { transform: rotate(45deg); }
      .st-dock-orb-custom-img { width: calc(34px * var(--orb-scale, 1)); height: calc(34px * var(--orb-scale, 1)); border-radius: 11px; object-fit: cover; pointer-events: none; }

      .st-dock-badge {
        position: absolute;
        top: -5px;
        right: -5px;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        background: var(--dock-accent);
        color: #fff;
        font-size: 11px;
        font-weight: 600;
        line-height: 18px;
        text-align: center;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
        pointer-events: none;
        transition: opacity 0.2s ease, transform 0.2s ease;
      }
      .st-dock-orb.is-idle .st-dock-badge { opacity: 0; transform: scale(0.6); }

      .st-dock-panel {
        position: fixed;
        width: min(356px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
        max-height: min(520px, calc(100vh - 76px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)));
        max-height: min(520px, calc(100dvh - 76px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)));
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        display: flex;
        flex-direction: column;
        border-radius: var(--dock-radius);
        background: var(--dock-bg);
        backdrop-filter: blur(var(--dock-blur)) saturate(180%);
        -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(180%);
        border: 1px solid var(--dock-border);
        box-shadow: var(--dock-shadow);
        color: var(--dock-text);
        pointer-events: none;
        opacity: 0;
        transform: scale(0.92) translateY(6px);
        transition: opacity 0.24s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
        overflow: hidden;
        z-index: 99951;
      }
      .st-dock-panel.is-open { pointer-events: auto; opacity: 1; transform: scale(1) translateY(0); }
      /* 诊断长列表页临时关闭实时 backdrop-filter，彻底避免手机端滚动触发 GPU 合成器死锁 */
      .st-dock-panel.is-diag-mode {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        background: var(--dock-bg-strong);
      }

      .st-dock-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 12px 9px 14px;
        border-bottom: 1px solid var(--dock-border-soft);
        user-select: none;
        gap: 6px;
      }
      .st-dock-title-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .st-dock-title { font-size: 14px; font-weight: 600; letter-spacing: 0.02em; white-space: nowrap; }
      .st-dock-ver-pill {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
        background: rgba(var(--dock-ink-rgb), 0.07);
        color: rgba(var(--dock-ink-rgb), 0.78);
        font-size: 11px;
        font-weight: 500;
        line-height: 1.3;
        cursor: pointer;
        white-space: nowrap;
        transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
      }
      .st-dock-ver-pill:hover {
        background: rgba(var(--dock-accent-rgb), 0.14);
        border-color: rgba(var(--dock-accent-rgb), 0.36);
        color: rgb(var(--dock-ink-rgb));
      }
      .st-dock-ver-pill.is-active {
        background: rgba(var(--dock-accent-rgb), 0.18);
        border-color: rgba(var(--dock-accent-rgb), 0.45);
        color: rgb(var(--dock-accent-rgb));
      }
      .st-dock-ver-dot {
        display: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #ef4444;
        box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.25);
      }
      .st-dock-ver-pill.has-update .st-dock-ver-dot {
        display: inline-block;
      }

      .st-update-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-bottom: 10px;
        border-bottom: 1px solid rgba(var(--dock-ink-rgb), 0.10);
      }
      .st-update-back-btn {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: none;
        background: rgba(var(--dock-ink-rgb), 0.07);
        color: rgb(var(--dock-ink-rgb));
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .st-update-back-btn:hover { background: rgba(var(--dock-ink-rgb), 0.14); }
      .st-update-title { font-size: 14px; font-weight: 600; flex: 1; }
      .st-update-tag {
        font-size: 10px;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(var(--dock-accent-rgb), 0.16);
        color: rgb(var(--dock-accent-rgb));
        font-weight: 600;
      }
      .st-update-meta {
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 12.5px;
        line-height: 1.5;
        color: rgba(var(--dock-ink-rgb), 0.88);
      }
      .st-update-status {
        font-size: 12px;
        color: rgba(var(--dock-ink-rgb), 0.72);
      }
      .st-update-status.is-new { color: rgb(var(--dock-accent-rgb)); font-weight: 600; }
      .st-update-status.is-err { color: #e05252; }
      .st-update-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .st-update-btn {
        flex: 0 0 auto;
        padding: 7px 14px;
        border-radius: 10px;
        border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
        background: rgba(var(--dock-ink-rgb), 0.08);
        color: rgb(var(--dock-ink-rgb));
        font-size: 12.5px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.15s ease, opacity 0.15s ease, border-color 0.15s ease;
      }
      .st-update-btn:hover:not(:disabled) {
        background: rgba(var(--dock-ink-rgb), 0.15);
      }
      .st-update-btn.is-primary:not(:disabled) {
        background: rgb(var(--dock-accent-rgb));
        border-color: rgb(var(--dock-accent-rgb));
        color: #ffffff;
      }
      .st-update-btn:disabled {
        opacity: 0.42;
        cursor: not-allowed;
      }
      .st-update-config {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 9px 10px;
        border-radius: 11px;
        background: rgba(var(--dock-ink-rgb), 0.05);
        border: 1px solid rgba(var(--dock-ink-rgb), 0.09);
      }
      .st-update-source-row {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .st-update-source-input {
        flex: 1;
        min-width: 0;
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid rgba(var(--dock-ink-rgb), 0.16);
        background: rgba(var(--dock-surface-rgb), 0.65);
        color: rgb(var(--dock-ink-rgb));
        font-size: 11.5px;
        outline: none;
      }
      .st-update-source-input:focus {
        border-color: rgb(var(--dock-accent-rgb));
      }
      .st-update-divider {
        height: 1px;
        background: rgba(var(--dock-ink-rgb), 0.10);
        margin: 2px 0;
      }
      .st-update-log-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .st-update-log-ver {
        font-size: 13.5px;
        font-weight: 700;
        margin-bottom: 5px;
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .st-update-log-date {
        font-size: 11px;
        font-weight: 400;
        color: rgba(var(--dock-ink-rgb), 0.52);
      }
      .st-update-log-ul {
        margin: 0;
        padding-left: 16px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 12px;
        line-height: 1.55;
        color: rgba(var(--dock-ink-rgb), 0.84);
      }
      .st-dock-count {
        font-size: 11px;
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--dock-accent-soft);
        color: var(--dock-accent);
        font-weight: 600;
      }
      .st-dock-actions { display: flex; align-items: center; gap: 2px; }
      .st-dock-btn {
        width: 29px;
        height: 29px;
        border: none;
        border-radius: 9px;
        background: transparent;
        color: var(--dock-text);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.18s ease, color 0.18s ease, transform 0.15s ease;
        padding: 0;
      }
      .st-dock-btn:hover { background: var(--dock-tile-hover); }
      .st-dock-btn:active { transform: scale(0.92); }
      .st-dock-btn.is-active { background: var(--dock-accent); color: #fff; }
      .st-dock-btn[data-action="diagnostics"] { position: relative; }
      .st-dock-btn[data-action="diagnostics"]::after {
        content: "";
        position: absolute;
        top: 4px;
        right: 4px;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        opacity: 0;
        transform: scale(0.5);
        transition: opacity 0.2s ease, transform 0.2s ease;
        pointer-events: none;
      }
      .st-dock-btn[data-action="diagnostics"].has-diag-error::after {
        background: #ef4444;
        box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.28);
        opacity: 1;
        transform: scale(1);
      }
      .st-dock-btn[data-action="diagnostics"].has-diag-warn::after {
        background: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.28);
        opacity: 1;
        transform: scale(1);
      }
      .st-diag-wrap {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .st-diag-summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 11px;
        border-radius: 12px;
        background: var(--dock-tile-bg);
        border: 1px solid var(--dock-border-soft);
        font-size: 12px;
      }
      .st-diag-summary-stats {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .st-diag-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
      }
      .st-diag-pill.is-error { background: rgba(239, 68, 68, 0.16); color: #dc2626; }
      .st-diag-pill.is-warn { background: rgba(245, 158, 11, 0.18); color: #b45309; }
      .st-diag-pill.is-ok { background: rgba(16, 185, 129, 0.16); color: #059669; }
      #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-error { color: #fca5a5; }
      #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-warn { color: #fcd34d; }
      #${ROOT_ID}[data-theme="dark"] .st-diag-pill.is-ok { color: #6ee7b7; }
      .st-diag-actions-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .st-diag-issue-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .st-diag-card {
        padding: 9px 10px;
        border-radius: 12px;
        background: var(--dock-tile-bg);
        border: 1px solid var(--dock-border-soft);
        border-left: 3px solid var(--dock-accent);
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 11.5px;
        line-height: 1.5;
      }
      .st-diag-card.is-error { border-left-color: #ef4444; }
      .st-diag-card.is-warn { border-left-color: #f59e0b; }
      .st-diag-card.is-info { border-left-color: #3b82f6; }
      .st-diag-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-weight: 600;
      }
      .st-diag-code-badge { white-space: nowrap; flex-shrink: 0;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 10px;
        padding: 1px 6px;
        border-radius: 6px;
        background: rgba(120, 120, 130, 0.14);
        color: var(--dock-text-muted);
      }
      .st-diag-card-sol {
        padding: 5px 8px;
        border-radius: 8px;
        background: var(--dock-accent-soft);
        color: var(--dock-text);
      }
      .st-diag-snippet {
        margin: 0;
        padding: 6px 8px;
        border-radius: 8px;
        background: rgba(15, 23, 42, 0.88);
        color: #e2e8f0;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 10.5px;
        line-height: 1.45;
        max-height: 92px;
        overflow: hidden;
        white-space: pre-wrap;
        word-break: break-all;
      }
      .st-diag-test-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .st-diag-test-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 9px;
        border-radius: 10px;
        background: var(--dock-tile-bg);
        border: 1px solid var(--dock-border-soft);
        font-size: 11.5px;
      }
      .st-diag-test-meta {
        min-width: 0;
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .st-diag-report-box {
        width: 100%;
        min-height: 120px;
        max-height: 190px;
        padding: 8px;
        border-radius: 10px;
        border: 1px solid var(--dock-border-soft);
        background: rgba(15, 23, 42, 0.88);
        color: #e2e8f0;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 10.5px;
        line-height: 1.45;
        resize: vertical;
        box-sizing: border-box;
        user-select: text;
        -webkit-user-select: text;
      }


      .st-dock-folders {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 12px;
        overflow-x: auto;
        border-bottom: 1px solid var(--dock-border-soft);
        scrollbar-width: none;
        user-select: none;
      }
      .st-dock-folders::-webkit-scrollbar { display: none; }
      .st-folder-tab {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--dock-border-soft);
        background: var(--dock-tile-bg);
        color: var(--dock-text);
        font-size: 11.5px;
        white-space: nowrap;
        cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
      }
      .st-folder-tab.is-active { background: var(--dock-accent); border-color: var(--dock-accent); color: #fff; font-weight: 600; }
      .st-folder-tab-num { font-size: 10px; opacity: 0.72; }
      .st-folder-tab-del { display: none; margin-left: 2px; font-size: 12px; line-height: 1; opacity: 0.85; }
      .st-dock-panel.is-sorting .st-folder-tab-del { display: inline; }
      .st-folder-add {
        padding: 4px 9px;
        border-radius: 999px;
        border: 1px dashed var(--dock-accent);
        background: transparent;
        color: var(--dock-accent);
        font-size: 11.5px;
        white-space: nowrap;
        cursor: pointer;
      }

      .st-dock-sort-hint {
        display: none;
        padding: 6px 12px;
        font-size: 11px;
        color: var(--dock-accent);
        background: var(--dock-accent-soft);
        border-bottom: 1px solid var(--dock-border-soft);
        text-align: center;
      }
      .st-dock-panel.is-sorting .st-dock-sort-hint { display: block; }

      .st-dock-grid {
        display: grid;
        grid-template-columns: repeat(var(--dock-cols), minmax(0, 1fr));
        gap: 10px;
        padding: 12px;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        min-height: 92px;
      }
      #${ROOT_ID}[data-cols="5"] .st-dock-panel {
        width: min(94vw, 396px);
      }
      #${ROOT_ID}[data-cols="5"] .st-dock-grid {
        gap: 6px;
        padding: 10px;
        max-height: min(64vh, 430px);
      }
      #${ROOT_ID}[data-cols="5"] .st-dock-slot {
        padding: 7px 3px 6px;
        gap: 4px;
      }
      #${ROOT_ID}[data-cols="5"] .st-dock-slot-label {
        font-size: 10.5px;
      }
      .st-dock-empty {
        grid-column: 1 / -1;
        text-align: center;
        padding: 14px 10px;
        font-size: 12px;
        color: var(--dock-text-muted);
        line-height: 1.6;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }
      .st-quick-assign-list {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
        margin-top: 2px;
      }
      .st-quick-assign-chip {
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px dashed var(--dock-accent);
        background: var(--dock-tile-bg);
        color: var(--dock-text);
        font-size: 11px;
        cursor: pointer;
      }
      .st-quick-assign-chip:hover {
        background: var(--dock-accent);
        color: #fff;
        border-style: solid;
      }

      .st-dock-slot {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 10px 5px 8px;
        border-radius: 16px;
        background: var(--dock-tile-bg);
        border: 1px solid var(--dock-border-soft);
        cursor: pointer;
        transition: background 0.18s ease, transform 0.2s ease, border-color 0.18s ease;
        user-select: none;
      }
      .st-dock-slot:hover { background: var(--dock-tile-hover); border-color: var(--dock-border); }
      .st-dock-slot:active { transform: scale(0.96); }
      .st-dock-panel.is-sorting .st-dock-slot { cursor: grab; touch-action: none; border-style: dashed; border-color: var(--dock-accent); }
      .st-dock-slot.is-drag-source { opacity: 0.35; transform: scale(0.95); }

      .st-dock-slot-stage {
        width: var(--dock-icon-size, 46px);
        height: var(--dock-icon-size, 46px);
        border-radius: calc(var(--dock-icon-size, 46px) * 0.30);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        position: relative;
        isolation: isolate;
        pointer-events: none;
      }
      .st-dock-slot-stage .st-preset-icon {
        transform: scale(var(--dock-icon-scale, 1));
        transform-origin: center center;
      }
      .st-dock-slot-stage[data-shape="circle"] { border-radius: 50%; }
      .st-dock-slot-stage[data-shape="raw"] { border-radius: 4px; }
      #${ROOT_ID}[data-icon-frost="on"] .st-dock-slot-stage::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: 4;
        backdrop-filter: blur(var(--icon-frost-blur, 0px)) saturate(145%);
        -webkit-backdrop-filter: blur(var(--icon-frost-blur, 0px)) saturate(145%);
        background: linear-gradient(
          145deg,
          rgba(255, 255, 255, var(--icon-frost-hi, 0)),
          rgba(255, 255, 255, var(--icon-frost-lo, 0)) 58%,
          rgba(255, 255, 255, var(--icon-frost-hi, 0))
        );
        border: 1px solid rgba(255, 255, 255, var(--icon-frost-border, 0));
        box-shadow:
          inset 0 1px 2px rgba(255, 255, 255, var(--icon-frost-rim, 0)),
          inset 0 -1px 2px rgba(0, 0, 0, 0.08);
      }
      .st-dock-custom-img { width: calc(var(--dock-icon-size, 46px) - 2px); height: calc(var(--dock-icon-size, 46px) - 2px); object-fit: cover; border-radius: inherit; display: block; }
      .st-dock-mirror-wrap { display: flex; align-items: center; justify-content: center; transform-origin: center center; transform: scale(calc(var(--mirror-base-scale, 1) * var(--dock-icon-scale, 1))); flex-shrink: 0; pointer-events: none; }
      .st-dock-slot-stage.is-native-reparent { pointer-events: auto !important; }
      .st-dock-native-wrap { display: flex; align-items: center; justify-content: center; transform-origin: center center; transform: scale(calc(var(--native-base-scale, 1) * var(--dock-icon-scale, 1))); flex-shrink: 0; pointer-events: auto; }
      .st-dock-slot, .st-dock-orb { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
      .st-dock-footer { padding-bottom: max(10px, env(safe-area-inset-bottom, 0px)); }
      .st-dock-fallback-icon {
        width: calc(var(--dock-icon-size, 46px) * 0.84);
        height: calc(var(--dock-icon-size, 46px) * 0.84);
        border-radius: calc(var(--dock-icon-size, 46px) * 0.26);
        background: var(--dock-accent-soft);
        color: var(--dock-accent);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: calc(var(--dock-icon-size, 46px) * 0.35);
        font-weight: 600;
      }
      .st-dock-slot-label {
        width: 100%;
        font-size: 11px;
        line-height: 1.25;
        color: var(--dock-text);
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        opacity: 0.9;
      }

      .st-dock-slot-badge-btn {
        display: none;
        position: absolute;
        top: -5px;
        width: 20px;
        height: 20px;
        border-radius: 999px;
        border: 1px solid var(--dock-border);
        color: #fff;
        font-size: 11px;
        line-height: 18px;
        text-align: center;
        cursor: pointer;
        padding: 0;
        z-index: 3;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
      }
      .st-dock-release-btn { right: -5px; background: #d9534f; }
      .st-dock-edit-btn { left: -5px; background: var(--dock-accent); }
      .st-dock-panel.is-sorting .st-dock-slot-badge-btn { display: flex; align-items: center; justify-content: center; }

      .st-dock-released-bar {
        display: none;
        align-items: center;
        justify-content: space-between;
        padding: 7px 14px;
        font-size: 11.5px;
        color: var(--dock-text-muted);
        border-top: 1px solid var(--dock-border-soft);
        background: var(--dock-accent-soft);
        gap: 8px;
      }
      .st-dock-released-bar.is-visible { display: flex; }
      .st-dock-reclaim-btn {
        border: none;
        border-radius: 999px;
        padding: 3px 10px;
        font-size: 11px;
        font-weight: 600;
        background: var(--dock-accent);
        color: #fff;
        cursor: pointer;
        white-space: nowrap;
      }

      .st-dock-subview {
        display: none;
        flex: 1;
        min-height: 0;
        flex-direction: column;
        gap: 10px;
        padding: 12px 14px;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        touch-action: pan-y;
        font-size: 12px;
      }
      .st-dock-subview.is-visible { display: flex; }
      .st-dock-field { display: flex; flex-direction: column; gap: 5px; }
      .st-dock-field-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .st-dock-field-label { font-size: 11.5px; font-weight: 600; color: var(--dock-text); }
      .st-dock-input {
        width: 100%;
        box-sizing: border-box;
        padding: 6px 9px;
        border-radius: 10px;
        border: 1px solid var(--dock-border-soft);
        background: var(--dock-tile-bg);
        color: var(--dock-text);
        font-size: 15px;
        outline: none;
      }
      .st-dock-range { width: 100%; accent-color: var(--dock-accent); margin: 0; }
      .st-swatch-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .st-swatch {
        width: 24px;
        height: 24px;
        border-radius: 999px;
        border: 1.5px solid var(--dock-border);
        cursor: pointer;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16);
        padding: 0;
      }
      .st-swatch.is-active { outline: 2px solid var(--dock-accent); outline-offset: 2px; }
      .st-chip-group { display: flex; flex-wrap: wrap; gap: 6px; }
      .st-chip-btn {
        padding: 5px 10px;
        border-radius: 10px;
        border: 1px solid var(--dock-border-soft);
        background: var(--dock-tile-bg);
        color: var(--dock-text);
        font-size: 11.5px;
        cursor: pointer;
      }
      .st-chip-btn.is-active { background: var(--dock-accent); border-color: var(--dock-accent); color: #fff; }
      .st-chip-btn-add { border-style: dashed; border-color: var(--dock-accent); color: var(--dock-accent); background: transparent; }

      .st-preset-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
      .st-preset-pick {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        padding: 6px 2px;
        border-radius: 12px;
        border: 1px solid var(--dock-border-soft);
        background: var(--dock-tile-bg);
        cursor: pointer;
        color: var(--dock-text);
        font-size: 10px;
      }
      .st-preset-pick.is-active { border-color: var(--dock-accent); background: var(--dock-accent-soft); }
      .st-preset-pick .st-preset-icon { transform: scale(0.76); margin: -4px 0; }

      .st-dock-primary-btn {
        padding: 7px 12px;
        border-radius: 10px;
        border: none;
        background: var(--dock-accent);
        color: #fff;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .st-dock-ghost-btn {
        padding: 7px 12px;
        border-radius: 10px;
        border: 1px solid var(--dock-border-soft);
        background: var(--dock-tile-bg);
        color: var(--dock-text);
        font-size: 12px;
        cursor: pointer;
      }

      .st-dock-drag-ghost {
        position: fixed;
        z-index: 99965;
        pointer-events: none;
        border-radius: 16px;
        background: var(--dock-bg-strong);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        border: 1.5px solid var(--dock-accent);
        box-shadow: var(--dock-shadow);
        transform: scale(1.06);
        opacity: 0.94;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 10px 6px 8px;
        color: var(--dock-text);
      }

      .st-dock-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 9px 14px;
        border-top: 1px solid var(--dock-border-soft);
        font-size: 11.5px;
        color: var(--dock-text-muted);
        user-select: none;
        gap: 8px;
      }
      .st-dock-toggle { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
      .st-dock-toggle input { accent-color: var(--dock-accent); margin: 0; cursor: pointer; }

      .st-dock-pick-banner {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translateX(-50%);
        max-width: calc(100vw - 24px);
        padding: 9px 14px;
        border-radius: 999px;
        background: var(--dock-bg-strong);
        backdrop-filter: blur(18px) saturate(160%);
        -webkit-backdrop-filter: blur(18px) saturate(160%);
        border: 1px solid var(--dock-border);
        box-shadow: var(--dock-shadow);
        color: var(--dock-text);
        font-size: 12px;
        display: none;
        align-items: center;
        gap: 10px;
        pointer-events: auto;
        z-index: 99960;
        white-space: nowrap;
      }
      .st-dock-pick-banner.is-visible { display: flex; }
      .st-dock-prompt-mask {
        position: fixed;
        inset: 0;
        background: rgba(15, 18, 26, 0.42);
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
        z-index: 99968;
        padding: 16px;
      }
      .st-dock-prompt-box {
        width: min(310px, calc(100vw - 32px));
        border-radius: 18px;
        background: var(--dock-bg-strong);
        backdrop-filter: blur(18px) saturate(160%);
        -webkit-backdrop-filter: blur(18px) saturate(160%);
        border: 1px solid var(--dock-border);
        box-shadow: var(--dock-shadow);
        color: var(--dock-text);
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .st-dock-prompt-title { font-size: 13.5px; font-weight: 600; }
      .st-dock-prompt-actions { display: flex; justify-content: flex-end; gap: 8px; }
      .st-dock-pick-text { overflow: hidden; text-overflow: ellipsis; }
      .st-dock-pick-cancel {
        border: none;
        border-radius: 999px;
        padding: 3px 10px;
        font-size: 11.5px;
        background: var(--dock-accent);
        color: #fff;
        cursor: pointer;
        flex-shrink: 0;
      }
      .st-dock-pick-highlight {
        outline: 2.5px dashed #ff6b6b !important;
        outline-offset: 2px !important;
      }
    `;
    doc.head.appendChild(styleEl);
  }

  // ==================== DOM 构建 ====================

  let styleEl, rootEl, orbEl, badgeEl, panelEl, folderBarEl, gridEl, countEl, sortBtn, themeBtn, settingsViewEl, itemEditorEl, releasedBarEl, releasedTextEl, footerEl, pickBannerEl, pickTextEl;

  function renderOrbIcon() {
    if (!orbEl) return;
    const customImg = resolveStoredIconUrl(state.appearance.orbCustomIcon);
    const shape = state.appearance.orbShape || 'squircle';
    let iconHtml = '';
    if (customImg) {
      iconHtml = `<img class="st-dock-orb-custom-img" src="${escapeAttr(customImg)}" alt="" />`;
    } else if (shape === 'bookmark') {
      iconHtml = `<svg class="st-dock-orb-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4.5L5 20V5a1 1 0 0 1 1-1z"></path>
      </svg>`;
    } else {
      iconHtml = `<svg class="st-dock-orb-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="4" width="6.5" height="6.5" rx="2"></rect>
        <rect x="13.5" y="4" width="6.5" height="6.5" rx="2"></rect>
        <rect x="4" y="13.5" width="6.5" height="6.5" rx="2"></rect>
        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"></rect>
      </svg>`;
    }
    const count = dockedItems.size;
    orbEl.innerHTML = `${iconHtml}<span class="st-dock-badge" style="display:${count > 0 ? 'block' : 'none'}">${count}</span>`;
    badgeEl = orbEl.querySelector('.st-dock-badge');
  }

  function buildUI() {
    const oldRoot = doc.getElementById(ROOT_ID);
    if (oldRoot) oldRoot.remove();

    rootEl = doc.createElement('div');
    rootEl.id = ROOT_ID;
    rootEl.setAttribute('data-st-dock-ignore', 'true');

    orbEl = doc.createElement('button');
    orbEl.type = 'button';
    orbEl.className = `st-dock-orb side-${state.side}`;
    orbEl.dataset.shape = state.appearance.orbShape || 'squircle';
    orbEl.setAttribute('aria-label', '打开玻璃收纳盒');
    renderOrbIcon();

    panelEl = doc.createElement('div');
    panelEl.className = 'st-dock-panel';
    panelEl.innerHTML = `
      <div class="st-dock-header">
        <div class="st-dock-title-wrap">
          <span class="st-dock-title">玻璃收纳盒</span>
          <button type="button" class="st-dock-ver-pill" data-action="updates" title="查看更新公告与热更新">
            <span>v${SCRIPT_VERSION}</span><span class="st-dock-ver-dot"></span>
          </button>
          <span class="st-dock-count">0</span>
        </div>
        <div class="st-dock-actions">
          <button type="button" class="st-dock-btn" data-action="scan" title="重新扫描并同步图标">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12a9 9 0 1 1-2.64-6.36"></path>
              <polyline points="21 3 21 9 15 9"></polyline>
            </svg>
          </button>
          <button type="button" class="st-dock-btn" data-action="pick" title="手动拾取悬浮球/灵动岛">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9"></circle>
              <line x1="12" y1="8" x2="12" y2="16"></line>
              <line x1="8" y1="12" x2="16" y2="12"></line>
            </svg>
          </button>
          <button type="button" class="st-dock-btn" data-action="sort" title="编辑：自由排序 / 改图标 / 移出">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="5 9 2 12 5 15"></polyline>
              <polyline points="9 5 12 2 15 5"></polyline>
              <polyline points="15 19 12 22 9 19"></polyline>
              <polyline points="19 9 22 12 19 15"></polyline>
              <line x1="2" y1="12" x2="22" y2="12"></line>
              <line x1="12" y1="2" x2="12" y2="22"></line>
            </svg>
          </button>
          <button type="button" class="st-dock-btn" data-action="diagnostics" title="错误扫描与冲突诊断">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </button>
          <button type="button" class="st-dock-btn" data-action="appearance" title="毛玻璃质感与外观美化">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle>
              <circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle>
              <circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle>
              <circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle>
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path>
            </svg>
          </button>
          <button type="button" class="st-dock-btn" data-action="close" title="收起">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>
      <div class="st-dock-folders"></div>
      <div class="st-dock-sort-hint">按住拖动排序 · 点左上 ✎ 改图标/分类 · 点右上 × 移出</div>
      <div class="st-dock-grid"></div>
      <div class="st-dock-subview" data-view="appearance"></div>
      <div class="st-dock-subview" data-view="item-editor"></div>
      <div class="st-dock-subview" data-view="updates"></div>
      <div class="st-dock-subview" data-view="diagnostics"></div>
      <div class="st-dock-released-bar">
        <span class="st-dock-released-text">已移出 0 项</span>
        <button type="button" class="st-dock-reclaim-btn">全部收回</button>
      </div>
      <div class="st-dock-footer">
        <label class="st-dock-toggle">
          <input type="checkbox" data-setting="autoCollapse" ${state.autoCollapse ? 'checked' : ''} />
          <span>点击后自动收起</span>
        </label>
        <label class="st-dock-toggle" title="勾选：贴边半隐时点两次再展开；取消勾选：点一次直接展开">
          <input type="checkbox" data-setting="doubleTapWake" ${state.doubleTapWake !== false ? 'checked' : ''} />
          <span>点两次防误触</span>
        </label>
        <label class="st-dock-toggle">
          <input type="checkbox" data-setting="autoHide" ${state.autoHide ? 'checked' : ''} />
          <span>贴边半隐防误触</span>
        </label>
      </div>
    `;

    folderBarEl = panelEl.querySelector('.st-dock-folders');
    gridEl = panelEl.querySelector('.st-dock-grid');
    countEl = panelEl.querySelector('.st-dock-count');
    sortBtn = panelEl.querySelector('[data-action="sort"]');
    themeBtn = panelEl.querySelector('[data-action="appearance"]');
    settingsViewEl = panelEl.querySelector('[data-view="appearance"]');
    itemEditorEl = panelEl.querySelector('[data-view="item-editor"]');
    updatesViewEl = panelEl.querySelector('[data-view="updates"]');
    diagViewEl = panelEl.querySelector('[data-view="diagnostics"]');
    diagBtn = panelEl.querySelector('[data-action="diagnostics"]');
    verPillBtn = panelEl.querySelector('.st-dock-ver-pill');
    releasedBarEl = panelEl.querySelector('.st-dock-released-bar');
    releasedTextEl = panelEl.querySelector('.st-dock-released-text');
    footerEl = panelEl.querySelector('.st-dock-footer');

    pickBannerEl = doc.createElement('div');
    pickBannerEl.className = 'st-dock-pick-banner';
    pickBannerEl.innerHTML = `
      <span class="st-dock-pick-text">连续拾取中：依次点屏幕上的悬浮窗即可收纳</span>
      <button type="button" class="st-dock-pick-cancel">完成</button>
    `;
    pickTextEl = pickBannerEl.querySelector('.st-dock-pick-text');

    rootEl.appendChild(orbEl);
    rootEl.appendChild(panelEl);
    rootEl.appendChild(pickBannerEl);
    doc.body.appendChild(rootEl);

    applyAppearanceVars();
    renderFolderBar();
    updateReleasedBar();
    positionOrb();
    bindUIEvents();
    scheduleIdleHide();
  }

  function updateReleasedBar() {
    if (!releasedBarEl || !releasedTextEl) return;
    const n = state.ignored.length;
    const showMain = !isSettingsOpen && !isUpdatesOpen && !isDiagOpen && !editingSig;
    releasedBarEl.classList.toggle('is-visible', showMain && n > 0);
    if (n > 0) {
      releasedTextEl.textContent = `已手动移出 ${n} 个悬浮窗`;
    }
  }

  // ==================== 文件夹分类栏 ====================

  function getFolderItemCount(folderId) {
    if (folderId === 'all') return dockedItems.size;
    let n = 0;
    for (const [sig, item] of dockedItems.entries()) {
      if (folderId === 'cat_script') {
        if (getItemSourceType(sig, item) === 'script') n++;
        continue;
      }
      if (folderId === 'cat_extension') {
        if (getItemSourceType(sig, item) === 'extension') n++;
        continue;
      }
      const assigned = state.itemFolders[sig];
      const validAssigned = assigned && state.folders.some((f) => f.id === assigned) ? assigned : 'default';
      if (validAssigned === folderId) n++;
    }
    return n;
  }

  function assignItemSourceType(sig, sourceType) {
    if (!sig || (sourceType !== 'script' && sourceType !== 'extension')) return;
    state.itemSources[sig] = sourceType;
    const item = dockedItems.get(sig);
    if (item) item.sourceType = sourceType;
    saveState();
    renderFolderBar();
    applyFolderFilter();
  }

  function assignItemToFolder(sig, folderId) {
    if (!sig) return;
    if (!folderId || folderId === 'default') {
      delete state.itemFolders[sig];
    } else {
      state.itemFolders[sig] = folderId;
    }
    saveState();
    renderFolderBar();
    applyFolderFilter();
  }

  let lastFolderBarKey = '';

  function showInlinePrompt(title, defaultVal = '', placeholder = '') {
    return new Promise((resolve) => {
      if (!rootEl) {
        try { resolve(hostWin.prompt(title, defaultVal)); } catch (_) { resolve(null); }
        return;
      }
      const mask = doc.createElement('div');
      mask.className = 'st-dock-prompt-mask';
      const box = doc.createElement('div');
      box.className = 'st-dock-prompt-box';

      const titleEl = doc.createElement('div');
      titleEl.className = 'st-dock-prompt-title';
      titleEl.textContent = title;

      const input = doc.createElement('input');
      input.type = 'text';
      input.className = 'st-dock-input';
      input.value = String(defaultVal || '');
      input.placeholder = placeholder;
      input.maxLength = 12;

      const actions = doc.createElement('div');
      actions.className = 'st-dock-prompt-actions';
      const cancelBtn = doc.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'st-dock-ghost-btn';
      cancelBtn.textContent = '取消';
      const okBtn = doc.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'st-dock-primary-btn';
      okBtn.textContent = '确定';

      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      box.appendChild(titleEl);
      box.appendChild(input);
      box.appendChild(actions);
      mask.appendChild(box);
      rootEl.appendChild(mask);

      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        mask.remove();
        resolve(val);
      };
      cancelBtn.addEventListener('click', () => finish(null));
      okBtn.addEventListener('click', () => finish(input.value));
      mask.addEventListener('pointerdown', (e) => { if (e.target === mask) finish(null); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(input.value); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(null); }
      });
      setManagedTimeout(() => { try { input.focus(); input.select(); } catch (_) {} }, 20);
    });
  }

  function renderFolderBar(force = false) {
    if (!folderBarEl) return;

    const tabs = [
      { id: 'all', name: '全部', custom: false },
      { id: 'cat_script', name: '脚本悬浮', custom: false },
      { id: 'cat_extension', name: '扩展悬浮窗', custom: false },
      { id: 'default', name: '未分类', custom: false },
      ...state.folders.map((f) => ({ id: f.id, name: f.name, custom: true })),
    ];

    if (!tabs.some((t) => t.id === state.activeFolder)) {
      state.activeFolder = 'all';
    }

    const barKey = `${state.activeFolder}|${tabs.map((t) => `${t.id}:${t.name}:${getFolderItemCount(t.id)}`).join(',')}`;
    if (!force && barKey === lastFolderBarKey && folderBarEl.children.length > 0) {
      return;
    }
    lastFolderBarKey = barKey;
    folderBarEl.innerHTML = '';

    for (const tab of tabs) {
      const cnt = getFolderItemCount(tab.id);
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `st-folder-tab${state.activeFolder === tab.id ? ' is-active' : ''}`;
      btn.dataset.folderId = tab.id;
      btn.innerHTML = `<span>${escapeHtml(tab.name)}</span><span class="st-folder-tab-num">${cnt}</span>${tab.custom ? '<span class="st-folder-tab-del" title="删除文件夹">×</span>' : ''}`;

      btn.addEventListener('click', (e) => {
        if (e.target.classList.contains('st-folder-tab-del')) {
          e.stopPropagation();
          deleteFolder(tab.id);
          return;
        }
        state.activeFolder = tab.id;
        saveState();
        renderFolderBar();
        applyFolderFilter();
      });

      if (tab.custom) {
        btn.addEventListener('dblclick', async (e) => {
          e.stopPropagation();
          const next = await showInlinePrompt('重命名文件夹', tab.name, '最多 12 个字');
          if (next && next.trim()) {
            const f = state.folders.find((x) => x.id === tab.id);
            if (f) {
              f.name = next.trim().slice(0, 12);
              saveState();
              renderFolderBar();
            }
          }
        });
      }

      folderBarEl.appendChild(btn);
    }

    const addBtn = doc.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'st-folder-add';
    addBtn.textContent = '+ 文件夹';
    addBtn.addEventListener('click', async () => {
      const name = await showInlinePrompt('新建文件夹', '', '如：音乐、阅读、论坛');
      if (name && name.trim()) {
        const id = `f_${Date.now().toString(36)}`;
        state.folders.push({ id, name: name.trim().slice(0, 12) });
        state.activeFolder = id;
        saveState();
        renderFolderBar();
        applyFolderFilter();
      }
    });
    folderBarEl.appendChild(addBtn);
  }

  function deleteFolder(folderId) {
    state.folders = state.folders.filter((f) => f.id !== folderId);
    for (const sig of Object.keys(state.itemFolders)) {
      if (state.itemFolders[sig] === folderId) delete state.itemFolders[sig];
    }
    if (state.activeFolder === folderId) state.activeFolder = 'all';
    saveState();
    renderFolderBar();
    applyFolderFilter();
  }

  function applyFolderFilter() {
    let visibleCount = 0;
    for (const [sig, item] of dockedItems.entries()) {
      let show = false;
      if (state.activeFolder === 'all') {
        show = true;
      } else if (state.activeFolder === 'cat_script') {
        show = getItemSourceType(sig, item) === 'script';
      } else if (state.activeFolder === 'cat_extension') {
        show = getItemSourceType(sig, item) === 'extension';
      } else {
        const assigned = state.itemFolders[sig];
        const fid = assigned && state.folders.some((f) => f.id === assigned) ? assigned : 'default';
        show = fid === state.activeFolder;
      }
      item.slotEl.style.display = show ? 'flex' : 'none';
      if (show) visibleCount++;
    }
    renderEmptyState(visibleCount);
  }

  // ==================== 毛玻璃外观美化 & 单项编辑器 ====================

  // ==================== 自动更新与热补丁引擎 ====================

  function parseGithubRepo(rawSource) {
    const s = String(rawSource || '').trim();
    if (!s || s.endsWith('.json')) return '';
    const m = s.match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git|\/)?$/i);
    return m ? m[1] : '';
  }

  async function resolveLatestCommitSha(repo) {
    if (!repo) return '';
    try {
      const res = await hostWin.fetch(`https://api.github.com/repos/${repo}/commits/main?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github.v3+json' },
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data && typeof data.sha === 'string' && data.sha.length >= 7) {
          return data.sha;
        }
      }
    } catch (_) {}
    return '';
  }

  function resolveManifestUrls(rawSource, commitSha = '') {
    const s = String(rawSource || '').trim();
    if (!s) return [];
    const repo = parseGithubRepo(s);
    if (repo) {
      const urls = [];
      if (commitSha) {
        // 用精确 commit SHA 锁定 jsDelivr，彻底绕过 @main 分支 24 小时旧缓存，国内外均 0 秒直达最新版！
        urls.push(`https://cdn.jsdelivr.net/gh/${repo}@${commitSha}/manifest.json`);
        urls.push(`https://fastly.jsdelivr.net/gh/${repo}@${commitSha}/manifest.json`);
        urls.push(`https://raw.githubusercontent.com/${repo}/${commitSha}/manifest.json`);
      }
      urls.push(`https://raw.githubusercontent.com/${repo}/main/manifest.json`);
      urls.push(`https://fastly.jsdelivr.net/gh/${repo}@main/manifest.json`);
      urls.push(`https://cdn.jsdelivr.net/gh/${repo}@main/manifest.json`);
      return urls;
    }
    if (isAllowedUpdateUrl(s)) {
      return [s];
    }
    return [];
  }

  async function fetchFirstOk(urls, asJson = false) {
    let lastErr = null;
    for (const baseUrl of urls) {
      try {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const url = `${baseUrl}${sep}_t=${Date.now()}`;
        const res = await hostWin.fetch(url, { cache: 'no-store' });
        if (!res || !res.ok) throw new Error(`HTTP ${res?.status || 'ERR'}`);
        const data = asJson ? await res.json() : await res.text();
        return { data, url: baseUrl };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('网络请求失败');
  }

  function syncUpdateBadge() {
    if (!verPillBtn) return;
    const hasNew = compareSemver(updateRuntime.latestVersion, SCRIPT_VERSION) > 0;
    verPillBtn.classList.toggle('has-update', hasNew);
    verPillBtn.title = hasNew
      ? `发现新版本 v${updateRuntime.latestVersion}，点击查看更新公告`
      : `当前版本 v${SCRIPT_VERSION}，点击查看更新公告`;
  }

  async function checkForUpdates() {
    const source = (state.updateSource || DEFAULT_UPDATE_SOURCE || '').trim();
    const repo = parseGithubRepo(source);
    if (!source) {
      updateRuntime.status = 'unconfigured';
      updateRuntime.latestVersion = SCRIPT_VERSION;
      updateRuntime.message = '尚未配置更新源，请在下方填写 GitHub 仓库（如 用户名/仓库名）或 manifest.json 链接。';
      syncUpdateBadge();
      if (isUpdatesOpen) renderUpdatesPanel();
      return false;
    }

    updateRuntime.status = 'checking';
    updateRuntime.message = '正在获取仓库最新版本与更新公告…';
    if (isUpdatesOpen) renderUpdatesPanel();

    try {
      const commitSha = repo ? await resolveLatestCommitSha(repo) : '';
      const manifestUrls = resolveManifestUrls(source, commitSha);
      if (manifestUrls.length === 0) throw new Error('无效的更新源格式');

      const { data: manifest } = await fetchFirstOk(manifestUrls, true);
      if (!manifest || typeof manifest.version !== 'string') {
        throw new Error('manifest.json 缺少有效的 version 字段');
      }
      const remoteVer = manifest.version.replace(/^v/i, '').trim();
      updateRuntime.latestVersion = remoteVer;
      updateRuntime.latestSha = commitSha;
      if (Array.isArray(manifest.changelog) && manifest.changelog.length > 0) {
        updateRuntime.changelog = manifest.changelog;
      }
      updateRuntime.checkedAt = Date.now();
      state.lastUpdateCheck = updateRuntime.checkedAt;
      saveState();

      const hasNewerVer = compareSemver(remoteVer, SCRIPT_VERSION) > 0;
      if (hasNewerVer) {
        updateRuntime.status = 'available';
        updateRuntime.message = `发现新版本 v${remoteVer}，请在 SillyTavern「扩展 → 管理扩展」中直接更新（已启用原生 auto_update 机制）。`;
        syncUpdateBadge();
        if (isUpdatesOpen) renderUpdatesPanel();
        return true;
      }

      updateRuntime.status = 'up-to-date';
      updateRuntime.message = commitSha
        ? `当前已是最新版本（${commitSha.slice(0, 7)}）。`
        : '当前已是最新版本。';
      syncUpdateBadge();
      if (isUpdatesOpen) renderUpdatesPanel();
      return false;
    } catch (err) {
      updateRuntime.status = 'error';
      updateRuntime.message = `检查更新失败：${err?.message || '请检查网络或更新源地址'}`;
      syncUpdateBadge();
      if (isUpdatesOpen) renderUpdatesPanel();
      return false;
    }
  }

  function renderUpdatesPanel() {
    if (!updatesViewEl) return;
    const hasUpdate =
      compareSemver(updateRuntime.latestVersion, SCRIPT_VERSION) > 0 ||
      updateRuntime.status === 'available';
    const isBusy = updateRuntime.status === 'checking';
    const logs = Array.isArray(updateRuntime.changelog) && updateRuntime.changelog.length > 0
      ? updateRuntime.changelog
      : BUILTIN_CHANGELOG;
    const statusCls = updateRuntime.status === 'error'
      ? 'is-err'
      : (hasUpdate ? 'is-new' : '');

    updatesViewEl.innerHTML = `
      <div class="st-update-head">
        <button type="button" class="st-update-back-btn" data-update-action="back" title="返回">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
        </button>
        <span class="st-update-title">更新公告</span>
      </div>

      <div class="st-update-meta">
        <div>当前版本：<strong>v${escapeHtml(SCRIPT_VERSION)}</strong></div>
        <div>最新版本：<strong>v${escapeHtml(updateRuntime.latestVersion)}</strong></div>
        <div class="st-update-status ${statusCls}">${escapeHtml(updateRuntime.message)}</div>
      </div>

      <div class="st-update-actions">
        <button type="button" class="st-update-btn ${hasUpdate ? 'is-primary' : ''}" data-update-action="check" ${isBusy ? 'disabled' : ''}>
          ${isBusy ? '检查中…' : '检查更新'}
        </button>
      </div>

      <div class="st-update-config">
        <div class="st-update-log-date">本扩展已启用 SillyTavern 原生 auto_update，请在「扩展 → 管理扩展」中完成升级。</div>
        <div class="st-update-source-row">
          <input type="text" class="st-update-source-input" data-update-source value="${escapeAttr(state.updateSource || DEFAULT_UPDATE_SOURCE || '')}" placeholder="填 GitHub 用户名/仓库名 或 manifest.json 链接" />
          <button type="button" class="st-update-btn" data-update-action="save-source" style="padding:5px 10px;font-size:11.5px;">保存</button>
        </div>
      </div>

      <div class="st-update-divider"></div>

      <div class="st-update-log-list">
        ${logs.map((entry) => `
          <div>
            <div class="st-update-log-ver">
              <span>v${escapeHtml(String(entry.version || '').replace(/^v/i, ''))}</span>
              ${entry.date ? `<span class="st-update-log-date">${escapeHtml(entry.date)}</span>` : ''}
            </div>
            <ul class="st-update-log-ul">
              ${(Array.isArray(entry.items) ? entry.items : []).map((txt) => `<li>${escapeHtml(txt)}</li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>
    `;

    updatesViewEl.querySelector('[data-update-action="back"]')?.addEventListener('click', () => {
      switchSubView(null);
    });
    updatesViewEl.querySelector('[data-update-action="check"]')?.addEventListener('click', () => {
      checkForUpdates();
    });
    updatesViewEl.querySelector('[data-update-action="save-source"]')?.addEventListener('click', () => {
      const inp = updatesViewEl.querySelector('[data-update-source]');
      const rawVal = (inp?.value || '').trim();
      if (rawVal && !parseGithubRepo(rawVal) && !isAllowedUpdateUrl(rawVal)) {
        updateRuntime.status = 'error';
        updateRuntime.message = '仅允许 GitHub 仓库（用户名/仓库名）或 GitHub / jsDelivr 的 HTTPS manifest.json 链接。';
        renderUpdatesPanel();
        return;
      }
      state.updateSource = rawVal || DEFAULT_UPDATE_SOURCE;
      saveState();
      checkForUpdates();
    });
  }


  // ==================== v2.0.5 内置错误扫描与冲突诊断引擎 ====================

  function describeElSnapshot(el) {
    if (!el || el.nodeType !== 1) return { connected: false };
    let cs = null;
    let rect = { width: 0, height: 0, left: 0, top: 0 };
    try { cs = hostWin.getComputedStyle(el); } catch (_) {}
    try { rect = el.getBoundingClientRect(); } catch (_) {}
    const cls = typeof el.className === 'string' ? el.className.trim().slice(0, 120) : '';
    const parent = el.parentElement;
    return {
      connected: Boolean(el.isConnected),
      tag: el.tagName,
      id: el.id || '',
      className: cls,
      parentTag: parent ? `${parent.tagName}${parent.id ? '#' + parent.id : ''}` : '',
      inShadow: Boolean(el.getRootNode && el.getRootNode() !== doc),
      attrs: {
        parked: el.getAttribute('data-st-dock-parked'),
        open: el.getAttribute('data-st-dock-open'),
        reparented: el.getAttribute('data-st-dock-reparented'),
      },
      rect: {
        w: Math.round(rect.width || 0),
        h: Math.round(rect.height || 0),
        x: Math.round(rect.left || 0),
        y: Math.round(rect.top || 0),
      },
      computed: cs ? {
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        position: cs.position,
        pointerEvents: cs.pointerEvents,
        clipPath: cs.clipPath || cs.webkitClipPath || '',
        zIndex: cs.zIndex,
      } : null,
    };
  }

  function runDiagnosticScan() {
    const issues = [];
    const itemsSummary = [];
    const { vw, vh } = getViewportSize();

    // 1. 逐项扫描已收纳悬浮窗
    for (const [sig, item] of dockedItems.entries()) {
      const el = item.el;
      const label = item.labelEl?.textContent || sig;
      const snap = describeElSnapshot(el);
      itemsSummary.push({
        sig,
        label,
        dockMode: item.dockMode,
        userMode: state.itemModes?.[sig] || 'auto',
        expandedOpen: Boolean(item.expandedOpen),
        lastTriggerTrace: item.lastTriggerTrace || null,
        snapshot: snap,
      });

      if (!el || !el.isConnected) {
        issues.push({
          severity: 'error',
          code: 'ERR_NODE_DISCONNECTED',
          title: `「${label}」的原按钮不见了`,
          sig,
          targetName: label,
          reason: '这个小插件刚刚被关掉、删掉，或者自己刷新变了样子，盒子暂时找不到它。',
          solution: '点下面「一键修复」让盒子重新找一下；如果还是不行，刷新一下页面就行。',
          fixAction: 'rescan-item',
          snippet: JSON.stringify({ sig, dockMode: item.dockMode, snapshot: snap }, null, 2),
        });
        continue;
      }

      if (item.dockMode === 'reparent') {
        const inStage = Boolean(item.stageEl && item.stageEl.contains(el));
        if (!inStage) {
          issues.push({
            severity: 'error',
            code: 'ERR_REPARENT_DETACHED',
            title: `「${label}」自己跑出格子啦`,
            sig,
            targetName: label,
            reason: '这个图标原本直接放进了盒子里，但原插件又悄悄把它拉回别处了，所以盒子里变空、点不动。',
            solution: '点下面「一键修复」换用更稳的「影子代点」方式就行，不会再乱跑。',
            fixAction: 'switch-mirror',
            snippet: JSON.stringify({ sig, dockMode: 'reparent', inStage, snapshot: snap }, null, 2),
          });
        }

        const clipVal = String(snap.computed?.clipPath || '');
        const inlinePe = el.style?.getPropertyValue?.('pointer-events') || '';
        const inlinePePrio = el.style?.getPropertyPriority?.('pointer-events') || '';
        const hasParkedClass = el.classList?.contains?.('st-dock-parked');
        // 仅在真正被收纳盒停泊属性/预隐藏 clip-path/收纳盒施加的 !important 内联 pointer-events:none 锁死时才报错；
        // 不把原插件自身外壳（如 om-fab-main 外层非 !important 的 pointer-events:none、内层按钮可点击）误报为锁死！
        let hasInteractiveChild = false;
        if (inlinePe === 'none' && !clipVal.includes('100%') && snap.attrs.parked !== '1' && !hasParkedClass) {
          try {
            const innerTarget = resolveClickTarget(el);
            if (innerTarget && innerTarget !== el) {
              const ics = hostWin.getComputedStyle(innerTarget);
              if (ics && ics.pointerEvents !== 'none') hasInteractiveChild = true;
            }
          } catch (_) {}
        }
        const isActuallyLockedByDock =
          clipVal.includes('100%') ||
          snap.attrs.parked === '1' ||
          hasParkedClass ||
          (inlinePe === 'none' && inlinePePrio === 'important' && !hasInteractiveChild);
        if (isActuallyLockedByDock) {
          issues.push({
            severity: 'error',
            code: 'ERR_PREHIDE_CLIP_CONFLICT',
            title: `「${label}」被隐身罩住啦，暂时点不动`,
            sig,
            targetName: label,
            reason: '盒子的隐藏保护还没解开，把这个图标罩住了，所以看起来隐身或者点了没反应。',
            solution: '点下面「一键修复」，马上就能帮它解锁。',
            fixAction: 'fix-reparent-clip',
            snippet: JSON.stringify({
              sig,
              clipPath: snap.computed?.clipPath,
              inlinePointerEvents: inlinePe,
              pointerEvents: snap.computed?.pointerEvents,
              attrs: snap.attrs,
              preHideCssRule: el.id ? `#${el.id}` : '(no id)',
            }, null, 2),
          });
        }

        if (hasFrameworkVdomMarker(el) || snap.inShadow) {
          issues.push({
            severity: 'error',
            code: 'ERR_VDOM_REPARENT_RISK',
            title: `「${label}」比较娇气，不适合直接搬进盒子`,
            sig,
            targetName: label,
            reason: '这个插件直接搬走原按钮容易点不开、样子变乱甚至报错。',
            solution: '强烈建议点下面「一键修复」，改成更安全的「影子代点」方式。',
            fixAction: 'switch-mirror',
            snippet: JSON.stringify({ sig, inShadow: snap.inShadow, vdom: true, snapshot: snap }, null, 2),
          });
        }

        if (hasEmbeddedPopupOrPanel(el)) {
          issues.push({
            severity: 'warn',
            code: 'ERR_EMBEDDED_PANEL_CLIPPED',
            title: `「${label}」点开时窗口可能会被盒子挡住`,
            sig,
            targetName: label,
            reason: '这个按钮和它的大窗口是连在一起的，直接塞进小格子里，展开时容易被切掉一半。',
            solution: '点下面「一键修复」改成「影子代点」，这样窗口就能完整展开啦。',
            fixAction: 'switch-mirror',
            snippet: JSON.stringify({ sig, childrenCount: el.children?.length || 0, snapshot: snap }, null, 2),
          });
        }
      } else {
        // mirror 模式检查
        if (item.expandedOpen && (snap.attrs.parked === '1' || snap.computed?.pointerEvents === 'none')) {
          issues.push({
            severity: 'error',
            code: 'ERR_PARKED_POINTER_LOCK',
            title: `「${label}」已经打开，但被挡住点不了`,
            sig,
            targetName: label,
            reason: '这个插件的窗口已经弹出来了，但盒子忘了放开点击权限，所以暂时操作不了。',
            solution: '点下面「一键修复」立刻解锁；如果还不行，可以把它移出盒子单独用。',
            fixAction: 'unpark-item',
            snippet: JSON.stringify({ sig, expandedOpen: item.expandedOpen, snapshot: snap }, null, 2),
          });
        }

        if (snap.computed?.display === 'none' && !item.expandedOpen) {
          issues.push({
            severity: 'warn',
            code: 'WARN_ORIGINAL_DISPLAY_NONE',
            title: `「${label}」现在自己藏起来了`,
            sig,
            targetName: label,
            reason: '原插件把自己的按钮藏起来了（可能是还没开，或者只在聊天页才出现），所以点它可能没反应。',
            solution: '可以先点「测试点击」试试能不能叫醒它，或者去扩展设置看看是不是关掉了。',
            fixAction: null,
            snippet: JSON.stringify({ sig, snapshot: snap }, null, 2),
          });
        }

        const innerBtn = el.tagName !== 'BUTTON' && el.tagName !== 'A'
          ? el.querySelector?.('button:not([disabled]), a[href], [role="button"]')
          : null;
        if (innerBtn && (el.children?.length || 0) > 1) {
          issues.push({
            severity: 'info',
            code: 'INFO_MULTI_INTERACTIVE_CHILDREN',
            title: `「${label}」里面藏着不止一个小按钮（正常小提醒）`,
            sig,
            targetName: label,
            reason: '这个图标里面有好几个能点的地方，平时一般都能正常打开，只是偶尔可能点偏（比如点成关闭或静音）。',
            solution: '如果平时点开都正常，直接忽略就行！只有点开不对劲时，再点「一键修复」或移出单独用。',
            fixAction: 'switch-reparent',
            snippet: JSON.stringify({
              sig,
              outerTag: el.tagName,
              innerBtnTag: innerBtn.tagName,
              innerBtnId: innerBtn.id || '',
              innerBtnClass: typeof innerBtn.className === 'string' ? innerBtn.className : '',
            }, null, 2),
          });
        }
      }

      if (item.lastTriggerTrace && item.lastTriggerTrace.liveTestNoResponse) {
        issues.push({
          severity: 'error',
          code: 'ERR_CLICK_NO_VISIBLE_RESPONSE',
          title: `「${label}」刚才试着点了一下，好像没反应`,
          sig,
          targetName: label,
          reason: `用现在的「${item.dockMode === 'reparent' ? '直接放进盒子里' : '影子代点'}」方式点完后，屏幕上没有弹出窗口，可能是这个方式和它不太合拍。`,
          solution: `点下面「一键修复」换成「${item.dockMode === 'reparent' ? '影子代点' : '直接放进盒子里'}」再测一次；如果两种都没反应，就点「移出恢复」放回桌面，再把报告发给作者。`,
          fixAction: item.dockMode === 'reparent' ? 'switch-mirror' : 'switch-reparent',
          snippet: JSON.stringify({ sig, trace: item.lastTriggerTrace, snapshot: snap }, null, 2),
        });
      }
    }

    // 2. 检测第三方收纳盒共存冲突
    const conflictBoxes = [];
    for (const sel of ['.edge-panel-root', '#capture-mode-overlay', '#st-dock-manager', '.floating-dock-root']) {
      try {
        const found = doc.querySelector(sel);
        if (found && found.id !== ROOT_ID) conflictBoxes.push(sel);
      } catch (_) {}
    }
    if (conflictBoxes.length > 0) {
      issues.push({
        severity: 'warn',
        code: 'ERR_THIRD_PARTY_DOCK_CONFLICT',
        title: `发现别的收纳盒也在同时开着，可能会抢图标打架`,
        sig: '',
        targetName: '全局环境',
        reason: '同时开了好几个悬浮球收纳插件，大家一起抢同一个小图标，容易闪烁、消失或者点不开。',
        solution: '建议只留一个收纳盒，或者在另一个收纳插件里把冲突的图标放行。',
        fixAction: null,
        snippet: JSON.stringify({ conflictSelectors: conflictBoxes }, null, 2),
      });
    }

    // 3. 检测已记住但未能恢复的悬浮窗（自动排除与已收纳项同 ID 或互为父子的重复历史指纹）
    const missingSaved = [];
    for (const [sig, fp] of Object.entries(state.savedBalls || {})) {
      if (state.ignored.includes(sig) || isSavedBallCoveredByDocked(sig, fp)) continue;
      missingSaved.push({ sig, label: state.customLabels[sig] || fp?.label || sig, elementId: fp?.elementId || '' });
    }
    if (missingSaved.length > 0) {
      issues.push({
        severity: 'info',
        code: 'ERR_RESTORE_MISSING',
        title: `有 ${missingSaved.length} 个以前收过的图标，这回没找到`,
        sig: missingSaved[0].sig,
        targetName: missingSaved.map((m) => m.label).slice(0, 3).join('、'),
        reason: '这几个插件可能在这台设备上没开、已经卸载，或者更新后换了名字。',
        solution: '如果它还在屏幕外面飘着，点顶部「+」重新收一次就行；如果已经不用了，点「一键修复」清理掉旧记录。',
        fixAction: 'prune-missing-saved',
        snippet: JSON.stringify(missingSaved.slice(0, 8), null, 2),
      });
    }

    // 4. 汇总捕获到的运行时异常
    if (diagRuntimeErrors.length > 0) {
      const recent = diagRuntimeErrors.slice(-5).reverse();
      issues.push({
        severity: 'error',
        code: 'ERR_RUNTIME_EXCEPTION',
        title: `刚才记下了 ${diagRuntimeErrors.length} 条运行小报错`,
        sig: '',
        targetName: recent[0].scope,
        reason: `最新一条提示：${recent[0].message}`,
        solution: '点上面的「复制错误报告给开发者」，直接发给作者排查就行，不用自己折腾。',
        fixAction: null,
        snippet: recent.map((e) => `[${e.time}] (${e.code} @ ${e.scope}) ${e.message}${e.extra?.location ? ' @ ' + e.extra.location : ''}${e.stack ? '\n' + e.stack : ''}`).join('\n---\n'),
      });
    }

    const result = {
      scannedAt: new Date().toISOString(),
      version: SCRIPT_VERSION,
      env: {
        userAgent: hostWin.navigator?.userAgent || '',
        viewport: `${vw}x${vh}`,
        deviceProfile: getDeviceProfileKey(),
        lastPointerType: lastUserPointerType || (isPrimaryTouchDevice() ? 'touch' : 'mouse'),
        isTouch: isPrimaryTouchDevice(),
        dockedCount: dockedItems.size,
        rememberedCount: Object.keys(state.savedBalls || {}).length,
        releasedCount: releasedElements.size,
        rememberOnlyMode: state.rememberOnlyMode !== false,
      },
      issues,
      itemsSummary,
      runtimeErrors: diagRuntimeErrors.slice(-10),
    };
    lastDiagResult = result;
    syncDiagBadge();
    return result;
  }

  function applyDiagnosticFix(issue) {
    if (!issue || !issue.fixAction) return false;
    const item = issue.sig ? dockedItems.get(issue.sig) : null;
    try {
      if (issue.fixAction === 'switch-mirror' && item) {
        switchItemDockMode(item, 'mirror');
        if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
        return true;
      }
      if (issue.fixAction === 'switch-reparent' && item) {
        switchItemDockMode(item, 'reparent');
        if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
        return true;
      }
      if (issue.fixAction === 'fix-reparent-clip' && item && item.el) {
        updatePreHideStyles();
        unparkEl(item.el);
        item.el.removeAttribute('data-st-dock-parked');
        item.el.classList.remove('st-dock-parked');
        item.el.style.removeProperty('clip-path');
        item.el.style.removeProperty('-webkit-clip-path');
        item.el.style.removeProperty('pointer-events');
        return true;
      }
      if (issue.fixAction === 'unpark-item' && item && item.el) {
        unparkEl(item.el);
        return true;
      }
      if (issue.fixAction === 'rescan-item') {
        pruneDeadItems();
        restoreRememberedBalls({ force: true });
        scanFloatingElements();
        return true;
      }
      if (issue.fixAction === 'prune-missing-saved') {
        let removed = 0;
        for (const [s, fp] of Object.entries(state.savedBalls || {})) {
          if (state.ignored.includes(s) || isSavedBallCoveredByDocked(s, fp)) continue;
          delete state.savedBalls[s];
          removed++;
        }
        if (removed > 0) {
          saveState();
          updatePreHideStyles();
        }
        return removed > 0;
      }
    } catch (err) {
      recordDiagError('ERR_AUTO_FIX_FAILED', 'applyDiagnosticFix', `自动修复 ${issue.code} 失败`, err, { sig: issue.sig });
    }
    return false;
  }

  function snapshotVisibleOverlays() {
    const set = new Set();
    const checkAndAdd = (n) => {
      if (!n || n.nodeType !== 1 || n.id === ROOT_ID) return;
      try {
        const cs = hostWin.getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
        const r = n.getBoundingClientRect();
        if (r.width > 120 && r.height > 80) set.add(n);
      } catch (_) {}
    };
    try {
      const nodes = doc.querySelectorAll('body > *, #movingDivs > *, [role="dialog"], [aria-modal="true"]');
      for (const n of nodes) {
        if (!n || n.id === ROOT_ID) continue;
        checkAndAdd(n);
        if (n.shadowRoot) {
          const srNodes = n.shadowRoot.querySelectorAll(':scope > *, [role="dialog"], [aria-modal="true"], [class*="panel" i], [class*="modal" i], [class*="drawer" i], [class*="popup" i]');
          for (const sn of srNodes) checkAndAdd(sn);
        }
      }
    } catch (_) {}
    return set;
  }

  function testDockedItemTrigger(sig, onDone) {
    const item = dockedItems.get(sig);
    if (!item || !item.el || !item.el.isConnected) {
      if (typeof onDone === 'function') onDone({ ok: false, reason: '节点已脱落' });
      return;
    }
    const beforeOverlays = snapshotVisibleOverlays();
    const beforeExpanded = isElementExpandedPanel(item.el);
    const errBefore = diagRuntimeErrors.length;

    try {
      if (item.dockMode === 'reparent') {
        const t = resolveClickTarget(item.el);
        const r = t.getBoundingClientRect();
        dispatchTapSequence(t, r.left + r.width / 2 || 20, r.top + r.height / 2 || 20, item.el);
      } else {
        triggerOriginalElement(item);
      }
    } catch (err) {
      recordDiagError('ERR_LIVE_TEST_CLICK', 'testDockedItemTrigger', `测试触发 ${sig} 异常`, err, { sig });
    }

    setManagedTimeout(() => {
      const afterOverlays = snapshotVisibleOverlays();
      let newOverlayCount = 0;
      let closedOverlayCount = 0;
      for (const n of afterOverlays) {
        if (!beforeOverlays.has(n)) newOverlayCount++;
      }
      for (const n of beforeOverlays) {
        if (!afterOverlays.has(n)) closedOverlayCount++;
      }
      const afterExpanded = item.el && item.el.isConnected ? isElementExpandedPanel(item.el) : false;
      const newErrs = diagRuntimeErrors.length - errBefore;
      const responded = newOverlayCount > 0 || closedOverlayCount > 0 || afterExpanded !== beforeExpanded;
      item.lastTriggerTrace = {
        ...(item.lastTriggerTrace || {}),
        time: new Date().toISOString(),
        mode: item.dockMode,
        newOverlayCount,
        expandedChanged: afterExpanded !== beforeExpanded,
        newRuntimeErrors: newErrs,
        liveTestNoResponse: !responded,
      };
      if (typeof onDone === 'function') {
        onDone({ ok: responded, newOverlayCount, expandedChanged: afterExpanded !== beforeExpanded, newErrs });
      }
    }, 380);
  }

  function buildDiagnosticReportText(res) {
    const r = res || runDiagnosticScan();
    const sevLabel = (sev) => (sev === 'error' ? '需要处理' : (sev === 'warn' ? '小注意' : '小提醒'));
    const devLabel = r.env.deviceProfile === 'mobile' ? '手机' : (r.env.deviceProfile === 'tablet' ? '平板' : '电脑');
    const lines = [
      `### 玻璃收纳盒体检报告 (v${r.version})`,
      `- 体检时间：${r.scannedAt}`,
      `- 当前设备：${devLabel}（屏幕 ${r.env.viewport}，${r.env.isTouch ? '触屏' : '键鼠'}）｜盒里收了 ${r.env.dockedCount} 个图标（共记住 ${r.env.rememberedCount} 个）`,
      '',
      `#### 一、体检结论（共 ${r.issues.length} 条）`,
    ];
    if (r.issues.length === 0) {
      lines.push('- 太棒啦！盒里所有小图标都很健康，没有发现冲突。如果还有哪个点不开，点一下它的「测试点击」或换一种模式试试就行。');
    } else {
      r.issues.forEach((it, idx) => {
        lines.push(`${idx + 1}. **【${sevLabel(it.severity)}】** ${it.title}`);
        lines.push(`   - 怎么回事：${it.reason}`);
        lines.push(`   - 怎么办：${it.solution}`);
      });
    }
    lines.push('', '#### 二、错误代码与节点快照（请完整复制提交给开发者）', '```json');
    const payload = {
      version: r.version,
      env: r.env,
      issues: r.issues.map((it) => ({
        severity: it.severity,
        code: it.code,
        sig: it.sig,
        title: it.title,
        snippet: it.snippet,
      })),
      dockedItems: r.itemsSummary.map((it) => ({
        sig: it.sig,
        label: it.label,
        dockMode: it.dockMode,
        userMode: it.userMode,
        lastTriggerTrace: it.lastTriggerTrace,
        snapshot: it.snapshot,
      })),
      runtimeErrors: r.runtimeErrors,
    };
    lines.push(JSON.stringify(payload, null, 2));
    lines.push('```');
    return lines.join('\n');
  }

  function copyTextToClipboard(text) {
    if (hostWin.navigator?.clipboard && typeof hostWin.navigator.clipboard.writeText === 'function') {
      return hostWin.navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  let diagRenderSeq = 0;

  function renderDiagnosticsPanel() {
    if (!diagViewEl) return;
    const seq = ++diagRenderSeq;
    diagViewEl.innerHTML = `
      <div class="st-diag-wrap">
        <div class="st-diag-summary">
          <span>正在扫描已收纳悬浮窗与样式冲突...</span>
        </div>
      </div>
    `;
    setManagedTimeout(() => {
      if (!isDiagOpen || seq !== diagRenderSeq || !diagViewEl) return;
      renderDiagnosticsPanelContent();
    }, 16);
  }

  function renderDiagnosticsPanelContent() {
    if (!diagViewEl) return;
    const res = runDiagnosticScan();
    const errCount = res.issues.filter((i) => i.severity === 'error').length;
    const warnCount = res.issues.filter((i) => i.severity === 'warn').length;
    const fixableIssues = res.issues.filter((i) => Boolean(i.fixAction));

    diagViewEl.innerHTML = `
      <div class="st-diag-wrap">
        <div class="st-diag-summary">
          <div class="st-diag-summary-stats">
            ${errCount > 0 ? `<span class="st-diag-pill is-error">需处理 ${errCount}</span>` : ''}
            ${warnCount > 0 ? `<span class="st-diag-pill is-warn">小注意 ${warnCount}</span>` : ''}
            ${errCount === 0 && warnCount === 0 ? `<span class="st-diag-pill is-ok">一切正常</span>` : ''}
            <span style="opacity:0.72;">共检查 ${res.env.dockedCount} 个图标</span>
          </div>
          <button type="button" class="st-dock-ghost-btn" data-diag-action="rescan" style="padding:4px 9px;font-size:11px;">重新体检</button>
        </div>

        <div class="st-diag-actions-row">
          ${fixableIssues.length > 0 ? `<button type="button" class="st-dock-primary-btn" data-diag-action="fix-all" style="flex:1;">一键帮我修好 (${fixableIssues.length})</button>` : ''}
          <button type="button" class="st-dock-ghost-btn" data-diag-action="copy-report" style="flex:1;">复制体检报告给作者</button>
        </div>

        <div class="st-dock-field">
          <span class="st-dock-field-label">体检结果</span>
          <div class="st-diag-issue-list">
            ${res.issues.length === 0 ? `
              <div class="st-diag-card is-info">
                <div class="st-diag-card-head"><span>太棒啦！所有小图标都很健康</span></div>
                <div>如果还有哪个图标收进盒子后点不开，点下面对应项的「测试点击」，盒子会自动帮你查清楚原因。</div>
              </div>
            ` : res.issues.map((it, idx) => `
              <div class="st-diag-card is-${it.severity}">
                <div class="st-diag-card-head">
                  <span>${escapeHtml(it.title)}</span>
                  <span class="st-diag-code-badge">${escapeHtml(it.severity === 'error' ? '需处理' : (it.severity === 'warn' ? '小注意' : '小提醒'))}</span>
                </div>
                <div><strong>怎么回事：</strong>${escapeHtml(it.reason)}</div>
                <div class="st-diag-card-sol"><strong>怎么办：</strong>${escapeHtml(it.solution)}</div>
                ${it.snippet ? `<pre class="st-diag-snippet">${escapeHtml(it.snippet)}</pre>` : ''}
                ${it.fixAction ? `<div><button type="button" class="st-chip-btn is-active" data-diag-fix-idx="${idx}">一键修复此项</button></div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>

        ${res.itemsSummary.length > 0 ? `
          <div class="st-dock-field">
            <span class="st-dock-field-label">单项实时点击测试（排查「点不动/无响应」）</span>
            <div class="st-diag-test-list">
              ${res.itemsSummary.map((it) => `
                <div class="st-diag-test-row">
                  <div class="st-diag-test-meta" title="${escapeAttr(it.sig)}">
                    <strong>${escapeHtml(it.label)}</strong>
                    <span style="opacity:0.65;"> · ${it.dockMode === 'reparent' ? '原生直移' : '镜像代理'}</span>
                    ${it.lastTriggerTrace?.liveTestNoResponse ? '<span style="color:#ef4444;font-weight:600;"> · 未响应</span>' : ''}
                  </div>
                  <button type="button" class="st-chip-btn" data-diag-test-sig="${escapeAttr(it.sig)}">测试点击</button>
                  <button type="button" class="st-chip-btn" data-diag-toggle-sig="${escapeAttr(it.sig)}">切模式</button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="st-dock-field">
          <div class="st-dock-field-row">
            <span class="st-dock-field-label">开发者排查代码（提交 Issue 用）</span>
            <button type="button" class="st-chip-btn" data-diag-action="toggle-report">展开查看</button>
          </div>
          <textarea class="st-diag-report-box" readonly data-diag-report-box style="display:none;"></textarea>
        </div>

        <div class="st-dock-field-row">
          <button type="button" class="st-dock-ghost-btn" data-diag-action="clear-errors">清空错误日志</button>
          <button type="button" class="st-dock-primary-btn" data-diag-action="back">返回收纳盒</button>
        </div>
      </div>
    `;

    let cachedReport = '';
    const getReport = () => {
      if (!cachedReport) cachedReport = buildDiagnosticReportText(res);
      return cachedReport;
    };

    diagViewEl.querySelector('[data-diag-action="rescan"]')?.addEventListener('click', () => {
      renderDiagnosticsPanel();
    });
    diagViewEl.querySelector('[data-diag-action="back"]')?.addEventListener('click', () => {
      switchSubView(null);
    });
    diagViewEl.querySelector('[data-diag-action="clear-errors"]')?.addEventListener('click', () => {
      diagRuntimeErrors.length = 0;
      for (const item of dockedItems.values()) {
        if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
      }
      renderDiagnosticsPanel();
    });
    diagViewEl.querySelector('[data-diag-action="fix-all"]')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      if (btn) { btn.disabled = true; btn.textContent = '正在修复...'; }
      setManagedTimeout(() => {
        for (const issue of fixableIssues) {
          applyDiagnosticFix(issue);
        }
        renderDiagnosticsPanel();
      }, 16);
    });
    diagViewEl.querySelector('[data-diag-action="toggle-report"]')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const box = diagViewEl.querySelector('[data-diag-report-box]');
      if (!box) return;
      const isShown = box.style.display !== 'none';
      if (isShown) {
        box.style.display = 'none';
        if (btn) btn.textContent = '展开查看';
      } else {
        box.value = getReport();
        box.style.display = 'block';
        if (btn) btn.textContent = '收起代码';
      }
    });
    diagViewEl.querySelector('[data-diag-action="copy-report"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const ok = await copyTextToClipboard(getReport());
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = ok ? '已复制诊断报告 ✓' : '复制失败，请点「展开查看」手动复制';
        setManagedTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 2200);
      }
    });
    diagViewEl.querySelectorAll('[data-diag-fix-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.diagFixIdx);
        const issue = res.issues[idx];
        if (issue) {
          btn.disabled = true;
          btn.textContent = '修复中...';
          setManagedTimeout(() => {
            applyDiagnosticFix(issue);
            renderDiagnosticsPanel();
          }, 16);
        }
      });
    });
    diagViewEl.querySelectorAll('[data-diag-test-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.diagTestSig;
        btn.disabled = true;
        btn.textContent = '测试中...';
        testDockedItemTrigger(sig, () => {
          if (isDiagOpen) renderDiagnosticsPanel();
        });
      });
    });
    diagViewEl.querySelectorAll('[data-diag-toggle-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.diagToggleSig;
        const item = dockedItems.get(sig);
        if (item) {
          btn.disabled = true;
          setManagedTimeout(() => {
            switchItemDockMode(item, item.dockMode === 'reparent' ? 'mirror' : 'reparent');
            if (item.lastTriggerTrace) item.lastTriggerTrace.liveTestNoResponse = false;
            renderDiagnosticsPanel();
          }, 16);
        }
      });
    });
  }

  function switchSubView(viewName) {
    isSettingsOpen = viewName === 'appearance';
    isUpdatesOpen = viewName === 'updates';
    isDiagOpen = viewName === 'diagnostics';
    if (viewName !== 'item-editor') editingSig = null;

    themeBtn.classList.toggle('is-active', isSettingsOpen);
    if (verPillBtn) verPillBtn.classList.toggle('is-active', isUpdatesOpen);
    if (diagBtn) diagBtn.classList.toggle('is-active', isDiagOpen);
    const showMain = !viewName;
    folderBarEl.style.display = showMain ? 'flex' : 'none';
    gridEl.style.display = showMain ? 'grid' : 'none';
    footerEl.style.display = showMain ? 'flex' : 'none';
    settingsViewEl.classList.toggle('is-visible', viewName === 'appearance');
    itemEditorEl.classList.toggle('is-visible', viewName === 'item-editor');
    if (updatesViewEl) updatesViewEl.classList.toggle('is-visible', viewName === 'updates');
    if (diagViewEl) diagViewEl.classList.toggle('is-visible', viewName === 'diagnostics');
    if (panelEl) panelEl.classList.toggle('is-diag-mode', isDiagOpen);
    updateReleasedBar();

    if (viewName === 'appearance') {
      setSortMode(false);
      renderAppearancePanel();
    } else if (viewName === 'item-editor' && editingSig) {
      renderItemEditor(editingSig);
    } else if (viewName === 'updates') {
      setSortMode(false);
      renderUpdatesPanel();
    } else if (viewName === 'diagnostics') {
      setSortMode(false);
      renderDiagnosticsPanel();
    } else if (showMain) {
      renderFolderBar();
      applyFolderFilter();
    }
  }

  function renderAppearancePanel() {
    const ap = state.appearance;
    const currentOrbShape = ap.orbShape || 'squircle';
    const currentOrbScale = Number(ap.orbScale) || 1;
    const currentOrbOpacity = Number(ap.orbOpacity) || 0.86;
    const currentOrbColor = /^#[0-9a-f]{6}$/i.test(ap.orbColorHex || '') ? ap.orbColorHex : '#84deec';
    const currentFrostStyle = ap.iconFrostStyle || 'off';
    const currentFrostBlur = Number(ap.iconFrostBlur) || 0;
    const currentFrostOpacity = Number(ap.iconFrostOpacity) || 0;
    const currentIconSize = Number(ap.iconSize) || 46;

    settingsViewEl.innerHTML = `
      <div class="st-dock-field">
        <span class="st-dock-field-label">启动收纳策略（防重复抓取与插件冲突）</span>
        <div class="st-chip-group">
          <button type="button" class="st-chip-btn${state.rememberOnlyMode !== false ? ' is-active' : ''}" data-remember-mode="true">仅恢复已收纳项（推荐）</button>
          <button type="button" class="st-chip-btn${state.rememberOnlyMode === false ? ' is-active' : ''}" data-remember-mode="false">自动抓取新悬浮窗</button>
        </div>
        <div style="font-size:11px;opacity:0.72;margin-top:4px;line-height:1.4;">推荐开启「仅恢复已收纳项」：刷新酒馆直接秒恢复已记住的悬浮窗；新装插件点右上角「+」拾取或「↻」扫描一次即可永久记住。</div>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">贴边悬浮窗本体外型</span>
        <div class="st-chip-group">
          ${ORB_SHAPES.map((s) => `
            <button type="button" class="st-chip-btn${currentOrbShape === s.id ? ' is-active' : ''}" data-orb-shape="${s.id}">${s.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">悬浮窗本体颜色</span>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="color" data-ap="orbColorHex" value="${escapeAttr(currentOrbColor)}" title="自定义悬浮窗本体颜色" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
            <button type="button" class="st-chip-btn${!ap.orbColorHex ? ' is-active' : ''}" data-orb-color-reset style="padding:3px 8px;font-size:11px;">跟随默认</button>
          </div>
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">悬浮窗本体大小</span>
          <span style="opacity:0.75">${Math.round(currentOrbScale * 100)}%</span>
        </div>
        <input class="st-dock-range" type="range" min="0.75" max="1.45" step="0.05" data-ap="orbScale" value="${currentOrbScale}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">悬浮窗本体透明度</span>
          <span style="opacity:0.75">${Math.round(currentOrbOpacity * 100)}%</span>
        </div>
        <input class="st-dock-range" type="range" min="0.25" max="1" step="0.05" data-ap="orbOpacity" value="${currentOrbOpacity}" />
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">盒内图标毛玻璃覆层质感</span>
        <div class="st-chip-group">
          ${ICON_FROST_PRESETS.map((p) => `
            <button type="button" class="st-chip-btn${currentFrostStyle === p.id ? ' is-active' : ''}" data-icon-frost-preset="${p.id}">${p.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">图标覆层高斯模糊</span>
          <span style="opacity:0.75">${currentFrostBlur.toFixed(1)}px</span>
        </div>
        <input class="st-dock-range" type="range" min="0" max="5" step="0.2" data-ap="iconFrostBlur" value="${currentFrostBlur}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">图标覆层雾白浓度</span>
          <span style="opacity:0.75">${Math.round(currentFrostOpacity * 100)}%</span>
        </div>
        <input class="st-dock-range" type="range" min="0" max="0.65" step="0.02" data-ap="iconFrostOpacity" value="${currentFrostOpacity}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">收纳盒面板毛玻璃底色</span>
          <input type="color" data-ap="tintHex" value="${escapeAttr(ap.tintHex)}" title="自定义毛玻璃底色" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
        </div>
        <div class="st-swatch-row">
          ${TINT_PRESETS.map((p) => `
            <button type="button" class="st-swatch${ap.tintHex.toLowerCase() === p.hex.toLowerCase() ? ' is-active' : ''}"
              data-preset-tint="${p.hex}" data-preset-mode="${p.mode}" data-preset-accent="${p.accent}"
              style="background:${p.hex};" title="${p.name}"></button>
          `).join('')}
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">文字与边框模式</span>
          <div class="st-chip-group">
            ${[['auto', '自动'], ['light', '浅色'], ['dark', '深色']].map(([m, label]) => `
              <button type="button" class="st-chip-btn${ap.mode === m ? ' is-active' : ''}" data-ap-mode="${m}">${label}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">面板毛玻璃透明度</span>
          <span style="opacity:0.75">${Math.round(ap.opacity * 100)}%</span>
        </div>
        <input class="st-dock-range" type="range" min="0.22" max="0.92" step="0.02" data-ap="opacity" value="${ap.opacity}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">面板背景磨砂模糊度</span>
          <span style="opacity:0.75">${ap.blur}px</span>
        </div>
        <input class="st-dock-range" type="range" min="4" max="36" step="1" data-ap="blur" value="${ap.blur}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">强调色（含呼吸灯光晕）</span>
          <input type="color" data-ap="accentHex" value="${escapeAttr(ap.accentHex)}" style="width:28px;height:22px;border:none;background:none;cursor:pointer;padding:0;" />
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">盒内图标大小</span>
          <span style="opacity:0.75">${currentIconSize}px</span>
        </div>
        <input class="st-dock-range" type="range" min="28" max="64" step="2" data-ap="iconSize" value="${currentIconSize}" />
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">每行图标列数</span>
          <div class="st-chip-group">
            <button type="button" class="st-chip-btn${ap.columns === 3 ? ' is-active' : ''}" data-ap-cols="3">3 列</button>
            <button type="button" class="st-chip-btn${ap.columns === 4 ? ' is-active' : ''}" data-ap-cols="4">4 列</button>
            <button type="button" class="st-chip-btn${ap.columns === 5 ? ' is-active' : ''}" data-ap-cols="5">5×5</button>
          </div>
        </div>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">主收纳球图标</span>
        <div class="st-dock-field-row">
          <label class="st-dock-ghost-btn" style="flex:1;text-align:center;">
            上传自定义图标
            <input type="file" accept="image/*" data-orb-upload style="display:none;" />
          </label>
          <button type="button" class="st-dock-ghost-btn" data-orb-reset>恢复默认</button>
        </div>
      </div>

      <div class="st-dock-field-row" style="margin-top:4px;">
        <button type="button" class="st-dock-ghost-btn" data-ap-reset>重置外观</button>
        <button type="button" class="st-dock-primary-btn" data-ap-done>完成</button>
      </div>
    `;

    settingsViewEl.querySelectorAll('[data-remember-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rememberOnlyMode = btn.dataset.rememberMode === 'true';
        saveState();
        renderAppearancePanel();
        if (!state.rememberOnlyMode) {
          scheduleScan(120);
        }
      });
    });

    settingsViewEl.querySelectorAll('[data-orb-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.appearance.orbShape = btn.dataset.orbShape;
        saveState();
        applyAppearanceVars();
        renderAppearancePanel();
      });
    });

    settingsViewEl.querySelector('[data-orb-color-reset]')?.addEventListener('click', () => {
      state.appearance.orbColorHex = '';
      saveState();
      applyAppearanceVars();
      renderAppearancePanel();
    });

    settingsViewEl.querySelectorAll('[data-icon-frost-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = ICON_FROST_PRESETS.find((p) => p.id === btn.dataset.iconFrostPreset);
        if (!preset) return;
        state.appearance.iconFrostStyle = preset.id;
        state.appearance.iconFrostBlur = preset.blur;
        state.appearance.iconFrostOpacity = preset.opacity;
        saveState();
        applyAppearanceVars();
        renderAppearancePanel();
      });
    });

    settingsViewEl.querySelectorAll('[data-preset-tint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.appearance.tintHex = btn.dataset.presetTint;
        state.appearance.mode = btn.dataset.presetMode;
        state.appearance.accentHex = btn.dataset.presetAccent;
        saveState();
        applyAppearanceVars();
        renderAppearancePanel();
      });
    });

    settingsViewEl.querySelectorAll('[data-ap-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.appearance.mode = btn.dataset.apMode;
        saveState();
        applyAppearanceVars();
        renderAppearancePanel();
      });
    });

    settingsViewEl.querySelectorAll('[data-ap-cols]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.appearance.columns = Number(btn.dataset.apCols);
        saveState();
        applyAppearanceVars();
        if (isOpen) hostWin.requestAnimationFrame(() => { if (!isCleanedUp && isOpen) positionPanel(); });
        renderAppearancePanel();
      });
    });

    settingsViewEl.querySelectorAll('[data-ap]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.ap;
        state.appearance[key] = input.type === 'range' ? Number(input.value) : input.value;
        if (key === 'iconFrostBlur' || key === 'iconFrostOpacity') {
          state.appearance.iconFrostStyle = 'custom';
        }
        saveState();
        applyAppearanceVars();
        if (key === 'orbColorHex') {
          settingsViewEl.querySelector('[data-orb-color-reset]')?.classList.remove('is-active');
        }
        const valSpan = input.closest('.st-dock-field')?.querySelector('.st-dock-field-row span:last-child');
        if (valSpan && input.type === 'range') {
          if (key === 'opacity' || key === 'orbScale' || key === 'orbOpacity' || key === 'iconFrostOpacity') {
            valSpan.textContent = `${Math.round(Number(input.value) * 100)}%`;
          } else if (key === 'iconFrostBlur') {
            valSpan.textContent = `${Number(input.value).toFixed(1)}px`;
          } else {
            valSpan.textContent = `${input.value}px`;
          }
        }
      });
    });

    const orbUpload = settingsViewEl.querySelector('[data-orb-upload]');
    if (orbUpload) {
      orbUpload.addEventListener('change', async () => {
        const file = orbUpload.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await compressImageFile(file, 128);
          await saveIconToIdb(ORB_ICON_IDB_KEY, dataUrl);
          state.appearance.orbCustomIcon = `${ICON_IDB_PREFIX}${ORB_ICON_IDB_KEY}`;
          saveState();
          renderOrbIcon();
        } catch (_) {}
      });
    }

    settingsViewEl.querySelector('[data-orb-reset]')?.addEventListener('click', () => {
      state.appearance.orbCustomIcon = '';
      deleteIconFromIdb(ORB_ICON_IDB_KEY);
      saveState();
      renderOrbIcon();
    });

    settingsViewEl.querySelector('[data-ap-reset]')?.addEventListener('click', () => {
      state.appearance = { ...defaultAppearance };
      deleteIconFromIdb(ORB_ICON_IDB_KEY);
      saveState();
      applyAppearanceVars();
      renderAppearancePanel();
    });

    settingsViewEl.querySelector('[data-ap-done]')?.addEventListener('click', () => {
      switchSubView(null);
    });
  }

  function renderItemEditor(sig) {
    const item = dockedItems.get(sig);
    if (!item) {
      switchSubView(null);
      return;
    }

    const currentLabel = state.customLabels[sig] || item.labelEl.textContent || '悬浮项';
    const assignedFolder = state.itemFolders[sig];
    const currentFolder = assignedFolder && state.folders.some((f) => f.id === assignedFolder) ? assignedFolder : 'default';
    const currentIcon = state.customIcons[sig] || {
      type: item.isIsland && item.autoPreset ? 'preset' : 'native',
      preset: item.autoPreset || 'island',
      shape: 'rounded',
    };

    itemEditorEl.innerHTML = `
      <div class="st-dock-field">
        <span class="st-dock-field-label">显示名称</span>
        <input type="text" class="st-dock-input" data-ed-label value="${escapeAttr(currentLabel)}" maxlength="18" />
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">收纳兼容模式（当前：${item.dockMode === 'reparent' ? '原生直移' : '镜像代理'}）</span>
        <div class="st-chip-group">
          ${[['auto', '自动识别'], ['reparent', '原生直移'], ['mirror', '镜像代理']].map(([m, txt]) => `
            <button type="button" class="st-chip-btn${(state.itemModes?.[sig] || 'auto') === m ? ' is-active' : ''}" data-ed-dock-mode="${m}">${txt}</button>
          `).join('')}
        </div>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">悬浮窗分类（自动识别，可手动调整）</span>
        <div class="st-chip-group">
          <button type="button" class="st-chip-btn${getItemSourceType(sig, item) === 'script' ? ' is-active' : ''}" data-ed-source="script">脚本悬浮</button>
          <button type="button" class="st-chip-btn${getItemSourceType(sig, item) === 'extension' ? ' is-active' : ''}" data-ed-source="extension">扩展悬浮窗</button>
        </div>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">所属自定义文件夹（点选即生效）</span>
        <div class="st-chip-group">
          <button type="button" class="st-chip-btn${currentFolder === 'default' ? ' is-active' : ''}" data-ed-folder="default">未分类</button>
          ${state.folders.map((f) => `
            <button type="button" class="st-chip-btn${currentFolder === f.id ? ' is-active' : ''}" data-ed-folder="${escapeAttr(f.id)}">${escapeHtml(f.name)}</button>
          `).join('')}
          <button type="button" class="st-chip-btn st-chip-btn-add" data-ed-new-folder>+ 新建</button>
        </div>
      </div>

      <div class="st-dock-field">
        <span class="st-dock-field-label">图标形状</span>
        <div class="st-chip-group">
          ${[['rounded', '圆角方形'], ['circle', '圆形'], ['raw', '无裁切']].map(([val, txt]) => `
            <button type="button" class="st-chip-btn${(currentIcon.shape || 'rounded') === val ? ' is-active' : ''}" data-ed-shape="${val}">${txt}</button>
          `).join('')}
        </div>
      </div>

      <div class="st-dock-field">
        <div class="st-dock-field-row">
          <span class="st-dock-field-label">选择功能图标或上传图片</span>
          <button type="button" class="st-chip-btn${currentIcon.type === 'native' ? ' is-active' : ''}" data-ed-native>使用原生图标</button>
        </div>
        <div class="st-preset-grid">
          ${Object.entries(PRESET_ICONS).map(([key, cfg]) => `
            <button type="button" class="st-preset-pick${currentIcon.type === 'preset' && currentIcon.preset === key ? ' is-active' : ''}" data-ed-preset="${key}">
              ${cfg.render('')}
              <span>${cfg.label}</span>
            </button>
          `).join('')}
        </div>
        <label class="st-dock-ghost-btn" style="text-align:center;margin-top:4px;">
          上传本地图片作为自定义图标
          <input type="file" accept="image/*" data-ed-upload style="display:none;" />
        </label>
      </div>

      <div class="st-dock-field-row" style="margin-top:4px;">
        <button type="button" class="st-dock-ghost-btn" data-ed-back>返回</button>
        <button type="button" class="st-dock-primary-btn" data-ed-save>完成</button>
      </div>
    `;

    const ensureCustom = () => {
      if (!state.customIcons[sig]) {
        state.customIcons[sig] = { type: 'native', shape: 'rounded' };
      }
      return state.customIcons[sig];
    };

    const labelInput = itemEditorEl.querySelector('[data-ed-label]');
    if (labelInput) {
      labelInput.addEventListener('input', () => {
        const clean = labelInput.value.trim().slice(0, 18);
        if (clean) {
          state.customLabels[sig] = clean;
          item.labelEl.textContent = clean;
          item.labelEl.title = clean;
          item.slotEl.title = clean;
          saveState();
        }
      });
    }

    itemEditorEl.querySelectorAll('[data-ed-dock-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchItemDockMode(item, btn.dataset.edDockMode);
        renderItemEditor(sig);
      });
    });

    itemEditorEl.querySelectorAll('[data-ed-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        assignItemSourceType(sig, btn.dataset.edSource);
        renderItemEditor(sig);
      });
    });

    // 点选文件夹芯片立即归类并保存，不再丢失
    itemEditorEl.querySelectorAll('[data-ed-folder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        assignItemToFolder(sig, btn.dataset.edFolder);
        renderItemEditor(sig);
      });
    });

    itemEditorEl.querySelector('[data-ed-new-folder]')?.addEventListener('click', async () => {
      const name = await showInlinePrompt('新建文件夹', '', '输入文件夹名称');
      if (name && name.trim()) {
        const id = `f_${Date.now().toString(36)}`;
        state.folders.push({ id, name: name.trim().slice(0, 12) });
        assignItemToFolder(sig, id);
        renderItemEditor(sig);
      }
    });

    itemEditorEl.querySelectorAll('[data-ed-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ensureCustom().shape = btn.dataset.edShape;
        saveState();
        renderItemIcon(item);
        renderItemEditor(sig);
      });
    });

    itemEditorEl.querySelector('[data-ed-native]')?.addEventListener('click', () => {
      const cfg = ensureCustom();
      if (cfg.iconKey) deleteIconFromIdb(cfg.iconKey);
      cfg.type = 'native';
      delete cfg.preset;
      delete cfg.dataUrl;
      delete cfg.iconKey;
      saveState();
      renderItemIcon(item);
      renderItemEditor(sig);
    });

    itemEditorEl.querySelectorAll('[data-ed-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cfg = ensureCustom();
        if (cfg.iconKey) deleteIconFromIdb(cfg.iconKey);
        cfg.type = 'preset';
        cfg.preset = btn.dataset.edPreset;
        delete cfg.dataUrl;
        delete cfg.iconKey;
        saveState();
        renderItemIcon(item);
        renderItemEditor(sig);
      });
    });

    const uploadInput = itemEditorEl.querySelector('[data-ed-upload]');
    if (uploadInput) {
      uploadInput.addEventListener('change', async () => {
        const file = uploadInput.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await compressImageFile(file, 128);
          const iconKey = getItemIconIdbKey(sig);
          const stored = await saveIconToIdb(iconKey, dataUrl);
          const cfg = ensureCustom();
          cfg.type = 'image';
          cfg.iconKey = iconKey;
          delete cfg.dataUrl;
          if (!stored) {
            // IndexedDB 不可用时仅在当前会话内存缓存生效，不向 localStorage 写入大体积 Base64
            iconDataUrlCache.set(iconKey, dataUrl);
          }
          saveState();
          renderItemIcon(item);
          renderItemEditor(sig);
        } catch (_) {}
      });
    }

    itemEditorEl.querySelector('[data-ed-back]')?.addEventListener('click', () => switchSubView(null));
    itemEditorEl.querySelector('[data-ed-save]')?.addEventListener('click', () => {
      const nextLabel = (labelInput?.value || '').trim();
      if (nextLabel) {
        const clean = nextLabel.slice(0, 18);
        state.customLabels[sig] = clean;
        item.labelEl.textContent = clean;
        item.labelEl.title = clean;
        item.slotEl.title = clean;
      }
      saveState();
      switchSubView(null);
    });
  }

  // ==================== 定位与贴边半隐 ====================

  function getOrbDimensions() {
    const shape = state.appearance.orbShape || 'squircle';
    const scale = Math.max(0.75, Math.min(1.45, Number(state.appearance.orbScale) || 1));
    if (shape === 'bookmark') return { w: Math.round(34 * scale), h: Math.round(58 * scale), margin: 0 };
    if (shape === 'circle') return { w: Math.round(48 * scale), h: Math.round(48 * scale), margin: 10 };
    return { w: Math.round(46 * scale), h: Math.round(46 * scale), margin: 10 };
  }

  let posOrbRaf = false;
  function schedulePositionOrb() {
    if (isCleanedUp || isDiagOpen || posOrbRaf) return;
    posOrbRaf = true;
    hostWin.requestAnimationFrame(() => {
      posOrbRaf = false;
      if (!isCleanedUp && !isDiagOpen) positionOrb();
    });
  }

  function positionOrb() {
    if (!orbEl) return;
    const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
    const { w, h, margin } = getOrbDimensions();
    const pos = getActiveOrbPosition();
    const topMargin = 10;
    const topPx = Math.max(topMargin, Math.min(vh - h - topMargin, Math.round(pos.topRatio * vh)));

    orbEl.style.top = `${offsetTop + topPx}px`;
    if (pos.side === 'left') {
      orbEl.style.left = `${offsetLeft + margin}px`;
      orbEl.style.right = 'auto';
      orbEl.classList.add('side-left');
      orbEl.classList.remove('side-right');
    } else {
      orbEl.style.left = `${offsetLeft + Math.max(margin, vw - w - margin)}px`;
      orbEl.style.right = 'auto';
      orbEl.classList.add('side-right');
      orbEl.classList.remove('side-left');
    }
    if (isOpen) positionPanel();
  }

  function positionPanel() {
    if (!panelEl || !orbEl) return;
    const { vw, vh } = getViewportSize();
    const orbRect = orbEl.getBoundingClientRect();
    const cols = Number(state.appearance.columns) || 3;
    const defaultW = cols === 5 ? Math.min(396, Math.round(vw * 0.94)) : Math.min(356, vw - 24);
    const panelWidth = Math.min(panelEl.offsetWidth || defaultW, vw - 16);
    const panelHeight = Math.min(panelEl.offsetHeight || Math.min(520, vh - 76), vh - 24);
    const gap = 12;

    let left;
    let top;
    const fitsLeftOfOrb = state.side === 'right' && orbRect.left >= panelWidth + gap + 8;
    const fitsRightOfOrb = state.side === 'left' && (vw - orbRect.right) >= panelWidth + gap + 8;

    if (fitsLeftOfOrb) {
      left = orbRect.left - panelWidth - gap;
      top = orbRect.top - 20;
      if (top + panelHeight > vh - 14) top = Math.max(14, vh - panelHeight - 14);
      if (top < 14) top = 14;
    } else if (fitsRightOfOrb) {
      left = orbRect.right + gap;
      top = orbRect.top - 20;
      if (top + panelHeight > vh - 14) top = Math.max(14, vh - panelHeight - 14);
      if (top < 14) top = 14;
    } else {
      // 窄屏/手机端水平放不下并排：居中显示面板，并在垂直方向避开悬浮球（优先放球下方或球上方）
      left = Math.max(8, Math.round((vw - panelWidth) / 2));
      const spaceBelow = vh - orbRect.bottom - gap - 12;
      const spaceAbove = orbRect.top - gap - 12;
      if (spaceBelow >= Math.min(panelHeight, 260) || spaceBelow >= spaceAbove) {
        top = Math.min(orbRect.bottom + gap, Math.max(12, vh - panelHeight - 12));
      } else {
        top = Math.max(12, orbRect.top - panelHeight - gap);
      }
    }

    panelEl.style.left = `${Math.round(left)}px`;
    panelEl.style.top = `${Math.round(top)}px`;
  }

  function clearIdleHide() {
    if (idleTimer) {
      hostWin.clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (orbEl) orbEl.classList.remove('is-idle');
  }

  function scheduleIdleHide() {
    if (idleTimer) hostWin.clearTimeout(idleTimer);
    if (!orbEl) return;
    if (!state.autoHide || isOpen || isPickMode) {
      orbEl.classList.remove('is-idle');
      return;
    }
    idleTimer = hostWin.setTimeout(() => {
      if (!isCleanedUp && orbEl && !isOpen && !isPickMode && state.autoHide) {
        orbEl.classList.add('is-idle');
      }
    }, 2400);
  }

  function flushDirtyIcons() {
    for (const item of dockedItems.values()) {
      if (item.iconDirty && isDockedElementAlive(item.el)) {
        item.iconDirty = false;
        if (isCandidateVisible(item.el)) {
          renderItemIcon(item);
        }
      }
    }
  }

  function setPanelOpen(open) {
    isOpen = open;
    orbEl.classList.toggle('is-open', open);
    panelEl.classList.toggle('is-open', open);
    if (open) {
      clearIdleHide();
      scanFloatingElements();
      flushDirtyIcons();
      positionPanel();
      renderFolderBar();
      applyFolderFilter();
      updateReleasedBar();
    } else {
      setSortMode(false);
      switchSubView(null);
      scheduleIdleHide();
    }
  }

  function setSortMode(sorting) {
    isSortMode = sorting;
    panelEl.classList.toggle('is-sorting', sorting);
    sortBtn.classList.toggle('is-active', sorting);
    if (sorting && (isSettingsOpen || isUpdatesOpen || isDiagOpen || editingSig)) {
      switchSubView(null);
    }
  }

  // ==================== 收纳、清理与兼容 Shadow DOM 浅层扫描 ====================

  function updateCounts() {
    if (!countEl) return;
    const count = dockedItems.size;
    countEl.textContent = String(count);
    if (badgeEl) {
      badgeEl.textContent = String(count);
      badgeEl.style.display = count > 0 ? 'block' : 'none';
    }
    renderFolderBar();
    applyFolderFilter();
    updateReleasedBar();
  }

  function renderEmptyState(visibleCount = dockedItems.size) {
    if (!gridEl) return;
    const existingEmpty = gridEl.querySelector('.st-dock-empty');
    if (visibleCount > 0) {
      if (existingEmpty) existingEmpty.remove();
      return;
    }

    if (existingEmpty) existingEmpty.remove();
    const empty = doc.createElement('div');
    empty.className = 'st-dock-empty';

    if (dockedItems.size === 0) {
      empty.textContent = '暂未收纳到悬浮窗。可点右上角「刷新」重新扫描，或点「+」手动拾取。';
    } else if (state.activeFolder === 'cat_script' || state.activeFolder === 'cat_extension') {
      const targetType = state.activeFolder === 'cat_extension' ? 'extension' : 'script';
      const tip = doc.createElement('div');
      tip.textContent =
        targetType === 'extension'
          ? '暂未识别到扩展悬浮窗。若已有扩展被归入了脚本悬浮，可点下方一键移入：'
          : '暂无脚本悬浮窗，可点下方一键归入脚本悬浮：';
      empty.appendChild(tip);

      const list = doc.createElement('div');
      list.className = 'st-quick-assign-list';
      for (const [sig, item] of dockedItems.entries()) {
        const chip = doc.createElement('button');
        chip.type = 'button';
        chip.className = 'st-quick-assign-chip';
        chip.textContent = `+ ${item.labelEl.textContent || '悬浮项'}`;
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          assignItemSourceType(sig, targetType);
        });
        list.appendChild(chip);
      }
      empty.appendChild(list);
    } else if (state.activeFolder !== 'all' && state.activeFolder !== 'default') {
      const tip = doc.createElement('div');
      tip.textContent = '当前文件夹为空，点击下方悬浮窗即可一键归类进来：';
      empty.appendChild(tip);

      const list = doc.createElement('div');
      list.className = 'st-quick-assign-list';
      for (const [sig, item] of dockedItems.entries()) {
        const chip = doc.createElement('button');
        chip.type = 'button';
        chip.className = 'st-quick-assign-chip';
        chip.textContent = `+ ${item.labelEl.textContent || '悬浮项'}`;
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          assignItemToFolder(sig, state.activeFolder);
        });
        list.appendChild(chip);
      }
      empty.appendChild(list);
    } else {
      empty.textContent = '当前分类暂无悬浮窗。可在编辑模式下点左上角 ✎ 重新归类。';
    }
    gridEl.appendChild(empty);
  }

  function insertSlotByOrder(slotEl, sig) {
    const empty = gridEl.querySelector('.st-dock-empty');
    if (empty) empty.remove();

    const targetIdx = state.order.indexOf(sig);
    const existingSlots = Array.from(gridEl.querySelectorAll('.st-dock-slot'));
    for (const s of existingSlots) {
      const idx = state.order.indexOf(s.dataset.sig);
      if (idx > targetIdx && targetIdx !== -1) {
        gridEl.insertBefore(slotEl, s);
        return;
      }
    }
    gridEl.appendChild(slotEl);
  }

  function promoteToClickableFloatingOwner(el) {
    if (!el || el.nodeType !== 1) return el;
    let cur = el;
    for (let step = 0; step < 3; step++) {
      const parent = cur.parentElement;
      if (!parent || parent === doc.body || parent === doc.documentElement) break;
      if (isForbiddenZone(parent)) break;
      try {
        const pcs = hostWin.getComputedStyle(parent);
        if (!pcs || pcs.display === 'none' || pcs.visibility === 'hidden' || pcs.pointerEvents === 'none') break;
        const pr = parent.getBoundingClientRect();
        if (pr.width < 18 || pr.height < 18 || pr.width > 180 || pr.height > 180) break;
        const curIsIconChild =
          cur.tagName === 'IMG' ||
          cur.tagName === 'SVG' ||
          cur.tagName === 'I' ||
          cur.tagName === 'SPAN' ||
          hostWin.getComputedStyle(cur).pointerEvents === 'none';
        const parentIsClickable =
          parent.tagName === 'BUTTON' ||
          parent.tagName === 'A' ||
          parent.getAttribute('role') === 'button' ||
          pcs.cursor === 'pointer' ||
          pcs.cursor === 'grab' ||
          pcs.cursor === 'move' ||
          pcs.position === 'fixed';
        if ((curIsIconChild && parentIsClickable) || (parent.tagName === 'BUTTON' || parent.tagName === 'A')) {
          if ((parent.children?.length || 0) <= 4) {
            cur = parent;
            continue;
          }
        }
      } catch (_) {}
      break;
    }
    return cur;
  }

  function dockElement(el, forceManual = false, meta = {}) {
    if (!el || el.nodeType !== 1) return false;
    el = promoteToClickableFloatingOwner(el);
    // 若目标是含内嵌面板的复合外层 DIV（如 div#living-japan-floating-control），自动下钻至内部显式触发按钮（如 button#living-japan-open）
    if (!forceManual && el.tagName === 'DIV' && hasEmbeddedPopupOrPanel(el)) {
      try {
        const innerTrigger = el.querySelector('button[id*="open" i], button[id*="fab" i], button[id*="toggle" i]');
        if (innerTrigger && isCandidateVisible(innerTrigger) && !isHardForbiddenZone(innerTrigger)) {
          el = innerTrigger;
          if (meta && meta.preferredSig) {
            meta = { ...meta, preferredSig: '' };
          }
        }
      } catch (_) {}
    }
    if (isForbiddenZone(el)) return false;
    if (!forceManual && isExcludedElement(el)) return false;
    if (isElParked(el)) return false;
    // 防止重复收纳已收纳元素的子节点；若新目标是已收纳内层图标的真正父按钮，则先释放内层图标再收纳父按钮
    for (const [existingSig, existingItem] of dockedItems.entries()) {
      const exEl = existingItem?.el;
      if (!exEl || exEl === el) continue;
      if (exEl.contains && exEl.contains(el)) return false;
      if (el.contains && el.contains(exEl)) {
        undockElement(existingSig, false);
      }
    }

    const hostId = meta.hostId || '';
    const sig = (meta.fromRestore && meta.preferredSig && !dockedItems.has(meta.preferredSig))
      ? meta.preferredSig
      : getElementSignature(el, hostId);
    if (!sig) return false;
    if (!forceManual && state.ignored.includes(sig)) return false;

    // 若目标脚本定时重建了同签名悬浮球，按当前兼容模式正确接管（修复原生直移节点重建后状态撕裂）
    if (dockedItems.has(sig)) {
      const prev = dockedItems.get(sig);
      if (prev.el === el) {
        if (prev.dockMode === 'reparent') {
          if (prev.stageEl && !prev.stageEl.contains(el)) {
            mountNativeReparent(prev);
          }
        } else if (!prev.expandedOpen && !isElementExpandedPanel(el)) {
          parkEl(el);
        }
        return false;
      }
      if (prev.dockMode === 'reparent') {
        // 关键修复：绝不调用 unmountNativeReparent 把旧节点放回 document.body，否则会触发 bodyObserver 无限乒乓死循环卡死页面！
        const oldEl = prev.el;
        if (oldEl) {
          removeDragNeutralizer(oldEl);
          removeStyleProxyLock(oldEl);
          nativeReparentMetaMap.delete(oldEl);
          try { oldEl.removeAttribute('data-st-dock-reparented'); } catch (_) {}
          try { delete oldEl.dataset.stDockSig; } catch (_) {}
        }
        prev.reparentRecord = null;
        prev.el = el;
        prev.expandedOpen = false;
        el.dataset.stDockSig = sig;
        mountNativeReparent(prev);
      } else {
        prev.el = el;
        prev.expandedOpen = false;
        el.dataset.stDockSig = sig;
        parkEl(el);
        if (isOpen) renderItemIcon(prev);
        else prev.iconDirty = true;
      }
      return true;
    }

    releasedElements.delete(sig);

    if (forceManual) {
      state.ignored = state.ignored.filter((s) => s !== sig);
      if (!state.manualSelectors.includes(sig)) {
        state.manualSelectors.push(sig);
      }
      saveState();
    }

    const rect = el.getBoundingClientRect();
    const isIsland =
      typeof meta.isIsland === 'boolean'
        ? meta.isIsland
        : (rect.width >= 115 && rect.height <= 86 && rect.width / Math.max(1, rect.height) >= 1.75);
    const autoPreset = detectFunctionalPreset(el, hostId);
    const sourceType = state.itemSources[sig] || meta.forceSourceType || detectSourceCategory(el, hostId);
    const label = inferElementLabel(el, sig, autoPreset);

    const slotEl = doc.createElement('div');
    slotEl.className = 'st-dock-slot';
    slotEl.dataset.sig = sig;
    slotEl.title = label;

    const stageEl = doc.createElement('div');
    stageEl.className = 'st-dock-slot-stage';

    const labelEl = doc.createElement('div');
    labelEl.className = 'st-dock-slot-label';
    labelEl.textContent = label;
    labelEl.title = label;

    const editBtn = doc.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'st-dock-slot-badge-btn st-dock-edit-btn';
    editBtn.title = '自定义图标与文件夹';
    editBtn.textContent = '✎';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      editingSig = sig;
      switchSubView('item-editor');
    });

    const releaseBtn = doc.createElement('button');
    releaseBtn.type = 'button';
    releaseBtn.className = 'st-dock-slot-badge-btn st-dock-release-btn';
    releaseBtn.title = '移出并恢复原悬浮窗';
    releaseBtn.textContent = '×';
    releaseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      undockElement(sig, true);
    });

    slotEl.appendChild(stageEl);
    slotEl.appendChild(labelEl);
    slotEl.appendChild(editBtn);
    slotEl.appendChild(releaseBtn);

    const useReparent = shouldUseNativeReparent(el, sig, hostId, isIsland, autoPreset);
    const item = {
      sig, el, slotEl, stageEl, labelEl, isIsland, autoPreset, sourceType, hostId,
      expandedOpen: false,
      dockMode: useReparent ? 'reparent' : 'mirror',
      reparentRecord: null,
      iconDirty: !useReparent && !isOpen,
    };

    el.dataset.stDockSig = sig;
    if (useReparent) {
      mountNativeReparent(item);
    } else {
      if (isOpen) {
        renderItemIcon(item);
        item.iconDirty = false;
      }
      el.querySelectorAll('img').forEach((img) => {
        if (!img.complete) {
          img.addEventListener('load', () => {
            if (dockedItems.has(sig) && item.dockMode === 'mirror') renderItemIcon(item);
          }, { once: true });
        }
      });
      parkEl(el);
    }

    slotEl.addEventListener('click', (e) => {
      if (isSortMode) return;
      if (e.target.closest('.st-dock-slot-badge-btn')) return;

      if (!isDockedElementAlive(item.el)) {
        undockElement(sig, false);
        return;
      }

      // 原生直移模式：点击落在真实悬浮球内部时，100% 放行原生 isTrusted 冒泡至 document/body（兼容 $(document).on 事件委托插件）
      if (item.dockMode === 'reparent') {
        const hitNative = e.target === item.el || (item.el.contains && item.el.contains(e.target));
        const errBefore = diagRuntimeErrors.length;
        if (!hitNative) {
          e.stopPropagation();
          e.preventDefault();
          try {
            const t = resolveClickTarget(item.el);
            const r = t.getBoundingClientRect();
            dispatchTapSequence(t, r.left + r.width / 2 || 20, r.top + r.height / 2 || 20, item.el, e.pointerType || lastUserPointerType);
          } catch (err) {
            recordDiagError('ERR_REPARENT_FALLBACK_CLICK', 'slotEl.click', `直移槽位补发点击失败: ${sig}`, err, { sig });
          }
        }
        item.lastTriggerTrace = {
          time: new Date().toISOString(),
          mode: 'reparent',
          hitNative,
          targetTag: item.el?.tagName || '',
          targetId: item.el?.id || '',
          newRuntimeErrors: diagRuntimeErrors.length - errBefore,
        };
        // 若原生直移节点点击后在自身内部展开成了大面板，自动切换为镜像代理并放行原位显示，避免被 46px 槽位/收起面板裁切
        setManagedTimeout(() => {
          if (isCleanedUp || !item.el || !item.el.isConnected || item.dockMode !== 'reparent') return;
          if (isElementExpandedPanel(item.el)) {
            switchItemDockMode(item, 'mirror');
            item.expandedOpen = true;
            item.collapseMissCount = 0;
            item.expandGraceUntil = Date.now() + 900;
            unparkEl(item.el);
          }
        }, 120);
        if (state.autoCollapse) {
          hostWin.setTimeout(() => { if (!isCleanedUp) setPanelOpen(false); }, 20);
        }
        return;
      }

      e.stopPropagation();
      e.preventDefault();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      if (state.autoCollapse) {
        setPanelOpen(false);
      }
      triggerOriginalElement(item, e.pointerType || lastUserPointerType);
    });

    dockedItems.set(sig, item);

    // 记录四维指纹，确保「收纳一次永久记住」
    const fp = buildBallFingerprint(el, sig, hostId, sourceType);
    if (fp) {
      state.savedBalls[sig] = fp;
    }

    if (!state.order.includes(sig)) {
      state.order.push(sig);
    }
    if (!isBatchDocking) saveState();

    insertSlotByOrder(slotEl, sig);
    if (!isBatchDocking) updateCounts();
    return true;
  }

  function undockElement(sig, addToIgnore = false) {
    const item = dockedItems.get(sig);
    if (!item) return;

    const { el, slotEl } = item;
    if (el) {
      const sObs = elementStyleObservers.get(el);
      if (sObs) { try { sObs.disconnect(); } catch (_) {} elementStyleObservers.delete(el); }
    }
    if (item.dockMode === 'reparent' && item.reparentRecord) {
      unmountNativeReparent(item);
    }
    if (el && el.isConnected) {
      if (isElParked(el)) unparkEl(el);
      delete el.dataset.stDockSig;
    }

    slotEl.remove();
    dockedItems.delete(sig);

    if (addToIgnore) {
      if (!state.ignored.includes(sig)) state.ignored.push(sig);
      if (el && el.isConnected) {
        releasedElements.set(sig, el);
      }
      state.manualSelectors = state.manualSelectors.filter((s) => s !== sig);
      state.order = state.order.filter((s) => s !== sig);
      if (state.savedBalls && state.savedBalls[sig]) delete state.savedBalls[sig];
      saveState();
      updatePreHideStyles();
    }
    updateCounts();
  }

  function reconcileReleasedElements() {
    let changed = false;
    for (const [sig, el] of Array.from(releasedElements.entries())) {
      if (!el || !el.isConnected) {
        releasedElements.delete(sig);
        if (state.ignored.includes(sig)) {
          state.ignored = state.ignored.filter((s) => s !== sig);
          changed = true;
        }
      }
    }
    if (changed) {
      saveState();
      updateReleasedBar();
    }
  }

  function reclaimAllReleased() {
    if (state.ignored.length === 0) return;
    state.ignored = [];
    releasedElements.clear();
    saveState();
    updateReleasedBar();
    scanFloatingElements();
    refreshAllIcons();
  }

  function pruneDeadItems() {
    let changed = false;
    for (const [sig, item] of Array.from(dockedItems.entries())) {
      if (!isDockedElementAlive(item.el)) {
        undockElement(sig, false);
        changed = true;
      }
    }
    if (changed) updateCounts();
  }

  function refreshAllIcons() {
    for (const item of dockedItems.values()) {
      if (isDockedElementAlive(item.el) && isCandidateVisible(item.el)) {
        renderItemIcon(item);
      }
    }
  }

  function isTransparentWrapper(el) {
    try {
      const cs = hostWin.getComputedStyle(el);
      if (cs.pointerEvents === 'none') return true;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return true;
      const bg = cs.backgroundColor || '';
      const isClearBg = bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
      const hasBgImg = cs.backgroundImage && cs.backgroundImage !== 'none';
      return isClearBg && !hasBgImg;
    } catch (_) {
      return false;
    }
  }

  function inspectContainerElement(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.id === ROOT_ID || EXCLUDED_TAGS.has(el.tagName)) return;

    // 特别支持 SillyTavern 扩展浮动容器 #movingDivs 内部的紧凑悬浮入口（绝不收纳 #movingDivs 自身或大面板）
    if (el.id === 'movingDivs') {
      for (const child of Array.from(el.children || [])) {
        if (isExcludedElement(child) || isElParked(child)) continue;
        const cInfo = classifyFloatingCandidate(child, false, true);
        if (cInfo) {
          dockElement(child, false, { ...cInfo, forceSourceType: 'extension' });
        }
      }
      return;
    }

    if (el.shadowRoot) {
      const hostId = el.id || '';
      let hostIsFixed = false;
      try {
        hostIsFixed = hostWin.getComputedStyle(el).position === 'fixed';
      } catch (_) {}
      const shadowChildren = Array.from(el.shadowRoot.children || []);
      for (const sc of shadowChildren) {
        if (isElParked(sc)) continue;
        const info = classifyFloatingCandidate(sc, true, hostIsFixed);
        if (info) {
          dockElement(sc, false, { ...info, hostId });
        } else if (hostIsFixed && !isHardForbiddenZone(sc) && sc.children && sc.children.length > 0 && sc.children.length <= 25) {
          for (const gsc of Array.from(sc.children)) {
            if (isElParked(gsc)) continue;
            const gInfo = classifyFloatingCandidate(gsc, true, true);
            if (gInfo) {
              dockElement(gsc, false, { ...gInfo, hostId });
            } else if (state.manualSelectors.length > 0 && !isForbiddenZone(gsc)) {
              const gSig = getElementSignature(gsc, hostId);
              if (state.manualSelectors.includes(gSig) && isCandidateVisible(gsc)) {
                dockElement(gsc, true, { hostId });
              }
            }
          }
        } else if (state.manualSelectors.length > 0 && !isForbiddenZone(sc)) {
          const sSig = getElementSignature(sc, hostId);
          if (state.manualSelectors.includes(sSig) && isCandidateVisible(sc)) {
            dockElement(sc, true, { hostId });
          }
        }
      }
      return;
    }

    if (isHardForbiddenZone(el)) return;
    if (isElParked(el)) return;

    const elExcluded = isExcludedElement(el);
    if (!elExcluded) {
      const clsInfo = classifyFloatingCandidate(el, false);
      if (clsInfo) {
        dockElement(el, false, clsInfo);
        return;
      }

      if (state.manualSelectors.length > 0) {
        const sig = getElementSignature(el);
        if (state.manualSelectors.includes(sig) && isCandidateVisible(el)) {
          dockElement(el, true);
          return;
        }
      }
    }

    // 含输入框的根节点（如悬浮球与隐藏设置面板共用同一个根节点）自己不收纳，但继续检查其直属子元素
    if (elExcluded) {
      const role = (el.getAttribute('role') || '').toLowerCase();
      if (el.getAttribute('aria-modal') === 'true' || (role && EXCLUDED_ROLES.has(role))) {
        return;
      }
      if (!containsEditableInput(el)) {
        return;
      }
    }

    const canDescend = el.children && el.children.length > 0 && el.children.length <= 25;
    const elIsTransparent = canDescend && isTransparentWrapper(el);
    if (canDescend) {
      let parentIsFixed = false;
      try {
        parentIsFixed = (elIsTransparent || containsEditableInput(el)) && hostWin.getComputedStyle(el).position === 'fixed';
      } catch (_) {}
      for (const child of Array.from(el.children)) {
        if (child.shadowRoot) {
          inspectContainerElement(child);
          continue;
        }
        if (isExcludedElement(child) || isElParked(child)) continue;
        const childInfo = classifyFloatingCandidate(child, false, parentIsFixed);
        if (childInfo) {
          dockElement(child, false, childInfo);
        } else if (child.children && child.children.length > 0 && child.children.length <= 10 && !isHardForbiddenZone(child)) {
          const childFixed = parentIsFixed || (isTransparentWrapper(child) && hostWin.getComputedStyle(child).position === 'fixed');
          for (const gc of Array.from(child.children)) {
            if (isExcludedElement(gc) || isElParked(gc)) continue;
            const gcInfo = classifyFloatingCandidate(gc, false, childFixed);
            if (gcInfo) dockElement(gc, false, gcInfo);
          }
        } else if (state.manualSelectors.length > 0 && !isForbiddenZone(child)) {
          const cSig = getElementSignature(child);
          if (state.manualSelectors.includes(cSig) && isCandidateVisible(child)) {
            dockElement(child, true);
          }
        }
      }
    }
  }

  function scanFloatingElements() {
    if (isScanning || isCleanedUp) return;
    isScanning = true;
    try {
      pruneDeadItems();
      syncExpandedStates();
      reconcileReleasedElements();

      const topNodes = new Set([
        ...Array.from(doc.body.children || []),
        ...Array.from(doc.documentElement.children || []).filter((n) => n !== doc.body && n !== doc.head),
      ]);

      // 兼容部分将 position:fixed 悬浮球/桌宠小人挂载在 #sheld 下的扩展（绝不扫描 #chat 正文区）
      const sheldEl = doc.getElementById('sheld');
      if (sheldEl && sheldEl.children) {
        for (const sc of Array.from(sheldEl.children)) {
          if (sc && sc.id !== 'chat' && sc.id !== 'form_sheld' && sc.id !== 'send_form') {
            topNodes.add(sc);
          }
        }
      }
      const chatuFab = doc.getElementById('st-chatu8-fab');
      if (chatuFab) topNodes.add(chatuFab);

      // 定向直查深层嵌套在各类扩展/脚本容器里的悬浮球（如 3~5 层嵌套的 FAB / 悬浮按钮）
      try {
        doc.querySelectorAll(TARGETED_FLOATING_SELECTOR).forEach((node) => {
          if (!node || node.id === ROOT_ID) return;
          if (node.closest && node.closest(`#${ROOT_ID}, #chat, .mes`)) return;
          topNodes.add(node);
        });
      } catch (_) {}

      const beforeCount = dockedItems.size;
      isBatchDocking = true;
      try {
        for (const el of topNodes) {
          try {
            inspectContainerElement(el);
          } catch (_) {}
        }
      } finally {
        isBatchDocking = false;
      }
      if (dockedItems.size !== beforeCount) {
        saveState();
        updateCounts();
      }
    } finally {
      isScanning = false;
    }
  }

  function scheduleScan(delay = 450) {
    if (isCleanedUp) return;
    if (scanTimer) hostWin.clearTimeout(scanTimer);
    scanTimer = hostWin.setTimeout(scanFloatingElements, delay);
  }

  // ==================== 拖拽自由排序 ====================

  let sortDrag = null;

  function onGridPointerDown(e) {
    if (!isSortMode) return;
    if (e.target.closest('.st-dock-slot-badge-btn')) return;

    const slot = e.target.closest('.st-dock-slot');
    if (!slot) return;

    e.preventDefault();
    const rect = slot.getBoundingClientRect();

    const ghost = doc.createElement('div');
    ghost.className = 'st-dock-drag-ghost';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;

    const iconClone = slot.querySelector('.st-dock-slot-stage')?.cloneNode(true);
    if (iconClone) ghost.appendChild(iconClone);
    const ghostLabel = doc.createElement('div');
    ghostLabel.className = 'st-dock-slot-label';
    ghostLabel.textContent = slot.querySelector('.st-dock-slot-label')?.textContent || '';
    ghost.appendChild(ghostLabel);
    rootEl.appendChild(ghost);

    slot.classList.add('is-drag-source');

    sortDrag = { slot, ghost, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };

    hostWin.addEventListener('pointermove', onSortPointerMove, { passive: false });
    hostWin.addEventListener('pointerup', onSortPointerUp);
    hostWin.addEventListener('pointercancel', onSortPointerUp);
  }

  function onSortPointerMove(e) {
    if (!sortDrag) return;
    e.preventDefault();
    const { slot, ghost, offsetX, offsetY } = sortDrag;
    ghost.style.left = `${e.clientX - offsetX}px`;
    ghost.style.top = `${e.clientY - offsetY}px`;

    const slots = Array.from(gridEl.querySelectorAll('.st-dock-slot')).filter((s) => s.style.display !== 'none');
    for (const target of slots) {
      if (target === slot) continue;
      const r = target.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const all = Array.from(gridEl.children);
        const srcIdx = all.indexOf(slot);
        const dstIdx = all.indexOf(target);
        if (srcIdx < dstIdx) gridEl.insertBefore(slot, target.nextSibling);
        else gridEl.insertBefore(slot, target);
        break;
      }
    }
  }

  function onSortPointerUp() {
    if (!sortDrag) return;
    sortDrag.slot.classList.remove('is-drag-source');
    sortDrag.ghost.remove();
    sortDrag = null;

    hostWin.removeEventListener('pointermove', onSortPointerMove);
    hostWin.removeEventListener('pointerup', onSortPointerUp);
    hostWin.removeEventListener('pointercancel', onSortPointerUp);

    state.order = Array.from(gridEl.querySelectorAll('.st-dock-slot')).map((s) => s.dataset.sig);
    saveState();
  }

  // ==================== 手动拾取模式 ====================

  let highlightedEl = null;
  const PICK_BLOCK_EVENTS = ['pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

  function showPickBannerMessage(msg, temporary = true) {
    if (!pickTextEl) return;
    pickTextEl.textContent = msg;
    if (pickHintTimer) hostWin.clearTimeout(pickHintTimer);
    if (temporary) {
      pickHintTimer = hostWin.setTimeout(() => {
        if (isPickMode && pickTextEl) {
          pickTextEl.textContent = '点一下屏幕上的悬浮球或灵动岛即可收纳';
        }
      }, 2200);
    }
  }

  function isEventInsideDock(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (const node of path) {
      if (node && node.id === ROOT_ID) return true;
    }
    return false;
  }

  function resolveComposedTarget(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (const node of path) {
      if (node && node.nodeType === 1) return node;
    }
    return e.target;
  }

  function findPickableFloatingTarget(rawTarget) {
    if (!rawTarget || rawTarget.nodeType !== 1) return null;
    if (isForbiddenZone(rawTarget)) return null;

    const vw = hostWin.innerWidth;
    const vh = hostWin.innerHeight;
    const isPickableBounds = (node) => {
      if (!node || isForbiddenZone(node)) return false;
      const r = node.getBoundingClientRect();
      return (
        r.width >= 16 &&
        r.height >= 16 &&
        r.width <= Math.min(420, vw * 0.9) &&
        r.height <= Math.min(260, vh * 0.45) &&
        !isTextHeavyContent(node)
      );
    };

    let curr = rawTarget;
    let prev = null;
    let bestPickable = isPickableBounds(rawTarget) ? rawTarget : null;

    for (let i = 0; i < 16 && curr && curr.nodeType === 1; i++) {
      if (isHardForbiddenZone(curr)) return null;
      const hasInput = containsEditableInput(curr);
      const style = hostWin.getComputedStyle(curr);
      const isFixedLike = style.position === 'fixed' || style.position === 'sticky';

      if (!hasInput && !isFixedLike && isPickableBounds(curr)) {
        bestPickable = curr;
      }

      // 若命中含输入框的根节点（如悬浮球与隐藏面板同挂一个根节点），不收纳根节点，改收纳被点中的子元素
      if (hasInput) {
        const cand = (prev && isPickableBounds(prev)) ? prev : bestPickable;
        if (cand) {
          if (isFixedLike) return cand;
          const candPos = hostWin.getComputedStyle(cand).position;
          if (candPos === 'fixed' || candPos === 'sticky' || candPos === 'absolute') {
            return cand;
          }
        }
        if (isFixedLike) {
          return cand || null;
        }
      } else if (isFixedLike) {
        const cand = (prev && isPickableBounds(prev)) ? prev : bestPickable;
        // 若外层是 pointer-events:none 的 fixed 空壳 / React·Vue 全屏 Portal 遮罩 / 影子 DOM 外壳，返回内部真正可点击的子按钮
        if ((style.pointerEvents === 'none' || Boolean(curr.shadowRoot)) && cand) {
          return cand;
        }
        if (isPickableBounds(curr)) {
          return curr;
        }
        if (cand) {
          return cand;
        }
        return null;
      }

      prev = curr;
      if (curr.parentElement) {
        curr = curr.parentElement;
      } else {
        const rn = curr.getRootNode?.();
        if (rn && rn.host) {
          curr = rn.host;
        } else {
          break;
        }
      }
    }
    return null;
  }

  function hitTestReleasedElement(clientX, clientY) {
    if (releasedElements.size === 0) return null;
    const pad = 6;
    for (const [sig, el] of releasedElements.entries()) {
      if (!el || !el.isConnected) continue;
      try {
        const r = el.getBoundingClientRect();
        if (r.width >= 8 && r.height >= 8 &&
            clientX >= r.left - pad && clientX <= r.right + pad &&
            clientY >= r.top - pad && clientY <= r.bottom + pad) {
          return { sig, el };
        }
      } catch (_) {}
    }
    return null;
  }

  function onPickHover(e) {
    if (!isPickMode || isEventInsideDock(e)) return;
    const releasedHit = hitTestReleasedElement(e.clientX, e.clientY);
    const candidate = releasedHit ? releasedHit.el : findPickableFloatingTarget(resolveComposedTarget(e));
    if (highlightedEl && highlightedEl !== candidate) {
      highlightedEl.classList.remove('st-dock-pick-highlight');
      highlightedEl = null;
    }
    if (candidate) {
      highlightedEl = candidate;
      highlightedEl.classList.add('st-dock-pick-highlight');
    }
  }

  function onPickSuppressEvent(e) {
    if (!isPickMode && Date.now() > pickSuppressUntil) return;
    if (isEventInsideDock(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
  }

  function onPickPointerDown(e) {
    if (!isPickMode) {
      if (Date.now() <= pickSuppressUntil && !isEventInsideDock(e)) {
        onPickSuppressEvent(e);
      }
      return;
    }
    if (isEventInsideDock(e)) return;

    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
    pickSuppressUntil = Date.now() + 420;

    const rawTarget = resolveComposedTarget(e);
    const releasedHit = hitTestReleasedElement(e.clientX, e.clientY);
    let target = releasedHit ? releasedHit.el : findPickableFloatingTarget(rawTarget);
    if (!target && typeof doc.elementsFromPoint === 'function') {
      try {
        for (const elAt of doc.elementsFromPoint(e.clientX, e.clientY)) {
          if (!elAt || (elAt.closest && elAt.closest(`#${ROOT_ID}`))) continue;
          const cand = findPickableFloatingTarget(elAt);
          if (cand) { target = cand; break; }
        }
      } catch (_) {}
    }
    if (target) {
      // 若手动拾取命中了已移出的悬浮窗（或其子节点/父节点），先清除其忽略标记再重新收纳
      for (const [rSig, rEl] of Array.from(releasedElements.entries())) {
        if (rEl === target || (rEl?.contains && rEl.contains(target)) || (target.contains && target.contains(rEl))) {
          releasedElements.delete(rSig);
          state.ignored = state.ignored.filter((s) => s !== rSig);
        }
      }
    }

    if (!target) {
      showPickBannerMessage('只能拾取悬浮球/灵动岛，无法收纳聊天正文或编辑区', true);
      return;
    }

    if (highlightedEl) {
      highlightedEl.classList.remove('st-dock-pick-highlight');
      highlightedEl = null;
    }

    const rootNode = target.getRootNode?.();
    const hostId = rootNode && rootNode.host ? rootNode.host.id || '' : '';
    const ok = dockElement(target, true, { hostId });
    if (ok) {
      pickSessionCount++;
      const pickedName = inferElementLabel(target, getElementSignature(target, hostId));
      showPickBannerMessage(`已收 ${pickSessionCount} 个（${pickedName}）· 继续点下一个或点「完成」`, false);
    } else {
      showPickBannerMessage('该悬浮窗已在收纳盒中，可继续点其他悬浮窗或点「完成」', false);
    }
  }

  function setPickMode(active) {
    const wasActive = isPickMode;
    const pickedTotal = pickSessionCount;
    isPickMode = active;
    if (pickBannerEl) pickBannerEl.classList.toggle('is-visible', active);
    if (active) {
      pickSessionCount = 0;
      showPickBannerMessage('连续拾取中：依次点屏幕上的悬浮窗即可收纳，选完点「完成」', false);
      setPanelOpen(false);
      clearIdleHide();
      hostWin.addEventListener('pointerover', onPickHover, true);
      hostWin.addEventListener('pointerdown', onPickPointerDown, true);
      for (const evt of PICK_BLOCK_EVENTS) {
        hostWin.addEventListener(evt, onPickSuppressEvent, { capture: true, passive: false });
      }
    } else {
      if (highlightedEl) {
        highlightedEl.classList.remove('st-dock-pick-highlight');
        highlightedEl = null;
      }
      hostWin.removeEventListener('pointerover', onPickHover, true);
      if (wasActive && pickedTotal > 0) {
        hostWin.setTimeout(() => {
          if (!isCleanedUp && !isPickMode) setPanelOpen(true);
        }, 60);
      }
      hostWin.setTimeout(() => {
        if (!isPickMode) {
          hostWin.removeEventListener('pointerdown', onPickPointerDown, true);
          for (const evt of PICK_BLOCK_EVENTS) {
            hostWin.removeEventListener(evt, onPickSuppressEvent, true);
          }
        }
      }, 450);
      scheduleIdleHide();
    }
  }

  // ==================== 事件绑定 ====================

  function bindUIEvents() {
    let orbDrag = null;

    orbEl.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      const wasIdle = orbEl.classList.contains('is-idle');
      clearIdleHide();
      const rect = orbEl.getBoundingClientRect();
      orbDrag = {
        startX: e.clientX,
        startY: e.clientY,
        origLeft: rect.left,
        origTop: rect.top,
        moved: false,
        wasIdle,
      };
      try { orbEl.setPointerCapture(e.pointerId); } catch (_) {}
    });

    orbEl.addEventListener('pointermove', (e) => {
      if (!orbDrag) return;
      const dx = e.clientX - orbDrag.startX;
      const dy = e.clientY - orbDrag.startY;
      if (!orbDrag.moved && Math.hypot(dx, dy) > 6) {
        orbDrag.moved = true;
        orbEl.classList.add('is-dragging');
      }
      if (orbDrag.moved) {
        const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
        const { w, h } = getOrbDimensions();
        orbEl.style.left = `${Math.max(offsetLeft, Math.min(offsetLeft + vw - w, orbDrag.origLeft + dx))}px`;
        orbEl.style.top = `${Math.max(offsetTop + 8, Math.min(offsetTop + vh - h - 8, orbDrag.origTop + dy))}px`;
      }
    });

    const commitOrbDragPosition = () => {
      const { vw, vh, offsetTop, offsetLeft } = getViewportSize();
      const rect = orbEl.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2 - offsetLeft;
      const nextSide = centerX < vw / 2 ? 'left' : 'right';
      const nextRatio = Math.max(0.02, Math.min(0.92, (rect.top - offsetTop) / Math.max(1, vh)));
      saveActiveOrbPosition(nextSide, nextRatio);
      saveState();
      positionOrb();
      scheduleIdleHide();
    };

    orbEl.addEventListener('pointerup', () => {
      if (!orbDrag) return;
      const wasMoved = orbDrag.moved;
      const wasIdle = orbDrag.wasIdle;
      orbDrag = null;
      orbEl.classList.remove('is-dragging');

      if (wasMoved) {
        commitOrbDragPosition();
      } else if (wasIdle && state.doubleTapWake !== false) {
        clearIdleHide();
        scheduleIdleHide();
      } else {
        clearIdleHide();
        setPanelOpen(!isOpen);
      }
    });

    orbEl.addEventListener('pointercancel', () => {
      const wasMoved = Boolean(orbDrag && orbDrag.moved);
      orbDrag = null;
      orbEl.classList.remove('is-dragging');
      if (wasMoved) {
        commitOrbDragPosition();
      } else {
        scheduleIdleHide();
      }
    });

    if (verPillBtn) {
      verPillBtn.addEventListener('click', () => {
        switchSubView(isUpdatesOpen ? null : 'updates');
      });
    }

    panelEl.querySelector('.st-dock-actions').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'scan') {
        restoreRememberedBalls({ force: true });
        scanFloatingElements();
        state.hasCompletedFirstScan = true;
        saveState();
        refreshAllIcons();
      } else if (action === 'pick') {
        setPickMode(true);
      } else if (action === 'sort') {
        setSortMode(!isSortMode);
      } else if (action === 'diagnostics') {
        switchSubView(isDiagOpen ? null : 'diagnostics');
      } else if (action === 'appearance') {
        switchSubView(isSettingsOpen ? null : 'appearance');
      } else if (action === 'close') {
        setPanelOpen(false);
      }
    });

    panelEl.querySelector('.st-dock-reclaim-btn')?.addEventListener('click', () => {
      reclaimAllReleased();
    });

    panelEl.querySelector('.st-dock-footer').addEventListener('change', (e) => {
      const input = e.target;
      const key = input.dataset?.setting;
      if (!key) return;
      state[key] = Boolean(input.checked);
      saveState();
      if (key === 'autoHide') {
        if (state.autoHide) scheduleIdleHide();
        else clearIdleHide();
      }
    });

    gridEl.addEventListener('pointerdown', onGridPointerDown);
    pickBannerEl.querySelector('.st-dock-pick-cancel').addEventListener('click', () => setPickMode(false));

    // PC 鼠标滚轮横向滚动分类栏
    folderBarEl.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        folderBarEl.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    // 不传入 { signal } 选项对象，兼容旧版 iOS Safari / Android WebView（cleanup() 中已显式 removeEventListener）
    doc.addEventListener('pointerdown', onTrackPointerType, { capture: true, passive: true });
    doc.addEventListener('pointerdown', onOutsidePointerDown, false);
    doc.addEventListener('keydown', onKeyDown, false);
    hostWin.addEventListener('error', onDiagWinError, false);
    hostWin.addEventListener('unhandledrejection', onDiagRejection, false);
    hostWin.addEventListener('resize', schedulePositionOrb, false);
    hostWin.addEventListener('orientationchange', schedulePositionOrb, false);
    hostWin.visualViewport?.addEventListener('resize', schedulePositionOrb, false);
    hostWin.visualViewport?.addEventListener('scroll', schedulePositionOrb, false);
  }

  function onKeyDown(e) {
    if (e.key !== 'Escape') return;
    if (isPickMode) {
      setPickMode(false);
    } else if (isSettingsOpen || isUpdatesOpen || isDiagOpen || editingSig) {
      switchSubView(null);
    } else if (isSortMode) {
      setSortMode(false);
    } else if (isOpen) {
      setPanelOpen(false);
    }
  }

  function onOutsidePointerDown(e) {
    if (!isOpen || isPickMode) return;
    if (e.target.closest && e.target.closest(`#${ROOT_ID}`)) return;
    setPanelOpen(false);
  }

  // ==================== 初始化与彻底无损清理 ====================

  function cleanup() {
    if (isCleanedUp) return;
    isCleanedUp = true;

    if (bodyObserver) bodyObserver.disconnect();
    if (htmlObserver) htmlObserver.disconnect();
    if (frameObserver) frameObserver.disconnect();
    for (const obs of containerObservers.values()) {
      try { obs.disconnect(); } catch (_) {}
    }
    containerObservers.clear();
    for (const obs of elementStyleObservers.values()) {
      try { obs.disconnect(); } catch (_) {}
    }
    elementStyleObservers.clear();
    if (idleTimer) hostWin.clearTimeout(idleTimer);
    if (scanTimer) hostWin.clearTimeout(scanTimer);
    if (pickHintTimer) hostWin.clearTimeout(pickHintTimer);
    if (updateCheckTimer) hostWin.clearTimeout(updateCheckTimer);
    if (scriptVarSyncTimer) hostWin.clearTimeout(scriptVarSyncTimer);
    if (heartbeatTimer) hostWin.clearInterval(heartbeatTimer);
    for (const tid of managedTimers) {
      try { hostWin.clearTimeout(tid); } catch (_) {}
    }
    managedTimers.clear();
    for (const offFn of externalEventCleanups) {
      try { offFn(); } catch (_) {}
    }
    externalEventCleanups.length = 0;
    if (uiAbortController) {
      try { uiAbortController.abort(); } catch (_) {}
      uiAbortController = null;
    }

    isPickMode = false;
    pickSuppressUntil = 0;
    if (highlightedEl) {
      highlightedEl.classList.remove('st-dock-pick-highlight');
      highlightedEl = null;
    }
    hostWin.removeEventListener('pointerover', onPickHover, true);
    hostWin.removeEventListener('pointerdown', onPickPointerDown, true);
    for (const evt of PICK_BLOCK_EVENTS) {
      hostWin.removeEventListener(evt, onPickSuppressEvent, true);
    }

    doc.removeEventListener('pointerdown', onTrackPointerType, true);
    doc.removeEventListener('pointerdown', onOutsidePointerDown);
    doc.removeEventListener('keydown', onKeyDown);
    hostWin.removeEventListener('error', onDiagWinError);
    hostWin.removeEventListener('unhandledrejection', onDiagRejection);
    hostWin.removeEventListener('resize', schedulePositionOrb);
    hostWin.removeEventListener('orientationchange', schedulePositionOrb);
    hostWin.visualViewport?.removeEventListener('resize', schedulePositionOrb);
    hostWin.visualViewport?.removeEventListener('scroll', schedulePositionOrb);
    window.removeEventListener('pagehide', cleanup);
    window.removeEventListener('unload', cleanup);
    window.removeEventListener('beforeunload', cleanup);
    if (typeof window.$ === 'function') {
      try { window.$(window).off('pagehide unload', cleanup); } catch (_) {}
    }

    for (const sig of Array.from(dockedItems.keys())) {
      undockElement(sig, false);
    }
    releasedElements.clear();

    for (const sr of injectedShadowRoots) {
      try {
        sr.querySelector?.(`style[${SHADOW_STYLE_ATTR}]`)?.remove();
      } catch (_) {}
    }
    injectedShadowRoots.clear();

    for (const obs of extraObservers) {
      try { obs.disconnect(); } catch (_) {}
    }
    extraObservers.length = 0;
    if (rootEl && rootEl.isConnected) rootEl.remove();
    if (styleEl && styleEl.isConnected) styleEl.remove();
    if (preHideStyleEl && preHideStyleEl.isConnected) preHideStyleEl.remove();
    preHideStyleEl = null;

    restoreScheduledRaf = false;
    restoreRanThisFrame = false;
    isRestoringRemembered = false;
    reparentFreqMap.clear();
    reparentTrippedSigs.clear();
    iconDataUrlCache.clear();
    if (iconDbInstance) {
      try { iconDbInstance.close(); } catch (_) {}
      iconDbInstance = null;
      iconDbPromise = null;
    }

    if (hostWin.__stGlassDockCleanup === cleanup) {
      delete hostWin.__stGlassDockCleanup;
    }
  }

  function clearStaleParkedMarkers() {
    try {
      doc.querySelectorAll('.st-dock-parked, [data-st-dock-parked]').forEach((n) => unparkEl(n));
      const topNodes = [
        ...Array.from(doc.body?.children || []),
        ...Array.from(doc.documentElement?.children || []),
      ];
      for (const n of topNodes) {
        if (n && n.shadowRoot) {
          n.shadowRoot.querySelectorAll('.st-dock-parked, [data-st-dock-parked]').forEach((sn) => unparkEl(sn));
        }
      }
    } catch (_) {}
  }

  function init() {
    try {
      uiAbortController = typeof AbortController === 'function' ? new AbortController() : null;
    } catch (_) {
      uiAbortController = null;
    }
    hydrateStateFromScriptVars();
    saveState(false);
    updatePreHideStyles();
    clearStaleParkedMarkers();
    injectStyles();
    buildUI();
    hydrateAndMigrateIconsFromIdb();

    const bootTime = Date.now();
    const shouldAutoDiscover = () => state.rememberOnlyMode === false || !state.hasCompletedFirstScan;

    // 0ms 优先精准恢复「已记住的指纹」（O(N) 直查，不触发整页盲扫）
    restoreRememberedBalls({ force: true });

    if (shouldAutoDiscover()) {
      scanFloatingElements();
      if (dockedItems.size > 0) {
        state.hasCompletedFirstScan = true;
        saveState();
      }
      scheduleScan(250);
    }

    [400, 1200, 2800, 6000].forEach((ms) => {
      setManagedTimeout(() => {
        if (isCleanedUp) return;
        if (hasPendingRememberedBalls()) {
          restoreRememberedBalls();
        }
        if (shouldAutoDiscover()) {
          scanFloatingElements();
          if (ms >= 6000 || dockedItems.size > 0) {
            state.hasCompletedFirstScan = true;
            saveState();
          }
        }
        if (isOpen) flushDirtyIcons();
      }, ms);
    });

    const onWinLoad = () => {
      if (isCleanedUp) return;
      if (hasPendingRememberedBalls()) restoreRememberedBalls();
      if (shouldAutoDiscover()) scanFloatingElements();
      if (isOpen) flushDirtyIcons();
    };
    hostWin.addEventListener('load', onWinLoad, { once: true });

    const onTavernLifecycleEvent = () => {
      if (isCleanedUp) return;
      cachedScriptMeta = null;
      if (hasPendingRememberedBalls()) restoreRememberedBalls();
      if (shouldAutoDiscover()) scheduleScan(120);
    };

    // 监听 SillyTavern 原生 eventSource（新导入/启用扩展或配置变更时即时恢复）
    try {
      const stCtx = hostWin.SillyTavern?.getContext?.();
      const es = stCtx?.eventSource;
      const et = stCtx?.eventTypes || stCtx?.event_types || {};
      if (es && typeof es.on === 'function') {
        [et.EXTENSIONS_FIRST_LOAD || 'extensions_first_load', et.APP_READY || 'app_ready', et.CHAT_CHANGED || 'chat_id_changed', et.SETTINGS_UPDATED || 'settings_updated'].forEach((ev) => {
          try {
            es.on(ev, onTavernLifecycleEvent);
            externalEventCleanups.push(() => {
              if (typeof es.off === 'function') es.off(ev, onTavernLifecycleEvent);
              else if (typeof es.removeListener === 'function') es.removeListener(ev, onTavernLifecycleEvent);
            });
          } catch (_) {}
        });
      }
    } catch (_) {}

    // 监听酒馆助手事件（含 EXTENSIONS_FIRST_LOAD，精准恢复晚加载扩展）
    if (typeof eventOn === 'function') {
      const stEvents = ['EXTENSIONS_FIRST_LOAD', 'APP_READY', 'CHAT_CHANGED', 'EXTENSION_SETTINGS_LOADED'];
      for (const evt of stEvents) {
        try {
          const evName = typeof tavern_events !== 'undefined' ? (tavern_events[evt] || evt) : evt;
          const handle = eventOn(evName, onTavernLifecycleEvent);
          externalEventCleanups.push(() => {
            if (typeof handle === 'function') handle();
            else if (handle && typeof handle.stop === 'function') handle.stop();
            else if (typeof eventRemoveListener === 'function') eventRemoveListener(evName, onTavernLifecycleEvent);
          });
        } catch (_) {}
      }
    }

    const isKnownDockedSig = (sig) => {
      if (!sig) return false;
      if (dockedItems.has(sig)) return true;
      if (state.ignored.includes(sig)) return false;
      return Boolean((state.savedBalls && state.savedBalls[sig]) || state.order.includes(sig) || state.manualSelectors.includes(sig));
    };

    // 在浏览器渲染前 0ms 即时拦截已知悬浮球（含上次会话已收纳的芋圆机等），彻底消除开屏闪烁
    const tryImmediateRebind = (node) => {
      if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return;
      if (node.shadowRoot) {
        const hostId = node.id || '';
        for (const sc of Array.from(node.shadowRoot.children || [])) {
          const sSig = getElementSignature(sc, hostId);
          if (isKnownDockedSig(sSig)) {
            dockElement(sc, false, { hostId });
          }
        }
        return;
      }
      const sig = getElementSignature(node);
      if (isKnownDockedSig(sig)) {
        dockElement(node, false);
        return;
      }
      if (node.children && node.children.length > 0 && node.children.length <= 10) {
        for (const ch of Array.from(node.children)) {
          const cSig = getElementSignature(ch);
          if (isKnownDockedSig(cSig)) {
            dockElement(ch, false);
          }
        }
      }
    };

    // 增量微批队列：仅对刚挂载的节点在下一帧 (<16ms) 做精准检测，不触发整页扫描，秒收晚加载扩展！
    const pendingNodes = new Set();
    let pendingRaf = false;
    const flushPendingNodes = () => {
      pendingRaf = false;
      if (isCleanedUp || pendingNodes.size === 0) return;
      const batch = Array.from(pendingNodes);
      pendingNodes.clear();
      const beforeCount = dockedItems.size;
      isBatchDocking = true;
      try {
        for (const node of batch) {
          if (node && node.isConnected && !isElParked(node)) {
            inspectContainerElement(node);
          }
        }
      } catch (_) {
      } finally {
        isBatchDocking = false;
      }
      if (dockedItems.size !== beforeCount) {
        saveState();
        updatePreHideStyles();
        updateCounts();
        if (isOpen) flushDirtyIcons();
      }
    };
    const queueIncrementalInspect = (node) => {
      if (!node || node.nodeType !== 1 || node.id === ROOT_ID) return;
      if (isHardForbiddenZone(node)) return;
      pendingNodes.add(node);
      if (!pendingRaf) {
        pendingRaf = true;
        hostWin.requestAnimationFrame(flushPendingNodes);
      }
    };

    // 对非聊天区的独立扩展根容器挂载短生命周期监听（20s），精准捕获 React/Vue/异步扩展延迟渲染出的悬浮球
    const watchExtensionRoot = (rootNode) => {
      if (!rootNode || rootNode.nodeType !== 1 || rootNode.id === ROOT_ID) return;
      if (watchedExtRoots.has(rootNode) || isHardForbiddenZone(rootNode)) return;
      if (rootNode.id === 'sheld' || rootNode.id === 'chat' || rootNode.id === 'movingDivs') return;
      watchedExtRoots.add(rootNode);
      try {
        const obs = new MutationObserver((muts) => {
          if (isCleanedUp) { obs.disconnect(); return; }
          for (const m of muts) {
            if (!m.addedNodes) continue;
            for (const added of m.addedNodes) {
              if (!added || added.nodeType !== 1) continue;
              tryImmediateRebind(added);
              if (shouldAutoDiscover()) {
                queueIncrementalInspect(added);
              } else if (hasPendingRememberedBalls()) {
                scheduleRestoreRememberedBalls();
              }
            }
          }
        });
        obs.observe(rootNode, { childList: true, subtree: true });
        extraObservers.push(obs);
        setManagedTimeout(() => {
          try { obs.disconnect(); } catch (_) {}
        }, 45000);
      } catch (_) {}
    };

    const onTopMutation = (mutations) => {
      if (isInternalReparenting) return;
      let needFallbackScan = false;
      const autoMode = shouldAutoDiscover();
      const pendingRemembered = hasPendingRememberedBalls();
      for (const m of mutations) {
        if (m.addedNodes && m.addedNodes.length > 0) {
          for (const added of m.addedNodes) {
            if (!added || added.nodeType !== 1 || added.id === ROOT_ID) continue;
            tryImmediateRebind(added);
            if (autoMode) {
              queueIncrementalInspect(added);
              watchExtensionRoot(added);
            } else if (pendingRemembered) {
              watchExtensionRoot(added);
            }
          }
          if (autoMode || pendingRemembered) needFallbackScan = true;
        }
        if (m.removedNodes && m.removedNodes.length > 0 && dockedItems.size > 0) {
          pruneDeadItems();
        }
      }
      if (needFallbackScan) {
        if (autoMode) {
          scheduleScan(Date.now() - bootTime < 15000 ? 120 : 380);
        } else if (pendingRemembered) {
          scheduleRestoreRememberedBalls();
        }
      }
    };

    bodyObserver = new MutationObserver(onTopMutation);
    bodyObserver.observe(doc.body, { childList: true, subtree: false });

    htmlObserver = new MutationObserver(onTopMutation);
    htmlObserver.observe(doc.documentElement, { childList: true, subtree: false });

    // 定向监听 #movingDivs 与 #sheld（绝不深入 #chat），晚加载扩展挂载瞬间即秒收！
    for (const stContainerId of ['movingDivs', 'sheld']) {
      const cEl = doc.getElementById(stContainerId);
      if (cEl) {
        try {
          const cObs = new MutationObserver((muts) => {
            if (isCleanedUp) return;
            for (const m of muts) {
              if (!m.addedNodes) continue;
              for (const added of m.addedNodes) {
                if (!added || added.nodeType !== 1) continue;
                if (added.id === 'chat' || added.id === 'form_sheld' || added.id === 'send_form') continue;
                tryImmediateRebind(added);
                if (shouldAutoDiscover()) {
                  queueIncrementalInspect(added);
                } else if (hasPendingRememberedBalls()) {
                  scheduleRestoreRememberedBalls();
                }
              }
            }
          });
          cObs.observe(cEl, { childList: true, subtree: false });
          extraObservers.push(cObs);
        } catch (_) {}
      }
    }

    // 仅在自动抓取模式或仍有未恢复的已记住指纹时，才对已有扩展根容器挂短生命周期监听
    if (shouldAutoDiscover() || hasPendingRememberedBalls()) {
      for (const existingChild of Array.from(doc.body.children || [])) {
        watchExtensionRoot(existingChild);
      }
    }

    const hadConnectedFrame = Boolean(myFrame && myFrame.isConnected && myFrame.parentNode);
    if (hadConnectedFrame) {
      frameObserver = new MutationObserver(() => {
        if (!myFrame.isConnected) {
          cleanup();
        }
      });
      frameObserver.observe(myFrame.parentNode, { childList: true, subtree: false });
    }

    let hbTick = 0;
    heartbeatTimer = hostWin.setInterval(() => {
      if (hadConnectedFrame && !myFrame.isConnected) {
        cleanup();
        return;
      }
      if (doc.hidden) return;
      hbTick++;
      if (dockedItems.size > 0 && !isDiagOpen) {
        pruneDeadItems();
        syncExpandedStates();
      }
      if (releasedElements.size > 0) {
        reconcileReleasedElements();
      }
      // 仅恢复模式：前 30 轮 (~36s) 每轮精准补恢；之后只要仍有尚未出现的已记住扩展，降频每 5 轮 (~6s) 持续补恢
      if (hasPendingRememberedBalls() && (hbTick <= 30 || hbTick % 5 === 0)) {
        restoreRememberedBalls();
      }
      if (shouldAutoDiscover()) {
        const scanEvery = hbTick <= 50 ? 2 : 5;
        if (hbTick % scanEvery === 0) {
          scanFloatingElements();
        }
      }
    }, 1200);

    // 启动 3.5s 后仅做只读版本检查（每 30 分钟最多一次，仅亮起版本红点提示；实际更新交由 SillyTavern 原生 auto_update）
    const activeSource = (state.updateSource || DEFAULT_UPDATE_SOURCE || '').trim();
    if (activeSource) {
      const elapsed = Date.now() - (Number(state.lastUpdateCheck) || 0);
      if (elapsed > 30 * 60 * 1000) {
        updateCheckTimer = hostWin.setTimeout(() => {
          if (!isCleanedUp) {
            checkForUpdates();
          }
        }, 3500);
      }
    }

    hostWin.__stGlassDockCleanup = cleanup;
    window.addEventListener('pagehide', cleanup);
    window.addEventListener('unload', cleanup);
    window.addEventListener('beforeunload', cleanup);
    if (typeof window.$ === 'function') {
      try {
        window.$(window).on('pagehide unload', cleanup);
      } catch (_) {}
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
