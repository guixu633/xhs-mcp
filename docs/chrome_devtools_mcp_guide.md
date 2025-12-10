# Chrome DevTools MCP 工具指南

本指南详细介绍了 Chrome DevTools Model Context Protocol (MCP) 工具集的功能。这些工具主要用于浏览器自动化、测试、数据抓取和调试。

## 1. 页面导航与管理 (Navigation & Management)
用于控制浏览器的标签页和窗口状态。

- **`new_page`**
  - **功能**: 打开一个新的浏览器标签页并加载指定的 URL。
  - **场景**: 开始一个新的任务会话。

- **`navigate_page`**
  - **功能**: 控制当前活动页面的跳转。
  - **参数**: 支持 URL 跳转，以及 `back` (后退)、`forward` (前进)、`reload` (刷新)。
  - **场景**: 模拟用户点击链接或浏览历史记录。

- **`list_pages`**
  - **功能**: 列出所有打开的标签页（包括索引 `pageIdx` 和标题）。
  - **场景**: 查找目标页面，准备切换上下文。

- **`select_page`**
  - **功能**: 切换当前“活动”的标签页。
  - **注意**: 后续的交互操作（点击、截图等）都将作用于此页面。

- **`close_page`**
  - **功能**: 关闭指定的标签页。

- **`resize_page`**
  - **功能**: 调整当前页面窗口的宽和高。
  - **场景**: 测试响应式布局，或确保截图尺寸统一。

## 2. 页面交互 (Interaction)
模拟用户在网页上的具体操作。

- **`take_snapshot` (核心工具)**
  - **功能**: 获取当前页面的结构快照（Accessibility Tree）。
  - **重要性**: 它为每个元素分配唯一的 `uid`。**所有后续的交互（点击、输入）都必须依赖此 `uid`。**

- **`click`**
  - **功能**: 点击指定元素。支持单击和双击。
  - **依赖**: 需要通过 `take_snapshot` 获取目标元素的 `uid`。

- **`fill`**
  - **功能**: 在输入框填写文本，或选择下拉菜单选项。

- **`fill_form`**
  - **功能**: 批量填写表单。
  - **场景**: 注册、登录、提交复杂数据。

- **`press_key`**
  - **功能**: 模拟键盘按键组合（如 `Enter`, `Control+A`）。
  - **场景**: 触发快捷键，或操作无法通过 `fill` 交互的游戏/Canvas 元素。

- **`hover`**
  - **功能**: 鼠标悬停。
  - **场景**: 触发下拉菜单、Tooltips 提示框。

- **`drag`**
  - **功能**: 拖拽元素到另一位置。

- **`upload_file`**
  - **功能**: 通过文件选择器上传本地文件。

- **`handle_dialog`**
  - **功能**: 处理浏览器原生弹窗 (`alert`, `confirm`, `prompt`)。
  - **操作**: 接受 (accept) 或 拒绝 (dismiss)，并可输入文本。

## 3. 信息获取与视觉 (Inspection & Vision)
用于获取页面数据或视觉状态。

- **`take_screenshot`**
  - **功能**: 截图。支持全屏或仅截取特定元素。

- **`wait_for`**
  - **功能**: 等待特定文本出现在页面上。
  - **场景**: 处理 AJAX 加载、动态渲染的内容，防止操作过快导致失败。

- **`evaluate_script`**
  - **功能**: 在页面上下文中执行自定义 JavaScript。
  - **场景**: 获取复杂的 DOM 属性、操作 `localStorage`、调用页面内的全局函数。

## 4. 调试与分析 (Debugging & Analysis)
深入分析网页运行情况，适合开发者使用。

- **`list_console_messages`**
  - **功能**: 获取控制台日志 (Log, Warn, Error)。
  - **场景**: 检查页面是否有报错，或抓取页面打印的调试信息。

- **`list_network_requests`**
  - **功能**: 列出页面发出的所有网络请求 (XHR, Fetch, CSS, Images)。
  - **场景**: 分析 API 调用，抓取后台数据接口。

- **`get_network_request` / `get_console_message`**
  - **功能**: 获取特定请求或日志的详细信息。

## 5. 高级模拟与性能 (Simulation & Performance)
测试特定环境下的表现。

- **`emulate`**
  - **功能**: 模拟特殊环境参数。
  - **支持**: 地理位置 (经纬度)、网络条件 (3G/4G/Offline)、CPU 降频。

- **`performance_start_trace` / `performance_stop_trace`**
  - **功能**: 记录并导出性能分析数据。
  - **场景**: 优化页面加载速度 (LCP, FCP)。

- **`performance_analyze_insight`**
  - **功能**: 针对特定性能指标提供深入分析。
