// 小红书笔记提取器 - 后台脚本

// 安装时初始化
chrome.runtime.onInstalled.addListener(() => {
  console.log('📕 小红书笔记提取器已安装');
  
  // 初始化存储
  chrome.storage.local.set({
    extractedNotes: [],
    lastExtractTime: null
  });
});

// 监听来自 content script 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'notifyExtraction') {
    // 显示提取完成通知
    chrome.action.setBadgeText({
      text: String(request.count),
      tabId: sender.tab.id
    });
    chrome.action.setBadgeBackgroundColor({
      color: '#ff2442',
      tabId: sender.tab.id
    });
  }
  return true;
});

// 标签页更新时清除徽章
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    chrome.action.setBadgeText({
      text: '',
      tabId: tabId
    });
  }
});

