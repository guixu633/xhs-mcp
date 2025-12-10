// 小红书笔记提取器 - 内容脚本
// 该脚本会在小红书页面加载时自动运行
// 数据结构更新日期: 2024年12月
// 
// 依赖: core.js (XHSCore) - 纯数据解析逻辑

(function() {
  'use strict';

  // 存储提取的笔记数据
  let extractedNotes = [];
  // 存储详情页数据
  let extractedDetail = null;

  // ========== 注入脚本到页面 main world 获取数据 ==========
  
  // 注入外部脚本
  function injectExternalScript() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('injected.js');
    script.onload = function() {
      this.remove();
    };
    (document.head || document.documentElement).appendChild(script);
  }

  // 初始化注入
  injectExternalScript();

  // 与注入脚本通信获取数据
  function getInitialState(path) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).substring(2);
      
      const handler = (event) => {
        if (event.detail.id === id) {
          window.removeEventListener('xhs_extractor_response', handler);
          if (event.detail.success) {
            resolve(event.detail.data);
          } else {
            resolve(null); // 失败返回 null，不抛出异常以免中断流程
          }
        }
      };
      
      window.addEventListener('xhs_extractor_response', handler);
      
      window.dispatchEvent(new CustomEvent('xhs_extractor_request', {
        detail: {
          id,
          type: 'getInitialState',
          path
        }
      }));
      
      // 超时处理
      setTimeout(() => {
        window.removeEventListener('xhs_extractor_response', handler);
        resolve(null);
      }, 1000);
    });
  }

  // ========== 页面状态检测 ==========

  // 页面类型检测（使用 Core）
  function getPageType() {
    return XHSCore.getPageType(window.location.href);
  }

  // 从 URL 中提取笔记 ID（使用 Core）
  function getNoteIdFromUrl() {
    return XHSCore.getNoteIdFromUrl(window.location.href);
  }

  // 检测是否有详情弹窗打开
  async function hasDetailModal() {
    const noteDetailMap = await getInitialState('note.noteDetailMap');
    if (!noteDetailMap) return false;
    // 过滤掉无效的 key
    const validKeys = Object.keys(noteDetailMap).filter(k => k && k !== 'undefined');
    return validKeys.length > 0;
  }

  // 获取当前打开的笔记 ID
  async function getCurrentNoteId() {
    // 先尝试从 URL 获取
    const urlNoteId = getNoteIdFromUrl();
    if (urlNoteId) return urlNoteId;
    
    // 如果 URL 中没有，从 noteDetailMap 获取最新的
    const noteDetailMap = await getInitialState('note.noteDetailMap');
    if (!noteDetailMap) return null;
    
    // 过滤掉无效的 key，取最新的
    const validEntries = Object.entries(noteDetailMap)
      .filter(([k, v]) => k && k !== 'undefined' && k !== '' && v?.note)
      .sort((a, b) => (b[1].currentTime || 0) - (a[1].currentTime || 0));
    
    return validEntries.length > 0 ? validEntries[0][0] : null;
  }

  // ========== 数据提取（调用 Core 解析） ==========

  // 主数据提取：从 __INITIAL_STATE__ 读取
  async function extractFromInitialState() {
    try {
      const feedData = await getInitialState('feed.feeds');
      
      if (!feedData) {
        console.log('未找到 __INITIAL_STATE__ 或 feeds 数据');
        return [];
      }
      
      console.log(`从 __INITIAL_STATE__ 找到 ${feedData.length} 条笔记`);
      
      // 使用 Core 解析
      return XHSCore.parseNotesFromFeeds(feedData);
      
    } catch (error) {
      console.error('提取 __INITIAL_STATE__ 数据时出错:', error);
      return [];
    }
  }

  // 备用方式：DOM 解析
  function extractFromDOM() {
    const noteCards = document.querySelectorAll('section.note-item');
    
    if (noteCards.length === 0) {
      console.log('DOM 中未找到笔记卡片');
      return [];
    }
    
    console.log(`从 DOM 找到 ${noteCards.length} 个笔记卡片`);
    
    // 使用 Core 解析
    return XHSCore.parseNotesFromDOM(noteCards);
  }

  // 详情页数据提取
  async function extractNoteDetail() {
    const noteId = await getCurrentNoteId();
    if (!noteId) {
      console.log('无法获取笔记 ID');
      return null;
    }

    console.log('正在提取笔记详情, ID:', noteId);

    try {
      const noteDetailMap = await getInitialState('note.noteDetailMap');
      
      if (!noteDetailMap) {
        console.log('未找到 noteDetailMap');
        return null;
      }

      // 使用 Core 解析
      const detail = XHSCore.parseNoteDetail(noteId, noteDetailMap);
      
      if (detail) {
        console.log('✅ 详情页数据提取成功:', detail.title);
      } else {
        console.log(`未找到笔记详情: ${noteId}`);
        console.log('可用的 keys:', Object.keys(noteDetailMap));
      }
      
      return detail;

    } catch (error) {
      console.error('提取详情页数据时出错:', error);
      return null;
    }
  }

  // ========== 评论相关 ==========

  // 辅助函数：等待
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  // 滚动容器到底部以加载更多评论
  async function scrollCommentsToBottom(timeout = 60000) {
    console.log(`🔄 开始滚动加载评论 (超时限制: ${timeout/1000}秒)...`);
    
    const container = document.querySelector('.note-scroller') || document.documentElement;
    if (!container) {
      console.log('未找到滚动容器');
      return;
    }

    let lastHeight = container.scrollHeight;
    let noChangeCount = 0;
    const startTime = Date.now();
    const waitTime = 1500;

    while (noChangeCount < 3) {
      if (Date.now() - startTime > timeout) {
        console.log('⚠️ 达到最大滚动时间，停止滚动');
        break;
      }

      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      await sleep(waitTime);
      
      const newHeight = container.scrollHeight;
      if (newHeight > lastHeight) {
        console.log(`加载更多... (已耗时 ${Math.round((Date.now() - startTime)/1000)}s)`);
        lastHeight = newHeight;
        noChangeCount = 0;
      } else {
        noChangeCount++;
      }
    }
    
    console.log('✅ 滚动加载阶段结束');
  }

  // 加载全部评论
  async function loadAllComments(request, sendResponse) {
    try {
      const timeout = request.timeout || 60000;
      await scrollCommentsToBottom(timeout);
      const count = await expandAllReplies();
      
      if (sendResponse) {
        sendResponse({ success: true, count: count });
      }
    } catch (error) {
      console.error('加载全部评论出错:', error);
      if (sendResponse) {
        sendResponse({ success: false, error: error.message });
      }
    }
  }

  // 展开所有回复
  async function expandAllReplies(sendResponse) {
    console.log('🔄 开始展开所有回复...');
    let expandedCount = 0;
    
    const selector = '.reply-container .show-more, .reply-container .more-content, div[class*="show-more"]';
    const maxRounds = 10;
    
    for (let i = 0; i < maxRounds; i++) {
      const buttons = document.querySelectorAll(selector);
      const visibleButtons = Array.from(buttons).filter(btn => btn.offsetParent !== null);
      
      if (visibleButtons.length === 0) {
        if (i === 0) console.log('未找到需要展开的回复');
        break;
      }
      
      console.log(`第 ${i + 1} 轮：找到 ${visibleButtons.length} 个展开按钮，正在点击...`);
      
      for (const btn of visibleButtons) {
        btn.click();
        expandedCount++;
        await sleep(100);
      }
      
      await sleep(1500);
    }
    
    console.log(`✅ 展开完成，共点击 ${expandedCount} 次`);
    return expandedCount;
  }

  // 评论提取
  async function extractComments() {
    const noteId = await getCurrentNoteId();
    if (!noteId) {
      console.log('无法获取笔记 ID');
      return [];
    }

    console.log('正在提取评论, 笔记 ID:', noteId);

    try {
      // 尝试从 noteDetailMap 获取
      const noteDetailMap = await getInitialState('note.noteDetailMap');
      let commentsData = noteDetailMap?.[noteId]?.comments;
      
      // 如果没有，尝试从 comment.commentsMap 获取
      if (!commentsData) {
        const commentsMap = await getInitialState('comment.commentsMap');
        commentsData = commentsMap?.[noteId];
      }

      // 适配不同的数据结构
      const commentsArray = commentsData?.list || commentsData?.comments || 
                           (Array.isArray(commentsData) ? commentsData : []);

      // 使用 Core 解析 State 数据
      const stateComments = XHSCore.parseCommentsFromState(commentsArray);
      console.log(`从 State 解析出 ${stateComments.length} 条评论`);

      // 从 DOM 解析（用于补充展开的子评论）
      const commentItems = document.querySelectorAll('.comment-item, .parent-comment');
      const domComments = XHSCore.parseCommentsFromDOM(commentItems);
      console.log(`从 DOM 解析出 ${domComments.length} 条评论`);

      // 使用 Core 合并
      const mergedComments = XHSCore.mergeComments(stateComments, domComments);
      
      console.log(`✅ 成功提取 ${mergedComments.length} 条评论`);
      return mergedComments;

    } catch (error) {
      console.error('提取评论数据时出错:', error);
      // 降级到纯 DOM 解析
      console.log('⚠️ State 提取失败，降级为 DOM 解析...');
      const commentItems = document.querySelectorAll('.comment-item, .parent-comment');
      return XHSCore.parseCommentsFromDOM(commentItems);
    }
  }

  // 完整详情提取（包含评论）
  async function extractFullDetail() {
    const pageType = getPageType();
    const hasModal = await hasDetailModal();
    
    if (pageType !== 'detail' && !hasModal) {
      console.log('当前不是详情页，也没有打开详情弹窗');
      return null;
    }

    const detail = await extractNoteDetail();
    if (!detail) {
      return null;
    }

    // 提取评论
    detail.comments = await extractComments();

    // 存储
    extractedDetail = detail;

    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({
        extractedDetail: detail,
        lastDetailExtractTime: new Date().toISOString(),
        detailPageUrl: window.location.href
      });
    }

    return detail;
  }

  // ========== 主提取函数 ==========

  async function performExtraction() {
    console.log('🔍 开始提取小红书笔记...');
    
    // 优先使用 __INITIAL_STATE__
    let notes = await extractFromInitialState();
    
    // 如果失败，尝试 DOM 解析
    if (notes.length === 0) {
      console.log('📝 __INITIAL_STATE__ 无数据，尝试 DOM 解析...');
      notes = extractFromDOM();
    }

    extractedNotes = notes;
    console.log(`✅ 提取完成，共找到 ${notes.length} 条笔记`);
    
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({
        extractedNotes: notes,
        lastExtractTime: new Date().toISOString(),
        pageUrl: window.location.href
      });
    }

    return notes;
  }

  // ========== Chrome 消息监听 ==========

  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      (async () => {
        try {
          if (request.action === 'getPageType') {
            const pageType = getPageType();
            const hasModal = await hasDetailModal();
            const noteId = await getCurrentNoteId();
            const finalPageType = hasModal ? 'detail' : pageType;
            
            sendResponse({
              success: true,
              pageType: finalPageType,
              url: window.location.href,
              noteId: noteId
            });
          }
          else if (request.action === 'extractNotes') {
            const notes = await performExtraction();
            sendResponse({ 
              success: true, 
              notes: notes,
              count: notes.length,
              url: window.location.href
            });
          } 
          else if (request.action === 'getNotes') {
            sendResponse({ 
              success: true, 
              notes: extractedNotes,
              count: extractedNotes.length,
              url: window.location.href
            });
          } 
          else if (request.action === 'scrollAndExtract') {
            scrollAndExtract(sendResponse);
          }
          else if (request.action === 'extractDetail') {
            const detail = await extractFullDetail();
            sendResponse({
              success: detail !== null,
              detail: detail,
              url: window.location.href
            });
          }
          else if (request.action === 'getDetail') {
            sendResponse({
              success: extractedDetail !== null,
              detail: extractedDetail,
              url: window.location.href
            });
          }
          else if (request.action === 'extractComments') {
            const comments = await extractComments();
            if (extractedDetail) {
              extractedDetail.comments = comments;
            }
            sendResponse({
              success: true,
              comments: comments,
              count: comments.length,
              url: window.location.href
            });
          }
          else if (request.action === 'expandReplies') {
            await expandAllReplies(sendResponse);
          }
          else if (request.action === 'loadAllComments') {
            await loadAllComments(request, sendResponse);
          }
        } catch (error) {
          console.error('消息处理出错:', error);
          sendResponse({ success: false, error: error.message });
        }
      })();
      
      return true;
    });
  }

  // 滚动并提取更多内容
  async function scrollAndExtract(sendResponse) {
    const scrollStep = window.innerHeight;
    const maxScrolls = 5;
    let allNotes = [];

    for (let i = 0; i < maxScrolls; i++) {
      window.scrollBy(0, scrollStep);
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const notes = await performExtraction();
      notes.forEach(note => {
        if (!allNotes.some(n => n.id === note.id)) {
          allNotes.push(note);
        }
      });
    }

    window.scrollTo(0, 0);

    sendResponse({
      success: true,
      notes: allNotes,
      count: allNotes.length,
      url: window.location.href
    });
  }

  // ========== 自动提取与事件监听 ==========

  async function autoExtract() {
    const pageType = getPageType();
    const hasModal = await hasDetailModal();
    console.log(`📍 当前页面类型: ${pageType}, 是否有详情弹窗: ${hasModal}`);
    
    if (pageType === 'detail' || hasModal) {
      await extractFullDetail();
    } else if (pageType === 'feed' || pageType === 'search') {
      await performExtraction();
    }
  }

  // 页面加载完成后自动提取
  if (document.readyState === 'complete') {
    setTimeout(autoExtract, 2000);
  } else {
    window.addEventListener('load', () => {
      setTimeout(autoExtract, 2000);
    });
  }

  // 监听页面滚动
  let scrollTimeout;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimeout);
    const pageType = getPageType();
    if (pageType === 'feed' || pageType === 'search') {
      scrollTimeout = setTimeout(async () => {
        const hasModal = await hasDetailModal();
        if (!hasModal) {
          performExtraction();
        }
      }, 1000);
    }
  });

  // 监听 URL 变化（SPA 页面跳转）
  let lastUrl = window.location.href;
  const urlObserver = new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      console.log('🔄 页面跳转，重新提取数据...');
      setTimeout(autoExtract, 1500);
    }
  });
  urlObserver.observe(document.body, { childList: true, subtree: true });

  // 控制台手动提取
  window.extractXHSNotes = performExtraction;
  window.extractXHSDetail = extractFullDetail;
  window.extractXHSComments = extractComments;
  console.log('📚 小红书笔记提取器已加载！');
  console.log('   - extractXHSNotes() 提取笔记列表');
  console.log('   - extractXHSDetail() 提取详情页');
  console.log('   - extractXHSComments() 提取评论');

})();
