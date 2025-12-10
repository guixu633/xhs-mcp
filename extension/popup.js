// 小红书笔记提取器 - 弹出界面脚本

document.addEventListener('DOMContentLoaded', () => {
  // ========== 通用 DOM 元素 ==========
  const statusIndicator = document.getElementById('statusIndicator');
  const statusText = document.getElementById('statusText');
  const pageTypeBadge = document.getElementById('pageTypeBadge');
  const subtitle = document.getElementById('subtitle');
  const extractTime = document.getElementById('extractTime');

  // ========== 首页模式 DOM 元素 ==========
  const feedMode = document.getElementById('feedMode');
  const extractBtn = document.getElementById('extractBtn');
  const scrollExtractBtn = document.getElementById('scrollExtractBtn');
  const exportBtn = document.getElementById('exportBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const stats = document.getElementById('stats');
  const noteCount = document.getElementById('noteCount');
  const videoCount = document.getElementById('videoCount');
  const imageCount = document.getElementById('imageCount');
  const notesList = document.getElementById('notesList');
  const emptyState = document.getElementById('emptyState');

  // ========== 详情页模式 DOM 元素 ==========
  const detailMode = document.getElementById('detailMode');
  const extractDetailBtn = document.getElementById('extractDetailBtn');
  const loadAllCommentsBtn = document.getElementById('loadAllCommentsBtn');
  const refreshCommentsBtn = document.getElementById('refreshCommentsBtn');
  const exportDetailBtn = document.getElementById('exportDetailBtn');
  const maxScrollTimeInput = document.getElementById('maxScrollTime');
  const exportDetailCsvBtn = document.getElementById('exportDetailCsvBtn');
  const detailStats = document.getElementById('detailStats');
  const detailLikeCount = document.getElementById('detailLikeCount');
  const detailCollectCount = document.getElementById('detailCollectCount');
  const detailCommentCount = document.getElementById('detailCommentCount');
  const detailShareCount = document.getElementById('detailShareCount');
  const detailEmptyState = document.getElementById('detailEmptyState');
  const detailCard = document.getElementById('detailCard');
  const detailTitle = document.getElementById('detailTitle');
  const detailType = document.getElementById('detailType');
  const detailAuthor = document.getElementById('detailAuthor');
  const detailDesc = document.getElementById('detailDesc');
  const detailTags = document.getElementById('detailTags');
  const detailMeta = document.getElementById('detailMeta');
  const commentsSection = document.getElementById('commentsSection');
  const commentsCount = document.getElementById('commentsCount');
  const commentsList = document.getElementById('commentsList');

  // 当前数据
  let currentNotes = [];
  let currentDetail = null;
  let currentPageType = 'feed';

  // 更新状态显示
  function updateStatus(status, message) {
    statusIndicator.className = 'status-indicator ' + status;
    statusText.textContent = message;
  }

  // 切换页面模式
  function switchMode(pageType) {
    currentPageType = pageType;
    
    if (pageType === 'detail') {
      feedMode.style.display = 'none';
      detailMode.style.display = 'block';
      pageTypeBadge.textContent = '详情页';
      pageTypeBadge.className = 'page-type-badge detail';
      subtitle.textContent = '提取笔记详情与评论';
    } else {
      feedMode.style.display = 'block';
      detailMode.style.display = 'none';
      pageTypeBadge.textContent = pageType === 'search' ? '搜索页' : '首页';
      pageTypeBadge.className = 'page-type-badge feed';
      subtitle.textContent = '提取首页笔记列表信息';
    }
  }

  // 更新详情页统计
  function updateDetailStats(detail) {
    if (detail) {
      detailStats.style.display = 'flex';
      detailLikeCount.textContent = detail.interactInfo?.likedCount || '0';
      detailCollectCount.textContent = detail.interactInfo?.collectedCount || '0';
      detailCommentCount.textContent = detail.interactInfo?.commentCount || '0';
      detailShareCount.textContent = detail.interactInfo?.shareCount || '0';
    } else {
      detailStats.style.display = 'none';
    }
  }

  // 渲染详情页数据
  function renderDetail(detail) {
    if (!detail) {
      detailEmptyState.style.display = 'flex';
      detailCard.style.display = 'none';
      commentsSection.style.display = 'none';
      return;
    }

    detailEmptyState.style.display = 'none';
    detailCard.style.display = 'block';

    // 标题和类型
    detailTitle.textContent = detail.title || '无标题';
    detailType.textContent = detail.type || '图文';
    detailType.className = `detail-type ${detail.type === '视频' ? 'video' : 'image'}`;

    // 作者信息
    detailAuthor.innerHTML = `
      <span class="author-avatar">
        ${detail.author?.avatar 
          ? `<img src="${detail.author.avatar}" alt="${detail.author.nickname}">` 
          : '👤'
        }
      </span>
      <span class="author-name">${detail.author?.nickname || '未知作者'}</span>
      ${detail.ipLocation ? `<span class="ip-location">📍 ${detail.ipLocation}</span>` : ''}
    `;

    // 正文内容
    const descText = detail.desc || '暂无正文内容';
    detailDesc.innerHTML = `<p>${descText.replace(/\n/g, '<br>')}</p>`;

    // 标签
    if (detail.tags && detail.tags.length > 0) {
      detailTags.innerHTML = detail.tags.map(tag => 
        `<span class="tag">#${tag.name}</span>`
      ).join('');
      detailTags.style.display = 'flex';
    } else {
      detailTags.style.display = 'none';
    }

    // 元信息
    detailMeta.innerHTML = `
      <span>🕐 ${detail.time || '未知时间'}</span>
      <span>📷 ${detail.images?.length || 0} 张图片</span>
      ${detail.video ? `<span>🎬 视频 ${Math.floor((detail.video.duration || 0) / 1000)}秒</span>` : ''}
    `;

    // 渲染评论
    renderComments(detail.comments || []);
  }

  // 渲染评论列表
  function renderComments(comments) {
    commentsCount.textContent = comments.length;
    
    if (comments.length === 0) {
      commentsSection.style.display = 'block';
      commentsList.innerHTML = '<div class="no-comments">暂无评论数据</div>';
      return;
    }

    commentsSection.style.display = 'block';
    commentsList.innerHTML = comments.map(comment => `
      <div class="comment-item">
        <div class="comment-main">
          <div class="comment-user">
            <span class="comment-avatar">
              ${comment.user?.avatar 
                ? `<img src="${comment.user.avatar}" alt="${comment.user.nickname}">` 
                : '👤'
              }
            </span>
            <span class="comment-nickname">${comment.user?.nickname || '匿名用户'}</span>
            ${comment.ipLocation ? `<span class="comment-ip">📍${comment.ipLocation}</span>` : ''}
          </div>
          <div class="comment-content">${comment.content || ''}</div>
          <div class="comment-meta">
            <span>❤️ ${comment.likeCount || 0}</span>
            <span>${comment.createTime || ''}</span>
          </div>
        </div>
        ${comment.subComments && comment.subComments.length > 0 ? `
          <div class="sub-comments">
            ${comment.subComments.map(sub => `
              <div class="sub-comment-item">
                <span class="sub-comment-user">${sub.user?.nickname || '匿名'}${sub.replyTo ? ` 回复 @${sub.replyTo}` : ''}</span>
                <span class="sub-comment-content">${sub.content || ''}</span>
                <span class="sub-comment-meta">❤️${sub.likeCount || 0}</span>
              </div>
            `).join('')}
            ${comment.subCommentHasMore ? `<div class="sub-comment-more">还有更多回复...</div>` : ''}
          </div>
        ` : ''}
      </div>
    `).join('');
  }

  // 更新统计信息
  function updateStats(notes) {
    if (notes.length > 0) {
      stats.style.display = 'flex';
      noteCount.textContent = notes.length;
      const videos = notes.filter(n => n.noteType === '视频').length;
      videoCount.textContent = videos;
      imageCount.textContent = notes.length - videos;
    } else {
      stats.style.display = 'none';
    }
  }

  // 渲染笔记列表
  function renderNotes(notes) {
    if (notes.length === 0) {
      emptyState.style.display = 'flex';
      notesList.innerHTML = '';
      return;
    }

    emptyState.style.display = 'none';
    notesList.innerHTML = notes.map((note, index) => `
      <div class="note-card" data-index="${index}">
        <div class="note-cover">
          ${note.coverUrl 
            ? `<img src="${note.coverUrl}" alt="${note.title}" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect fill=%22%23f0f0f0%22 width=%22100%22 height=%22100%22/><text x=%2250%22 y=%2255%22 text-anchor=%22middle%22 fill=%22%23999%22 font-size=%2214%22>无图片</text></svg>'">` 
            : `<div class="no-cover">📷</div>`
          }
          <span class="note-type ${note.noteType === '视频' ? 'video' : 'image'}">${note.noteType}</span>
        </div>
        <div class="note-info">
          <h3 class="note-title" title="${note.title}">${note.title}</h3>
          <div class="note-author">
            <span class="author-avatar">
              ${note.author.avatar 
                ? `<img src="${note.author.avatar}" alt="${note.author.name}">` 
                : '👤'
              }
            </span>
            <span class="author-name">${note.author.name}</span>
          </div>
          <div class="note-stats">
            <span class="like-count">❤️ ${note.likeCount}</span>
          </div>
        </div>
        <div class="note-actions">
          <a href="${note.noteUrl}" target="_blank" class="note-link" title="查看原文">🔗</a>
          <button class="copy-btn" data-url="${note.noteUrl}" title="复制链接">📋</button>
        </div>
      </div>
    `).join('');

    // 绑定复制按钮事件
    notesList.querySelectorAll('.copy-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const url = e.target.dataset.url;
        try {
          await navigator.clipboard.writeText(url);
          e.target.textContent = '✅';
          setTimeout(() => e.target.textContent = '📋', 1500);
        } catch (err) {
          console.error('复制失败:', err);
        }
      });
    });
  }

  // 检查是否在小红书页面并获取页面类型
  async function checkCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const isXHS = tab?.url?.includes('xiaohongshu.com');
    
    if (!isXHS) {
      updateStatus('error', '请打开小红书页面');
      extractBtn.disabled = true;
      scrollExtractBtn.disabled = true;
      return { tab, isXHS, pageType: null };
    }

    // 获取页面类型
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'getPageType' });
      const pageType = response?.pageType || 'feed';
      
      switchMode(pageType);
      updateStatus('ready', '准备就绪');
      
      // 根据页面类型启用按钮
      if (pageType === 'detail') {
        extractDetailBtn.disabled = false;
        loadAllCommentsBtn.disabled = false;
        refreshCommentsBtn.disabled = false;
      } else {
        extractBtn.disabled = false;
        scrollExtractBtn.disabled = false;
      }
      
      return { tab, isXHS, pageType };
    } catch (error) {
      // content script 可能未加载，尝试重新注入
      console.log('尝试注入 content script...');
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
        // 等待注入完成后再次获取页面类型
        await new Promise(resolve => setTimeout(resolve, 500));
        const response = await chrome.tabs.sendMessage(tab.id, { action: 'getPageType' });
        const pageType = response?.pageType || 'feed';
        switchMode(pageType);
        updateStatus('ready', '准备就绪');
        return { tab, isXHS, pageType };
      } catch (e) {
        console.error('注入脚本失败:', e);
        updateStatus('ready', '准备就绪');
        switchMode('feed');
        return { tab, isXHS, pageType: 'feed' };
      }
    }
  }

  // 提取详情页数据
  async function extractDetail() {
    const { tab, isXHS, pageType } = await checkCurrentTab();
    
    if (!isXHS || pageType !== 'detail') {
      alert('请先打开小红书笔记详情页！');
      return;
    }

    updateStatus('loading', '正在提取详情...');
    extractDetailBtn.disabled = true;
    refreshCommentsBtn.disabled = true;

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'extractDetail' });

      if (response?.success && response.detail) {
        currentDetail = response.detail;
        updateStatus('success', '详情提取成功');
        updateDetailStats(currentDetail);
        renderDetail(currentDetail);
        extractTime.textContent = new Date().toLocaleString('zh-CN');
        
        // 启用导出按钮
        exportDetailBtn.disabled = false;
        exportDetailCsvBtn.disabled = false;
      } else {
        updateStatus('error', '提取失败，数据可能未加载');
      }
    } catch (error) {
      console.error('提取详情错误:', error);
      updateStatus('error', '提取失败，请刷新页面重试');
    }

    extractDetailBtn.disabled = false;
    refreshCommentsBtn.disabled = false;
  }

  // 加载全部评论（滚动+展开）
  async function loadAllComments() {
    const { tab, isXHS, pageType } = await checkCurrentTab();
    
    if (!isXHS || pageType !== 'detail') {
      return;
    }

    updateStatus('loading', '正在加载全部评论(滚动+展开)...');
    loadAllCommentsBtn.disabled = true;
    refreshCommentsBtn.disabled = true;

    // 获取设置的超时时间（转换为毫秒）
    const timeoutSeconds = parseInt(maxScrollTimeInput.value) || 60;
    const timeoutMs = timeoutSeconds * 1000;

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { 
        action: 'loadAllComments',
        timeout: timeoutMs
      });

      if (response?.success) {
        updateStatus('success', `加载完成，已展开 ${response.count} 处回复，正在刷新...`);
        // 自动刷新评论
        setTimeout(refreshComments, 1000);
      } else {
        updateStatus('ready', '加载完成');
        loadAllCommentsBtn.disabled = false;
        refreshCommentsBtn.disabled = false;
      }
    } catch (error) {
      console.error('加载评论错误:', error);
      updateStatus('error', '加载失败');
      loadAllCommentsBtn.disabled = false;
      refreshCommentsBtn.disabled = false;
    }
  }

  // 刷新评论
  async function refreshComments() {
    const { tab, isXHS, pageType } = await checkCurrentTab();
    
    if (!isXHS || pageType !== 'detail') {
      return;
    }

    updateStatus('loading', '正在刷新评论...');
    refreshCommentsBtn.disabled = true;

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'extractComments' });

      if (response?.success) {
        if (currentDetail) {
          currentDetail.comments = response.comments;
        }
        renderComments(response.comments);
        updateStatus('success', `获取到 ${response.count} 条评论`);
      } else {
        updateStatus('error', '刷新评论失败');
      }
    } catch (error) {
      console.error('刷新评论错误:', error);
      updateStatus('error', '刷新失败');
    }

    refreshCommentsBtn.disabled = false;
  }

  // 提取笔记
  async function extractNotes(scroll = false) {
    const { tab, isXHS } = await checkCurrentTab();
    
    if (!isXHS) {
      alert('请先打开小红书网站！');
      return;
    }

    updateStatus('loading', scroll ? '正在滚动加载...' : '正在提取...');
    extractBtn.disabled = true;
    scrollExtractBtn.disabled = true;

    try {
      const action = scroll ? 'scrollAndExtract' : 'extractNotes';
      const response = await chrome.tabs.sendMessage(tab.id, { action });

      if (response?.success) {
        currentNotes = response.notes || [];
        updateStatus('success', `成功提取 ${currentNotes.length} 条笔记`);
        updateStats(currentNotes);
        renderNotes(currentNotes);
        extractTime.textContent = new Date().toLocaleString('zh-CN');
        
        // 启用导出按钮
        exportBtn.disabled = currentNotes.length === 0;
        exportCsvBtn.disabled = currentNotes.length === 0;
      } else {
        updateStatus('error', '提取失败');
      }
    } catch (error) {
      console.error('提取错误:', error);
      updateStatus('error', '提取失败，请刷新页面重试');
      
      // 尝试重新注入内容脚本
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
        updateStatus('ready', '已重新加载，请再次点击提取');
      } catch (e) {
        console.error('注入脚本失败:', e);
      }
    }

    extractBtn.disabled = false;
    scrollExtractBtn.disabled = false;
  }

  // 导出为 JSON
  function exportJSON() {
    if (currentNotes.length === 0) return;

    const dataStr = JSON.stringify(currentNotes, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiaohongshu_notes_${formatDate()}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
  }

  // 导出为 CSV
  function exportCSV() {
    if (currentNotes.length === 0) return;

    const headers = ['ID', '标题', '作者', '类型', '点赞数', '链接', '封面图', '提取时间'];
    const rows = currentNotes.map(note => [
      note.id,
      `"${(note.title || '').replace(/"/g, '""')}"`,
      `"${(note.author.name || '').replace(/"/g, '""')}"`,
      note.noteType,
      note.likeCount,
      note.noteUrl,
      note.coverUrl,
      note.extractTime
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n');

    // 添加 BOM 以支持中文
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiaohongshu_notes_${formatDate()}.csv`;
    a.click();
    
    URL.revokeObjectURL(url);
  }

  // 导出详情页为 JSON
  function exportDetailJSON() {
    if (!currentDetail) return;

    const dataStr = JSON.stringify(currentDetail, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiaohongshu_detail_${currentDetail.id}_${formatDate()}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
  }

  // 导出详情页为 CSV（包含评论）
  function exportDetailCSV() {
    if (!currentDetail) return;

    // 笔记基本信息
    const noteHeaders = ['笔记ID', '标题', '作者', '类型', '正文', '点赞数', '收藏数', '评论数', '分享数', '链接', '提取时间'];
    const noteRow = [
      currentDetail.id,
      `"${(currentDetail.title || '').replace(/"/g, '""')}"`,
      `"${(currentDetail.author?.nickname || '').replace(/"/g, '""')}"`,
      currentDetail.type,
      `"${(currentDetail.desc || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
      currentDetail.interactInfo?.likedCount || 0,
      currentDetail.interactInfo?.collectedCount || 0,
      currentDetail.interactInfo?.commentCount || 0,
      currentDetail.interactInfo?.shareCount || 0,
      currentDetail.noteUrl,
      currentDetail.extractTime
    ];

    // 评论数据
    const commentHeaders = ['评论ID', '评论用户', '评论内容', '点赞数', '时间', 'IP位置', '是否回复', '回复对象'];
    const commentRows = [];

    (currentDetail.comments || []).forEach(comment => {
      // 一级评论
      commentRows.push([
        comment.id,
        `"${(comment.user?.nickname || '').replace(/"/g, '""')}"`,
        `"${(comment.content || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
        comment.likeCount || 0,
        comment.createTime || '',
        comment.ipLocation || '',
        '否',
        ''
      ]);

      // 楼中楼回复
      (comment.subComments || []).forEach(sub => {
        commentRows.push([
          sub.id,
          `"${(sub.user?.nickname || '').replace(/"/g, '""')}"`,
          `"${(sub.content || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
          sub.likeCount || 0,
          sub.createTime || '',
          sub.ipLocation || '',
          '是',
          `"${(sub.replyTo || '').replace(/"/g, '""')}"`
        ]);
      });
    });

    // 组合 CSV 内容
    let csvContent = '=== 笔记信息 ===\n';
    csvContent += noteHeaders.join(',') + '\n';
    csvContent += noteRow.join(',') + '\n\n';
    csvContent += '=== 评论数据 ===\n';
    csvContent += commentHeaders.join(',') + '\n';
    csvContent += commentRows.map(row => row.join(',')).join('\n');

    // 添加 BOM 以支持中文
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiaohongshu_detail_${currentDetail.id}_${formatDate()}.csv`;
    a.click();
    
    URL.revokeObjectURL(url);
  }

  // 格式化日期
  function formatDate() {
    const now = new Date();
    return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  }

  // 加载已存储的数据
  async function loadStoredData() {
    try {
      const data = await chrome.storage.local.get(['extractedNotes', 'lastExtractTime']);
      if (data.extractedNotes && data.extractedNotes.length > 0) {
        currentNotes = data.extractedNotes;
        updateStats(currentNotes);
        renderNotes(currentNotes);
        exportBtn.disabled = false;
        exportCsvBtn.disabled = false;
        if (data.lastExtractTime) {
          extractTime.textContent = new Date(data.lastExtractTime).toLocaleString('zh-CN');
        }
      }
    } catch (error) {
      console.error('加载存储数据失败:', error);
    }
  }

  // 绑定首页模式事件
  extractBtn.addEventListener('click', () => extractNotes(false));
  scrollExtractBtn.addEventListener('click', () => extractNotes(true));
  exportBtn.addEventListener('click', exportJSON);
  exportCsvBtn.addEventListener('click', exportCSV);

  // 绑定详情页模式事件
  extractDetailBtn.addEventListener('click', extractDetail);
  loadAllCommentsBtn.addEventListener('click', loadAllComments);
  refreshCommentsBtn.addEventListener('click', refreshComments);
  exportDetailBtn.addEventListener('click', exportDetailJSON);
  exportDetailCsvBtn.addEventListener('click', exportDetailCSV);

  // 初始化
  checkCurrentTab();
  loadStoredData();
});

