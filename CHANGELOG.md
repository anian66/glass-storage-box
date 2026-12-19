# 更新日志（CHANGELOG）

> 玻璃收纳盒（Glass Storage Box）版本变更记录。

## v3.0.3 (2026-12-19)

- 新增：管理中心设置页直接内嵌完整毛玻璃外观与策略设置，仅在小窗口点调色盘时显示小窗版。
- 修复：顶部横向功能栏切换末置位页面时保持当前滚动位置，不再自动弹回最前面。

## v3.0.2 (2026-12-19)

- 新增：管理中心支持移动端详情抽屉一键收起，打开期间自动隐藏底层悬浮球与主面板防透底。
- 修复：彻底修复 TT 酒馆及移动端打开管理中心时半屏截断、顶栏被推出屏幕外及选框变形的问题。

## v3.0.1 (2026-12-19)

- 新增：单项编辑与管理中心可直接把悬浮球移出并不再自动收纳，同时自检新旧双开冲突。
- 修复：大幅优化手机触屏点按灵敏度、盒内脚本点击失灵、工具栏按键误吞与自动更新地址。

## v3.0.0 (2026-12-14)

- 新增：升级为统一管理中心，能一站管世界书、预设、正则、脚本和悬浮球，还加了备份恢复与权限保护。
- 修复：修好模块互相缠绕和卸载残留监听的问题，升级老数据更稳、不怕丢设置。

## v2.3.6 (2026-12-10)

- 新增：适配 TT 酒馆，避开它自带的流式小条和系统浮窗。
- 修复：修好 TT 酒馆后加载悬浮球漏收，以及智绘姬「选择操作」弹窗选项消失点不了的问题。

## v2.3.5 (2026-12-10)

- 新增：盒内图标默认方形，可换棱形、圆形、六芒星、平行四边形；日志页同步毛玻璃外观。
- 修复：修好世界书切换器显示不全、关盒子后误触空白处、部分新装悬浮球漏收及盒内点不开的问题。

## v2.3.4 (2026-12-10)

- 【构画面板防误收】将 #sp-modal-root 及其 Shadow DOM 子树识别为插件工作面板，不再把面板内部的工具按钮、视图切换按钮误当成独立悬浮窗；自动清理旧版本已经误记住的面板按钮并恢复原节点。
- 【修复外观设置未生效】图标覆层模糊值现在真正应用 backdrop-filter；诊断卡片、输入框与悬浮提示面板同步自定义色调；拖拽影子/拾取横幅/提示框统一跟随背景模糊设置。
- 【补齐外观选项】增加面板圆角调节滑块，实时更新主面板与诊断页。

## v2.3.3 (2026-12-10)

- 【诊断面板不透底】诊断页背景根据外观设置的主题、色调与透明度强度合成为不透明底色，避免打开第三方悬浮窗时透出底层页面。
- 【诊断层级让位】诊断页打开时降低收纳盒根层级，避免诊断面板压住第三方悬浮球弹出的窗口；退出诊断页自动恢复原层级。
- 【明确移出恢复动作】Shadow DOM 等无法安全直移的镜像节点，诊断按钮明确显示「移出恢复此项」，避免误以为可以通过模拟点击修复。

## v2.3.2 (2026-12-10)

- 【修复 Canvas/Video 点击目标】镜像代理识别到内部 Canvas/Video 时，将合成触控/指针事件派发到实际媒体节点本身；事件继续向上冒泡，兼容监听绑定在画布、视频或外层容器上的插件。
- 【修复模式切换假成功】原生直移遇到 Canvas、Video、Iframe、Shadow DOM、嵌入面板或框架硬护栏时，明确阻止切换并返回原因；编辑器显示实际运行模式，不再把未生效的偏好误报为已切换。
- 【诊断建议校准】镜像点击无响应时，仅在原生直移确实安全可用时推荐切换；受保护节点提供移出恢复选项，避免一键修复反复写入无效模式。

## v2.3.1 (2026-12-10)

- 【增量扫描限流】每帧最多处理 32 个新增节点，单节点检测异常不会中断同批其他候选；观察器单批超限时触发兜底流程，清理时取消未执行的帧任务，降低卡顿与漏检风险。
- 【动态扩展捕获】自动抓取模式启动时挂接已有扩展根节点；#movingDivs 增加受限子树监听，补齐外壳先创建、悬浮窗后插入时的漏检。
- 【观察器生命周期】根观察器过期、熔断或节点失联时清除监听标记并取消旧定时器；核心容器高频熔断后短暂停止并重连；热重载重置旧版遗留标记，记忆恢复模式也会重新挂接观察器。

## v2.3.0 (2026-12-10)

- 【ES Modules 架构拆分】将单文件 8,143 行 IIFE 拆分为 modules/state.js、modules/scanner.js、modules/dockEngine.js、modules/ui.js、modules/diagnostics.js 与入口 st_floating_dock.js，原生适配 SillyTavern 模块化加载。
- 【止血防卡死】修复 cleanup() 漏删拖拽排序监听器；为 hasPendingRememberedBalls() 增加 60s 启动超时退出；清理 containerObservers 与 extraObservers 内存泄漏；为 cloneNodeWithStyles() 增加 120 总节点上限。
- 【根治跨插件冲突】移除 installStyleProxyLock() 对 el.style 的 Object.defineProperty 劫持改用高优先级 CSS 级联规则；将 hasFrameworkVdomMarker() 设为不可被用户模式绕过的硬护栏；以 ResizeObserver + 5s 低频兜底替代 1.2s 高频心跳回流。
- 【安全与隐私收口】诊断错误捕获与导出增加来源过滤及敏感凭据/路径脱敏；使用 DOMPurify + 严格标签/属性白名单加固 SVG 克隆；启动自动外联更新检查改为纯手动触发。

## v2.2.3 (2026-12-10)

- 【精简体检标题与修复标签换行】移除「（大白话说明）」「宝宝也能看懂的」等冗余标注，并修复右侧状态徽章（如「需处理」）自动换行错位问题。
- 【优化测试点击判定】实时点击测试同时识别窗口打开与收起变化，避免测试已展开的插件窗口时误报无响应。

## v2.2.2 (2026-12-10)

- 【诊断报告全面改为大白话宝宝简介】将诊断中心面板与导出的错误报告全部改写为零技术术语的通俗人话（一眼看懂「怎么回事」和「点哪里解决」），同时完整保留底部给开发者排查用的专业 JSON 技术快照。

## v2.2.1 (2026-12-10)

- 【彻底消除 om-fab-main 外壳型直移误报锁死】ERR_PREHIDE_CLIP_CONFLICT 在仅检测到内联 pointer-events: none 但无 clip-path/停泊标记时，自动校验内部可点击子按钮（resolveClickTarget）是否可交互，不再将自带 pointer-events: none !important 的外壳容器误报为锁死。
- 【彻底修复 Living Japan 等复合面板容器误收与直移裁切】将复合容器自动下钻（如 div#living-japan-floating-control -> button#living-japan-open）前置至 dockElement 入口覆盖即时拦截路径，并将内嵌面板防裁切护栏提升至 userMode 之前。

## v2.2.0 (2026-12-10)

- 【全平台混合输入事件引擎（Android / iOS / iPadOS / macOS / PC）】不再仅凭 maxTouchPoints 一刀切判定触控，改为实时感知每次交互的真实 pointerType（touch / mouse / pen）：iPad 外接键鼠、Windows 触控本鼠标点击与 macOS Safari 统一走标准 pointer+mouse+click 链，手机/平板手指点按才走防双击反转触控链。
- 【iOS / iPadOS / macOS Safari 深度兼容】为 IndexedDB 打开增加 1500ms 超时降级保护（避免 iOS 隐私模式或 WKWebView 挂起）；补全 orientationchange 横竖屏/分屏重算、全触控控件 -webkit-touch-callout: none / -webkit-tap-highlight-color: transparent 防长按弹出系统菜单，以及触控设备下悬停态粘滞防护。
- 【跨设备同步一致性增强】buildBallFingerprint 过滤各端响应式/主题类名（mobile/desktop/tablet/ios/android/dark/light/sp-day 等）消除多端指纹漂移；按设备形态（mobile / tablet / desktop）独立记忆悬浮球停靠位置；installDragNeutralizer 补齐 blur 失焦复位防止切后台手势锁死。

## v2.1.3 (2026-12-10)

- 【修复 Shadow DOM 悬浮窗（如「构画」）实时点击测试误报无响应】snapshotVisibleOverlays() 新增穿透顶层 ShadowRoot 检测弹窗/面板变化，不再漏检在 Shadow DOM 内部展开的面板。
- 【修复外壳型悬浮球（如 om-fab-main）直移误报锁死】ERR_PREHIDE_CLIP_CONFLICT 仅将带 !important 的内联 pointer-events: none 判定为收纳盒锁定，不再把插件自身外壳内联 pointer-events: none 误报为冲突。
- 【修复复合面板容器误收与长文本标签溢出（如 Living Japan）】当恢复或收纳到包含内嵌面板与显式触发按钮（如 #living-japan-open）的复合外层容器时自动下钻到触发按钮，并限制 inferElementLabel 文本长度（>36 字视为面板正文而非按钮名）。
- 【修复视频/Canvas 桌宠（如 st-chatu8-fab）被旧配置锁定在直移模式失效】将 Canvas / Video 像素级桌宠强制镜像护栏提升至 userMode 之前，彻底避免旧配置强制直移导致无法点击。

## v2.1.2 (2026-12-10)

- 【修复父子重复指纹恢复顺序导致误收外层面板容器】restoreRememberedBalls() 先收集本轮命中的所有候选节点，若多个已记住指纹互为父子包含关系（如 div#living-japan-floating-control 包含 button#living-japan-open），优先收纳更精准的内层触发按钮并跳过外层复合面板容器，彻底避免整块面板文本被误收与 INFO_MULTI_INTERACTIVE_CHILDREN 告警。

## v2.1.1 (2026-12-10)

- 【修复外壳型悬浮球点击无响应（如 om-fab-main）】增强 resolveClickTarget：当外层 DIV 自身为 pointer-events: none 外壳或不含原生 <button> 时，自动下钻定位内部可点击子按钮（如 #om-fab-main-btn、cursor: pointer 或带框架点击事件的子节点），彻底解决事件只派发到外壳不触发内部按钮的问题。
- 【消除重复/父子指纹导致的假性缺失告警】新增 isSavedBallCoveredByDocked 判定：若已记住指纹对应的节点与当前已收纳项同 ID 或互为父子容器（如 living-japan-floating-control 与 living-japan-open、om-fab-main-btn 与 om-fab-main），不再误报 ERR_RESTORE_MISSING 或空转心跳恢复；同时为真正失效的旧指纹提供「一键清理失效指纹」修复项。

## v2.1.0 (2026-12-10)

- 【止血卡死：恢复防重冷却与节点搬移熔断】为 restoreRememberedBalls() 增加单帧防重与 300ms 冷却节流，并移除全页 img[src] 兜底扫描；在 mountNativeReparent / unmountNativeReparent 的 finally 前调用 takeRecords() 清空自发变更队列，并为原生直移加入频率熔断器（高频往返自动降级为镜像代理）。
- 【降低冲突：触控取消补全与样式守护异步化】为 installDragNeutralizer 补齐 pointercancel / touchcancel 监听与清理，防止移动端手势中断导致状态锁死；将 watchDockedElementStyle 的展开检测改为 requestAnimationFrame 异步执行，并在内部属性/样式写入后调用 takeRecords() 消除自激循环。
- 【安全与架构收口】彻底移除高危的 localStorage + new Function 热补丁机制（改用 SillyTavern 原生扩展 auto_update 机制更新，保留只读版本检查与更新公告）；将 Base64 自定义图标迁移至 IndexedDB 存储并自动迁移旧配置，彻底释放 localStorage 空间。

## v2.0.9 (2026-12-10)

- 【彻底根治整页卡死（致命死循环修复）】修复 v2.0.5~2.0.8 中脚本重建同签名原生直移节点时，unmountNativeReparent 把旧节点放回 document.body 触发 bodyObserver -> tryImmediateRebind -> dockElement 无限互相弹跳（乒乓死循环）导致整个浏览器标签页彻底卡死的致命 Bug；同时为原生直移挂载/卸载加入 isInternalReparenting 重入锁。
- 【修复灵动岛/横条悬浮窗被误判为已展开】还原 isExpandedDimensions 仅在常规大面板（>180×120）或非灵动岛悬浮球展开为长条菜单时才判定展开，防止横条灵动岛反复自动解除隐藏。

## v2.0.8 (2026-12-10)

- 【新增样式守护 MutationObserver 频率熔断器】当某个第三方插件高频改写悬浮球 style/class 与收纳盒互搏（500ms 内超过 12 次）时，自动断开该节点的样式守护防止整个页面卡死，并在诊断中心记录 ERR_STYLE_OBSERVER_LOOP 精准指出冲突插件；同时在诊断页打开期间暂停样式守护回调。

## v2.0.7 (2026-12-10)

- 【彻底修复移动端在诊断页下滑滚动时卡死】诊断页打开时自动关闭面板实时 backdrop-filter 毛玻璃重绘（改用高清晰底色，返回主网格自动恢复毛玻璃），并移除嵌套横向滚动与 contain 冲突，彻底解决手机端浏览器滚动毛玻璃长列表时的 GPU 合成器死锁。
- 【视口滚动定位节流】为 visualViewport scroll/resize 监听器加入 requestAnimationFrame 节流，并在诊断页滚动期间跳过面板重排，消除手机地址栏伸缩触发的连续同步回流。

## v2.0.6 (2026-12-10)

- 【彻底修复打开诊断页或点击一键修复时页面卡死】为 hasLargeVisibleChild 增加单次最多 45 个节点的严格遍历预算并跳过 SVG/叶子节点，消除多悬浮窗下的同步回流风暴；诊断扫描与一键修复改为异步分帧执行（不再阻塞点击线程），开发者完整 JSON 报告改为按需展开/复制生成，大幅降低移动端内存与渲染开销。
- 【修复诊断中心误报 om-fab-main 等外壳型悬浮球】ERR_PREHIDE_CLIP_CONFLICT 改为精准检测收纳盒自身的停泊属性、clip-path: inset(100%) 或内联 pointer-events: none，不再把原插件自身外壳 CSS 的 pointer-events: none 误判为锁死。
- 【优化移动端诊断面板滚动流畅度】为 .st-dock-subview 补齐 flex: 1 / min-height: 0 / -webkit-overflow-scrolling: touch，且诊断页打开期间暂停后台心跳展开检测，避免前后台互抢主线程。

## v2.0.5 (2026-12-10)

- 【彻底修复盒内部分悬浮窗无法使用】修复镜像停泊态派发点击时未移除 data-st-dock-parked="1" 导致 pointer-events: none !important 锁死的致命问题，同时修复二次唤醒（needSecondTap）在停泊锁死态触发的问题。
- 【彻底修复原生直移模式点击失效与隐身】修复原生直移点击被 slotEl stopPropagation() 截断导致 document/body 事件委托插件完全无响应的问题；修复 CSS 预隐藏规则误裁切原生直移节点的问题；修复脚本重建 DOM 时直移状态撕裂的问题；原生直移节点点击后若在原地展开为面板将自动切入镜像模式避免被 46px 槽位裁切。
- 【优化点击目标识别、防双击反转与窄条展开判定】resolveClickTarget 不再误点悬浮球内部的关闭/辅助小按钮；触控镜像点击在 touchend 已触发展开/DOM 变更时自动跳过冗余 click 避免打开瞬间关闭；放宽展开面板判定以兼容竖向菜单与横向迷你工具条。
- 【新增内置「错误扫描与诊断中心」】顶部新增诊断扫描按钮，一键扫描所有已收纳悬浮窗的样式裁切冲突、直移脱轨、VDOM/复合面板风险、层级压制、点击目标误判、恢复丢失与运行时报错，给出明确原因与解决建议，支持单项实时点击测试、一键自动修复与一键复制结构化错误报告提交开发者排查。

## v2.0.4 (2026-12-09)

- 【热更新校验兼容换行符差异】SHA-256 完整性校验同时兼容原始字节与统一换行符（LF + 去除首尾空白）后的哈希，彻底解决 GitHub 网页版自动补末尾换行符或 Windows CRLF 转换导致热更新校验误报失败的问题。

## v2.0.3 (2026-12-09)

- 【彻底修复盒内功能无法打开】修复停泊态 pointer-events: none 导致 resolveClickTarget 误把点击重定向到父容器的致命问题；触发点击期间同步临时恢复 pointer-events 并补全移动端 mousedown/mouseup/click 完整事件链；优化原生直移拖拽拦截阈值（>6px 才拦截），避免微抖吞点击。
- 【彻底修复刷新后扩展掉出收纳盒】指纹引擎新增图标特征（imgToken）、拆分稳定类名降级匹配、无 ID Shadow DOM 遍历与签名漂移复用（preferredSig），并移除心跳 30 轮后放弃恢复的硬限制，晚加载与动态类名扩展刷新后也能持续自动归位。
- 【彻底消除使用中反复闪烁】重构样式守护与展开判定：watchDockedElementStyle 发现节点已展开时立即放行而非反手强行隐藏；为面板展开/收起加入保护窗口与 2 次连续防抖确认，彻底消除插件动画或切标签时的闪现与打架。

## v2.0.2 (2026-12-09)

- 【全机型与旧版移动端内核兼容】为面板高度补齐 100vh 降级回退（修复 iOS ≤15.3 / Android 旧 WebView 面板撑爆）；移除不兼容旧内核的 addEventListener({ signal }) 传参；用内置毛玻璃输入弹窗替代原生 prompt()，彻底解决 iOS PWA 与套壳 WebView 无法新建/重命名文件夹的问题。
- 【触控拖拽与点击去重优化】统一悬浮球拖拽与定位使用 visualViewport 坐标系，解决软键盘与地址栏伸缩导致的飞屏错位；pointercancel 时保留已拖拽位置；优化移动端镜像点击派发，防止 TouchEvent 与 MouseEvent 叠加触发双击，并禁用已隐藏原悬浮球的幽灵误触（pointer-events: none）。
- 【跨插件与多版本酒馆兼容增强】扩展 VDOM 框架识别（新增 Alpine / Lit / Preact / Solid / Web Components 自动切入镜像防破坏）；新增动态 ID / 哈希类名插件的标题兜底指纹恢复；将 z-index 降至合理区间（99950~99965）避免压制第三方插件弹窗；页面切后台时自动暂停心跳轮询降低手机耗电。

## v2.0.1 (2026-12-09)

- 【安全加固：热更新完整性与白名单】默认关闭启动静默自动执行热补丁（改为检查提示 + 手动确认）；强制 HTTPS 与 GitHub / jsDelivr 域名白名单，禁止 manifest.scriptUrl 跨源指向任意站点，并新增 SHA-256 哈希完整性校验。
- 【安全加固：XSS / SVG / 选择器与反序列化防护】完善属性转义、为动态图片与封面链接增加安全协议白名单、克隆第三方 SVG 时自动剥离 script/foreignObject 与事件属性；配置加载改为显式字段白名单并防护原型污染，CSS 选择器优先使用原生 CSS.escape()。
- 【稳定性优化】补全 SillyTavern eventSource / eventOn / jQuery 事件监听与启动/延迟定时器的热卸载清理逻辑，消除热重载残留；捕获 localStorage 配额溢出并给出明确提示，兼容 manifest.sha256 检测同版本补丁。

## v2.0.0 (2026-12-08)

- 【收纳一次永久记住】采用四维指纹（ID / script_id / 类名 / 标题）与 localStorage + 酒馆脚本变量双写备份；默认开启「仅恢复已收纳项（防冲突）」，刷新酒馆秒级精准恢复已记住项，不再盲目全页重抓；新装插件点一次「+」或「↻」即可永久记住。
- 【双模智能适配架构】融合原生 DOM 直移与非侵入镜像双引擎：对独立 JS / jQuery 悬浮球自动启用「原生直移 + 样式属性代理锁 + 拖拽免疫」，100% 浏览器原生 isTrusted 点击；对 React / Vue / Svelte / Shadow DOM / 作用域父容器（如 Living Japan）及画布桌宠（如 Chatu8）自动切入非侵入镜像代理，单项编辑「✎」支持随时手动切换。
- 【跨插件冲突隔离 & 移动端深度优化】内置第三方收纳盒（.edge-panel-root / #capture-mode-overlay）与弹窗隔离盾、AbortController 零残留热卸载、iOS/移动端 touch-action 与安全区/软键盘视口适配。

## v1.0.8 (2026-12-08)

- 接入酒馆助手（TavernHelper.getScriptTrees）与 SillyTavern 原生上下文（SillyTavern.getContext）元数据桥接：直接反查已启用脚本与扩展的真实原版名称，彻底解决新导入脚本/扩展被改名或显示代码 ID 的问题。
- 融合 arrive.js / ElementGetter 持续到达监听模式：会话中途新导入或新启用的扩展、脚本一挂载即在 0ms 微任务内同步检测并收纳，消除首次露头闪烁与漏收。
- 监听 SillyTavern 原生 eventSource（SETTINGS_UPDATED / APP_READY / CHAT_CHANGED），启用新扩展或切换配置后即时同步收纳与刷新真实名称。

## v1.0.7 (2026-12-08)

- 优化原版名称识别：自动关联读取酒馆扩展面板（#extensions_settings / #extensions_settings2）里的真实插件/扩展原名，不再把无 title 的悬浮球显示成 om-fab-main / st-chatu8-fab 这类代码 ID；同时仅去除“点击打开/打开”等动词提示前缀，完整保留插件自身原名。
- 升级手动拾取为「连续拾取模式」：点一次「+」后可连续点击收纳多个悬浮窗，顶部实时提示已收纳数量与名称，全部选完再点「完成」统一返回收纳盒，无需反复开关拾取。

## v1.0.6 (2026-12-08)

- 引入三层零延迟捕获引擎（参考 ElementGetter / 样式预隐藏架构），彻底解决刷新页面后晚加载扩展收纳慢的问题：
- 1) 启动 0ms 注入已知已收纳扩展 ID 的 CSS 预隐藏规则，晚加载扩展一挂载即瞬时隐身无闪烁；
- 2) 定向监听 #movingDivs、#sheld 及每个新增扩展独立根容器的异步渲染（绝不监听 #chat 聊天区，零卡顿）；
- 3) 新增节点改为增量单节点即时扫描（下一帧 <16ms 内秒收），不再等待 2.4~6 秒的心跳轮询。

## v1.0.5 (2026-12-08)

- 完整保留所有插件、脚本与扩展的原版名称：移除内置强制改名、前后缀裁剪、10 字截断及预设图标替名逻辑；按原节点属性、原可见文字、父节点标题与扩展目录原名原样保留，仅在用户手动重命名时覆盖。

## v1.0.4 (2026-12-08)

- 重构热更新拉取架构（SHA 锁定 CDN）：检查更新时先从 GitHub API 获取最新 commit SHA，再用 @<sha> 锁定 jsDelivr / Fastly / Raw 镜像拉取，彻底解决 jsDelivr @main 分支缓存长达 24 小时导致无法拉取新版脚本的问题；同版本号提交新补丁时也支持一键热覆盖，更新完成后自动原地热重载。
- 修复 5×5 网格及窄屏模式下收纳面板与主悬浮球本体重合遮挡关闭按钮的问题：面板定位改为按实际渲染宽度计算，桌面端自动留足间距，窄屏端自动避让到悬浮球上方或下方。

## v1.0.3 (2026-12-08)

- 大幅提速多悬浮窗启动与展开：扫描收纳改为批量更新状态与懒渲染图标（面板未展开时不重复克隆 DOM），并新增已收纳节点 style/class 零延迟防闪烁守护，防止 React/Vue/定时器改写样式导致反复闪烁。
- 全面增强 React / Vue / Svelte / Tailwind 等第三方框架插件适配：支持 Tailwind fixed 类与 3 层嵌套根容器自动发现，手动拾取穿透全屏 Portal 遮罩，优化点击事件派发（按设备区分鼠标/触控并确保合成 click 触发）。
- 外观美化新增「5×5」图标格子排列，一屏最多展示 25 个悬浮窗图标。

## v1.0.2 (2026-12-08)

- 修复将悬浮窗移出收纳盒后，使用「+」手动拾取无法单独收回的问题（优先按坐标命中已移出列表，并将拾取追溯层级放宽至 16 层以兼容深层 SVG 图标）。
- 在底部「点击后自动收起」与「贴边半隐防误触」之间新增「点两次防误触」开关：勾选为半隐时点两次再展开，取消勾选则点一次直接展开。

## v1.0.1 (2026-12-08)

- 修复部分扩展只收纳了内部图标而未收纳外层可点击按钮导致的“盒内点不开、原位置还能点、名字变化”问题：自动向上归位到外层按钮，并同步继承父容器标题。
- 彻底消除从收纳盒内点击打开插件/脚本时的屏幕闪现：触发点击期间保持原悬浮球零闪烁隐藏，仅在节点自身真正展开为面板时才放行显示。
- 增强预设更新编辑器等深层/较高悬浮工具条的自动识别与手动拾取（手动拾取高度上限放宽至 260px），并提供超轻量 3KB 引导版提升全机型导入成功率。

## v1.0.0 (2026-12-08)

- 新增版本标签与「更新公告」面板，支持在线检查更新、手动热更新与启动静默热补丁，无需重新导入 JSON。
- 采用内联 !important 级联隐藏，彻底适配 Living Japan 等使用 all: initial !important 的扩展悬浮窗，并在盒内居中完整显示小鸟图标。
- 支持独立 <canvas> 桌宠/Live2D、含 editor 命名按钮、含隐藏输入框的根节点下钻与手动拾取、Shadow DOM 固定宿主继承及带图标 48 字上限。
