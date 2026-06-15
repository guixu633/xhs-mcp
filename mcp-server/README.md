# 小红书 MCP Server

一个用于自动化提取小红书数据的 MCP Server，可被 Cursor、Claude Desktop 等支持 MCP 协议的客户端调用。

## 快速开始

### 1. 安装依赖

```bash
cd mcp-server
npm install
```

### 2. 注册到 Cursor

编辑 `~/.cursor/mcp.json`（如果不存在则创建）：

```json
{
  "mcpServers": {
    "xiaohongshu": {
      "command": "node",
      "args": ["/your/path/to/plugin/mcp-server/index.js"]
    }
  }
}
```

> ⚠️ 请将路径替换为您的实际路径

### 3. 重启 Cursor

注册后需要**完全退出并重启 Cursor** 才能生效。

### 4. 验证

在 Cursor 对话中测试：

```
请使用 xiaohongshu 的 echo 工具发送 "hello world"
```

如果返回 `🔊 Echo: hello world`，说明 MCP Server 已成功运行。

---

## 注册到 Claude Desktop

编辑 `~/Library/Application Support/Claude/claude_desktop_config.json`：

```json
{
  "mcpServers": {
    "xiaohongshu": {
      "command": "node",
      "args": ["/your/path/to/plugin/mcp-server/index.js"]
    }
  }
}
```

---

## 可用的 Tools

### echo（测试工具）

用于验证 MCP 协议是否正常工作。

**输入参数**：
| 参数 | 类型 | 必填 | 描述 |
|------|------|------|------|
| message | string | ✅ | 要回显的消息 |

**示例调用**：
```json
{
  "name": "echo",
  "arguments": {
    "message": "hello world"
  }
}
```

**返回**：
```
🔊 Echo: hello world
```

---

## 开发计划

### 阶段 1：协议验证 ✅
- [x] echo tool

### 阶段 2：Chrome MCP 集成
- [ ] 作为 MCP Client 连接 Chrome DevTools MCP
- [ ] 实现浏览器操作的封装

### 阶段 3：业务 Tools
- [ ] fetch_homepage_notes - 获取首页笔记列表
- [ ] fetch_note_detail - 获取笔记详情
- [ ] read_results - 读取已提取的数据
- [ ] get_status - 获取状态

---

## 项目结构

```
mcp-server/
├── package.json      # 依赖配置
├── index.js          # Server 入口
├── README.md         # 本文件
└── output/           # 提取的数据存放目录（自动创建）
```

---

## 调试

### 查看日志

MCP Server 的日志输出到 stderr，可以在 Cursor 的开发者工具中查看。

### 手动测试

```bash
# 直接运行（会等待 stdin 输入）
node index.js

# 或者用 npx 测试 MCP 协议
npx @anthropic-ai/mcp-inspector node index.js
```

---

## 相关文档

- [MCP 协议基础](../docs/mcp_basics_and_server_guide.md)
- [架构设计](../docs/xhs_mcp_server_architecture.md)
- [探索日志](../docs/mcp_exploration_log.md)

---

## 许可证

MIT License
