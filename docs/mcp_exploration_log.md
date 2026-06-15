# Chrome MCP 自动化探索日志

本日志记录了使用 Chrome DevTools Model Context Protocol (MCP) 进行浏览器自动化探索的实战过程、遇到的问题及解决方案。

## 1. 初次尝试：MCP 独立实例与环境隔离

### 操作
- 使用 `new_page` 工具尝试打开小红书 (`https://www.xiaohongshu.com/explore`)。

### 现象
1.  **新窗口启动**: MCP 开启了一个**独立的 Chrome 窗口**，与用户日常使用的主浏览器完全分离。
2.  **状态栏提示**: 浏览器顶部显示"Chrome 正在受到自动测试软件的控制"。
3.  **初始状态隔离**: 
    - Google 账号未登录。
    - 小红书账号未登录（无 Cookie）。
    - 小红书页面直接弹出登录模态框拦截。

### 原因分析
- MCP 启动的是一个**独立的 Chrome 实例**，拥有自己专属的 User Data Directory。
- 该实例不共享用户日常使用的 `User Data Profile`，因此首次启动时没有任何登录态。

## 2. 关键发现：MCP 实例的登录态持久化

### 实验过程
1.  在 MCP 控制的独立 Chrome 窗口中，**手动登录**小红书账号。
2.  登录成功后，使用 `take_snapshot` 工具读取页面，成功获取到完整的笔记列表数据。
3.  **关闭该 Chrome 窗口**。
4.  再次使用 MCP 的 `new_page` 工具打开小红书。

### 惊喜发现
- **登录态被保留！** 新打开的页面自动处于已登录状态，无需再次手动登录。

### 结论
- MCP 启动的 Chrome 实例虽然与用户的"主"浏览器隔离，但它**拥有自己独立的、持久化的 User Data Directory**。
- 只要不手动清除该目录（通常位于 `~/.cache/chrome-devtools-mcp/chrome-profile` 或类似路径），Cookie、LocalStorage 等数据会一直保留。
- **实际意义**：只需要在 MCP 的 Chrome 中**手动登录一次**，后续所有自动化操作都可以复用该登录态。

## 3. MCP Chrome 实例的进程特性

### 观察
- MCP 启动的 Chrome 进程**独立于用户通过 Dock 图标启动的 Chrome**。
- 即使用户关闭了自己手动启动的 Chrome（Dock 图标无小黑点），MCP 控制的 Chrome 窗口可能依然存在。
- 在 macOS Dock 上，MCP 的 Chrome 可能不会显示常规的"正在运行"指示器（小黑点），因为它可能是作为 detached（脱钩）子进程运行的。

### 风险提示
- 这种"幽灵模式"虽然可用，但可能存在数据写入冲突的潜在风险（如多个实例争抢 SingletonLock）。
- 建议在自动化任务完成后，通过活动监视器或 `pkill` 命令彻底清理残留的 Chrome 进程。

## 4. 数据提取与上下文消耗

### 实验：提取笔记列表
- 使用 `evaluate_script` 工具在小红书页面执行 JS 脚本，成功提取了笔记的标题、作者、点赞数、链接等信息。
- 数据以 JSON 格式返回。

### 关键发现：MCP 返回数据会占用模型上下文

**数据流对比**：

| 模式 | 数据流向 | 是否占用模型上下文 |
|------|---------|-------------------|
| **插件 (Human)** | 浏览器执行 → localStorage → 用户点击下载 → 本地文件 | ❌ 不占用 |
| **MCP (Agent)** | 浏览器执行 → DevTools Protocol → 返回到对话 → 进入上下文 | ✅ **占用** |

### 影响
1.  **小数据量**（几十条记录）：影响不大，可以直接返回到对话中处理。
2.  **大数据量**（几百、几千条）：会快速消耗上下文窗口，导致对话质量下降或无法继续。

### 大数据量的优化策略

**方案一：浏览器端直接下载**
```javascript
// 在 evaluate_script 中直接触发文件下载
const blob = new Blob([JSON.stringify(notes)], {type: 'application/json'});
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = 'notes.json';
a.click();
// 数据直接到用户硬盘，不经过模型上下文
```

**方案二：分批提取，逐批写入文件**
- Agent 每次只提取一小批数据，立即写入本地文件，然后清空返回值。
- 避免大量数据同时堆积在上下文中。

### 结论
- 对于大规模数据采集任务，**插件模式（localStorage + 下载）反而更高效**，因为数据不经过模型。
- MCP 模式更适合**交互式探索**和**小批量精准提取**，而非大规模批量爬取。

## 5. 架构思考：Cursor + MCP 的定位与局限

### 本质认知

**Cursor + MCP 模式** 本质上是把 Cursor 当作一个**对话式 Agent** 在使用：
- 和直接在 Claude 官网聊天类似，只是多了 MCP 工具来操作浏览器。
- 查询结果返回给大模型，再由模型决定下一步。

### 优势

1.  **文件系统访问**：Cursor 有 Sandbox 和文件读写能力，可以将数据沉淀为本地文档/代码。原生 Claude 网页版做不到。
2.  **交互式探索**：适合边做边调整，灵活应对各种临时情况。
3.  **低开发成本**：不需要写代码，直接对话即可完成任务。

### 局限

1.  **无 API，无法全自动化**：
    - Claude 有 API，可以被代码调用，实现定时任务、无人值守。
    - 但 Cursor 本质是一个对话界面，**没有 API**，每次都需要人工发起对话。
    - 无法实现"固化流程 → 自动执行"的生产级自动化。

2.  **人工成本**：
    - 即使流程已经跑通，每次执行仍需要人工"陪聊"。
    - 对于重复性任务，效率较低。

### 架构对比

```
┌─────────────────────────────────────────────────────────────────┐
│                     Cursor + MCP 模式                            │
├─────────────────────────────────────────────────────────────────┤
│  [人类] ←→ [Cursor 对话] ←→ [Claude] ←→ [MCP] ←→ [浏览器]        │
│     ↑                                                           │
│  必须有人在这里手动发起每一轮对话                                   │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                   全自动化模式 (需自建)                           │
├─────────────────────────────────────────────────────────────────┤
│  [定时任务] → [脚本调用 Claude API] → [Playwright] → [浏览器]     │
│                       ↓                                         │
│                 数据写入文件/数据库                               │
│                 无人值守，完全自动                                │
└─────────────────────────────────────────────────────────────────┘
```

### 适用场景总结

| 场景 | 推荐方案 |
|------|---------|
| **探索、调试、临时任务** | ✅ Cursor + MCP |
| **固化流程、定时执行、批量生产** | ❌ 需自建 (Claude API + Playwright) |
| **一次性数据提取** | ✅ Cursor + MCP |
| **每日/每周自动采集** | ❌ 需自建自动化系统 |

### 如果要实现全自动化

需要自己搭建代码系统，大致架构：

```python
# 伪代码示意
from anthropic import Claude
from playwright import sync_playwright

def auto_extract_notes():
    # 1. Playwright 控制浏览器（复用已登录的 user-data-dir）
    with sync_playwright() as p:
        browser = p.chromium.launch_persistent_context(user_data_dir="./chrome-profile")
        page = browser.new_page()
        page.goto("https://www.xiaohongshu.com/explore")
        
        # 2. 提取数据
        notes = page.evaluate("() => { /* 提取逻辑 */ }")
        
        # 3. (可选) 用 Claude API 做智能解析
        # 4. 存储结果
        save_to_file(notes)

# 定时执行
schedule.every().day.at("09:00").do(auto_extract_notes)
```

## 6. 当前推荐工作流

### 首次设置
1.  直接通过 MCP 工具（如 `new_page`）启动 Chrome 并打开目标网站。
2.  在 MCP 控制的窗口中**手动完成一次登录**（处理验证码、二次验证等）。
3.  登录成功后，MCP 即可进行后续自动化操作。

### 后续使用
- 直接调用 MCP 工具，登录态会自动复用。
- 无需每次都手动登录。

### 清理
- 完成所有任务后，关闭 MCP 的 Chrome 窗口。
- 如有需要，使用 `pkill "Google Chrome"` 清理所有残留进程。

## 7. Chrome DevTools MCP evaluate_script 返回格式

### 发现

Chrome DevTools MCP 的 `evaluate_script` 工具返回的**不是纯 JSON**，而是 **Markdown 格式的文本**。

### 返回格式示例

```json
{
  "content": [{
    "type": "text",
    "text": "# evaluate_script response\nScript ran on page and returned:\n```json\n\"{\\\"loggedIn\\\":true,\\\"reason\\\":\\\"检测到用户信息元素\\\"}\"\n```"
  }]
}
```

### 解析策略

1. **提取 Markdown 中的 JSON**：
   ```javascript
   const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
   if (jsonMatch) {
     jsonText = jsonMatch[1].trim();
   }
   ```

2. **处理双重转义**：
   - 脚本返回 `JSON.stringify(status)`（已经是 JSON 字符串）
   - Chrome MCP 又把它包装成 Markdown，并再次转义
   - 需要解析两次：`JSON.parse(JSON.parse(jsonText))`

3. **最佳实践**：
   - 脚本直接返回 JSON 字符串：`return JSON.stringify({ ... })`
   - 解析时先提取 Markdown 中的内容
   - 如果解析结果是字符串，再解析一次

### 代码示例

```javascript
// 脚本返回 JSON 字符串
const checkScript = `() => {
  const status = { loggedIn: true, reason: "..." };
  return JSON.stringify(status);  // 返回字符串
}`;

// 解析返回
const result = await callChromeTool("evaluate_script", { function: checkScript });
const resultText = result.content?.[0]?.text;

// 提取 Markdown 中的 JSON
const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
let jsonText = jsonMatch ? jsonMatch[1].trim() : resultText;

// 解析（可能是双重转义）
let parsed = JSON.parse(jsonText);
if (typeof parsed === 'string') {
  parsed = JSON.parse(parsed);  // 再解析一次
}
```

---
*最后更新: 2025-12-10 (新增：Chrome MCP evaluate_script 返回格式解析经验)*
