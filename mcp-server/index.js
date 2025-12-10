/**
 * 小红书 MCP Server
 * 
 * 提供以下 Tools:
 * - fetch_homepage_notes: 获取首页笔记列表
 * - fetch_note_detail: 获取笔记详情
 * - read_results: 读取已提取的数据
 * 
 * 依赖: ../extension/core.js (共享的数据解析逻辑)
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRequire } from 'module';

// 兼容 CommonJS 模块导入
const require = createRequire(import.meta.url);
const XHSCore = require('../extension/core.js');

// 数据存储路径
const OUTPUT_DIR = './output';

// 创建 Server 实例
const server = new Server(
  {
    name: "xiaohongshu-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 注册 Tool 列表
server.setRequestHandler("tools/list", async () => {
  return {
    tools: [
      {
        name: "fetch_homepage_notes",
        description: "打开小红书首页，提取推荐笔记列表。数据会保存到文件，返回文件路径和笔记数量。",
        inputSchema: {
          type: "object",
          properties: {
            scroll_times: {
              type: "number",
              description: "滚动次数，用于加载更多笔记（默认 3 次）"
            },
            output_file: {
              type: "string",
              description: "输出文件名（默认 homepage_notes.jsonl）"
            }
          },
          required: []
        }
      },
      {
        name: "fetch_note_detail",
        description: "获取指定笔记的详细信息，包括正文、图片、评论等。",
        inputSchema: {
          type: "object",
          properties: {
            note_id: {
              type: "string",
              description: "笔记 ID（从 URL 或列表中获取）"
            },
            include_comments: {
              type: "boolean",
              description: "是否提取评论（默认 true）"
            }
          },
          required: ["note_id"]
        }
      },
      {
        name: "read_results",
        description: "按行读取已提取的数据文件，避免大数据量占用上下文。",
        inputSchema: {
          type: "object",
          properties: {
            file_path: {
              type: "string",
              description: "数据文件路径"
            },
            start_line: {
              type: "number",
              description: "起始行号（从 0 开始，默认 0）"
            },
            limit: {
              type: "number",
              description: "读取行数（默认 10）"
            }
          },
          required: ["file_path"]
        }
      },
      {
        name: "get_status",
        description: "获取 MCP Server 状态，包括浏览器是否运行、登录状态、已提取的文件列表等。",
        inputSchema: {
          type: "object",
          properties: {},
          required: []
        }
      }
    ]
  };
});

// 处理 Tool 调用
server.setRequestHandler("tools/call", async (request) => {
  const { name, arguments: args } = request.params;
  
  switch (name) {
    case "fetch_homepage_notes":
      return await handleFetchHomepageNotes(args);
    
    case "fetch_note_detail":
      return await handleFetchNoteDetail(args);
    
    case "read_results":
      return await handleReadResults(args);
    
    case "get_status":
      return await handleGetStatus();
    
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

// ========== Tool 实现 ==========

async function handleFetchHomepageNotes(args) {
  // TODO: 实现浏览器控制和数据提取
  // 1. 启动/连接浏览器
  // 2. 打开小红书首页
  // 3. 滚动加载更多
  // 4. 提取数据（使用 XHSCore.parseNotesFromFeeds）
  // 5. 保存到文件
  // 6. 返回结果摘要
  
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          success: false,
          message: "TODO: 功能待实现",
          hint: "需要集成 Puppeteer 控制浏览器"
        }, null, 2)
      }
    ]
  };
}

async function handleFetchNoteDetail(args) {
  // TODO: 实现笔记详情提取
  
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          success: false,
          message: "TODO: 功能待实现",
          note_id: args.note_id
        }, null, 2)
      }
    ]
  };
}

async function handleReadResults(args) {
  // TODO: 实现文件读取
  const { file_path, start_line = 0, limit = 10 } = args;
  
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          success: false,
          message: "TODO: 功能待实现",
          file_path,
          start_line,
          limit
        }, null, 2)
      }
    ]
  };
}

async function handleGetStatus() {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          server_name: "xiaohongshu-mcp-server",
          version: "1.0.0",
          status: "running",
          browser_connected: false,
          logged_in: false,
          output_dir: OUTPUT_DIR,
          core_version: "XHSCore loaded: " + (typeof XHSCore !== 'undefined'),
          available_methods: XHSCore ? Object.keys(XHSCore) : []
        }, null, 2)
      }
    ]
  };
}

// ========== 启动 Server ==========

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 Xiaohongshu MCP Server is running...");
}

main().catch(console.error);
