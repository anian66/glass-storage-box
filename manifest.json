{
  "display_name": "玻璃收纳盒 (Glass Storage Box)",
  "loading_order": 100,
  "requires": [],
  "optional": [],
  "js": "st_floating_dock.js",
  "author": "anian66",
  "version": "2.0.8",
  "homePage": "https://github.com/anian66/glass-storage-box",
  "auto_update": true,
  "scriptUrl": "st_floating_dock.js",
  "sha256": "735f0b7182f8d621a381c73e71cfe9ee60ee90c99a71062b7e1212457a9e204c",
  "changelog": [
    {
      "version": "2.0.8",
      "date": "2026-12-10",
      "items": [
        "【新增样式守护 MutationObserver 频率熔断器】当某个第三方插件高频改写悬浮球 style/class 与收纳盒互搏（500ms 内超过 12 次）时，自动断开该节点的样式守护防止整个页面卡死，并在诊断中心记录 ERR_STYLE_OBSERVER_LOOP 精准指出冲突插件；同时在诊断页打开期间暂停样式守护回调。"
      ]
    },
    {
      "version": "2.0.7",
      "date": "2026-12-10",
      "items": [
        "【彻底修复移动端在诊断页下滑滚动时卡死】诊断页打开时自动关闭面板实时 backdrop-filter 毛玻璃重绘（改用高清晰底色，返回主网格自动恢复毛玻璃），并移除嵌套横向滚动与 contain 冲突，彻底解决手机端浏览器滚动毛玻璃长列表时的 GPU 合成器死锁。",
        "【视口滚动定位节流】为 visualViewport scroll/resize 监听器加入 requestAnimationFrame 节流，并在诊断页滚动期间跳过面板重排，消除手机地址栏伸缩触发的连续同步回流。"
      ]
    },
    {
      "version": "2.0.6",
      "date": "2026-12-10",
      "items": [
        "【彻底修复打开诊断页或点击一键修复时页面卡死】为 hasLargeVisibleChild 增加单次最多 45 个节点的严格遍历预算并跳过 SVG/叶子节点，消除多悬浮窗下的同步回流风暴；诊断扫描与一键修复改为异步分帧执行（不再阻塞点击线程），开发者完整 JSON 报告改为按需展开/复制生成，大幅降低移动端内存与渲染开销。",
        "【修复诊断中心误报 om-fab-main 等外壳型悬浮球】ERR_PREHIDE_CLIP_CONFLICT 改为精准检测收纳盒自身的停泊属性、clip-path: inset(100%) 或内联 pointer-events: none，不再把原插件自身外壳 CSS 的 pointer-events: none 误判为锁死。",
        "【优化移动端诊断面板滚动流畅度】为 .st-dock-subview 补齐 flex: 1 / min-height: 0 / -webkit-overflow-scrolling: touch，且诊断页打开期间暂停后台心跳展开检测，避免前后台互抢主线程。"
      ]
    },
    {
      "version": "2.0.5",
      "date": "2026-12-10",
      "items": [
        "【彻底修复盒内部分悬浮窗无法使用】修复镜像停泊态派发点击时未移除 data-st-dock-parked=\"1\" 导致 pointer-events: none !important 锁死的致命问题，同时修复二次唤醒（needSecondTap）在停泊锁死态触发的问题。",
        "【彻底修复原生直移模式点击失效与隐身】修复原生直移点击被 slotEl stopPropagation() 截断导致 document/body 事件委托插件完全无响应的问题；修复 CSS 预隐藏规则误裁切原生直移节点的问题；修复脚本重建 DOM 时直移状态撕裂的问题；原生直移节点点击后若在原地展开为面板将自动切入镜像模式避免被 46px 槽位裁切。",
        "【优化点击目标识别、防双击反转与窄条展开判定】resolveClickTarget 不再误点悬浮球内部的关闭/辅助小按钮；触控镜像点击在 touchend 已触发展开/DOM 变更时自动跳过冗余 click 避免打开瞬间关闭；放宽展开面板判定以兼容竖向菜单与横向迷你工具条。",
        "【新增内置「错误扫描与诊断中心」】顶部新增诊断扫描按钮，一键扫描所有已收纳悬浮窗的样式裁切冲突、直移脱轨、VDOM/复合面板风险、层级压制、点击目标误判、恢复丢失与运行时报错，给出明确原因与解决建议，支持单项实时点击测试、一键自动修复与一键复制结构化错误报告提交开发者排查。"
      ]
    },
    {
      "version": "2.0.4",
      "date": "2026-12-09",
      "items": [
        "【热更新校验兼容换行符差异】SHA-256 完整性校验同时兼容原始字节与统一换行符（LF + 去除首尾空白）后的哈希，彻底解决 GitHub 网页版自动补末尾换行符或 Windows CRLF 转换导致热更新校验误报失败的问题。"
      ]
    },
    {
      "version": "2.0.3",
      "date": "2026-12-09",
      "items": [
        "【彻底修复盒内功能无法打开】修复停泊态 pointer-events: none 导致 resolveClickTarget 误把点击重定向到父容器的致命问题；触发点击期间同步临时恢复 pointer-events 并补全移动端 mousedown/mouseup/click 完整事件链；优化原生直移拖拽拦截阈值（>6px 才拦截），避免微抖吞点击。",
        "【彻底修复刷新后扩展掉出收纳盒】指纹引擎新增图标特征（imgToken）、拆分稳定类名降级匹配、无 ID Shadow DOM 遍历与签名漂移复用（preferredSig），并移除心跳 30 轮后放弃恢复的硬限制，晚加载与动态类名扩展刷新后也能持续自动归位。",
        "【彻底消除使用中反复闪烁】重构样式守护与展开判定：watchDockedElementStyle 发现节点已展开时立即放行而非反手强行隐藏；为面板展开/收起加入保护窗口与 2 次连续防抖确认，彻底消除插件动画或切标签时的闪现与打架。"
      ]
    },
    {
      "version": "2.0.2",
      "date": "2026-12-09",
      "items": [
        "【全机型与旧版移动端内核兼容】为面板高度补齐 100vh 降级回退（修复 iOS ≤15.3 / Android 旧 WebView 面板撑爆）；移除不兼容旧内核的 addEventListener({ signal }) 传参；用内置毛玻璃输入弹窗替代原生 prompt()，彻底解决 iOS PWA 与套壳 WebView 无法新建/重命名文件夹的问题。",
        "【触控拖拽与点击去重优化】统一悬浮球拖拽与定位使用 visualViewport 坐标系，解决软键盘与地址栏伸缩导致的飞屏错位；pointercancel 时保留已拖拽位置；优化移动端镜像点击派发，防止 TouchEvent 与 MouseEvent 叠加触发双击，并禁用已隐藏原悬浮球的幽灵误触（pointer-events: none）。",
        "【跨插件与多版本酒馆兼容增强】扩展 VDOM 框架识别（新增 Alpine / Lit / Preact / Solid / Web Components 自动切入镜像防破坏）；新增动态 ID / 哈希类名插件的标题兜底指纹恢复；将 z-index 降至合理区间（99950~99965）避免压制第三方插件弹窗；页面切后台时自动暂停心跳轮询降低手机耗电。"
      ]
    },
    {
      "version": "2.0.1",
      "date": "2026-12-09",
      "items": [
        "【安全加固：热更新完整性与白名单】默认关闭启动静默自动执行热补丁（改为检查提示 + 手动确认）；强制 HTTPS 与 GitHub / jsDelivr 域名白名单，禁止 manifest.scriptUrl 跨源指向任意站点，并新增 SHA-256 哈希完整性校验。",
        "【安全加固：XSS / SVG / 选择器与反序列化防护】完善属性转义、为动态图片与封面链接增加安全协议白名单、克隆第三方 SVG 时自动剥离 script/foreignObject 与事件属性；配置加载改为显式字段白名单并防护原型污染，CSS 选择器优先使用原生 CSS.escape()。",
        "【稳定性优化】补全 SillyTavern eventSource / eventOn / jQuery 事件监听与启动/延迟定时器的热卸载清理逻辑，消除热重载残留；捕获 localStorage 配额溢出并给出明确提示，兼容 manifest.sha256 检测同版本补丁。"
      ]
    },
    {
      "version": "2.0.0",
      "date": "2026-12-08",
      "items": [
        "【收纳一次永久记住】采用四维指纹（ID / script_id / 类名 / 标题）与 localStorage + 酒馆脚本变量双写备份；默认开启「仅恢复已收纳项（防冲突）」，刷新酒馆秒级精准恢复已记住项，不再盲目全页重抓；新装插件点一次「+」或「↻」即可永久记住。",
        "【双模智能适配架构】融合原生 DOM 直移与非侵入镜像双引擎：对独立 JS / jQuery 悬浮球自动启用「原生直移 + 样式属性代理锁 + 拖拽免疫」，100% 浏览器原生 isTrusted 点击；对 React / Vue / Svelte / Shadow DOM / 作用域父容器（如 Living Japan）及画布桌宠（如 Chatu8）自动切入非侵入镜像代理，单项编辑「✎」支持随时手动切换。",
        "【跨插件冲突隔离 & 移动端深度优化】内置第三方收纳盒（.edge-panel-root / #capture-mode-overlay）与弹窗隔离盾、AbortController 零残留热卸载、iOS/移动端 touch-action 与安全区/软键盘视口适配。"
      ]
    },
    {
      "version": "1.0.8",
      "date": "2026-12-08",
      "items": [
        "接入酒馆助手（TavernHelper.getScriptTrees）与 SillyTavern 原生上下文（SillyTavern.getContext）元数据桥接：直接反查已启用脚本与扩展的真实原版名称，彻底解决新导入脚本/扩展被改名或显示代码 ID 的问题。",
        "融合 arrive.js / ElementGetter 持续到达监听模式：会话中途新导入或新启用的扩展、脚本一挂载即在 0ms 微任务内同步检测并收纳，消除首次露头闪烁与漏收。",
        "监听 SillyTavern 原生 eventSource（SETTINGS_UPDATED / APP_READY / CHAT_CHANGED），启用新扩展或切换配置后即时同步收纳与刷新真实名称。"
      ]
    },
    {
      "version": "1.0.7",
      "date": "2026-12-08",
      "items": [
        "优化原版名称识别：自动关联读取酒馆扩展面板（#extensions_settings / #extensions_settings2）里的真实插件/扩展原名，不再把无 title 的悬浮球显示成 om-fab-main / st-chatu8-fab 这类代码 ID；同时仅去除“点击打开/打开”等动词提示前缀，完整保留插件自身原名。",
        "升级手动拾取为「连续拾取模式」：点一次「+」后可连续点击收纳多个悬浮窗，顶部实时提示已收纳数量与名称，全部选完再点「完成」统一返回收纳盒，无需反复开关拾取。"
      ]
    },
    {
      "version": "1.0.6",
      "date": "2026-12-08",
      "items": [
        "引入三层零延迟捕获引擎（参考 ElementGetter / 样式预隐藏架构），彻底解决刷新页面后晚加载扩展收纳慢的问题：",
        "1) 启动 0ms 注入已知已收纳扩展 ID 的 CSS 预隐藏规则，晚加载扩展一挂载即瞬时隐身无闪烁；",
        "2) 定向监听 #movingDivs、#sheld 及每个新增扩展独立根容器的异步渲染（绝不监听 #chat 聊天区，零卡顿）；",
        "3) 新增节点改为增量单节点即时扫描（下一帧 <16ms 内秒收），不再等待 2.4~6 秒的心跳轮询。"
      ]
    },
    {
      "version": "1.0.5",
      "date": "2026-12-08",
      "items": [
        "完整保留所有插件、脚本与扩展的原版名称：移除内置强制改名、前后缀裁剪、10 字截断及预设图标替名逻辑；按原节点属性、原可见文字、父节点标题与扩展目录原名原样保留，仅在用户手动重命名时覆盖。"
      ]
    },
    {
      "version": "1.0.4",
      "date": "2026-12-08",
      "items": [
        "重构热更新拉取架构（SHA 锁定 CDN）：检查更新时先从 GitHub API 获取最新 commit SHA，再用 @<sha> 锁定 jsDelivr / Fastly / Raw 镜像拉取，彻底解决 jsDelivr @main 分支缓存长达 24 小时导致无法拉取新版脚本的问题；同版本号提交新补丁时也支持一键热覆盖，更新完成后自动原地热重载。",
        "修复 5×5 网格及窄屏模式下收纳面板与主悬浮球本体重合遮挡关闭按钮的问题：面板定位改为按实际渲染宽度计算，桌面端自动留足间距，窄屏端自动避让到悬浮球上方或下方。"
      ]
    },
    {
      "version": "1.0.3",
      "date": "2026-12-08",
      "items": [
        "大幅提速多悬浮窗启动与展开：扫描收纳改为批量更新状态与懒渲染图标（面板未展开时不重复克隆 DOM），并新增已收纳节点 style/class 零延迟防闪烁守护，防止 React/Vue/定时器改写样式导致反复闪烁。",
        "全面增强 React / Vue / Svelte / Tailwind 等第三方框架插件适配：支持 Tailwind fixed 类与 3 层嵌套根容器自动发现，手动拾取穿透全屏 Portal 遮罩，优化点击事件派发（按设备区分鼠标/触控并确保合成 click 触发）。",
        "外观美化新增「5×5」图标格子排列，一屏最多展示 25 个悬浮窗图标。"
      ]
    },
    {
      "version": "1.0.2",
      "date": "2026-12-08",
      "items": [
        "修复将悬浮窗移出收纳盒后，使用「+」手动拾取无法单独收回的问题（优先按坐标命中已移出列表，并将拾取追溯层级放宽至 16 层以兼容深层 SVG 图标）。",
        "在底部「点击后自动收起」与「贴边半隐防误触」之间新增「点两次防误触」开关：勾选为半隐时点两次再展开，取消勾选则点一次直接展开。"
      ]
    },
    {
      "version": "1.0.1",
      "date": "2026-12-08",
      "items": [
        "修复部分扩展只收纳了内部图标而未收纳外层可点击按钮导致的“盒内点不开、原位置还能点、名字变化”问题：自动向上归位到外层按钮，并同步继承父容器标题。",
        "彻底消除从收纳盒内点击打开插件/脚本时的屏幕闪现：触发点击期间保持原悬浮球零闪烁隐藏，仅在节点自身真正展开为面板时才放行显示。",
        "增强预设更新编辑器等深层/较高悬浮工具条的自动识别与手动拾取（手动拾取高度上限放宽至 260px），并提供超轻量 3KB 引导版提升全机型导入成功率。"
      ]
    },
    {
      "version": "1.0.0",
      "date": "2026-12-08",
      "items": [
        "新增版本标签与「更新公告」面板，支持在线检查更新、手动热更新与启动静默热补丁，无需重新导入 JSON。",
        "采用内联 !important 级联隐藏，彻底适配 Living Japan 等使用 all: initial !important 的扩展悬浮窗，并在盒内居中完整显示小鸟图标。",
        "支持独立 <canvas> 桌宠/Live2D、含 editor 命名按钮、含隐藏输入框的根节点下钻与手动拾取、Shadow DOM 固定宿主继承及带图标 48 字上限。"
      ]
    }
  ],
  "updatedAt": "2026-12-10"
}
