# 小红书 MCP Server 架构设计

本文档记录了小红书 MCP Server 的架构设计，采用"MCP 组合模式"实现安全的自动化数据提取。

## 1. 设计背景

### 问题
- **反爬风险**：小红书反爬严格，无头浏览器（Headless）容易被识别和封号。
- **登录态管理**：需要复用真实的登录态，而不是每次重新登录。
- **重复劳动**：不希望每次都让 AI 模型"思考"如何操作浏览器。

### 目标
- 利用**真实浏览器环境**（规避反爬）
- **固化操作流程**（确定性执行，不过模型）
- **复用现有基础设施**（Chrome DevTools MCP）

## 2. 架构设计：MCP 组合模式

### 核心思想

**XHS MCP Server 既是 Server，也是 Client。**

- 对外（Cursor/Claude）：它是一个 MCP **Server**，提供小红书相关的 Tools
- 对内（Chrome MCP）：它是一个 MCP **Client**，调用浏览器操作的 Tools

### 架构图

```
┌─────────────────────────────────────────────────────────────────────┐
│                           用户 / Agent                              │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ MCP Protocol
                                  ↓
┌─────────────────────────────────────────────────────────────────────┐
│                       XHS MCP Server                                │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐ │
│  │  暴露的 Tools (对外)                                           │ │
│  │  - fetch_homepage_notes    获取首页笔记列表                    │ │
│  │  - fetch_note_detail       获取笔记详情                        │ │
│  │  - read_results            读取已提取的数据                    │ │
│  │  - get_status              获取状态                            │ │
│  └───────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐ │
│  │  内部实现 (确定性程序逻辑，不过模型)                            │ │
│  │                                                               │ │
│  │  ┌─────────────────────┐    ┌─────────────────────┐          │ │
│  │  │   MCP Client        │    │   Core.js           │          │ │
│  │  │   (连接 Chrome MCP) │    │   (数据解析逻辑)     │          │ │
│  │  └─────────────────────┘    └─────────────────────┘          │ │
│  │                                                               │ │
│  │  执行流程（固定编排）:                                         │ │
│  │  1. chromeMCP.new_page(url)                                  │ │
│  │  2. chromeMCP.wait_for(text)                                 │ │
│  │  3. chromeMCP.evaluate_script(extractionCode)                │ │
│  │  4. XHSCore.parseNotesFromFeeds(rawData)                     │ │
│  │  5. fs.writeFile(outputPath, data)                           │ │
│  │  6. return { success, file_path }                            │ │
│  └───────────────────────────────────────────────────────────────┘ │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ MCP Protocol
                                  ↓
┌─────────────────────────────────────────────────────────────────────┐
│                    Chrome DevTools MCP Server                       │
│                    (Cursor 内置 / 已有的)                            │
│                                                                     │
│  Tools:                                                             │
│  - new_page, navigate_page, list_pages                              │
│  - take_snapshot, evaluate_script                                   │
│  - click, fill, hover, press_key                                    │
│  - wait_for, take_screenshot                                        │
│  - ...                                                              │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ Chrome DevTools Protocol
                                  ↓
┌─────────────────────────────────────────────────────────────────────┐
│                       真实 Chrome 浏览器                            │
│                       (有登录态，有真实指纹)                         │
└─────────────────────────────────────────────────────────────────────┘
```

## 3. 核心优势

| 优势 | 说明 |
|------|------|
| **规避反爬** | 使用真实 Chrome 浏览器，而非 Headless Chromium |
| **登录态透明** | 由 Chrome MCP 管理，XHS MCP 不用关心 |
| **确定性执行** | 内部是固定的程序流程，不是每次让 AI "思考" |
| **复用基础设施** | 不需要自己管理 Puppeteer/浏览器生命周期 |
| **分层清晰** | XHS MCP 关心"业务"，Chrome MCP 关心"浏览器" |
| **上下文友好** | 数据写入文件，不占用 AI 上下文 |

## 4. 数据流

### fetch_homepage_notes 执行流程

```
Agent 调用: fetch_homepage_notes({ scroll_times: 3 })
                    │
                    ↓
        ┌───────────────────────────┐
        │  XHS MCP Server 接收请求  │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  调用 Chrome MCP:         │
        │  new_page(xiaohongshu)    │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  调用 Chrome MCP:         │
        │  wait_for("推荐")         │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  循环 3 次:               │
        │  - evaluate_script(scroll)│
        │  - wait 2s                │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  调用 Chrome MCP:         │
        │  evaluate_script(extract) │
        │  返回原始 feeds 数据      │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  使用 XHSCore 解析:       │
        │  parseNotesFromFeeds()    │
        └───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────────┐
        │  写入文件:                │
        │  output/notes_2025-12.json│
        └───────────────────────────┘
                    │
                    ↓
        返回给 Agent: { success: true, count: 50, file: "..." }
```

## 5. 技术实现要点

### 5.1 XHS MCP 作为 Client 连接 Chrome MCP

```javascript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

class XHSMCPServer {
  constructor() {
    // 作为 Client 连接 Chrome DevTools MCP
    this.chromeClient = new Client({
      name: "xhs-mcp-client",
      version: "1.0.0"
    });
  }

  async connectToChromeMCP() {
    // 需要确定 Chrome MCP 的连接方式
    // 可能是 stdio 或 HTTP
  }

  async callChromeTool(toolName, args) {
    return await this.chromeClient.callTool(toolName, args);
  }
}
```

### 5.2 固定流程编排

```javascript
async fetchHomepageNotes(options = {}) {
  const { scroll_times = 3 } = options;

  // Step 1: 打开页面
  await this.callChromeTool('new_page', { 
    url: 'https://www.xiaohongshu.com/explore' 
  });

  // Step 2: 等待加载
  await this.callChromeTool('wait_for', { text: '推荐' });

  // Step 3: 滚动加载更多
  for (let i = 0; i < scroll_times; i++) {
    await this.callChromeTool('evaluate_script', {
      function: '() => window.scrollBy(0, 800)'
    });
    await sleep(2000);
  }

  // Step 4: 提取数据
  const result = await this.callChromeTool('evaluate_script', {
    function: EXTRACT_FEEDS_SCRIPT  // 预定义的提取脚本
  });

  // Step 5: 使用 Core 解析
  const notes = XHSCore.parseNotesFromFeeds(result);

  // Step 6: 写入文件
  const filePath = `output/notes_${Date.now()}.json`;
  fs.writeFileSync(filePath, JSON.stringify(notes, null, 2));

  return { success: true, count: notes.length, file: filePath };
}
```

### 5.3 Core.js 集成

```javascript
// XHS MCP Server 中引用 Core
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XHSCore = require('../extension/core.js');

// 使用 Core 的解析方法
const notes = XHSCore.parseNotesFromFeeds(rawData);
const detail = XHSCore.parseNoteDetail(noteId, noteDetailMap);
const comments = XHSCore.parseCommentsFromState(commentsArray);
```

## 6. 验证结果

### 6.1 MCP 套娃架构验证 ✅

**测试**：XHS MCP Server 作为 Client 连接 Chrome DevTools MCP

**结果**：
- ✅ XHS MCP 成功启动 Chrome DevTools MCP 实例
- ✅ 成功调用 Chrome MCP 的 `new_page` 工具
- ✅ 成功打开小红书页面

**结论**：MCP 套娃架构**完全可行**！

### 6.2 浏览器实例冲突 ⚠️

**测试**：同时使用 Cursor 的 Chrome MCP 和 XHS MCP 的 Chrome MCP

**结果**：
- ❌ 两个独立的 Chrome DevTools MCP 实例**无法共享同一个 User Data Directory**
- ❌ 如果 Cursor 的 Chrome MCP 先启动，XHS MCP 会报错："The browser is already running"
- ⚠️ 如果先关闭 Cursor 的 Chrome MCP，XHS MCP 可以正常启动

**结论**：
- Chrome DevTools MCP 使用固定的 User Data Dir：`~/.cache/chrome-devtools-mcp/chrome-profile`
- **同一时间只能有一个实例**访问这个目录
- **需要选择**：要么用 Cursor 的 Chrome MCP，要么用 XHS MCP 的 Chrome MCP

### 6.3 登录态持久化 ✅

**测试**：
1. 通过 XHS MCP 打开小红书并手动登录
2. 关闭浏览器进程
3. 再次通过 XHS MCP 打开小红书

**结果**：
- ✅ **登录态被保留！** 新打开的页面自动处于已登录状态

**结论**：
- XHS MCP 启动的 Chrome DevTools MCP 实例**复用了同一个 User Data Directory**
- Cookie 和登录信息被**持久化保存**在 `~/.cache/chrome-devtools-mcp/chrome-profile`
- **只需要登录一次**，后续所有自动化操作都可以复用登录态
- 这是实现**无人值守自动化**的关键前提

### 6.4 同一实例内的 Cookie 共享 ✅

**测试**：在已登录的浏览器实例中，打开新的标签页

**结果**：
- ✅ 新标签页**自动继承登录态**

**结论**：
- 同一个 Chrome 实例内的所有标签页**共享 Cookie**
- 不需要每个页面都重新登录

## 7. 待解决问题

1. **Chrome MCP 连接方式**：
   - Cursor 内置的 Chrome MCP 如何被外部 Client 连接？
   - 是否需要独立启动一个 Chrome MCP Server 实例？

2. **进程模型**：
   - XHS MCP 和 Chrome MCP 是否需要在同一进程？
   - 还是通过 stdio/HTTP 跨进程通信？

3. **并发控制**：
   - 同一时间只能有一个浏览器操作？
   - 还是支持队列排队？

## 8. 后续计划

1. [x] 研究 Chrome DevTools MCP 的 Client 连接方式 ✅
2. [x] 实现 XHS MCP Server 基础框架 ✅
3. [x] 验证 MCP 套娃架构 ✅
4. [x] 验证登录态持久化 ✅
5. [ ] 实现 fetch_homepage_notes Tool
6. [ ] 实现 fetch_note_detail Tool
7. [ ] 实现 read_results Tool
8. [ ] 测试完整数据提取流程
9. [ ] 编写使用文档

---
*设计时间: 2025-12-10*
