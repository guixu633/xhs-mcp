// 小红书笔记提取器 - 弹出界面脚本

document.addEventListener('DOMContentLoaded', () => {
  // 获取 DOM 元素
  const extractBtn = document.getElementById('extractBtn');
  const scrollExtractBtn = document.getElementById('scrollExtractBtn');
  const exportBtn = document.getElementById('exportBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const statusIndicator = document.getElementById('statusIndicator');
  const statusText = document.getElementById('statusText');
  const stats = document.getElementById('stats');
  const noteCount = document.getElementById('noteCount');
  const videoCount = document.getElementById('videoCount');
  const imageCount = document.getElementById('imageCount');
  const notesList = document.getElementById('notesList');
  const emptyState = document.getElementById('emptyState');
  const extractTime = document.getElementById('extractTime');

  // 当前提取的笔记数据
  let currentNotes = [];

  // 更新状态显示
  function updateStatus(status, message) {
    statusIndicator.className = 'status-indicator ' + status;
    statusText.textContent = message;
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

  // 检查是否在小红书页面
  async function checkCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const isXHS = tab?.url?.includes('xiaohongshu.com');
    
    if (!isXHS) {
      updateStatus('error', '请打开小红书页面');
      extractBtn.disabled = true;
      scrollExtractBtn.disabled = true;
    } else {
      updateStatus('ready', '准备就绪');
      extractBtn.disabled = false;
      scrollExtractBtn.disabled = false;
    }
    
    return { tab, isXHS };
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

  // 绑定事件
  extractBtn.addEventListener('click', () => extractNotes(false));
  scrollExtractBtn.addEventListener('click', () => extractNotes(true));
  exportBtn.addEventListener('click', exportJSON);
  exportCsvBtn.addEventListener('click', exportCSV);

  // 初始化
  checkCurrentTab();
  loadStoredData();
});

