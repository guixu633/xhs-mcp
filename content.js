// 小红书笔记提取器 - 内容脚本
// 该脚本会在小红书页面加载时自动运行
// 数据结构更新日期: 2024年12月

(function() {
  'use strict';

  // 存储提取的笔记数据
  let extractedNotes = [];

  // 主数据提取方式：从 __INITIAL_STATE__ 读取
  // 小红书使用 Vue，数据存储在 window.__INITIAL_STATE__ 中
  function extractFromInitialState() {
    const notes = [];
    
    try {
      const initialState = window.__INITIAL_STATE__;
      if (!initialState) {
        console.log('未找到 __INITIAL_STATE__');
        return notes;
      }
      
      // Vue 响应式对象需要读取 _rawValue 或 _value
      const feedsRef = initialState.feed?.feeds;
      const feedData = feedsRef?._rawValue || feedsRef?._value || feedsRef || [];
      
      if (!Array.isArray(feedData) || feedData.length === 0) {
        console.log('feeds 数据为空');
        return notes;
      }
      
      console.log(`从 __INITIAL_STATE__ 找到 ${feedData.length} 条笔记`);
      
      // 数据结构（2024年12月验证）:
      // item.id - 笔记ID
      // item.noteCard.displayTitle - 标题
      // item.noteCard.cover.urlDefault - 封面图
      // item.noteCard.interactInfo.likedCount - 点赞数
      // item.noteCard.user.nickname - 作者名
      // item.noteCard.user.avatar - 作者头像
      // item.noteCard.type - 类型 (video/normal)
      
      feedData.forEach((item, index) => {
        const noteCard = item.noteCard || {};
        const interactInfo = noteCard.interactInfo || {};
        const user = noteCard.user || {};
        const cover = noteCard.cover || {};
        
        notes.push({
          id: item.id || `note_${index}`,
          title: noteCard.displayTitle || '无标题',
          coverUrl: cover.urlDefault || cover.urlPre || '',
          author: {
            name: user.nickname || user.nickName || '未知作者',
            avatar: user.avatar || ''
          },
          likeCount: interactInfo.likedCount || '0',
          noteUrl: `https://www.xiaohongshu.com/explore/${item.id}`,
          noteType: noteCard.type === 'video' ? '视频' : '图文',
          extractTime: new Date().toISOString()
        });
      });
      
    } catch (error) {
      console.error('提取 __INITIAL_STATE__ 数据时出错:', error);
    }

    return notes;
  }

  // 备用方式：DOM 解析（当 __INITIAL_STATE__ 不可用时）
  // 注意：DOM 结构可能随时变化，如果失效需要更新选择器
  function extractFromDOM() {
    const notes = [];
    const noteCards = document.querySelectorAll('section.note-item');
    
    if (noteCards.length === 0) {
      console.log('DOM 中未找到笔记卡片');
      return notes;
    }
    
    console.log(`从 DOM 找到 ${noteCards.length} 个笔记卡片`);
    
    noteCards.forEach((card, index) => {
      try {
        const linkEl = card.querySelector('a[href*="/explore/"]');
        const noteUrl = linkEl?.href || '';
        const noteIdMatch = noteUrl.match(/\/explore\/([a-zA-Z0-9]+)/);
        const noteId = noteIdMatch ? noteIdMatch[1] : `dom_${index}`;
        
        notes.push({
          id: noteId,
          title: card.querySelector('.title')?.textContent?.trim() || '无标题',
          coverUrl: card.querySelector('img')?.src || '',
          author: {
            name: card.querySelector('.author-wrapper .name')?.textContent?.trim() || '未知作者',
            avatar: card.querySelector('.author-wrapper img')?.src || ''
          },
          likeCount: card.querySelector('.like-wrapper span.count')?.textContent?.trim() || '0',
          noteUrl: noteUrl,
          noteType: card.querySelector('.play-icon') ? '视频' : '图文',
          extractTime: new Date().toISOString()
        });
      } catch (error) {
        console.error(`提取第 ${index} 个卡片时出错:`, error);
      }
    });

    return notes;
  }

  // 主提取函数
  function performExtraction() {
    console.log('🔍 开始提取小红书笔记...');
    
    // 优先使用 __INITIAL_STATE__（更可靠）
    let notes = extractFromInitialState();
    
    // 如果失败，尝试 DOM 解析（作为备用）
    if (notes.length === 0) {
      console.log('📝 __INITIAL_STATE__ 无数据，尝试 DOM 解析...');
      notes = extractFromDOM();
    }

    extractedNotes = notes;
    console.log(`✅ 提取完成，共找到 ${notes.length} 条笔记`);
    
    // 存储到 chrome.storage
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({
        extractedNotes: notes,
        lastExtractTime: new Date().toISOString(),
        pageUrl: window.location.href
      });
    }

    return notes;
  }

  // 监听来自 popup 的消息
  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'extractNotes') {
        const notes = performExtraction();
        sendResponse({ 
          success: true, 
          notes: notes,
          count: notes.length,
          url: window.location.href
        });
      } else if (request.action === 'getNotes') {
        sendResponse({ 
          success: true, 
          notes: extractedNotes,
          count: extractedNotes.length,
          url: window.location.href
        });
      } else if (request.action === 'scrollAndExtract') {
        scrollAndExtract(sendResponse);
        return true; // 保持消息通道开放
      }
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
      
      const notes = performExtraction();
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

  // 页面加载完成后自动提取
  if (document.readyState === 'complete') {
    setTimeout(performExtraction, 2000);
  } else {
    window.addEventListener('load', () => {
      setTimeout(performExtraction, 2000);
    });
  }

  // 监听页面滚动，加载新内容时重新提取
  let scrollTimeout;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(performExtraction, 1000);
  });

  // 控制台手动提取
  window.extractXHSNotes = performExtraction;
  console.log('📚 小红书笔记提取器已加载！输入 extractXHSNotes() 可手动提取');

})();
