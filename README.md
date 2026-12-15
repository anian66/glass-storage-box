# 玻璃收纳盒 (Glass Storage Box 3.0)

适用于 SillyTavern（酒馆）的统一扩展、悬浮 UI 与资源毛玻璃管理中心（**v3.0.0**，ES Modules 模块化架构）。

## 核心能力（v3.0.0）

- **悬浮球 & 灵动岛双模收纳**：完整保留 v2.x 原生直移与非侵入镜像双引擎、VDOM / Shadow DOM 硬护栏、四维指纹记忆、手动拾取与自定义毛玻璃外观。
- **统一对象模型与注册中心**：为扩展、悬浮 UI、资源与自定义入口建立稳定唯一 ID、纯引用分类/标签/收藏关系，严格隔离「移除收纳盒索引」与「删除原始资源」。
- **资源管理系统**：独立只读优先适配器接入世界书（Worldbook）、预设（Preset）、正则规则（Regex）与酒馆助手脚本（TavernHelper），支持全局搜索、筛选与统计。
- **第三方扩展适配与安全护栏**：扫描扩展元数据与 DOM 来源关联，未知扩展与 React/Vue/Shadow DOM 自动降级为安全模式（`entry-only` / 镜像），支持专属扩展 Adapter 生命周期与冲突检测（详见 `ADAPTER_SPEC.md`）。
- **12 页统一毛玻璃管理中心**：提供总览、已安装扩展、悬浮窗管理、世界书、预设、正则规则、酒馆助手脚本、我的收藏、分类标签、搜索、诊断中心与设置页，关闭管理界面不中断后台同步。
- **权限分级、安全备份与六大域诊断**：L1/L2/L3 动作权限网关与撤销栈、带校验和的快照备份与迁移失败自动回滚保护，以及聚合六大体检域的诊断中心。

## 安装方式（SillyTavern 原生扩展）

1. 打开 SillyTavern 顶部 **扩展（插头图标）** → 点击 **安装扩展**。
2. 粘贴本仓库地址：
   ```
   https://github.com/anian66/Glass-Storage-Box-3.0.git
   ```
3. 点击安装，完成后刷新浏览器即可使用。

## 目录结构

- `manifest.json`：SillyTavern 扩展清单、版本号（`3.0.0`）、更新日志与 `st_floating_dock.js` SHA-256 校验值。
- `st_floating_dock.js`：SillyTavern 原生扩展 ES Module 入口与生命周期编排。
- `modules/`：保留并解耦的 v2.x 稳定悬浮窗引擎层（`state.js`、`scanner.js`、`dockEngine.js`、`ui.js`、`diagnostics.js`）。
- `src/core/`：核心基础设施（`logger`、`eventBus`、`lifecycle`、`migrations`、`storage`、`registry`、`serviceBridge`、`domGuards`、`idGenerator`、`models`、`relations`、`backupService`）。
- `src/adapters/`：资源与第三方扩展适配器（`baseAdapter`、`worldbookAdapter`、`presetAdapter`、`regexAdapter`、`tavernHelperAdapter`、`extensionAdapterManager`）。
- `src/scanners/`：扩展元数据与 DOM 来源扫描器（`extensionScanner`）。
- `src/services/`：业务编排与权限动作服务（`dockService`、`resourceService`、`extensionService`、`actionService`）。
- `src/ui/`：12 页统一管理中心、详情面板与毛玻璃样式系统。
- `src/diagnostics/`：六大域统一诊断中心（`diagnosticsCenter`）。

## 开发与测试

```bash
npm test
```

相关文档：`ARCHITECTURE.md`、`ADAPTER_SPEC.md`、`DEVELOPMENT_STATUS.md`、`CHANGELOG.md`。
