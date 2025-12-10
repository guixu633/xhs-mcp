// 小红书笔记提取器 - 注入脚本
// 运行在页面 Main World，可以访问 window 对象

(function() {
  'use strict';

  // 监听来自 content script 的请求
  window.addEventListener('xhs_extractor_request', (event) => {
    const { id, type, path } = event.detail;
    
    try {
      let result = null;
      
      if (type === 'getInitialState') {
        result = getInitialState(path);
      }
      
      // 发送响应回 content script
      window.dispatchEvent(new CustomEvent('xhs_extractor_response', {
        detail: {
          id,
          success: true,
          data: result
        }
      }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('xhs_extractor_response', {
        detail: {
          id,
          success: false,
          error: error.message
        }
      }));
    }
  });

  // 获取 __INITIAL_STATE__ 数据
  function getInitialState(path) {
    const state = window.__INITIAL_STATE__;
    if (!state) return null;
    
    if (!path) return JSON.parse(JSON.stringify(state));

    const paths = path.split('.');
    let result = state;
    
    for (const p of paths) {
      if (!result) return null;
      // 处理 Vue 响应式对象
      result = result._rawValue || result._value || result;
      if (p) result = result[p];
    }
    
    // 最终也处理一下响应式
    result = result?._rawValue || result?._value || result;
    
    // 返回纯对象（去除响应式代理）
    return JSON.parse(JSON.stringify(result || null));
  }

  console.log('💉 小红书提取器：注入脚本已加载');
})();
