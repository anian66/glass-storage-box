# Glass Storage Box 3.0 — Adapter 接口与适配规范（ADAPTER_SPEC）

> 适用范围：所有资源适配器（世界书 / 预设 / 正则 / TavernHelper 脚本）与第三方扩展专属适配器。

---

## 1. 标准接口契约（`BaseAdapter`）

所有适配器必须继承 `src/adapters/baseAdapter.js` 中的 `BaseAdapter` 并遵循以下方法契约：

| 方法 | 参数 | 返回值 | 约束 |
| --- | --- | --- | --- |
| `detect(context)` | `HostContext` | `boolean` | 只读检测当前宿主是否具备目标能力，禁止抛出未捕获异常 |
| `discover(context)` | `HostContext` | `Promise<ManagedObject[]>` | 默认只读索引，必须返回经 `models.js` 规范化的对象数组，严禁修改宿主数据 |
| `getMetadata(target)` | `ManagedObject` | `object` | 返回对象元数据副本 |
| `getCapabilities(target)` | `ManagedObject` | `string[]` | 仅声明当前宿主实际支持的能力，不得虚报 |
| `open(target, context)` | `ManagedObject, HostContext` | `Promise<{ ok, method?, reason? }>` | 快捷打开目标或跳转原生管理页 |
| `execute(action, target, payload, context)` | `string, ManagedObject, object, HostContext` | `Promise<{ ok, reason?, data? }>` | L3 写入/修改/删除动作必须校验 `payload.authorized === true` |
| `subscribe(callback, context)` | `Function, HostContext` | `() => void` | 可选；必须返回注销函数并在 `dispose()` 时释放 |
| `dispose()` | 无 | `void` | 幂等清理所有监听器、观察器与引用 |

---

## 2. DOM 接管安全规则（强制）

1. **绝不假设 `cloneNode()` 复制交互状态**：镜像模式必须通过受控事件派发或官方回调交互。
2. **保护框架管理节点**：检测到 React（`__reactFiber$` / `__reactProps$`）、Vue（`__vue__` / `__vueParentComponent`）、Svelte（`__svelte_meta`）或 Alpine（`_x_dataStack`）标记时，禁止原生直移（`reparent`）。
3. **不破坏 Shadow DOM**：存在 `shadowRoot` 或位于 ShadowRoot 内部的节点禁止强行移出，自动降级为 `entry-only`。
4. **来源不明禁止自动接管**：`attributeDomToExtension` 判定为 `confidence: 'unknown'` 且未经用户手动登记的节点，一律不自动接管，仅提供 `entry-only` 快捷入口降级。
5. **禁止重复接管**：由 `ExtensionAdapterManager.claimTarget()` 强制防重；若目标已被其他适配器声明接管，拒绝二次接管并记录 `duplicate-takeover` 冲突。
6. **可靠恢复**：任何允许接管的 DOM 必须记录原始父节点、相邻兄弟节点、属性与样式快照，卸载或停用时可无损归位。

---

## 3. 兼容状态分级

| 状态 | 含义 | 默认行为 |
| --- | --- | --- |
| `native` | 原生完全兼容 | 支持标准接管、快捷打开与完整能力 |
| `compatible` | 受限兼容（如 VDOM 节点） | 禁止直移，仅允许镜像代理或快捷打开 |
| `entry-only` | 仅记录入口降级 | 不移动/隐藏原 DOM，仅在收纳盒内提供快捷入口 |
| `incompatible` | 存在冲突或无效节点 | 拒绝接管并在诊断/兼容报告中告警 |
| `disabled` | 适配器已停用 | 释放全部目标声明且不再参与扫描 |
