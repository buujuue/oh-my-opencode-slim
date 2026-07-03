> 本文由 AI 自动翻译生成
>

# src/mcp/

## 职责

- 定义并暴露内置 MCP 端点（websearch、context7、grep.app）以及共享的类型别名，使应用程序能够统一处理远程和本地 MCP（`src/mcp/index.ts`、`src/mcp/types.ts`）。
- 提供单一入口点（`createBuiltinMcps`），用于实例化默认连接器，同时遵循功能开关/禁用列表。

## 设计

- `types.ts` 定义了带 `RemoteMcpConfig` 和 `LocalMcpConfig` 的可辨识联合类型 `McpConfig`，使每个连接器的结构保持明确，便于在编译时验证。
- 每个服务文件导出一个 `RemoteMcpConfig` 字面量，指向远程 URL，并可选择性地提供从相应环境变量派生的请求头，以避免泄露密钥（`websearch.ts`、`context7.ts`、`grep-app.ts`）。
- `index.ts` 将内置配置聚合到一个 `Record<McpName, McpConfig>` 中，并向外暴露辅助函数/类型，使硬编码的 MCP 集合保持集中管理。

## 流程

- 启动时，`createBuiltinMcps` 遍历模块内注册表，过滤掉 `disabled_mcps` 中列出的任何 MCP，将剩余配置以字符串键的 record 形式返回给上层调用栈（`src/index.ts`）。
- 每个远程配置在初始化时即被求值，因此每次请求的唯一变数是 `disabled_mcps` 列表以及环境提供的 API 密钥（用于请求头）是否存在。

## 集成

- `src/index.ts` 导入 `createBuiltinMcps` 来构建运行时使用的 MCP 映射表，并传入用户/CLI 配置的 `disabled_mcps` 数组。
- `src/mcp/types.ts` 导出的类型由 `src/mcp/index.ts` 重新导出，使其他模块可以引用 `McpConfig`、`LocalMcpConfig` 和 `RemoteMcpConfig`，而无需深入到各个文件中。
- 远程配置是纯数据对象，由运行时的 MCP 执行层（通过 `McpConfig` 契约）消费，仅依赖环境提供的凭据和此处定义的 URL。
