/**
 * 小红书 MCP Server
 * 
 * 架构：MCP 套娃
 * [Cursor] --MCP--> [XHS MCP Server] --MCP Client--> [Chrome DevTools MCP] --> [Chrome]
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// 获取当前文件目录
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 引入 Core 模块
const require = createRequire(import.meta.url);
const XHSCore = require('../extension/core.js');

// ========== Chrome DevTools MCP Client ==========

let chromeClient = null;
let chromeTransport = null;

/**
 * 连接到 Chrome DevTools MCP
 */
async function connectToChromeMCP() {
  if (chromeClient) {
    return chromeClient;
  }

  // 创建 transport（SDK 会自动 spawn 进程）
  chromeTransport = new StdioClientTransport({
    command: "npx",
    args: ["-y", "chrome-devtools-mcp@latest"],
  });

  // 创建 client
  chromeClient = new Client(
    {
      name: "xhs-mcp-client",
      version: "1.0.0",
    },
    {
      capabilities: {},
    }
  );

  // 连接
  await chromeClient.connect(chromeTransport);

  return chromeClient;
}

/**
 * 调用 Chrome MCP 的工具
 */
async function callChromeTool(toolName, args = {}) {
  const client = await connectToChromeMCP();
  
  const result = await client.callTool({
    name: toolName,
    arguments: args,
  });
  
  return result;
}

// ========== XHS MCP Server ==========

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
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "echo",
        description: "Echo 测试工具，返回输入的内容。",
        inputSchema: {
          type: "object",
          properties: {
            message: { type: "string", description: "要回显的消息" }
          },
          required: ["message"]
        }
      },
      {
        name: "open_xiaohongshu",
        description: "打开小红书主页。这会启动/连接到 Chrome 浏览器并导航到小红书。",
        inputSchema: {
          type: "object",
          properties: {},
          required: []
        }
      },
      {
        name: "check_login_status",
        description: "检查小红书登录状态。如果未登录，会返回提示信息，提醒用户去浏览器中手动登录。",
        inputSchema: {
          type: "object",
          properties: {},
          required: []
        }
      },
      {
        name: "fetch_homepage_notes",
        description: "获取小红书首页推荐笔记列表。会打开页面、滚动加载更多内容，然后提取笔记数据保存到文件。",
        inputSchema: {
          type: "object",
          properties: {
            scroll_times: {
              type: "number",
              description: "滚动次数，用于加载更多笔记（默认 3 次）"
            },
            output_file: {
              type: "string",
              description: "输出文件名（默认 notes_YYYY-MM-DD_HH-MM-SS.json）"
            }
          },
          required: []
        }
      },
      {
        name: "fetch_note_detail",
        description: "根据笔记 URL 爬取笔记详情，包括自动滚动展开评论区获取所有评论。",
        inputSchema: {
          type: "object",
          properties: {
            noteUrl: {
              type: "string",
              description: "笔记的完整 URL（例如：https://www.xiaohongshu.com/explore/69364727000000001e003f3b）"
            },
            max_scroll_time: {
              type: "number",
              description: "最大翻阅时间（秒），用于自动滚动加载评论（默认 60 秒）"
            },
            output_path: {
              type: "string",
              description: "保存数据的文件路径（相对路径或绝对路径，默认保存到 output/ 目录）"
            }
          },
          required: ["noteUrl"]
        }
      }
    ]
  };
});

// 处理 Tool 调用
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  
  switch (name) {
    case "echo": {
      const message = args?.message || "(empty)";
      return {
        content: [{ type: "text", text: `🔊 Echo: ${message}` }]
      };
    }
    
    case "open_xiaohongshu": {
      try {
        // 调用 Chrome MCP 打开小红书
        const result = await callChromeTool("new_page", {
          url: "https://www.xiaohongshu.com/explore"
        });
        
        return {
          content: [{
            type: "text",
            text: `✅ 已打开小红书主页！\n\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error) {
        console.error("[XHS] Error:", error);
        return {
          content: [{
            type: "text",
            text: `❌ 打开小红书失败: ${error.message}\n\nStack: ${error.stack}`
          }]
        };
      }
    }
    
    case "check_login_status": {
      try {
        // 简单粗暴：直接打开新的小红书页面
        const newPageResult = await callChromeTool("new_page", {
          url: "https://www.xiaohongshu.com/explore"
        });
        
        // 提取新打开的页面索引（用于后续关闭）
        let currentPageIdx = null;
        try {
          const pagesText = newPageResult.content?.[0]?.text || "";
          // 解析页面列表，找到刚打开的页面（通常是最后一个）
          const pageMatch = pagesText.match(/(\d+):\s+https:\/\/www\.xiaohongshu\.com\/explore\s+\[selected\]/);
          if (pageMatch) {
            currentPageIdx = parseInt(pageMatch[1]);
          }
        } catch (e) {
          // 忽略解析错误
        }
        
        // 等待页面加载
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // 执行脚本检测登录状态并提取用户信息（返回 JSON 字符串）
        const checkScript = `() => {
          // 1. 检查是否有登录弹窗（未登录的明显标志）
          const loginModal = document.querySelector('.login-modal.reds-modal-open, [class*="login-modal"][class*="open"]');
          
          // 2. 检查 URL 是否跳转到登录页
          const isLoginPage = window.location.href.includes('/login');
          
          // 3. 尝试从 __INITIAL_STATE__ 获取用户信息（最可靠的方式）
          let userInfo = null;
          let userId = null;
          let userName = null;
          let isLoggedInFromState = false;
          
          try {
            if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.user) {
              const userState = window.__INITIAL_STATE__.user;
              
              // 检查登录状态：state.user.loggedIn._value
              if (userState.loggedIn && userState.loggedIn._value === true) {
                isLoggedInFromState = true;
              }
              
              // 获取用户信息：state.user.userInfo._value
              if (userState.userInfo && userState.userInfo._value) {
                const userData = userState.userInfo._value;
                userId = userData.userId || userData.id || userData.user_id || null;
                userName = userData.nickname || userData.nickName || userData.name || userData.username || null;
                
                // 关键：只有存在真实的昵称（nickname）才认为是已登录
                // 未登录时只有临时 guest userId，没有 nickname
                if (userId && userName) {
                  isLoggedInFromState = true;
                  userInfo = userData;
                }
              }
            }
          } catch (e) {
            // 忽略访问错误
          }
          
          // 4. 检查导航栏中的"我"链接（备用检测方式）
          const navLinks = Array.from(document.querySelectorAll('nav a, header a, [class*="nav"] a'));
          const myLinkInNav = navLinks.find(a => {
            const text = a.textContent.trim();
            return text === '我' || text === '我的';
          });
          
          let status;
          
          // 优先检查登录弹窗（最可靠的未登录标志）
          if (loginModal && loginModal.offsetParent !== null) {
            status = { 
              loggedIn: false, 
              reason: "检测到登录弹窗",
              userId: null,
              userName: null
            };
          } 
          // 检查是否在登录页面
          else if (isLoginPage) {
            status = { 
              loggedIn: false, 
              reason: "当前在登录页面",
              userId: null,
              userName: null
            };
          }
          // 检查 __INITIAL_STATE__ 中的用户信息
          else if (userId) {
            // 有 userId，检查是否有真实的昵称
            if (userName) {
              // 有 userId 和 nickname = 真正登录
              status = { 
                loggedIn: true, 
                reason: "检测到用户ID和昵称",
                userId: userId,
                userName: userName
              };
            } else {
              // 只有 userId 没有 nickname = 临时用户（未登录）
              status = { 
                loggedIn: false, 
                reason: "检测到临时用户ID，但没有真实昵称（未登录）",
                userId: userId,
                userName: null
              };
            }
          }
          // 检查导航栏"我"链接（备用）
          else if (myLinkInNav) {
            // 尝试从链接中提取用户ID
            const userIdMatch = myLinkInNav.href.match(/\\/user\\/profile\\/([a-zA-Z0-9]+)/);
            status = { 
              loggedIn: true, 
              reason: "导航栏有'我'的链接",
              userId: userIdMatch ? userIdMatch[1] : null,
              userName: null
            };
          }
          // 默认未登录（保守策略）
          else {
            status = { 
              loggedIn: false, 
              reason: "未检测到任何用户信息",
              userId: null,
              userName: null
            };
          }
          
          // 返回 JSON 字符串
          return JSON.stringify(status);
        }`;
        
        const result = await callChromeTool("evaluate_script", {
          function: checkScript
        });
        
        // 解析结果
        let status;
        try {
          const resultText = result.content?.[0]?.text;
          
          if (!resultText) {
            throw new Error("无法获取结果文本");
          }
          
          // Chrome MCP 的 evaluate_script 返回的是 Markdown 格式
          // 需要从中提取 JSON（可能被 Markdown 包装，且可能是双重转义的字符串）
          let jsonText = resultText;
          
          // 如果包含 ```json 标记，提取其中的 JSON
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            // 如果没有 Markdown 包装，尝试直接查找 JSON 对象
            const jsonObjectMatch = resultText.match(/\{[\s\S]*\}/);
            if (jsonObjectMatch) {
              jsonText = jsonObjectMatch[0];
            }
          }
          
          // 解析 JSON（可能是双重转义的字符串）
          let parsed = JSON.parse(jsonText);
          
          // 如果解析出来的是字符串，说明是双重转义，需要再解析一次
          if (typeof parsed === 'string') {
            status = JSON.parse(parsed);
          } else {
            status = parsed;
          }
        } catch (e) {
          status = { 
            loggedIn: false, 
            reason: `解析错误: ${e.message}`
          };
        }
        
        // 根据登录状态决定是否关闭页面
        if (status.loggedIn && currentPageIdx !== null) {
          // 已登录：关闭检测页面，保持浏览器整洁
          try {
            await callChromeTool("close_page", {
              pageIdx: currentPageIdx
            });
          } catch (e) {
            // 忽略关闭失败的错误
          }
        }
        // 未登录：保留页面，方便用户快速登录
        
        // 返回结果
        if (status.loggedIn) {
          const userInfoText = status.userId || status.userName 
            ? `\n\n用户信息：\n${status.userId ? `- 用户ID: ${status.userId}` : ''}\n${status.userName ? `- 昵称: ${status.userName}` : ''}`
            : '';
          
          return {
            content: [{
              type: "text",
              text: `✅ 登录状态：已登录\n\n原因：${status.reason}${userInfoText}\n\n（检测页面已自动关闭）`
            }]
          };
        } else {
          return {
            content: [{
              type: "text",
              text: `⚠️ 登录状态：未登录\n\n原因：${status.reason || '未知'}\n\n请前往浏览器中打开的小红书页面手动登录，登录完成后可以再次调用此工具确认。\n\n（检测页面已保留，方便您登录）`
            }],
            isError: true
          };
        }
      } catch (error) {
        console.error("[XHS] Error:", error);
        return {
          content: [{
            type: "text",
            text: `❌ 检查登录状态失败: ${error.message}\n\n请确保已先调用 open_xiaohongshu 打开小红书页面。\n\n错误详情: ${error.stack}`
          }],
          isError: true
        };
      }
    }
    
    case "fetch_homepage_notes": {
      try {
        const scrollTimes = args?.scroll_times || 3;
        
        // 1. 打开小红书主页
        await callChromeTool("new_page", {
          url: "https://www.xiaohongshu.com/explore"
        });
        
        // 等待页面加载
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // 2. 提取签名 URL 的脚本（在滚动过程中多次调用）
        // 注意：使用字符串方法代替正则表达式，避免模板字符串转义问题
        const extractSignedUrlsScript = `() => {
          const noteLinks = document.querySelectorAll('a[href*="/explore/"]');
          const signedUrls = {};
          
          Array.from(noteLinks).forEach(a => {
            const href = a.href;
            // 只获取带 xsec_token 签名的链接
            if (href.includes('xsec_token')) {
              // 使用字符串方法提取 noteId，避免正则表达式转义问题
              const exploreIndex = href.indexOf('/explore/');
              if (exploreIndex !== -1) {
                const startIndex = exploreIndex + 9; // '/explore/'.length = 9
                const endIndex = href.indexOf('?', startIndex);
                const noteId = endIndex !== -1 ? href.substring(startIndex, endIndex) : href.substring(startIndex);
                // 用 noteId 作为 key，避免重复
                if (noteId && !signedUrls[noteId]) {
                  signedUrls[noteId] = href;
                }
              }
            }
          });
          
          return JSON.stringify(signedUrls);
        }`;
        
        // 2.1 在滚动前先收集当前页面的签名 URL
        let allSignedUrls = {};
        
        // 调试：记录原始返回和解析过程
        let debugInfo = { rawResults: [], parseErrors: [] };
        
        const collectSignedUrls = async () => {
          try {
            const result = await callChromeTool("evaluate_script", {
              function: extractSignedUrlsScript
            });
            const resultText = result.content?.[0]?.text || "";
            
            // 调试：记录原始返回
            debugInfo.rawResults.push(resultText.substring(0, 500));
            
            let jsonText = resultText;
            
            const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
            if (jsonMatch) {
              jsonText = jsonMatch[1].trim();
            } else {
              const objectMatch = resultText.match(/\{[\s\S]*\}/);
              if (objectMatch) {
                jsonText = objectMatch[0];
              }
            }
            
            let parsed = JSON.parse(jsonText);
            if (typeof parsed === 'string') {
              parsed = JSON.parse(parsed);
            }
            
            // 合并到总的签名 URL 集合中
            if (typeof parsed === 'object') {
              Object.assign(allSignedUrls, parsed);
            }
          } catch (e) {
            // 调试：记录解析错误
            debugInfo.parseErrors.push(e.message);
          }
        };
        
        // 收集初始页面的签名 URL
        await collectSignedUrls();
        
        // 2.2 滚动加载更多笔记，每次滚动后都收集签名 URL
        for (let i = 0; i < scrollTimes; i++) {
          await callChromeTool("evaluate_script", {
            function: `() => window.scrollBy(0, 800)`
          });
          await new Promise(resolve => setTimeout(resolve, 2000)); // 等待内容加载
          
          // 每次滚动后收集签名 URL
          await collectSignedUrls();
        }
        
        // 3. 提取 feeds 数据（处理 Vue Proxy 对象）
        const extractScript = `() => {
          if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.feed) {
            const feedState = window.__INITIAL_STATE__.feed;
            let feeds = null;
            
            // 尝试访问 feeds（可能是 Vue Proxy）
            if (feedState.feeds) {
              // 如果是 Vue ref，访问 _value
              if (feedState.feeds._value) {
                feeds = feedState.feeds._value;
              } else if (feedState.feeds.value) {
                feeds = feedState.feeds.value;
              } else if (Array.isArray(feedState.feeds)) {
                feeds = feedState.feeds;
              } else {
                // 尝试直接访问（Proxy 可能支持）
                feeds = feedState.feeds;
              }
            }
            
            // 提取纯数据（避免循环引用）
            if (feeds && Array.isArray(feeds)) {
              const cleanFeeds = feeds.map(item => {
                // 提取 noteCard 数据
                const noteCard = item.noteCard?._value || item.noteCard?.value || item.noteCard || {};
                return {
                  id: item.id,
                  noteCard: {
                    id: noteCard.id || item.id,
                    displayTitle: noteCard.displayTitle || noteCard.title || '',
                    type: noteCard.type || 'normal',
                    cover: {
                      urlDefault: noteCard.cover?._value?.urlDefault || noteCard.cover?.urlDefault || noteCard.cover?.urlPre || '',
                      urlPre: noteCard.cover?.urlPre || ''
                    },
                    interactInfo: {
                      likedCount: noteCard.interactInfo?._value?.likedCount || noteCard.interactInfo?.likedCount || '0'
                    },
                    user: {
                      nickname: noteCard.user?._value?.nickname || noteCard.user?.nickname || noteCard.user?.nickName || '',
                      avatar: noteCard.user?._value?.avatar || noteCard.user?.avatar || ''
                    }
                  }
                };
              });
              return JSON.stringify(cleanFeeds);
            }
          }
          return JSON.stringify([]);
        }`;
        
        const extractResult = await callChromeTool("evaluate_script", {
          function: extractScript
        });
        
        // 解析返回的 feeds 数据
        let feedsData = [];
        try {
          const resultText = extractResult.content?.[0]?.text || "";
          let jsonText = resultText;
          
          // 提取 Markdown 中的 JSON
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            // 如果没有 Markdown 包装，尝试直接查找 JSON 数组
            const arrayMatch = resultText.match(/\[[\s\S]*\]/);
            if (arrayMatch) {
              jsonText = arrayMatch[0];
            }
          }
          
          // 解析（可能是双重转义）
          let parsed = JSON.parse(jsonText);
          if (typeof parsed === 'string') {
            feedsData = JSON.parse(parsed);
          } else if (Array.isArray(parsed)) {
            feedsData = parsed;
          } else {
            throw new Error(`返回的数据不是数组格式: ${typeof parsed}`);
          }
        } catch (e) {
          // 返回详细错误信息，包含原始返回的前 500 字符
          const resultText = extractResult.content?.[0]?.text || "";
          throw new Error(`解析 feeds 数据失败: ${e.message}\n\n原始返回前500字符:\n${resultText.substring(0, 500)}`);
        }
        
        // 4. 使用 Core 解析笔记列表
        const notes = XHSCore.parseNotesFromFeeds(feedsData);
        
        // 4.1 将签名 URL 合并到笔记数据中（使用滚动过程中收集的 allSignedUrls）
        notes.forEach(note => {
          if (allSignedUrls[note.id]) {
            note.noteUrl = allSignedUrls[note.id];
            note.hasSignedUrl = true;
          } else {
            note.hasSignedUrl = false;
          }
        });
        
        // 5. 保存到文件
        const outputDir = path.join(__dirname, 'output');
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = args?.output_file || `notes_${timestamp}.json`;
        const filePath = path.join(outputDir, filename);
        
        fs.writeFileSync(filePath, JSON.stringify(notes, null, 2), 'utf-8');
        
        // 6. 暂时不关闭页面，方便调试
        // try {
        //   const pagesResult = await callChromeTool("list_pages", {});
        //   const pagesText = pagesResult.content?.[0]?.text || "";
        //   const pageMatch = pagesText.match(/(\d+):\s+https:\/\/www\.xiaohongshu\.com\/explore\s+\[selected\]/);
        //   if (pageMatch) {
        //     await callChromeTool("close_page", {
        //       pageIdx: parseInt(pageMatch[1])
        //     });
        //   }
        // } catch (e) {
        //   // 忽略关闭失败
        // }
        
        // 调试信息：显示收集到的签名 URL 数量
        const signedUrlCount = Object.keys(allSignedUrls).length;
        const notesWithSignedUrl = notes.filter(n => n.hasSignedUrl).length;
        
        return {
          content: [{
            type: "text",
            text: `✅ 成功提取 ${notes.length} 条笔记\n\n` +
                  `📊 调试信息：\n` +
                  `- 收集到签名 URL: ${signedUrlCount} 个\n` +
                  `- 匹配到签名 URL 的笔记: ${notesWithSignedUrl} 条\n` +
                  `- 原始返回数量: ${debugInfo.rawResults.length} 次\n` +
                  `- 解析错误: ${debugInfo.parseErrors.length > 0 ? debugInfo.parseErrors.join('; ') : '无'}\n` +
                  `- 原始返回示例: ${debugInfo.rawResults[0] ? debugInfo.rawResults[0].substring(0, 200) : '无'}\n\n` +
                  `文件已保存到: ${filePath}\n\n` +
                  `（页面保留，可在浏览器控制台调试）`
          }]
        };
      } catch (error) {
        return {
          content: [{
            type: "text",
            text: `❌ 提取笔记失败: ${error.message}\n\n错误详情: ${error.stack}`
          }],
          isError: true
        };
      }
    }
    
    case "fetch_note_detail": {
      try {
        const noteUrl = args?.noteUrl;
        if (!noteUrl) {
          throw new Error("缺少必需参数: noteUrl");
        }
        
        const maxScrollTime = args?.max_scroll_time || 60; // 默认 60 秒
        const outputPath = args?.output_path;
        
        // 1. 提取笔记 ID
        const noteId = XHSCore.getNoteIdFromUrl(noteUrl);
        if (!noteId) {
          throw new Error(`无法从 URL 中提取笔记 ID: ${noteUrl}`);
        }
        
        // 2. 打开笔记详情页
        await callChromeTool("new_page", {
          url: noteUrl
        });
        
        // 等待页面加载
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // 3. 提取笔记详情（从 __INITIAL_STATE__）
        const extractDetailScript = `() => {
          if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note) {
            const noteState = window.__INITIAL_STATE__.note;
            const noteDetailMap = noteState.noteDetailMap?._value || noteState.noteDetailMap?.value || noteState.noteDetailMap || {};
            
            // 提取指定笔记的详情
            const noteId = "${noteId}";
            const noteData = noteDetailMap[noteId];
            
            if (noteData) {
              const note = noteData.note?._value || noteData.note?.value || noteData.note || {};
              const user = note.user?._value || note.user?.value || note.user || {};
              const interactInfo = note.interactInfo?._value || note.interactInfo?.value || note.interactInfo || {};
              const imageList = note.imageList?._value || note.imageList?.value || note.imageList || [];
              const tagList = note.tagList?._value || note.tagList?.value || note.tagList || [];
              
              return JSON.stringify({
                id: noteId,
                title: note.title || note.displayTitle || '',
                desc: note.desc || '',
                type: note.type || 'normal',
                user: {
                  userId: user.userId || '',
                  nickname: user.nickname || user.nickName || '',
                  avatar: user.avatar || ''
                },
                interactInfo: {
                  likedCount: interactInfo.likedCount || '0',
                  collectedCount: interactInfo.collectedCount || '0',
                  commentCount: interactInfo.commentCount || '0',
                  shareCount: interactInfo.shareCount || '0'
                },
                images: Array.isArray(imageList) ? imageList.map(img => ({
                  url: img.urlDefault || img.url || '',
                  width: img.width || 0,
                  height: img.height || 0
                })) : [],
                video: note.video ? {
                  url: note.video.media?.stream?.h264?.[0]?.masterUrl || '',
                  duration: note.video.duration || 0,
                  cover: note.video.cover?.urlDefault || ''
                } : null,
                tags: Array.isArray(tagList) ? tagList.map(tag => ({
                  id: tag.id || '',
                  name: tag.name || '',
                  type: tag.type || ''
                })) : [],
                time: note.time || '',
                ipLocation: note.ipLocation || ''
              });
            }
          }
          return JSON.stringify(null);
        }`;
        
        const detailResult = await callChromeTool("evaluate_script", {
          function: extractDetailScript
        });
        
        // 解析笔记详情（处理 Markdown 包装）
        let noteDetail = null;
        try {
          const resultText = detailResult.content?.[0]?.text || "";
          let jsonText = resultText;
          
          // 提取 Markdown 中的 JSON
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            // 如果没有 Markdown 包装，尝试直接查找 JSON
            const objectMatch = resultText.match(/\{[\s\S]*\}/);
            if (objectMatch) {
              jsonText = objectMatch[0];
            }
          }
          
          // 解析（可能是双重转义）
          let parsed = JSON.parse(jsonText);
          if (typeof parsed === 'string') {
            noteDetail = JSON.parse(parsed);
          } else {
            noteDetail = parsed;
          }
        } catch (e) {
          const resultText = detailResult.content?.[0]?.text || "";
          throw new Error(`解析笔记详情失败: ${e.message}\n\n原始返回前500字符:\n${resultText.substring(0, 500)}`);
        }
        
        if (!noteDetail) {
          throw new Error("未能提取到笔记详情，请确认 URL 是否正确");
        }
        
        // 4. 使用 Core 解析笔记详情
        const parsedDetail = XHSCore.parseNoteDetail(noteId, { [noteId]: { note: noteDetail } });
        if (!parsedDetail) {
          throw new Error("解析笔记详情失败");
        }
        
        // 5. 立即提取初始评论（页面加载时默认会加载一些评论）
        const extractInitialCommentsScript = `() => {
          const noteId = "${noteId}";
          let commentsArray = null;
          
          // 方法1：尝试从 noteDetailMap[noteId].comments 获取（插件优先使用的方式）
          if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note) {
            const noteState = window.__INITIAL_STATE__.note;
            const noteDetailMap = noteState.noteDetailMap?._value || noteState.noteDetailMap?.value || noteState.noteDetailMap || {};
            const noteData = noteDetailMap[noteId];
            
            if (noteData) {
              let commentsData = noteData.comments?._value || noteData.comments?.value || noteData.comments;
              
              // 适配不同的数据结构：list、comments、或直接是数组
              if (commentsData) {
                commentsArray = commentsData.list || commentsData.comments || 
                               (Array.isArray(commentsData) ? commentsData : []);
              }
            }
          }
          
          // 方法2：如果方法1失败，尝试从 comment.commentsMap 获取
          if (!commentsArray || commentsArray.length === 0) {
            if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.comment) {
              const commentState = window.__INITIAL_STATE__.comment;
              const commentsMap = commentState.commentsMap?._value || commentState.commentsMap?.value || commentState.commentsMap || {};
              const commentsData = commentsMap[noteId];
              
              if (commentsData) {
                commentsArray = commentsData.list || commentsData.comments || 
                               (Array.isArray(commentsData) ? commentsData : []);
              }
            }
          }
          
          // 方法3：如果前两种都失败，尝试从 note.commentsMap 获取（备用方案）
          if (!commentsArray || commentsArray.length === 0) {
            if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note) {
              const noteState = window.__INITIAL_STATE__.note;
              const commentsMap = noteState.commentsMap?._value || noteState.commentsMap?.value || noteState.commentsMap || {};
              const commentsData = commentsMap[noteId];
              
              if (commentsData) {
                const data = commentsData.comments?._value || commentsData.comments?.value || commentsData.comments;
                commentsArray = data?.list || data?.comments || 
                               (Array.isArray(data) ? data : []);
              }
            }
          }
          
          if (commentsArray && Array.isArray(commentsArray) && commentsArray.length > 0) {
            return JSON.stringify(commentsArray.map(comment => {
              const userInfo = comment.userInfo?._value || comment.userInfo?.value || comment.userInfo || {};
              const subComments = comment.subComments?._value || comment.subComments?.value || comment.subComments || [];
              
              return {
                id: comment.id || '',
                content: comment.content || '',
                userInfo: {
                  userId: userInfo.userId || '',
                  nickname: userInfo.nickname || userInfo.nickName || '',
                  image: userInfo.image || userInfo.avatar || ''
                },
                likeCount: comment.likeCount || 0,
                createTime: comment.createTime || '',
                ipLocation: comment.ipLocation || '',
                subComments: Array.isArray(subComments) ? subComments.map(sub => {
                  const subUserInfo = sub.userInfo?._value || sub.userInfo?.value || sub.userInfo || {};
                  const targetUser = sub.targetComment?.userInfo?._value || sub.targetComment?.userInfo?.value || sub.targetComment?.userInfo || {};
                  return {
                    id: sub.id || '',
                    content: sub.content || '',
                    userInfo: {
                      userId: subUserInfo.userId || '',
                      nickname: subUserInfo.nickname || subUserInfo.nickName || '',
                      image: subUserInfo.image || subUserInfo.avatar || ''
                    },
                    targetComment: {
                      userInfo: {
                        nickname: targetUser.nickname || targetUser.nickName || ''
                      }
                    },
                    likeCount: sub.likeCount || 0,
                    createTime: sub.createTime || '',
                    ipLocation: sub.ipLocation || ''
                  };
                }) : [],
                subCommentCount: comment.subCommentCount || 0,
                subCommentHasMore: comment.subCommentHasMore || false
              };
            }));
          }
          return JSON.stringify([]);
        }`;
        
        const initialCommentsResult = await callChromeTool("evaluate_script", {
          function: extractInitialCommentsScript
        });
        
        // 解析初始评论
        let allComments = [];
        try {
          const resultText = initialCommentsResult.content?.[0]?.text || "";
          let jsonText = resultText;
          
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            const arrayMatch = resultText.match(/\[[\s\S]*\]/);
            if (arrayMatch) {
              jsonText = arrayMatch[0];
            }
          }
          
          let parsed = JSON.parse(jsonText);
          if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
          }
          
          if (Array.isArray(parsed) && parsed.length > 0) {
            allComments = XHSCore.parseCommentsFromState(parsed);
          }
        } catch (e) {
          // 初始评论提取失败不影响后续流程
          console.error("提取初始评论失败:", e.message);
        }
        
        // 6. 自动滚动展开评论区并提取更多评论（如果 max_scroll_time 为 0，跳过滚动）
        if (maxScrollTime > 0) {
          // 6.1 滚动加载更多评论（按照插件逻辑）
          const scrollStartTime = Date.now();
          const scrollWaitTime = 1500; // 每次滚动后等待时间
          let lastScrollHeight = 0;
          let noChangeCount = 0;
          
          // 获取初始滚动高度
          const getScrollHeightResult = await callChromeTool("evaluate_script", {
            function: `() => {
              const container = document.querySelector('.note-scroller') || document.documentElement;
              return container ? container.scrollHeight : 0;
            }`
          });
          
          try {
            const heightText = getScrollHeightResult.content?.[0]?.text || "0";
            const heightMatch = heightText.match(/(\d+)/);
            lastScrollHeight = heightMatch ? parseInt(heightMatch[1]) : 0;
          } catch (e) {
            lastScrollHeight = 0;
          }
          
          // 滚动循环（按照插件逻辑：检测 scrollHeight 变化）
          while (noChangeCount < 3 && Date.now() - scrollStartTime < maxScrollTime * 1000) {
            // 滚动到底部
            await callChromeTool("evaluate_script", {
              function: `() => {
                const container = document.querySelector('.note-scroller') || document.documentElement;
                if (container) {
                  container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
                  return container.scrollHeight;
                }
                return 0;
              }`
            });
            
            // 等待内容加载
            await new Promise(resolve => setTimeout(resolve, scrollWaitTime));
            
            // 检查是否有新内容加载
            const checkHeightResult = await callChromeTool("evaluate_script", {
              function: `() => {
                const container = document.querySelector('.note-scroller') || document.documentElement;
                return container ? container.scrollHeight : 0;
              }`
            });
            
            try {
              const heightText = checkHeightResult.content?.[0]?.text || "0";
              const heightMatch = heightText.match(/(\d+)/);
              const newScrollHeight = heightMatch ? parseInt(heightMatch[1]) : 0;
              
              if (newScrollHeight > lastScrollHeight) {
                // 有新内容加载
                lastScrollHeight = newScrollHeight;
                noChangeCount = 0;
              } else {
                // 没有新内容
                noChangeCount++;
              }
            } catch (e) {
              noChangeCount++;
            }
          }
          
          // 6.2 展开所有子评论（按照插件逻辑）
          const expandStartTime = Date.now();
          const maxExpandRounds = 10;
          let totalExpanded = 0;
          
          for (let round = 0; round < maxExpandRounds; round++) {
            // 查找所有展开按钮（按照插件的选择器）
            const expandResult = await callChromeTool("evaluate_script", {
              function: `() => {
                const selector = '.reply-container .show-more, .reply-container .more-content, div[class*="show-more"]';
                const buttons = document.querySelectorAll(selector);
                const visibleButtons = Array.from(buttons).filter(btn => btn.offsetParent !== null);
                
                // 点击所有可见按钮
                visibleButtons.forEach(btn => {
                  try {
                    btn.click();
                  } catch (e) {}
                });
                
                return visibleButtons.length;
              }`
            });
            
            try {
              const countText = expandResult.content?.[0]?.text || "0";
              const countMatch = countText.match(/(\d+)/);
              const clickedCount = countMatch ? parseInt(countMatch[1]) : 0;
              
              if (clickedCount === 0) {
                // 没有更多按钮了
                break;
              }
              
              totalExpanded += clickedCount;
              
              // 等待展开内容加载
              await new Promise(resolve => setTimeout(resolve, 1500));
              
              // 如果超过最大滚动时间，停止
              if (Date.now() - scrollStartTime >= maxScrollTime * 1000) {
                break;
              }
            } catch (e) {
              break;
            }
          }
          
          // 6.3 滚动和展开完成后，再次提取评论（可能加载了更多评论和子评论）
          // 等待一下让展开的内容加载完成
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        
        // 7. 最终提取评论（如果进行了滚动，这里会提取到更多评论；如果跳过了滚动，这里就是初始评论）
        const existingCommentIds = new Set(allComments.map(c => c.id)); // 已提取的评论 ID
        
        // 7.1 从 State 提取评论（按照插件逻辑：先尝试 noteDetailMap，再尝试 comment.commentsMap）
        const extractCommentsFromStateScript = `() => {
            const noteId = "${noteId}";
            let commentsArray = null;
            
            // 方法1：尝试从 noteDetailMap[noteId].comments 获取（插件优先使用的方式）
            if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note) {
              const noteState = window.__INITIAL_STATE__.note;
              const noteDetailMap = noteState.noteDetailMap?._value || noteState.noteDetailMap?.value || noteState.noteDetailMap || {};
              const noteData = noteDetailMap[noteId];
              
              if (noteData) {
                let commentsData = noteData.comments?._value || noteData.comments?.value || noteData.comments;
                
                // 适配不同的数据结构：list、comments、或直接是数组
                if (commentsData) {
                  commentsArray = commentsData.list || commentsData.comments || 
                                 (Array.isArray(commentsData) ? commentsData : []);
                }
              }
            }
            
            // 方法2：如果方法1失败，尝试从 comment.commentsMap 获取
            if (!commentsArray || commentsArray.length === 0) {
              if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.comment) {
                const commentState = window.__INITIAL_STATE__.comment;
                const commentsMap = commentState.commentsMap?._value || commentState.commentsMap?.value || commentState.commentsMap || {};
                const commentsData = commentsMap[noteId];
                
                if (commentsData) {
                  commentsArray = commentsData.list || commentsData.comments || 
                                 (Array.isArray(commentsData) ? commentsData : []);
                }
              }
            }
            
            // 方法3：如果前两种都失败，尝试从 note.commentsMap 获取（备用方案）
            if (!commentsArray || commentsArray.length === 0) {
              if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.note) {
                const noteState = window.__INITIAL_STATE__.note;
                const commentsMap = noteState.commentsMap?._value || noteState.commentsMap?.value || noteState.commentsMap || {};
                const commentsData = commentsMap[noteId];
                
                if (commentsData) {
                  const data = commentsData.comments?._value || commentsData.comments?.value || commentsData.comments;
                  commentsArray = data?.list || data?.comments || 
                                 (Array.isArray(data) ? data : []);
                }
              }
            }
            
            if (commentsArray && Array.isArray(commentsArray) && commentsArray.length > 0) {
                  return JSON.stringify(commentsArray.map(comment => {
                    const userInfo = comment.userInfo?._value || comment.userInfo?.value || comment.userInfo || {};
                    const subComments = comment.subComments?._value || comment.subComments?.value || comment.subComments || [];
                    
                    return {
                      id: comment.id || '',
                      content: comment.content || '',
                      userInfo: {
                        userId: userInfo.userId || '',
                        nickname: userInfo.nickname || userInfo.nickName || '',
                        image: userInfo.image || userInfo.avatar || ''
                      },
                      likeCount: comment.likeCount || 0,
                      createTime: comment.createTime || '',
                      ipLocation: comment.ipLocation || '',
                      subComments: Array.isArray(subComments) ? subComments.map(sub => {
                        const subUserInfo = sub.userInfo?._value || sub.userInfo?.value || sub.userInfo || {};
                        const targetUser = sub.targetComment?.userInfo?._value || sub.targetComment?.userInfo?.value || sub.targetComment?.userInfo || {};
                        return {
                          id: sub.id || '',
                          content: sub.content || '',
                          userInfo: {
                            userId: subUserInfo.userId || '',
                            nickname: subUserInfo.nickname || subUserInfo.nickName || '',
                            image: subUserInfo.image || subUserInfo.avatar || ''
                          },
                          targetComment: {
                            userInfo: {
                              nickname: targetUser.nickname || targetUser.nickName || ''
                            }
                          },
                          likeCount: sub.likeCount || 0,
                          createTime: sub.createTime || '',
                          ipLocation: sub.ipLocation || ''
                        };
                      }) : [],
                      subCommentCount: comment.subCommentCount || 0,
                      subCommentHasMore: comment.subCommentHasMore || false
                    };
                  }));
                }
              }
            }
            return JSON.stringify([]);
          }`;
          
        // 7.2 从 DOM 提取评论（滚动后可能加载的新评论）
        const extractCommentsFromDOMScript = `() => {
          const commentItems = document.querySelectorAll('.comment-item, .parent-comment');
          if (!commentItems || commentItems.length === 0) {
            return JSON.stringify([]);
          }
          
          const comments = [];
          commentItems.forEach((item, index) => {
            try {
              const userEl = item.querySelector('.author-wrapper, .user-info');
              const contentEl = item.querySelector('.content, .note-content');
              const metaEl = item.querySelector('.comment-interaction, .date');
              const avatarEl = item.querySelector('.avatar img, .user-avatar img');
              
              const id = item.dataset.id || item.getAttribute('id') || \`dom_comment_\${index}\`;
              const nickname = userEl?.querySelector('.name')?.textContent?.trim() || '匿名用户';
              const userIdLink = userEl?.querySelector('a')?.href || '';
              const userId = userIdLink.split('/').pop();
              const avatar = avatarEl?.src || '';
              const content = contentEl?.textContent?.trim() || '';
              const dateText = metaEl?.textContent?.trim() || '';
              const likeCount = item.querySelector('.like-wrapper .count')?.textContent?.trim() || '0';
              
              const subComments = [];
              const subCommentItems = item.querySelectorAll('.reply-container .reply-item, .sub-comment-item');
              subCommentItems.forEach((sub, subIndex) => {
                const subUserEl = sub.querySelector('.author-wrapper, .user-info');
                const subContentEl = sub.querySelector('.content');
                const subMetaEl = sub.querySelector('.date');
                
                subComments.push({
                  id: sub.dataset.id || \`\${id}_sub_\${subIndex}\`,
                  content: subContentEl?.textContent?.trim() || '',
                  user: {
                    userId: subUserEl?.querySelector('a')?.href?.split('/').pop() || '',
                    nickname: subUserEl?.querySelector('.name')?.textContent?.trim() || '匿名',
                    avatar: subUserEl?.querySelector('img')?.src || ''
                  },
                  replyTo: '',
                  likeCount: sub.querySelector('.like-wrapper .count')?.textContent?.trim() || '0',
                  createTime: subMetaEl?.textContent?.trim() || '',
                  ipLocation: ''
                });
              });
              
              comments.push({
                id: id,
                content: content,
                user: {
                  userId: userId,
                  nickname: nickname,
                  avatar: avatar
                },
                likeCount: likeCount,
                createTime: dateText,
                ipLocation: '',
                subComments: subComments,
                subCommentCount: subComments.length,
                subCommentHasMore: false,
                source: 'dom'
              });
            } catch (e) {
              // 忽略解析错误
            }
          });
          
          return JSON.stringify(comments);
        }`;
        
        // 7.3 提取 State 评论
        const stateCommentsResult = await callChromeTool("evaluate_script", {
          function: extractCommentsFromStateScript
        });
        
        // 7.4 提取 DOM 评论
        const domCommentsResult = await callChromeTool("evaluate_script", {
          function: extractCommentsFromDOMScript
        });
        
        // 解析 State 评论
        let stateComments = [];
        try {
          const resultText = stateCommentsResult.content?.[0]?.text || "";
          let jsonText = resultText;
          
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            const arrayMatch = resultText.match(/\[[\s\S]*\]/);
            if (arrayMatch) {
              jsonText = arrayMatch[0];
            }
          }
          
          let parsed = JSON.parse(jsonText);
          if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
          }
          
          if (Array.isArray(parsed)) {
            stateComments = XHSCore.parseCommentsFromState(parsed);
          }
        } catch (e) {
          console.error("解析 State 评论失败:", e.message);
        }
        
        // 解析 DOM 评论
        let domComments = [];
        try {
          const resultText = domCommentsResult.content?.[0]?.text || "";
          let jsonText = resultText;
          
          const jsonMatch = resultText.match(/```json\s*([\s\S]*?)\s*```/);
          if (jsonMatch) {
            jsonText = jsonMatch[1].trim();
          } else {
            const arrayMatch = resultText.match(/\[[\s\S]*\]/);
            if (arrayMatch) {
              jsonText = arrayMatch[0];
            }
          }
          
          let parsed = JSON.parse(jsonText);
          if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
          }
          
          if (Array.isArray(parsed)) {
            // DOM 评论已经在浏览器中解析好了，直接使用（格式和 parseCommentsFromDOM 返回的一致）
            domComments = parsed;
          }
        } catch (e) {
          console.error("解析 DOM 评论失败:", e.message);
        }
        
        // 7.5 使用 Core 合并 State 和 DOM 评论（按照插件逻辑）
        const mergedComments = XHSCore.mergeComments(stateComments, domComments);
        
        // 7.6 去重并合并到已有评论
        const newComments = mergedComments.filter(c => !existingCommentIds.has(c.id));
        if (newComments.length > 0) {
          allComments = allComments.concat(newComments);
        } else if (mergedComments.length > 0) {
          // 如果没有新评论，但合并后的评论更多（可能是子评论更完整），替换
          allComments = mergedComments;
        }
        
        // 8. 合并笔记详情和评论
        parsedDetail.comments = allComments;
        
        // 9. 保存到文件
        const outputDir = path.join(__dirname, 'output');
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }
        
        let filePath;
        if (outputPath) {
          // 如果指定了完整路径，直接使用
          if (path.isAbsolute(outputPath)) {
            filePath = outputPath;
          } else {
            // 相对路径，相对于 output 目录
            filePath = path.join(outputDir, outputPath);
          }
        } else {
          // 默认文件名
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          filePath = path.join(outputDir, `note_detail_${noteId}_${timestamp}.json`);
        }
        
        // 确保目录存在
        const fileDir = path.dirname(filePath);
        if (!fs.existsSync(fileDir)) {
          fs.mkdirSync(fileDir, { recursive: true });
        }
        
        fs.writeFileSync(filePath, JSON.stringify(parsedDetail, null, 2), 'utf-8');
        
        // 10. 关闭页面
        try {
          const pagesResult = await callChromeTool("list_pages", {});
          const pagesText = pagesResult.content?.[0]?.text || "";
          const pageMatch = pagesText.match(/(\d+):\s+https:\/\/www\.xiaohongshu\.com\/explore\/[a-zA-Z0-9]+\s+\[selected\]/);
          if (pageMatch) {
            await callChromeTool("close_page", {
              pageIdx: parseInt(pageMatch[1])
            });
          }
        } catch (e) {
          // 忽略关闭失败
        }
        
        return {
          content: [{
            type: "text",
            text: `✅ 成功提取笔记详情和评论\n\n` +
                  `📝 笔记: ${parsedDetail.title}\n` +
                  `👤 作者: ${parsedDetail.author.nickname}\n` +
                  `👍 点赞: ${parsedDetail.interactInfo.likedCount}\n` +
                  `💬 评论数: ${allComments.length} 条\n` +
                  `📁 文件已保存到: ${filePath}\n\n` +
                  `（提取页面已自动关闭）`
          }]
        };
      } catch (error) {
        return {
          content: [{
            type: "text",
            text: `❌ 提取笔记详情失败: ${error.message}\n\n错误详情: ${error.stack}`
          }],
          isError: true
        };
      }
    }
    
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

// 启动 Server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
