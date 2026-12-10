# 玻璃收纳盒 (Glass Storage Box)

适用于 SillyTavern（酒馆）的悬浮球 & 灵动岛毛玻璃收纳扩展（v2.3.5，ES Modules 模块化架构）。

## 安装方式（SillyTavern 原生扩展）

1. 打开 SillyTavern 顶部 **扩展（插头图标）** → 点击 **安装扩展**。
2. 粘贴本仓库地址：
   ```
   https://github.com/anian66/glass-storage-box.git
   ```
3. 点击安装，完成后刷新浏览器即可使用。

## 模块结构

- `st_floating_dock.js`：SillyTavern 原生扩展 ES Module 入口与生命周期编排（`init` / `cleanup`、`ResizeObserver` + 低频保底心跳）。
- `modules/state.js`：宿主环境、持久化状态、IndexedDB 图标存储与共享运行时上下文。
- `modules/scanner.js`：悬浮元素 DOM 探测、分类识别、四维指纹记忆与启动超时恢复。
- `modules/dockEngine.js`：停泊与原生直移引擎、VDOM 硬护栏、安全 SVG 克隆与事件模拟。
- `modules/ui.js`：毛玻璃样式注入、面板 DOM 构建、文件夹分类、手动更新检查、外观编辑、拖拽排序与手动拾取。
- `modules/diagnostics.js`：来源过滤与敏感信息脱敏错误捕获、冲突体检、一键修复与安全报告导出。
