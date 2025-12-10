# 小红书数据提取工具集

📕 一套用于提取小红书数据的工具，包含 Chrome 浏览器扩展和 MCP Server。

## 📦 项目结构

```
plugin/
├── README.md                 # 项目总览（本文件）
├── docs/                     # 文档
│   ├── mcp_basics_and_server_guide.md    # MCP 协议与 Server 构建指南
│   ├── mcp_exploration_log.md            # MCP 自动化探索日志
│   ├── browser_extension_architecture.md # 浏览器插件架构解析
│   └── ...
│
├── extension/                # Chrome 浏览器扩展
│   ├── core.js               # 🔑 核心解析逻辑（共享）
│   ├── manifest.json         # 扩展配置
│   ├── content.js            # 内容脚本
│   ├── popup.html/js/css     # 弹出界面
│   └── ...
│
└── mcp-server/               # MCP Server（Agent 自动化）
    ├── package.json
    ├── index.js              # Server 入口
    └── ...
```

## 🎯 两种使用模式

| 模式 | 适用场景 | 交互方式 |
|------|---------|---------|
| **Chrome 扩展** | 人工操作、临时提取、可视化预览 | 点击图标 → 点击按钮 → 下载 |
| **MCP Server** | Agent 自动化、批量采集、流程固化 | AI Agent 调用 → 数据写入文件 |

---

## 🧩 Chrome 扩展 (`extension/`)

### ✨ 功能特性

- 🔍 **一键提取**: 快速提取小红书首页/详情页数据
- 📜 **滚动加载**: 自动滚动页面以加载更多笔记
- 💬 **评论提取**: 支持提取笔记评论（含楼中楼）
- 📤 **数据导出**: 支持导出为 JSON 和 CSV 格式
- 📊 **统计展示**: 显示笔记总数、视频/图文数量统计

### 🚀 安装方法

1. 打开 Chrome 浏览器，进入 `chrome://extensions/`
2. 开启右上角的 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择 `extension/` 文件夹

### 📖 使用方法

1. 打开 [小红书网站](https://www.xiaohongshu.com/)
2. 点击浏览器工具栏中的扩展图标
3. 点击 **提取笔记** 按钮
4. 使用 **导出 JSON** 保存数据

---

## 🤖 MCP Server (`mcp-server/`)

### ✨ 功能特性

- 🔧 **标准 MCP 协议**: 可被 Cursor、Claude Desktop 等客户端调用
- 🌐 **浏览器控制**: 自动打开页面、滚动、提取数据
- 💾 **文件存储**: 数据直接写入文件，避免占用 AI 上下文
- 🔄 **登录态复用**: 首次手动登录后，后续自动复用

### 提供的 Tools

| Tool | 描述 |
|------|------|
| `fetch_homepage_notes` | 获取首页笔记列表 |
| `fetch_note_detail` | 获取指定笔记详情 |
| `read_results` | 按行读取已提取的数据 |
| `get_status` | 获取 Server 状态 |

### 🚀 安装与配置

```bash
cd mcp-server
npm install
```

**注册到 Cursor** (`~/.cursor/mcp.json`):
```json
{
  "mcpServers": {
    "xiaohongshu": {
      "command": "node",
      "args": ["/path/to/plugin/mcp-server/index.js"]
    }
  }
}
```

---

## 🔑 核心模块 (`extension/core.js`)

独立的数据解析逻辑，被扩展和 MCP Server 共用：

```javascript
const XHSCore = require('../extension/core.js');

// 解析笔记列表
const notes = XHSCore.parseNotesFromFeeds(feedData);

// 解析笔记详情
const detail = XHSCore.parseNoteDetail(noteId, noteDetailMap);

// 解析评论
const comments = XHSCore.parseCommentsFromState(commentsArray);
```

---

## 📚 文档

- [MCP 协议与 Server 构建指南](docs/mcp_basics_and_server_guide.md)
- [MCP 自动化探索日志](docs/mcp_exploration_log.md)
- [浏览器插件架构解析](docs/browser_extension_architecture.md)
- [无头浏览器与反爬对抗](docs/headless_automation_and_antiscraping.md)

---

## ⚠️ 注意事项

1. **仅供学习**: 本工具仅供学习和研究使用，请遵守小红书的使用条款
2. **登录状态**: 建议在登录状态下使用
3. **频率控制**: 避免高频请求，防止账号风控

## 📄 许可证

MIT License
