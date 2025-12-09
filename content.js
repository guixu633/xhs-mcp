// 小红书笔记提取器 - 内容脚本
// 该脚本会在小红书页面加载时自动运行
// 数据结构更新日期: 2024年12月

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

  // 页面类型检测
  function getPageType() {
    const url = window.location.href;
    // 详情页: /explore/{noteId} 或 /discovery/item/{noteId}
    if (url.match(/\/explore\/[a-zA-Z0-9]+/) || url.match(/\/discovery\/item\/[a-zA-Z0-9]+/)) {
      return 'detail';
    }
    // 搜索页
    if (url.includes('/search_result')) {
      return 'search';
    }
    // 用户主页
    if (url.match(/\/user\/profile\/[a-zA-Z0-9]+/)) {
      return 'profile';
    }
    // 默认首页推荐流
    return 'feed';
  }

  // 检测是否有详情弹窗打开（通过检查 DOM 或 noteDetailMap）
  async function hasDetailModal() {
    const noteDetailMap = await getInitialState('note.noteDetailMap');
    if (!noteDetailMap) return false;
    // 过滤掉无效的 key（undefined, 空字符串）
    const validKeys = Object.keys(noteDetailMap).filter(k => k && k !== 'undefined');
    return validKeys.length > 0;
  }

  // 获取当前打开的笔记 ID（优先从 URL，其次从 noteDetailMap）
  async function getCurrentNoteId() {
    // 先尝试从 URL 获取
    const url = window.location.href;
    const match = url.match(/\/explore\/([a-zA-Z0-9]+)/) || url.match(/\/discovery\/item\/([a-zA-Z0-9]+)/);
    if (match) return match[1];
    
    // 如果 URL 中没有，从 noteDetailMap 获取最新的
    const noteDetailMap = await getInitialState('note.noteDetailMap');
    if (!noteDetailMap) return null;
    
    // 过滤掉无效的 key，取最新的（根据 currentTime）
    const validEntries = Object.entries(noteDetailMap)
      .filter(([k, v]) => k && k !== 'undefined' && k !== '' && v?.note)
      .sort((a, b) => (b[1].currentTime || 0) - (a[1].currentTime || 0));
    
    return validEntries.length > 0 ? validEntries[0][0] : null;
  }

  // 从 URL 中提取笔记 ID（保留原函数兼容）
  function getNoteIdFromUrl() {
    const url = window.location.href;
    const match = url.match(/\/explore\/([a-zA-Z0-9]+)/) || url.match(/\/discovery\/item\/([a-zA-Z0-9]+)/);
    return match ? match[1] : null;
  }

  // 主数据提取方式：从 __INITIAL_STATE__ 读取
  // 小红书使用 Vue，数据存储在 window.__INITIAL_STATE__ 中
  async function extractFromInitialState() {
    const notes = [];
    
    try {
      const feedData = await getInitialState('feed.feeds');
      
      if (!feedData) {
        console.log('未找到 __INITIAL_STATE__ 或 feeds 数据');
        return notes;
      }
      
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

  // 详情页数据提取：从 __INITIAL_STATE__ 读取笔记详情
  async function extractNoteDetail() {
    // 获取当前笔记 ID（支持弹窗模式）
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

      const noteData = noteDetailMap[noteId];
      if (!noteData) {
        console.log(`未找到笔记详情: ${noteId}`);
        console.log('可用的 keys:', Object.keys(noteDetailMap));
        return null;
      }

      const note = noteData.note || {};
      const user = note.user || {};
      const interactInfo = note.interactInfo || {};
      const imageList = note.imageList || [];
      const tagList = note.tagList || [];

      // 构建详情数据
      const detail = {
        id: noteId,
        title: note.title || note.displayTitle || '无标题',
        desc: note.desc || '', // 笔记正文
        type: note.type === 'video' ? '视频' : '图文',
        // 作者信息
        author: {
          userId: user.userId || '',
          nickname: user.nickname || user.nickName || '未知作者',
          avatar: user.avatar || '',
        },
        // 互动数据
        interactInfo: {
          likedCount: interactInfo.likedCount || '0',
          collectedCount: interactInfo.collectedCount || '0',
          commentCount: interactInfo.commentCount || '0',
          shareCount: interactInfo.shareCount || '0',
        },
        // 图片列表
        images: imageList.map((img, index) => ({
          index: index,
          url: img.urlDefault || img.url || '',
          width: img.width || 0,
          height: img.height || 0,
        })),
        // 视频信息（如果是视频类型）
        video: note.video ? {
          url: note.video.media?.stream?.h264?.[0]?.masterUrl || '',
          duration: note.video.duration || 0,
          cover: note.video.cover?.urlDefault || '',
        } : null,
        // 标签
        tags: tagList.map(tag => ({
          id: tag.id || '',
          name: tag.name || '',
          type: tag.type || '',
        })),
        // 发布时间
        time: note.time || '',
        ipLocation: note.ipLocation || '',
        // 笔记链接
        noteUrl: `https://www.xiaohongshu.com/explore/${noteId}`,
        // 提取时间
        extractTime: new Date().toISOString(),
        // 评论（单独提取）
        comments: [],
      };

      console.log('✅ 详情页数据提取成功:', detail.title);
      return detail;

    } catch (error) {
      console.error('提取详情页数据时出错:', error);
      return null;
    }
  }

  // 辅助函数：等待
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  // 滚动容器到底部以加载更多评论
  async function scrollCommentsToBottom(timeout = 60000) {
    console.log(`🔄 开始滚动加载评论 (超时限制: ${timeout/1000}秒)...`);
    
    // 查找滚动容器
    const container = document.querySelector('.note-scroller') || document.documentElement;
    if (!container) {
      console.log('未找到滚动容器');
      return;
    }

    let lastHeight = container.scrollHeight;
    let noChangeCount = 0;
    const startTime = Date.now();
    const waitTime = 1500; // 每次滚动等待时间

    while (noChangeCount < 3) {
      // 检查是否超时
      if (Date.now() - startTime > timeout) {
        console.log('⚠️ 达到最大滚动时间，停止滚动');
        break;
      }

      // 滚动到底部
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      
      // 等待加载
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

  // 加载全部评论（滚动加载 + 展开回复）
  async function loadAllComments(request, sendResponse) {
    try {
      const timeout = request.timeout || 60000; // 默认 60 秒

      // 1. 先滚动到底部加载所有一级评论
      await scrollCommentsToBottom(timeout);
      
      // 2. 再展开所有子评论
      const count = await expandAllReplies();
      
      if (sendResponse) {
        sendResponse({
          success: true,
          count: count
        });
      }
    } catch (error) {
      console.error('加载全部评论出错:', error);
      if (sendResponse) {
        sendResponse({ success: false, error: error.message });
      }
    }
  }

  // 展开所有回复（模拟点击）
  async function expandAllReplies(sendResponse) {
    console.log('🔄 开始展开所有回复...');
    let expandedCount = 0;
    
    // 查找展开按钮的选择器
    const selector = '.reply-container .show-more, .reply-container .more-content, div[class*="show-more"]';
    
    // 循环查找并点击，直到没有更多按钮
    // 为了防止无限循环，设置最大尝试次数
    const maxRounds = 10;
    
    for (let i = 0; i < maxRounds; i++) {
      const buttons = document.querySelectorAll(selector);
      // 过滤掉不可见的按钮
      const visibleButtons = Array.from(buttons).filter(btn => btn.offsetParent !== null);
      
      if (visibleButtons.length === 0) {
        if (i === 0) console.log('未找到需要展开的回复');
        break;
      }
      
      console.log(`第 ${i + 1} 轮：找到 ${visibleButtons.length} 个展开按钮，正在点击...`);
      
      // 依次点击
      for (const btn of visibleButtons) {
        btn.click();
        expandedCount++;
        // 短暂延迟，避免操作过快
        await sleep(100);
      }
      
      // 等待加载
      await sleep(1500);
    }
    
    console.log(`✅ 展开完成，共点击 ${expandedCount} 次`);
    
    if (sendResponse) { // 保持兼容性，但 loadAllComments 会自己处理响应
      // 仅当作为独立操作调用时才发送响应
      // sendResponse({ success: true, count: expandedCount }); 
    }
    return expandedCount;
  }

  // 从 DOM 提取评论（作为 __INITIAL_STATE__ 的补充）
  function extractCommentsFromDOM() {
    console.log('📝 开始从 DOM 解析评论...');
    const comments = [];
    
    // 查找所有评论项
    // 结构通常是: .comment-item 或 .parent-comment
    const commentItems = document.querySelectorAll('.comment-item, .parent-comment');
    
    commentItems.forEach((item, index) => {
      try {
        // 一级评论信息
        const userEl = item.querySelector('.author-wrapper, .user-info');
        const contentEl = item.querySelector('.content, .note-content');
        const metaEl = item.querySelector('.comment-interaction, .date');
        const avatarEl = item.querySelector('.avatar img, .user-avatar img');
        
        // 提取基本信息
        const id = item.dataset.id || item.getAttribute('id') || `dom_comment_${index}`;
        const nickname = userEl?.querySelector('.name')?.textContent?.trim() || '匿名用户';
        const userIdLink = userEl?.querySelector('a')?.href || '';
        const userId = userIdLink.split('/').pop();
        const avatar = avatarEl?.src || '';
        const content = contentEl?.textContent?.trim() || '';
        const dateText = metaEl?.textContent?.trim() || '';
        const likeCount = item.querySelector('.like-wrapper .count')?.textContent?.trim() || '0';
        const ipLocation = ''; // DOM 中通常不直接显示 IP，除非在日期旁边
        
        // 提取子评论（回复）
        const subComments = [];
        const subCommentItems = item.querySelectorAll('.reply-container .reply-item, .sub-comment-item');
        
        subCommentItems.forEach((sub, subIndex) => {
            const subUserEl = sub.querySelector('.author-wrapper, .user-info');
            const subContentEl = sub.querySelector('.content');
            const subMetaEl = sub.querySelector('.date'); // 回复可能没有单独的点赞区结构
            
            subComments.push({
                id: sub.dataset.id || `${id}_sub_${subIndex}`,
                content: subContentEl?.textContent?.trim() || '',
                user: {
                    userId: subUserEl?.querySelector('a')?.href?.split('/').pop() || '',
                    nickname: subUserEl?.querySelector('.name')?.textContent?.trim() || '匿名',
                    avatar: subUserEl?.querySelector('img')?.src || ''
                },
                replyTo: '', // DOM 结构较难解析回复给谁，除非有特定标识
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
          createTime: dateText, // 保持原始文本，如 "2天前"
          ipLocation: ipLocation,
          subComments: subComments,
          subCommentCount: subComments.length,
          subCommentHasMore: false // DOM 解析的意味着展示的就是全部
        });
        
      } catch (e) {
        console.error('解析 DOM 评论出错:', e);
      }
    });
    
    console.log(`✅ DOM 解析完成，找到 ${comments.length} 条评论`);
    return comments;
  }

  // 评论提取函数：从 __INITIAL_STATE__ 读取评论数据
  async function extractComments() {
    // 获取当前笔记 ID（支持弹窗模式）
    const noteId = await getCurrentNoteId();
    if (!noteId) {
      console.log('无法获取笔记 ID');
      return [];
    }

    console.log('正在提取评论, 笔记 ID:', noteId);

    try {
      // 评论可能在两个位置：
      // 1. note.noteDetailMap[noteId].comments
      // 2. comment.commentsMap[noteId]
      
      // 先尝试从 noteDetailMap 获取
      const noteDetailMap = await getInitialState('note.noteDetailMap');
      let commentsData = noteDetailMap?.[noteId]?.comments;
      
      // 如果没有，尝试从 comment.commentsMap 获取
      if (!commentsData) {
        const commentsMap = await getInitialState('comment.commentsMap');
        commentsData = commentsMap?.[noteId];
      }

      // 适配不同的数据结构：
      // 1. commentsData 本身是数组
      // 2. commentsData.comments 是数组
      // 3. commentsData.list 是数组 (当前观察到的结构)
      const commentsArray = commentsData?.list || commentsData?.comments || (Array.isArray(commentsData) ? commentsData : []);

      if (!Array.isArray(commentsArray) || commentsArray.length === 0) {
        console.log('未找到评论数据，可能需要滚动加载');
        console.log('commentsData:', commentsData); // 调试日志
        return [];
      }

      console.log(`找到 ${commentsArray.length} 条评论`);

      // 解析 State 中的评论数据
      const stateComments = commentsArray.map(comment => {
        const userInfo = comment.userInfo || {};
        const subCommentsArray = comment.subComments || [];

        return {
          id: comment.id || '',
          content: comment.content || '',
          // 评论用户信息
          user: {
            userId: userInfo.userId || '',
            nickname: userInfo.nickname || '匿名用户',
            avatar: userInfo.image || '',
          },
          // 互动数据
          likeCount: String(comment.likeCount || '0'),
          // 时间 (将时间戳转换为可读格式)
          createTime: comment.createTime ? new Date(Number(comment.createTime)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '',
          ipLocation: comment.ipLocation || '',
          // 楼中楼回复
          subComments: subCommentsArray.map(sub => {
            const subUserInfo = sub.userInfo || {};
            const targetUser = sub.targetComment?.userInfo || {};
            return {
              id: sub.id || '',
              content: sub.content || '',
              user: {
                userId: subUserInfo.userId || '',
                nickname: subUserInfo.nickname || '匿名用户',
                avatar: subUserInfo.image || '',
              },
              // 回复目标用户
              replyTo: targetUser.nickname || '',
              likeCount: String(sub.likeCount || '0'),
              createTime: sub.createTime ? new Date(Number(sub.createTime)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '',
              ipLocation: sub.ipLocation || '',
            };
          }),
          // 是否有更多回复
          subCommentCount: comment.subCommentCount || 0,
          subCommentHasMore: comment.subCommentHasMore || false,
          source: 'state' // 标记来源
        };
      });

      // 尝试从 DOM 解析，看是否能获取更多数据（针对动态加载的子评论）
      const domComments = extractCommentsFromDOM();
      
      // 合并策略：
      // 以 State 数据为基础（因为它更准确），如果 DOM 中有该评论且子评论更多，则补充子评论
      const mergedComments = stateComments.map(sc => {
        // 在 DOM 数据中找到对应评论（通过内容匹配，ID 可能不一致）
        const dc = domComments.find(d => d.content === sc.content && d.user.nickname === sc.user.nickname);
        
        if (dc && dc.subComments.length > sc.subComments.length) {
          console.log(`📝 评论 [${sc.content.substring(0, 10)}...] 发现更多子评论 (State: ${sc.subComments.length}, DOM: ${dc.subComments.length})，进行合并`);
          // 使用 DOM 的子评论，但尽量保留 State 的详细信息（如果有的话）
          // 这里简单起见，直接追加 DOM 中多出来的子评论，或者直接替换
          // 为了展示完整性，直接替换子评论列表可能更安全（顺序一致）
          return {
            ...sc,
            subComments: dc.subComments, // 使用 DOM 解析的完整子评论
            source: 'mixed'
          };
        }
        return sc;
      });

      // 还有一种情况：DOM 里有 State 里没有的评论（比如滚动加载出来的更多一级评论）
      // 如果 State 数据不全，可以追加 DOM 数据。
      // 目前主要关注子评论展开，暂不处理一级评论的追加（因为 scrollAndExtract 暂未适配详情页）

      console.log(`✅ 成功提取 ${mergedComments.length} 条评论`);
      return mergedComments;

    } catch (error) {
      console.error('提取评论数据时出错:', error);
      // 如果 State 提取完全失败，尝试降级到纯 DOM 解析
      console.log('⚠️ State 提取失败，降级为 DOM 解析...');
      return extractCommentsFromDOM();
    }
  }

  // 完整详情提取（包含评论）
  async function extractFullDetail() {
    // 检查是否有详情弹窗或在详情页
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

    // 存储到变量
    extractedDetail = detail;

    // 存储到 chrome.storage
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({
        extractedDetail: detail,
        lastDetailExtractTime: new Date().toISOString(),
        detailPageUrl: window.location.href
      });
    }

    return detail;
  }

  // 主提取函数
  async function performExtraction() {
    console.log('🔍 开始提取小红书笔记...');
    
    // 优先使用 __INITIAL_STATE__（更可靠）
    let notes = await extractFromInitialState();
    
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
      // 必须返回 true 以支持异步 sendResponse
      (async () => {
        try {
          // 获取页面类型
          if (request.action === 'getPageType') {
            const pageType = getPageType();
            const hasModal = await hasDetailModal();
            const noteId = await getCurrentNoteId();
            
            // 如果有弹窗，即使在 feed 页也视为 detail 模式
            const finalPageType = hasModal ? 'detail' : pageType;
            
            sendResponse({
              success: true,
              pageType: finalPageType,
              url: window.location.href,
              noteId: noteId
            });
          }
          // 提取笔记列表（首页推荐流）
          else if (request.action === 'extractNotes') {
            const notes = await performExtraction();
            sendResponse({ 
              success: true, 
              notes: notes,
              count: notes.length,
              url: window.location.href
            });
          } 
          // 获取已提取的笔记
          else if (request.action === 'getNotes') {
            sendResponse({ 
              success: true, 
              notes: extractedNotes,
              count: extractedNotes.length,
              url: window.location.href
            });
          } 
          // 滚动加载更多笔记
          else if (request.action === 'scrollAndExtract') {
            scrollAndExtract(sendResponse);
          }
          // 提取详情页数据（包含评论）
          else if (request.action === 'extractDetail') {
            const detail = await extractFullDetail();
            sendResponse({
              success: detail !== null,
              detail: detail,
              url: window.location.href
            });
          }
          // 获取已提取的详情数据
          else if (request.action === 'getDetail') {
            sendResponse({
              success: extractedDetail !== null,
              detail: extractedDetail,
              url: window.location.href
            });
          }
          // 仅提取评论（刷新评论）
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
          // 展开所有回复
          else if (request.action === 'expandReplies') {
            await expandAllReplies(sendResponse);
          }
          // 加载全部评论（滚动+展开）
          else if (request.action === 'loadAllComments') {
            await loadAllComments(request, sendResponse);
          }
        } catch (error) {
          console.error('消息处理出错:', error);
          sendResponse({ success: false, error: error.message });
        }
      })();
      
      return true; // 保持消息通道开放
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

  // 自动提取函数（根据页面类型）
  async function autoExtract() {
    const pageType = getPageType();
    const hasModal = await hasDetailModal();
    console.log(`📍 当前页面类型: ${pageType}, 是否有详情弹窗: ${hasModal}`);
    
    if (pageType === 'detail' || hasModal) {
      // 详情页或弹窗：提取完整详情（含评论）
      await extractFullDetail();
    } else if (pageType === 'feed' || pageType === 'search') {
      // 首页或搜索页：提取笔记列表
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

  // 监听页面滚动，加载新内容时重新提取（仅首页有效）
  let scrollTimeout;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimeout);
    const pageType = getPageType();
    if (pageType === 'feed' || pageType === 'search') {
      scrollTimeout = setTimeout(async () => {
        // 滚动时只在非详情页模式下提取列表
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
