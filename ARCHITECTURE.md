# Glass Storage Box — 当前架构审计基线（P0）

> 审计基准仓库：`anian66/glass-storage-box`（`main` 分支，截至 2026-12-14）  
> 目标规划仓库：`anian66/Glass-Storage-Box-3.0`  
> 审计阶段：P0（项目审计与基线建立，未改动现有业务代码）

---

## 1. 仓库文件清单与版本号核查

| 文件 | 行数 | 体积 | 声明版本号 | 一致性 |
| --- | ---: | ---: | --- | --- |
| `manifest.json` | 307 | 26.8 KB | `2.3.6` | 基准版本（`sha256` 与 `st_floating_dock.js` 一致） |
| `modules/state.js` | 1,330 | 65.3 KB | `2.3.6` | 一致（`SCRIPT_VERSION` 与 `BUILTIN_CHANGELOG[0]`） |
| `README.md` | 22 | 1.2 KB | `v2.3.5` | **不一致**（落后 1 个补丁版） |
| `st_floating_dock.js` | 715 | 25.8 KB | `v2.3.3`（文件头注释） | **不一致**（落后 3 个补丁版） |
| `modules/scanner.js` | 1,237 | 48.7 KB | 无 | — |
| `modules/dockEngine.js` | 1,964 | 73.3 KB | 无 | — |
| `modules/ui.js` | 3,337 | 128.0 KB | 无 | — |
| `modules/diagnostics.js` | 883 | 37.3 KB | 无（注释含 `v2.0.5`） | — |
| `.github/workflows/update-manifest-sha256.yml` | 48 | 1.4 KB | — | 仅监听 `st_floating_dock.js`，未覆盖 `modules/*.js` |

---

## 2. 当前模块职责表

| 模块 | 导出数量 | 当前实际职责 | 职责越界/混杂点 |
| --- | ---: | --- | --- |
| `st_floating_dock.js` | 2 (`init`, `cleanup`) | ES Module 入口、热重载清理、生命周期事件监听（SillyTavern `eventSource` & 酒馆助手 `eventOn`）、顶层 `MutationObserver`（`body`/`html`/`#movingDivs`/`#sheld`）、增量微批队列、5s 保底心跳 | 模块顶层加载即自动执行 `init()`；直接操作各子模块内部集合与状态 |
| `modules/state.js` | 80 | 宿主环境探测（`hostWin`/`doc`/`myFrame`）、共享运行时上下文（`runtime`/`dom`/`hooks`/各 `Map`/`Set`）、`localStorage` 配置读写、酒馆助手脚本变量双写备份、IndexedDB 自定义图标库、预隐藏样式注入、内置预设 SVG 图标、通用工具函数 | 承担过多职责（配置、持久化、DOM 样式注入、SVG 视图模板、工具库混在同一文件）；加载时有顶层副作用 |
| `modules/scanner.js` | 44 | 悬浮元素 DOM 探测、禁止区与黑名单过滤、来源分类（扩展/脚本）与标题推断、四维指纹生成与记忆恢复、展开面板尺寸判定、父子容器下钻 | 直接调用 `dockEngine.dockElement`/`undockElement` 与 `ui.updateCounts`，违反“只发现不执行/不调 UI”边界 |
| `modules/dockEngine.js` | 48 | 镜像停泊（`parkEl`/`unparkEl`）、原生直移（`mountNativeReparent`/`unmountNativeReparent`）、VDOM/媒体/内嵌面板硬护栏、高频直移熔断器、`ResizeObserver` 展开状态同步、安全 SVG 克隆与图标渲染、全平台混合输入事件派发 | 直接调用 `ui.js` 的 8 个渲染/面板函数，且强耦合 `scanner.js` 的 14 个函数 |
| `modules/ui.js` | 50 | 毛玻璃 CSS 注入、悬浮球与面板 DOM 构建、文件夹分类筛选、拖拽排序、手动拾取模式、外观设置面板、单项编辑器、手动更新检查与公告面板 | 3,337 行巨型单文件，混合视图渲染、交互状态、GitHub 网络请求与持久化写入 |
| `modules/diagnostics.js` | 18 | 来源过滤与敏感信息脱敏错误捕获、16 种诊断码扫描、实时点击测试、一键自动修复、诊断面板渲染、结构化报告导出 | 诊断引擎与诊断 UI 耦合在同一模块；直接操作 `dockEngine` 与 `state` |

---

## 3. 模块依赖关系图

当前存在严重的 **4 向全连接循环依赖（`scanner` ↔ `dockEngine` ↔ `ui` ↔ `diagnostics`）**：

```mermaid
graph TD
    Entry["st_floating_dock.js (入口/生命周期)"]
    State["modules/state.js (全局状态/存储/工具)"]
    Scanner["modules/scanner.js (DOM探测/指纹)"]
    Dock["modules/dockEngine.js (停泊/直移/事件)"]
    UI["modules/ui.js (样式/面板/更新/编辑)"]
    Diag["modules/diagnostics.js (错误捕获/体检/修复)"]

    Entry --> State
    Entry --> Scanner
    Entry --> Dock
    Entry --> UI
    Entry --> Diag

    Scanner --> State
    Scanner <--> Dock
    Scanner <--> UI

    Dock --> State
    Dock <--> UI
    Dock <--> Diag

    UI --> State
    UI <--> Diag

    Diag --> State
    Diag --> Scanner
```

- 除 `state.js` 外，其余 4 个核心业务模块形成高度缠绕的循环导入图（12 条可能的有向边中实际存在 11 条，仅缺 `scanner -> diagnostics`）。
- 目前仅依赖 ES Module 的函数声明提升（hoisting）和 `state.js` 中的 `hooks` 对象勉强避免初始化期 TDZ 报错，后续扩展 P2–P5 新模块时极易触发初始化顺序故障。

---

## 4. 已实现功能清单（仅统计真实存在的代码）

1. **悬浮球与灵动岛双模收纳**
   - 自动扫描 + 默认开启的“仅恢复已记住项（`rememberOnlyMode`）”双模式。
   - 顶层 `body`/`html`/`#movingDivs`/`#sheld` 增量监听 + 每帧最多 32 节点的微批队列 + 30s 短期扩展根观察器。
   - 60s 启动记忆恢复窗口与超时后预隐藏规则自动裁剪。
2. **双模式停泊与安全护栏**
   - **原生直移**：将原 DOM 节点移入槽位，记录 `originalParent`/`originalNextSibling` 与 8 个定位内联属性；含重入锁 `isInternalReparenting` 与高频熔断降级。
   - **镜像代理**：使用内联 `clip-path: inset(100%) !important` 与 `pointer-events: none !important` 隐藏原节点，盒内渲染克隆图标/预设图标/自定义图标，点击时派发混合输入事件链。
   - **硬护栏**：React/Vue/Svelte 等 VDOM 节点、Canvas/Video/Iframe、Shadow DOM、内嵌面板容器禁止原生直移。
3. **跨平台交互与图标系统**
   - 实时感知 `pointerType`（touch/mouse/pen）的事件派发与防双击反转。
   - 盒内图标支持安全 SVG 克隆（上限 120 节点）、8 套内置预设图标、用户上传图片（IndexedDB 存储）。
4. **组织与个性化 UI**
   - 自定义文件夹、来源分类（扩展 / 脚本）、拖拽排序、手动拾取、临时释放与一键收回。
   - 毛玻璃主题（自动/浅色/深色）、色调、透明度、模糊度、圆角、列数、悬浮球形状与缩放、盒内图标形状与覆层模糊。
   - 单项编辑器（名称、图标、分类、直移/镜像模式切换）。
5. **诊断与手动更新**
   - 16 种诊断码扫描、实时点击响应测试、一键修复、来源过滤与脱敏错误日志、报告导出。
   - 纯手动触发的 GitHub `manifest.json` 版本检查与内置更新公告（已移除 `new Function` 热补丁）。

> **明确尚未实现（属于 3.0 规划范围）**：世界书管理、预设管理、正则规则管理、TavernHelper 脚本资源索引、第三方扩展专属 Adapter 体系、用户自定义入口、L1/L2/L3 权限分级、配置导入/导出备份、`schemaVersion` 数据迁移体系。

---

## 5. 数据存储与旧版本兼容基线

### 5.1 现有存储位置与数据结构

| 存储介质 | 键名 / 库名 | 存储内容 | 风险与缺口 |
| --- | --- | --- | --- |
| `localStorage` | `st_glass_storage_box_v4` | `state` 完整配置（悬浮球位置、`devicePositions`、`folders`、`itemFolders`、`itemSources`、`order`、`ignored`、`manualSelectors`、`customLabels`、`customIcons`、`savedBalls`、`itemModes`、`appearance`、`updateSource` 等） | **无 `schemaVersion` 字段**；单键保存全部配置，接近配额时仅打印 `console.warn` |
| `localStorage`（遗留） | `st_glass_storage_box_hotpatch_v1` | 旧版热补丁缓存 | 每次模块加载自动删除，保留清理逻辑即可 |
| `IndexedDB` | 库 `st_glass_storage_box_icons_v1` / 表 `icons` | 自定义图片 DataURL（键：`orb`、`item:<sig>`） | 已具备 1500ms 超时降级；删除或清理条目时存在孤儿图标残留风险 |
| 酒馆助手脚本变量 | `glass_dock_backup_v2` | 仅备份 `savedBalls`/`order`/`ignored`/`manualSelectors`/`itemModes`/`rememberOnlyMode`/`hasCompletedFirstScan` | 仅酒馆助手宿主可用；未备份外观、文件夹、自定义名称与图标 |
| SillyTavern `extension_settings` | 未使用 | 无 | 仅监听 `extension_settings_loaded` 事件，未读写原生扩展配置 |

### 5.2 旧配置兼容方案（面向 P1/P2）

1. **只读兼容入口**：P1 引入 `schemaVersion`（建议当前无版本号数据识别为 `v1`，新结构从 `v2` 起步），启动时先将 `st_glass_storage_box_v4` 原始快照备份至 `st_glass_storage_box_v4_backup_pre_v3` 后再执行幂等迁移。
2. **指纹与引用映射保留**：保留 `savedBalls`、`order`、`ignored`、`itemFolders`、`customLabels`、`customIcons`、`itemModes` 的既有 `sig` 键映射，在 P2 建立统一对象 ID 时通过 `legacySig` 桥接表关联，避免老用户升级后分类、图标与排序丢失。
3. **IndexedDB 图标零迁移损毁**：继续兼容读取 `st_glass_storage_box_icons_v1` 中的 `orb` 与 `item:<sig>`，仅做按需读取与引用计数清理。

---

## 6. 问题清单与严重程度

| 编号 | 严重程度 | 位置 | 问题描述 |
| --- | --- | --- | --- |
| `A-01` | **高** | `scanner.js` / `dockEngine.js` / `ui.js` / `diagnostics.js` | 4 个核心模块形成全连接循环依赖，严重阻碍 P1–P4 架构扩展与单元测试 |
| `A-02` | **高** | `modules/ui.js`（3,337 行） | 巨型单文件耦合样式、DOM 渲染、事件、网络更新与状态修改，维护与回归成本高 |
| `A-03` | **高** | `modules/scanner.js`（`TARGETED_FLOATING_SELECTOR` 等） | 使用 `[id*="toggle"]`、`[id*="preset"]`、`[id*="editor"]`、`[class~="fixed"]` 等宽泛选择器，依赖不断膨胀的插件硬编码黑名单兜底，新插件误识别风险高 |
| `A-04` | **中** | `modules/state.js` | 无 `schemaVersion` 与数据迁移框架；模块顶层加载直接执行 `loadState()` 与清理副作用，不利于隔离测试与多周期重置 |
| `A-05` | **中** | 全仓库 6 个 JS 文件 | 存在 **141 处空 `catch (_) {}`** 静默吞错，缺乏统一日志级别与错误上报通道 |
| `A-06` | **中** | `README.md` / `st_floating_dock.js` / `manifest.json` / `.github/workflows` | 版本号多处不一致（`2.3.6` vs `2.3.5` vs `2.3.3`）；`DEFAULT_UPDATE_SOURCE` 仍硬编码旧仓库 `anian66/glass-storage-box`；CI 仅监听入口单文件计算 `sha256` |
| `A-07` | **中** | `st_floating_dock.js` / `modules/ui.js` / `modules/diagnostics.js` | `runtime.uiAbortController` 已声明未实际使用；部分 `setTimeout` 与 `requestAnimationFrame` 未纳入统一清理列表 |
| `A-08` | **中** | `modules/dockEngine.js`（`mountNativeReparent` / `unmountNativeReparent`） | 原生直移覆盖 8 个 `!important` 内联属性，若第三方插件在直移期间动态修改了这些属性，卸载还原时会被旧快照覆盖；原父节点失效时仅兜底挂回 `doc.body` |
| `A-09` | **低** | 仓库整体 | 无自动化单元测试套件、无 lint/类型检查配置 |

---

## 7. 重构风险评估

1. **高风险：DOM 接管与恢复链路破坏**
   - 现有 `dockEngine.js` 历经 v2.0.3–v2.3.6 多轮实战修复（防乒乓死循环、VDOM 硬护栏、外壳下钻、Shadow DOM 点击、触控防双击反转）。P1 拆分模块时**严禁重写核心算法**，必须先保持行为等价平移，再逐步收敛接口。
2. **高风险：老用户配置与指纹漂移**
   - 现有用户已在 `st_glass_storage_box_v4` 中积累文件夹、自定义图标与已记住指纹。任何存储键改动或签名算法变动都必须带备份与向下兼容层。
3. **中风险：事件与观察器泄漏**
   - 拆分生命周期管理时，若遗漏 `bodyObserver`/`htmlObserver`/`#movingDivs`/`#sheld`/短期扩展根观察器/`ResizeObserver` 的注销，在热重载或禁用扩展后会引发双实例互搏。

---

## 8. 当前功能回归测试基线

在进入 P1 任何改动前，以下场景作为基线回归清单（当前均为待人工验证项，P0 阶段未执行浏览器实测）：

1. **初始化与重复加载**：首次加载、刷新恢复已记住悬浮球、手动触发 `window.__stGlassDockCleanup()` 后重新 `init()` 无重复 DOM/双倍监听器。
2. **自动扫描与误收防护**：开启自动抓取时能识别第三方悬浮球，且不误收 `#chat`、`#top-bar`、`#sp-modal-root`、`worldbook-switcher-*`、TT 酒馆流式条与弹窗。
3. **镜像模式与原生直移**：普通悬浮球直移显示与点击正常；React/Vue/Canvas/Video/Shadow DOM 节点强制走镜像代理且拒绝直移切换。
4. **释放与卸载还原**：单项释放、一键收回、彻底移出并忽略、`cleanup()` 卸载后所有节点回到原父节点与原样式。
5. **组织与外观**：新建/删除文件夹、分类筛选、拖拽排序、手动拾取、切换深浅主题/色调/圆角/图标形状，刷新后持久化生效。
6. **自定义图标与存储降级**：上传自定义图标写入 IndexedDB 并正常显示；禁用 IndexedDB 或隐私模式下不阻塞启动。
7. **诊断与手动更新**：打开诊断页不透底不卡死、实时点击测试有效、导出报告已脱敏；启动无自动外联请求，手动点击检查更新正常返回。

---

## 9. P1 核心架构重构落地变更（当前真实结构）

P1 已在不重写既有 DOM 停泊/事件派发核心算法的前提下，建立 `src/core/` 与 `src/services/` 分层并**彻底消除全部 4 向循环依赖**：

```mermaid
graph TD
    Core["src/core/* (logger, eventBus, lifecycle, migrations, storage, registry, serviceBridge, domGuards)"]
    State["modules/state.js (状态门面 + 迁移存储 + 预设图标)"]
    Scanner["modules/scanner.js (纯探测与指纹识别)"]
    Dock["modules/dockEngine.js (停泊/直移执行引擎)"]
    Diag["modules/diagnostics.js (错误捕获与诊断引擎)"]
    UI["modules/ui.js (毛玻璃面板与交互层)"]
    Service["src/services/dockService.js (业务编排与事件/命令接线)"]
    Entry["st_floating_dock.js (入口与生命周期启动)"]

    Entry --> Service
    Entry --> Core
    Entry --> State
    Entry --> Scanner
    Entry --> Dock
    Entry --> UI
    Entry --> Diag

    Service --> Core
    Service --> Dock
    Service --> UI
    Service --> Diag

    UI --> State
    UI --> Scanner
    UI --> Dock
    UI --> Diag

    Diag --> Core
    Diag --> State
    Diag --> Scanner
    Diag --> Dock

    Dock --> Core
    Dock --> State
    Dock --> Scanner

    Scanner --> Core
    Scanner --> State

    State --> Core
```

- **静态循环依赖检查**：0 条环路（由 `tests/p1_core.test.mjs` 自动验证）。
- **数据迁移**：`st_glass_storage_box_v4` 引入 `schemaVersion: 2`，自动备份旧版配置至 `st_glass_storage_box_v4_backup_pre_v3`。

---

## 10. P2 统一对象注册与数据模型（当前真实结构）

- `src/core/idGenerator.js`：基于确定性 FNV-1a 哈希生成不依赖显示名称的唯一 ID（`createStableObjectId` / `createCustomEntryId`）及别名键（`legacy:*`、`source:*`、`plugin:*`）。
- `src/core/models.js`：统一规范四类管理对象（`extension`、`floating-ui`、`resource`、`custom-entry`），提供工厂函数与 `REMOVAL_MODES`（`index-only` vs `delete-original`）。
- `src/core/relations.js`：`RelationStore` 仅存储对象 ID 引用（支持多对多分类、标签、收藏与最近使用），绝不复制原始对象。
- `src/core/registry.js`：支持别名命中、改名/消失/重现/来源变化事件（`registry:renamed` / `registry:disappeared` / `registry:reappeared` / `registry:sourceChanged`），并严格隔离 `removeFromIndex()` 与受控的 `requestOriginalDelete()`。
- `src/core/migrations.js`：升级至 `schemaVersion: 3`，将旧版 `folders`/`itemFolders`/`savedBalls`/`order` 幂等迁移生成 `legacySigToId` 与 `relations`，同时保留全部旧字段向后兼容。

---

## 11. P3 资源管理系统（当前真实结构）

- `src/adapters/baseAdapter.js`：统一适配器基类（`detect` / `discover` / `getMetadata` / `getCapabilities` / `open` / `execute` / `subscribe` / `dispose`）与 `normalizeAdapterContext`，默认拦截未授权的 L3 写入/修改/删除动作。
- 独立资源适配器（全部默认只读）：
  - `src/adapters/worldbookAdapter.js`：世界书只读索引、快捷打开、新增/改名/消失检测。
  - `src/adapters/presetAdapter.js`：预设只读索引、激活预设标记，仅在 `presetManager.selectPreset` 存在时支持安全切换。
  - `src/adapters/regexAdapter.js`：正则规则启用状态索引、原生管理界面跳转、修改/删除强制 L3 授权。
  - `src/adapters/tavernHelperAdapter.js`：仅基于结构化接口与明确 `id` 索引酒馆助手脚本（拒绝模糊字符串推断），仅在官方接口可用时允许切换/执行。
- `src/services/resourceService.js`：统一资源编排服务，提供全量/单适配器同步、全局搜索、纯引用分类/标签/收藏/最近使用与资源统计，已接入 `dockService.js` 生命周期。

---

## 12. P4 第三方扩展适配器系统（当前真实结构）

- `src/scanners/extensionScanner.js`：只读扫描已安装扩展元数据与可靠启用状态（无可靠来源时保持 `enabled: null`），建立 DOM 节点与扩展来源的置信度关联（`high` / `medium` / `unknown`）及悬浮 UI 子类型识别。
- `src/adapters/extensionAdapterManager.js`：可插拔扩展适配器注册/启用/停用/dispose 管理器，内置 VDOM 与 Shadow DOM 安全护栏、未知来源禁止自动接管降级（`entry-only`）以及重复接管冲突检测。
- `src/services/extensionService.js`：统一扩展扫描同步、悬浮 DOM 安全登记、用户手动入口登记及兼容状态报告输出，已接入 `dockService.js` 生命周期。
- `ADAPTER_SPEC.md`：正式沉淀 Adapter 接口契约、DOM 安全规则与兼容状态分级规范。

---

## 13. P5 统一管理 UI（当前真实结构）

- `src/ui/views/pageConfig.js`：定义 12 个标准管理页面（总览、第三方扩展、悬浮 UI 收纳、世界书、预设、正则规则、TavernHelper 脚本、自定义入口、文件夹与分类、全局搜索、诊断中心、设置）与 4 种排序模式。
- `src/ui/styles/managementCenter.css.js`：保留 Glass Storage Box 毛玻璃视觉风格，支持浅色/深色主题与桌面三栏/移动端响应式布局。
- `src/ui/components/detailPanel.js`：对象详情面板纯渲染组件，展示来源、状态、兼容模式、能力、标签、多选分类与可用操作。
- `src/ui/managementCenter.js`：`ManagementCenterUI` 控制器严格遵守「UI 只展示与收集操作、全部业务委派 Service 执行」约束；关闭管理界面仅隐藏浮层，绝不停止后台同步与恢复逻辑。

---

## 14. P6 快捷操作、诊断与安全机制（当前真实结构）

- `src/services/actionService.js`：统一动作执行器，强制实施 L1（默认允许）/ L2（按能力与公开接口开放）/ L3（必须同时 `authorized: true && confirmed: true` 且自动前置备份）三级权限策略，并维护动作审计日志与撤销栈。
- `src/core/backupService.js`：提供带 FNV-1a 校验和防篡改的配置快照备份、恢复前自动安全快照以及 `safeMigrate` 数据迁移失败回滚保护。
- `src/diagnostics/diagnosticsCenter.js`：聚合扩展扫描、资源索引、DOM 接管冲突、接管/恢复记录完整性、生命周期监听器/观察器清理健康度与错误/动作失败审计六大诊断域。
---

## P7 正式发布架构核验（v3.0.0）

- **版本号与校验统一**：`manifest.json`、`package.json`、`st_floating_dock.js`、`modules/state.js`、`README.md`、`CHANGELOG.md` 均已统一为 **`3.0.0`**，`manifest.json` 的 `sha256` 与 `st_floating_dock.js` 严格一致。
- **依赖图健康度**：全仓库 ES Module 静态导入图保持 **0 循环依赖**，严格遵守 `UI -> Service -> Adapter/Scanner -> Core` 与 legacy `modules/` 单向解耦边界。
- **稳定性与安全收口**：完成重复初始化/停用启用/卸载清理回归、DOM 接管与恢复护栏校验、旧版配置无损迁移与失败回滚保护、2,000 条大量资源性能基准、以及 500 轮连续运行监听器与日志有界性验证。
