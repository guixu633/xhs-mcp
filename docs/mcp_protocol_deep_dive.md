# MCP 协议详解

本文档深入解析 Model Context Protocol (MCP) 的协议格式、消息结构和设计理念。

## 1. 协议基础：JSON-RPC 2.0

MCP 基于 **JSON-RPC 2.0** 协议进行通信。这是一个轻量级的远程过程调用协议。

### 请求格式

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "open_xiaohongshu",
    "arguments": {}
  }
}
```

| 字段 | 说明 |
|------|------|
| `jsonrpc` | 协议版本，固定为 "2.0" |
| `id` | 请求 ID，用于匹配响应 |
| `method` | 调用的方法名 |
| `params` | 方法参数 |

### 响应格式

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "# new_page response\n## Pages\n0: about:blank\n1: https://www.xiaohongshu.com/explore [selected]"
      }
    ]
  }
}
```

| 字段 | 说明 |
|------|------|
| `id` | 与请求的 ID 匹配 |
| `result` | 成功时的返回结果 |
| `error` | 失败时的错误信息（与 result 互斥） |

## 2. Tool 调用的核心结构

### 2.1 Tool 定义

当 Client 调用 `tools/list` 时，Server 返回可用工具列表：

```json
{
  "tools": [
    {
      "name": "open_xiaohongshu",
      "description": "打开小红书主页",
      "inputSchema": {
        "type": "object",
        "properties": {
          "url": { "type": "string" }
        },
        "required": []
      }
    }
  ]
}
```

- **name**: 工具的唯一标识符
- **description**: 自然语言描述，帮助 AI 理解何时使用
- **inputSchema**: JSON Schema 格式的参数定义

### 2.2 Tool 调用请求

```json
{
  "method": "tools/call",
  "params": {
    "name": "open_xiaohongshu",
    "arguments": {
      "url": "https://www.xiaohongshu.com"
    }
  }
}
```

### 2.3 Tool 调用响应 ⭐

这就是你看到的那个格式：

```json
{
  "content": [
    {
      "type": "text",
      "text": "# new_page response\n## Pages\n0: about:blank\n1: https://www.xiaohongshu.com/explore [selected]"
    }
  ]
}
```

## 3. Content 数组设计

### 为什么是数组？

`content` 是一个**数组**，而不是单个值。这是因为一个 Tool 的返回结果可能包含**多种类型的内容**。

### 支持的 Content 类型

```typescript
type Content = 
  | { type: "text"; text: string }           // 文本
  | { type: "image"; data: string; mimeType: string }  // 图片（Base64）
  | { type: "resource"; uri: string; ... }   // 资源引用
```

### 示例：混合内容返回

```json
{
  "content": [
    {
      "type": "text",
      "text": "截图已完成"
    },
    {
      "type": "image",
      "data": "iVBORw0KGgoAAAANS...",
      "mimeType": "image/png"
    }
  ]
}
```

这样 AI 就能同时获得：
1. 文本描述（可以直接展示给用户）
2. 图片数据（可以分析或展示）

### Resource 类型详解

`resource` 类型是 MCP 协议中最特殊的一种，它代表一个**延迟加载的资源引用**。

#### Resource URI 格式

Resource URI **不是普通的 HTTP URL**，而是 MCP Server 自己定义的标识符：

```json
{
  "type": "resource",
  "uri": "file:///Users/me/output/chart.png",  // 本地文件路径
  "mimeType": "image/png"
}
```

```json
{
  "type": "resource", 
  "uri": "xhs://notes/12345",  // 自定义协议（MCP Server 定义）
  "mimeType": "application/json"
}
```

**关键理解**：
- `xhs://notes/12345` 不是让模型直接访问的 URL
- 它是 MCP Server 自己定义的**"取货码"**
- Client/模型需要通过 MCP 协议请求 Server 来读取

#### Resource 读取流程

```
┌─────────────┐                          ┌─────────────┐
│   Client    │                          │ MCP Server  │
│  (Cursor)   │                          │  (XHS MCP)  │
└──────┬──────┘                          └──────┬──────┘
       │                                        │
       │  1. Tool 返回 resource                 │
       │  ◄──────────────────────────────────── │
       │  { type: "resource",                   │
       │    uri: "xhs://notes/12345" }          │
       │                                        │
       │  2. Agent 决定需要读取这个资源          │
       │                                        │
       │  3. 调用 resources/read                │
       │  ─────────────────────────────────────►│
       │  { uri: "xhs://notes/12345" }          │
       │                                        │
       │                                        │ 4. Server 解析 URI
       │                                        │    并获取实际内容
       │                                        │
       │  5. 返回资源内容                        │
       │  ◄──────────────────────────────────── │
       │  { contents: [{ text: "..." }] }       │
       │                                        │
```

#### Server 端实现

MCP Server 需要实现 `resources/read` 来处理自定义 URI：

```javascript
// XHS MCP Server
server.setRequestHandler("resources/read", async (request) => {
  const { uri } = request.params;
  
  // 解析自定义 URI
  if (uri.startsWith("xhs://notes/")) {
    const noteId = uri.replace("xhs://notes/", "");
    
    // 获取实际内容（从缓存、文件、或重新抓取）
    const noteData = await getNoteData(noteId);
    
    return {
      contents: [{
        uri: uri,
        mimeType: "application/json",
        text: JSON.stringify(noteData)
      }]
    };
  }
  
  throw new Error(`Unknown URI scheme: ${uri}`);
});
```

#### 为什么这样设计？

| 优势 | 说明 |
|------|------|
| **解耦** | Client 不需要知道资源存在哪里（本地文件？数据库？远程 API？） |
| **权限控制** | Server 可以控制哪些资源可以被读取 |
| **灵活性** | 同一个 URI 可以在不同时间返回不同内容（如缓存更新后） |
| **延迟加载** | 资源内容只有在真正需要时才获取，节省上下文 |

#### Resource vs 直接返回内容

**场景 1：小数据量**
```json
// ✅ 直接返回
{
  "content": [{
    "type": "text",
    "text": "笔记标题：今天天气真好"
  }]
}
```

**场景 2：大数据量**
```json
// ✅ 返回 resource，延迟加载
{
  "content": [{
    "type": "resource",
    "uri": "xhs://notes/12345",
    "mimeType": "application/json"
  }]
}
// Agent 需要时再调用 resources/read
```

#### 二进制文件处理

**问题**：如果 resource 是二进制文件（如图片），直接读取会出问题吗？

**答案**：不会！因为：
1. **图片应该用 `type: "image"`**，直接返回 Base64（模型能理解）
2. **大文件用 `type: "resource"`**，Agent 可以选择不读取，或者通过 Tool 下载

```javascript
// ✅ 正确：图片直接返回
{
  "content": [{
    "type": "image",
    "data": "iVBORw0KGgo...",
    "mimeType": "image/png"
  }]
}

// ✅ 正确：大文件返回 resource
{
  "content": [{
    "type": "resource",
    "uri": "file:///large-video.mp4",
    "mimeType": "video/mp4"
  }]
}
// Agent 可以选择不读取，或者调用 download Tool
```

#### 下载 vs 读取

**MCP 协议只定义了"读取"，没有定义"下载到指定位置"**。

如果 Agent 需要把资源**放置到项目中**（如生成图片作为静态资产），应该：

**方案 A：Tool 直接处理**
```javascript
// Tool 自己完成下载，返回结果路径
{
  name: "export_note_images",
  description: "导出笔记图片到项目目录",
  inputSchema: {
    note_id: { type: "string" },
    output_dir: { type: "string" }
  }
}
// 返回: { type: "text", text: "✅ 已导出到 ./assets/images/" }
```

**方案 B：提供 download Tool**
```javascript
{
  name: "download_resource",
  description: "下载资源到指定路径",
  inputSchema: {
    uri: { type: "string" },
    target_path: { type: "string" }
  }
}
```

**设计原则**：
> 如果 Agent 需要"放置文件到项目中"，**让 Tool 直接完成这个动作**，而不是返回 resource 让 Agent 自己下载。

## 4. 完整的消息流

```
┌─────────┐                    ┌─────────┐
│ Client  │                    │ Server  │
│(Cursor) │                    │(XHS MCP)│
└────┬────┘                    └────┬────┘
     │                              │
     │  ──── initialize ────────►  │  握手
     │  ◄─── capabilities ───────  │
     │                              │
     │  ──── tools/list ─────────► │  获取工具列表
     │  ◄─── tools[] ────────────  │
     │                              │
     │  ──── tools/call ─────────► │  调用工具
     │       name: "open_xiaohongshu"
     │       arguments: {}          │
     │                              │
     │  ◄─── content[] ──────────  │  返回结果
     │       type: "text"           │
     │       text: "# new_page..."  │
     │                              │
```

## 5. 错误处理

### 成功响应

```json
{
  "content": [
    { "type": "text", "text": "操作成功" }
  ]
}
```

### 错误响应

```json
{
  "content": [
    { "type": "text", "text": "❌ 操作失败: 浏览器未启动" }
  ],
  "isError": true
}
```

注意：`isError: true` 标志表示这是一个错误结果，但仍然使用 `content` 格式返回错误信息。

## 6. MCP vs 传统 Function Calling：技术升级

### 传统 Tool Call（Function Calling）

```
输入: arguments (JSON Schema 定义)
      ↓
   [Tool 执行]
      ↓
输出: string (通常是 JSON 序列化的字符串)
```

**问题**：
- 返回值是**非结构化的字符串**
- 模型需要自己解析、理解返回内容
- 不原生支持多模态（图片只能 Base64 塞在字符串里）

### MCP Tool Call（升级版）

```
输入: arguments (JSON Schema 定义)
      ↓
   [Tool 执行]
      ↓
输出: content[] (结构化数组)
      ├── type: "text"     → 文本，模型直接理解
      ├── type: "image"    → 图像，模型直接"看"
      └── type: "resource" → URI，模型可主动拉取
```

**升级点**：

| 维度 | Function Calling | MCP |
|------|------------------|-----|
| **返回格式** | string（需解析） | 结构化 content[] |
| **多模态** | ❌ 不原生支持 | ✅ 原生支持 text/image |
| **延迟加载** | ❌ 不支持 | ✅ resource 类型可按需拉取 |
| **类型安全** | ❌ 返回值无 schema | ✅ 明确的 type 字段 |

### 为什么这是重要的升级？

1. **适配多模态大模型**：
   - 现代大模型（GPT-4V, Claude 3）都能理解图像
   - MCP 的 `image` 类型让工具可以直接返回截图、图表
   - 模型能"看"到结果，而不是读一堆 Base64 字符串

2. **资源按需加载**：
   - `resource` 类型只返回 URI
   - 模型可以**选择性地**获取内容（节省上下文）
   - 类似于"给你一个链接，需要时再点开看"

3. **语义清晰**：
   - `type: "text"` 明确告诉模型"这是文本"
   - `type: "image"` 明确告诉模型"这是图片"
   - 不需要模型猜测返回值的含义

### 类比理解

```
传统 Function Calling:
  Tool: "这是结果: {\"status\":\"ok\",\"data\":\"iVBORw0KGgo...\"}"
  模型: "嗯...这像是 JSON，data 字段看起来是 Base64 图片？让我试着理解..."

MCP:
  Tool: [
    { type: "text", text: "截图完成" },
    { type: "image", data: "iVBORw0KGgo...", mimeType: "image/png" }
  ]
  模型: "收到！一段文字说明 + 一张图片。" ✅ 直接理解
```

## 7. Content 数组的设计理念

### 7.1 统一接口

无论 Tool 返回什么（文本、图片、文件引用），都使用相同的 `content[]` 结构。AI 不需要针对不同工具做特殊处理。

### 7.2 可扩展性

未来可以添加新的 content type（比如 `audio`、`video`），而不需要改变协议结构。

### 7.3 多模态友好

AI 模型越来越多模态（文本+图片+...），这种设计天然支持多模态返回。

### 7.4 流式支持

数组结构也便于实现流式返回：

```json
// 第一个 chunk
{ "content": [{ "type": "text", "text": "正在处理..." }] }

// 第二个 chunk
{ "content": [{ "type": "text", "text": "完成！" }] }
```

## 8. 实际案例分析

### 我们刚才的调用

**请求**（Cursor → XHS MCP）：
```json
{
  "method": "tools/call",
  "params": {
    "name": "open_xiaohongshu",
    "arguments": {}
  }
}
```

**XHS MCP 内部**：
```javascript
// XHS MCP 作为 Client 调用 Chrome MCP
const result = await chromeClient.callTool({
  name: "new_page",
  arguments: { url: "https://www.xiaohongshu.com/explore" }
});
```

**Chrome MCP 返回**（Chrome MCP → XHS MCP）：
```json
{
  "content": [
    {
      "type": "text",
      "text": "# new_page response\n## Pages\n0: about:blank\n1: https://www.xiaohongshu.com/explore [selected]"
    }
  ]
}
```

**XHS MCP 透传**（XHS MCP → Cursor）：
```json
{
  "content": [
    {
      "type": "text", 
      "text": "✅ 已打开小红书主页！\n\n{...Chrome MCP 的返回...}"
    }
  ]
}
```

## 9. 小结

| 概念 | 说明 |
|------|------|
| **JSON-RPC 2.0** | 底层通信协议 |
| **tools/list** | 获取工具列表 |
| **tools/call** | 调用工具 |
| **content[]** | 返回内容数组，支持多类型 |
| **type: "text"** | 文本内容 |
| **type: "image"** | 图片内容（Base64） |
| **isError** | 标记是否为错误 |

---
*文档创建时间: 2025-12-10*
