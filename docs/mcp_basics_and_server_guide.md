# Model Context Protocol (MCP) 基础知识

本文档介绍 MCP 协议的核心概念、架构设计以及如何构建一个 MCP Server。

## 1. 什么是 MCP？

### 定义
**Model Context Protocol (MCP)** 是由 Anthropic 推出的一个**开放协议**，用于标准化 AI 模型（如 Claude）与外部工具/数据源之间的交互方式。

### 核心价值
- **统一接口**：不同的工具（浏览器、数据库、文件系统）都通过相同的协议与 AI 交互。
- **可插拔性**：MCP Server 可以被任何支持 MCP 的 Client 调用（Cursor、Claude Desktop 等）。
- **安全边界**：AI 模型通过 MCP 调用工具，而不是直接执行代码，便于权限控制。

### 类比理解
```
传统方式:
  [AI 模型] ---(各种自定义 API)---> [工具A]
  [AI 模型] ---(各种自定义 API)---> [工具B]
  每个工具都需要单独适配

MCP 方式:
  [AI 模型] <---(MCP 协议)---> [MCP Client] <---(MCP 协议)---> [MCP Server A]
                                                              [MCP Server B]
                                                              [MCP Server C]
  统一协议，即插即用
```

## 2. MCP 架构

### 角色划分

```
┌─────────────────────────────────────────────────────────────────┐
│                        MCP 生态系统                              │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐      ┌─────────────┐      ┌─────────────┐     │
│  │  MCP Host   │      │ MCP Client  │      │ MCP Server  │     │
│  │             │      │             │      │             │     │
│  │ (Cursor,    │ ───► │ (内置于     │ ───► │ (你构建的   │     │
│  │  Claude     │      │  Host 中)   │      │  工具服务)  │     │
│  │  Desktop)   │      │             │      │             │     │
│  └─────────────┘      └─────────────┘      └─────────────┘     │
│                                                                 │
│  用户交互界面            协议实现层            具体功能实现        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

| 角色 | 职责 | 示例 |
|------|------|------|
| **Host** | 用户直接交互的应用程序 | Cursor IDE, Claude Desktop |
| **Client** | 实现 MCP 协议的客户端，与 Server 通信 | 通常内置在 Host 中 |
| **Server** | 提供具体功能的服务端 | 浏览器控制、数据库查询、文件操作 |

### 通信方式

MCP 支持两种传输方式：

1. **stdio (标准输入输出)**
   - Server 作为子进程运行
   - 通过 stdin/stdout 通信
   - 适合本地部署

2. **HTTP + SSE (Server-Sent Events)**
   - Server 作为 HTTP 服务运行
   - 适合远程/云端部署

## 3. MCP Server 核心概念

一个 MCP Server 可以提供三种类型的能力：

### 3.1 Tools（工具）

**定义**：AI 可以调用的函数/操作。

**特点**：
- 有明确的输入参数和输出结果
- AI 决定何时调用、传什么参数
- 类似于 Function Calling

**示例**：
```json
{
  "name": "fetch_webpage",
  "description": "获取指定 URL 的网页内容",
  "inputSchema": {
    "type": "object",
    "properties": {
      "url": { "type": "string", "description": "目标网页 URL" }
    },
    "required": ["url"]
  }
}
```

### 3.2 Resources（资源）

**定义**：AI 可以读取的数据源。

**特点**：
- 只读，不会产生副作用
- 通过 URI 标识
- 类似于 REST 的 GET 请求

**示例**：
```json
{
  "uri": "file:///Users/me/notes.txt",
  "name": "My Notes",
  "mimeType": "text/plain"
}
```

### 3.3 Prompts（提示模板）

**定义**：预定义的对话模板。

**特点**：
- 可以包含参数
- 帮助用户快速发起特定类型的请求

**示例**：
```json
{
  "name": "summarize_article",
  "description": "总结文章内容",
  "arguments": [
    { "name": "url", "required": true }
  ]
}
```

## 4. 构建 MCP Server

### 4.1 技术栈选择

MCP Server 可以用任何语言实现，官方提供了以下 SDK：

| 语言 | SDK | 成熟度 |
|------|-----|--------|
| **TypeScript/Node.js** | `@modelcontextprotocol/sdk` | ⭐⭐⭐ 最成熟 |
| **Python** | `mcp` | ⭐⭐⭐ 成熟 |
| **其他语言** | 自行实现协议 | 需要更多工作 |

### 4.2 基本结构 (TypeScript)

```typescript
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// 1. 创建 Server 实例
const server = new Server(
  {
    name: "my-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},      // 声明支持 Tools
      resources: {},  // 声明支持 Resources
    },
  }
);

// 2. 注册 Tool 列表
server.setRequestHandler("tools/list", async () => {
  return {
    tools: [
      {
        name: "hello_world",
        description: "返回一个问候语",
        inputSchema: {
          type: "object",
          properties: {
            name: { type: "string", description: "要问候的名字" }
          },
          required: ["name"]
        }
      }
    ]
  };
});

// 3. 处理 Tool 调用
server.setRequestHandler("tools/call", async (request) => {
  const { name, arguments: args } = request.params;
  
  if (name === "hello_world") {
    return {
      content: [
        { type: "text", text: `Hello, ${args.name}!` }
      ]
    };
  }
  
  throw new Error(`Unknown tool: ${name}`);
});

// 4. 启动 Server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP Server running on stdio");
}

main();
```

### 4.3 基本结构 (Python)

```python
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

# 1. 创建 Server 实例
server = Server("my-mcp-server")

# 2. 注册 Tool 列表
@server.list_tools()
async def list_tools():
    return [
        Tool(
            name="hello_world",
            description="返回一个问候语",
            inputSchema={
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "要问候的名字"}
                },
                "required": ["name"]
            }
        )
    ]

# 3. 处理 Tool 调用
@server.call_tool()
async def call_tool(name: str, arguments: dict):
    if name == "hello_world":
        return [TextContent(type="text", text=f"Hello, {arguments['name']}!")]
    raise ValueError(f"Unknown tool: {name}")

# 4. 启动 Server
async def main():
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream)

if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
```

### 4.4 注册到 Client

以 **Cursor** 为例，在 `~/.cursor/mcp.json` 中配置：

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/path/to/my-server/index.js"],
      "env": {
        "SOME_API_KEY": "xxx"
      }
    }
  }
}
```

以 **Claude Desktop** 为例，在 `~/Library/Application Support/Claude/claude_desktop_config.json` 中配置：

```json
{
  "mcpServers": {
    "my-server": {
      "command": "python",
      "args": ["/path/to/my-server/server.py"]
    }
  }
}
```

## 5. MCP 协议细节

### 5.1 JSON-RPC 2.0

MCP 基于 **JSON-RPC 2.0** 协议进行通信。

**请求格式**：
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "hello_world",
    "arguments": { "name": "Alice" }
  }
}
```

**响应格式**：
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      { "type": "text", "text": "Hello, Alice!" }
    ]
  }
}
```

### 5.2 核心方法

| 方法 | 方向 | 描述 |
|------|------|------|
| `initialize` | Client → Server | 初始化连接，交换能力信息 |
| `tools/list` | Client → Server | 获取可用工具列表 |
| `tools/call` | Client → Server | 调用指定工具 |
| `resources/list` | Client → Server | 获取可用资源列表 |
| `resources/read` | Client → Server | 读取指定资源 |
| `prompts/list` | Client → Server | 获取可用提示模板 |
| `prompts/get` | Client → Server | 获取指定提示模板 |

### 5.3 生命周期

```
Client                              Server
   |                                   |
   |-------- initialize -------------->|
   |<------- initialize result --------|
   |                                   |
   |-------- tools/list -------------->|
   |<------- tools list ---------------|
   |                                   |
   |-------- tools/call -------------->|
   |<------- tool result --------------|
   |                                   |
   |  (重复调用...)                     |
   |                                   |
   |-------- shutdown ---------------->|
   |                                   |
```

## 6. 最佳实践

### 6.1 Tool 设计原则

1. **单一职责**：每个 Tool 只做一件事。
2. **清晰描述**：`description` 要让 AI 理解何时该用这个工具。
3. **参数验证**：使用 JSON Schema 严格定义输入。
4. **错误处理**：返回有意义的错误信息。

### 6.2 性能考虑

1. **避免阻塞**：长时间操作应该异步处理。
2. **结果限制**：大数据量考虑分页或写入文件。
3. **超时设置**：为外部调用设置合理超时。

### 6.3 安全考虑

1. **最小权限**：只申请必要的系统权限。
2. **输入校验**：永远不要信任 AI 传入的参数。
3. **敏感数据**：避免在日志中打印敏感信息。

## 7. 参考资源

- [MCP 官方文档](https://modelcontextprotocol.io/)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)
- [MCP 规范](https://spec.modelcontextprotocol.io/)

---
*文档创建时间: 2025-12-10*
