// 小红书数据提取核心逻辑
// 该模块不依赖 Chrome API，可以被插件和 MCP Server 共用
// 数据结构更新日期: 2024年12月

const XHSCore = (function() {
  'use strict';

  // ========== URL 解析工具 ==========

  /**
   * 获取页面类型
   * @param {string} url - 页面 URL
   * @returns {'detail'|'search'|'profile'|'feed'} 页面类型
   */
  function getPageType(url) {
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

  /**
   * 从 URL 中提取笔记 ID
   * @param {string} url - 页面 URL
   * @returns {string|null} 笔记 ID
   */
  function getNoteIdFromUrl(url) {
    const match = url.match(/\/explore\/([a-zA-Z0-9]+)/) || url.match(/\/discovery\/item\/([a-zA-Z0-9]+)/);
    return match ? match[1] : null;
  }

  // ========== 笔记列表解析 ==========

  /**
   * 从 __INITIAL_STATE__.feed.feeds 解析笔记列表
   * @param {Array} feedData - feeds 数据数组
   * @returns {Array} 解析后的笔记列表
   */
  function parseNotesFromFeeds(feedData) {
    const notes = [];

    if (!feedData || !Array.isArray(feedData) || feedData.length === 0) {
      return notes;
    }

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

    return notes;
  }

  /**
   * 从 DOM 元素解析笔记列表（备用方案）
   * @param {NodeList|Array} noteCards - 笔记卡片 DOM 元素列表
   * @returns {Array} 解析后的笔记列表
   */
  function parseNotesFromDOM(noteCards) {
    const notes = [];

    if (!noteCards || noteCards.length === 0) {
      return notes;
    }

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
        console.error(`解析第 ${index} 个卡片时出错:`, error);
      }
    });

    return notes;
  }

  // ========== 笔记详情解析 ==========

  /**
   * 从 noteDetailMap 解析笔记详情
   * @param {string} noteId - 笔记 ID
   * @param {Object} noteDetailMap - noteDetailMap 数据
   * @returns {Object|null} 解析后的笔记详情
   */
  function parseNoteDetail(noteId, noteDetailMap) {
    if (!noteId || !noteDetailMap) {
      return null;
    }

    const noteData = noteDetailMap[noteId];
    if (!noteData) {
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
      // 评论（由外部填充）
      comments: [],
    };

    return detail;
  }

  // ========== 评论解析 ==========

  /**
   * 从 State 数据解析评论
   * @param {Array} commentsArray - 评论数据数组
   * @returns {Array} 解析后的评论列表
   */
  function parseCommentsFromState(commentsArray) {
    if (!commentsArray || !Array.isArray(commentsArray) || commentsArray.length === 0) {
      return [];
    }

    return commentsArray.map(comment => {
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
        createTime: comment.createTime 
          ? new Date(Number(comment.createTime)).toLocaleString('zh-CN', { 
              month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' 
            }) 
          : '',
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
            createTime: sub.createTime 
              ? new Date(Number(sub.createTime)).toLocaleString('zh-CN', { 
                  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' 
                }) 
              : '',
            ipLocation: sub.ipLocation || '',
          };
        }),
        // 是否有更多回复
        subCommentCount: comment.subCommentCount || 0,
        subCommentHasMore: comment.subCommentHasMore || false,
        source: 'state'
      };
    });
  }

  /**
   * 从 DOM 元素解析评论（备用方案）
   * @param {NodeList|Array} commentItems - 评论 DOM 元素列表
   * @returns {Array} 解析后的评论列表
   */
  function parseCommentsFromDOM(commentItems) {
    const comments = [];

    if (!commentItems || commentItems.length === 0) {
      return comments;
    }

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

        // 提取子评论（回复）
        const subComments = [];
        const subCommentItems = item.querySelectorAll('.reply-container .reply-item, .sub-comment-item');

        subCommentItems.forEach((sub, subIndex) => {
          const subUserEl = sub.querySelector('.author-wrapper, .user-info');
          const subContentEl = sub.querySelector('.content');
          const subMetaEl = sub.querySelector('.date');

          subComments.push({
            id: sub.dataset.id || `${id}_sub_${subIndex}`,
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
        console.error('解析 DOM 评论出错:', e);
      }
    });

    return comments;
  }

  /**
   * 合并 State 评论和 DOM 评论（DOM 可能有更多展开的子评论）
   * @param {Array} stateComments - 从 State 解析的评论
   * @param {Array} domComments - 从 DOM 解析的评论
   * @returns {Array} 合并后的评论列表
   */
  function mergeComments(stateComments, domComments) {
    if (!stateComments || stateComments.length === 0) {
      return domComments || [];
    }
    if (!domComments || domComments.length === 0) {
      return stateComments;
    }

    return stateComments.map(sc => {
      // 在 DOM 数据中找到对应评论（通过内容匹配）
      const dc = domComments.find(d => 
        d.content === sc.content && d.user.nickname === sc.user.nickname
      );

      if (dc && dc.subComments.length > sc.subComments.length) {
        // 使用 DOM 的子评论（更完整）
        return {
          ...sc,
          subComments: dc.subComments,
          source: 'mixed'
        };
      }
      return sc;
    });
  }

  // ========== 导出 ==========

  return {
    // URL 工具
    getPageType,
    getNoteIdFromUrl,
    // 笔记列表
    parseNotesFromFeeds,
    parseNotesFromDOM,
    // 笔记详情
    parseNoteDetail,
    // 评论
    parseCommentsFromState,
    parseCommentsFromDOM,
    mergeComments,
  };

})();

// 兼容 Node.js 环境（未来 MCP Server 使用）
if (typeof module !== 'undefined' && module.exports) {
  module.exports = XHSCore;
}
