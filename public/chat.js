// ===================== WindTalk 聊天客户端 =====================
// 版本: 2.0.1 (消息重复问题修复版)
// 修复: 发送消息时出现重复显示问题

document.addEventListener('DOMContentLoaded', function() {
  
  // ========== 1. 全局配置和状态 ==========
  const CONFIG = {
    MAX_MESSAGE_LENGTH: 500,
    AUTO_SCROLL_DELAY: 50,
    RECONNECT_DELAY: 3000,
    MESSAGE_LIMIT: 1000,
    MESSAGE_TIMEOUT: 10000 // 10秒超时
  };
  
  // 应用状态
  const state = {
    token: localStorage.getItem('token'),
    user: null,
    onlineUsers: [],
    currentChatMode: 'group', // 'group' 或 'private'
    currentPrivateRecipient: null,
    isUserListOpen: false,
    socket: null,
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
    isConnected: false,
    pendingMessages: new Map(), // 存储待确认的消息
    messageTimestamps: new Set(), // 用于去重的消息时间戳
    lastMessageSent: null, // 记录最后发送的消息
    isProcessingMessage: false
  };
  
  // DOM元素引用
  const elements = {
    messagesContainer: document.getElementById('messages'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),
    userListContainer: document.getElementById('userListContainer'),
    userListToggle: document.getElementById('userListToggle'),
    onlineCount: document.getElementById('onlineCount'),
    userListIcon: document.getElementById('userListIcon')
  };
  
  // ========== 2. 初始化检查 ==========
  
  // 验证登录状态
  function validateAuth() {
    try {
      const userData = localStorage.getItem('user');
      if (userData) {
        state.user = JSON.parse(userData);
      }
      
      if (!state.token || !state.user || !state.user.id) {
        console.warn('登录信息不完整，跳转到登录页');
        localStorage.clear();
        window.location.href = '/login.html';
        return false;
      }
      
      return true;
    } catch (error) {
      console.error('验证登录状态失败:', error);
      localStorage.clear();
      window.location.href = '/login.html';
      return false;
    }
  }
  
  // 验证DOM元素
  function validateElements() {
    const requiredElements = ['messagesContainer', 'messageInput', 'sendBtn', 'userListContainer', 'userListToggle'];
    
    for (const elementName of requiredElements) {
      if (!elements[elementName]) {
        console.error(`缺少必要DOM元素: ${elementName}`);
        return false;
      }
    }
    
    return true;
  }
  
  // ========== 3. 工具函数 ==========
  
  // 安全显示系统消息
  function showSystemMessage(text) {
    if (!elements.messagesContainer || !text || typeof text !== 'string') {
      console.warn('无法显示系统消息: 参数无效');
      return;
    }
    
    try {
      const cleanText = text
        .replace(/\[系统\]/g, '')
        .replace(/系统:/g, '')
        .trim();
      
      const systemDiv = document.createElement('div');
      systemDiv.className = 'system-message';
      systemDiv.textContent = cleanText;
      
      elements.messagesContainer.appendChild(systemDiv);
      scrollToBottom();
    } catch (error) {
      console.error('显示系统消息失败:', error);
    }
  }
  
  // 平滑滚动到底部
  function scrollToBottom() {
    if (!elements.messagesContainer) return;
    
    requestAnimationFrame(() => {
      try {
        elements.messagesContainer.scrollTo({
          top: elements.messagesContainer.scrollHeight,
          behavior: 'smooth'
        });
      } catch (error) {
        elements.messagesContainer.scrollTop = elements.messagesContainer.scrollHeight;
      }
    });
  }
  
  // 更新在线用户计数
  function updateOnlineCount(count) {
    if (!elements.onlineCount) return;
    
    elements.onlineCount.textContent = count;
  }
  
  // 自适应输入框高度
  function autoResizeInput() {
    if (!elements.messageInput) return;
    
    requestAnimationFrame(() => {
      elements.messageInput.style.height = 'auto';
      const newHeight = Math.min(elements.messageInput.scrollHeight, 180);
      elements.messageInput.style.height = `${newHeight}px`;
    });
  }
  
  // 格式化时间
  function formatTime(timestamp) {
    try {
      const date = new Date(timestamp);
      if (isNaN(date.getTime())) {
        return new Date().toLocaleTimeString('zh-CN', { 
          hour: '2-digit', 
          minute: '2-digit' 
        });
      }
      
      return date.toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit' 
      });
    } catch (error) {
      return new Date().toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit' 
      });
    }
  }
  
  // 生成消息唯一ID
  function generateMessageId(content, timestamp) {
    const userId = state.user?.id || 'unknown';
    const timeStr = new Date(timestamp).getTime().toString();
    const contentHash = btoa(encodeURIComponent(content)).substring(0, 16);
    return `${userId}_${timeStr}_${contentHash}`;
  }
  
  // 检查消息是否重复
  function isDuplicateMessage(messageData) {
    if (!messageData || !messageData.timestamp) return false;
    
    const messageId = generateMessageId(
      messageData.content || '',
      messageData.timestamp
    );
    
    // 检查是否是最近发送的消息
    if (state.lastMessageSent && state.lastMessageSent.content === messageData.content) {
      const timeDiff = Math.abs(
        new Date(messageData.timestamp).getTime() - 
        new Date(state.lastMessageSent.timestamp).getTime()
      );
      
      // 如果时间差小于3秒且内容相同，认为是重复消息
      if (timeDiff < 3000 && messageData.content === state.lastMessageSent.content) {
        return true;
      }
    }
    
    // 检查时间戳集合
    const timestampKey = `${messageData.timestamp}_${messageData.content}`;
    if (state.messageTimestamps.has(timestampKey)) {
      return true;
    }
    
    // 添加到时间戳集合
    state.messageTimestamps.add(timestampKey);
    
    // 清理旧的时间戳（避免内存泄漏）
    if (state.messageTimestamps.size > 100) {
      const iterator = state.messageTimestamps.values();
      const oldest = iterator.next().value;
      state.messageTimestamps.delete(oldest);
    }
    
    return false;
  }
  
  // ========== 4. 用户列表管理 ==========
  
  // 渲染用户列表
  function renderUserList() {
    if (!elements.userListContainer) return;
    
    elements.userListContainer.innerHTML = '';
    
    const titleDiv = document.createElement('div');
    titleDiv.className = 'user-list-title';
    titleDiv.innerHTML = `
      <div class="user-list-header">
        <span>在线用户 (${state.onlineUsers.length})</span>
        ${state.currentChatMode === 'private' ? 
          '<button class="back-to-group-btn">👈 返回群聊</button>' : 
          ''}
      </div>
    `;
    
    elements.userListContainer.appendChild(titleDiv);
    
    if (state.currentChatMode === 'private') {
      const backBtn = titleDiv.querySelector('.back-to-group-btn');
      if (backBtn) {
        backBtn.addEventListener('click', switchToGroupChat);
      }
    }
    
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'user-list-scroll';
    
    state.onlineUsers.forEach(user => {
      const userItem = createUserListItem(user);
      scrollContainer.appendChild(userItem);
    });
    
    elements.userListContainer.appendChild(scrollContainer);
  }
  
  // 创建单个用户列表项
  function createUserListItem(user) {
    const userDiv = document.createElement('div');
    userDiv.className = `user-item ${user.isSelf ? 'self' : ''}`;
    
    const nicknameSpan = document.createElement('span');
    nicknameSpan.className = 'user-nickname';
    nicknameSpan.textContent = user.isSelf ? `${user.nickname}（自己）` : user.nickname;
    userDiv.appendChild(nicknameSpan);
    
    if (!user.isSelf) {
      const privateBtn = document.createElement('button');
      privateBtn.className = 'private-chat-btn';
      privateBtn.innerHTML = '💬';
      privateBtn.title = '发起私聊';
      privateBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startPrivateChat(user);
      });
      userDiv.appendChild(privateBtn);
    }
    
    return userDiv;
  }
  
  // ========== 5. 聊天模式切换 ==========
  
  // 切换到群聊模式
  function switchToGroupChat() {
    try {
      console.log('切换到群聊模式');
      
      state.currentChatMode = 'group';
      state.currentPrivateRecipient = null;
      
      const privateStatus = document.getElementById('private-chat-status');
      if (privateStatus) {
        privateStatus.style.display = 'none';
      }
      
      if (elements.messageInput) {
        elements.messageInput.placeholder = '输入消息（Shift+Enter换行）...';
        elements.messageInput.removeAttribute('data-private-mode');
        elements.messageInput.focus();
      }
      
      if (elements.messagesContainer) {
        elements.messagesContainer.innerHTML = '';
      }
      
      renderUserList();
      
      if (state.socket && state.isConnected) {
        state.socket.emit('request_online_users');
      }
      
      showSystemMessage('已切换到群聊模式');
      
    } catch (error) {
      console.error('切换到群聊模式失败:', error);
    }
  }
  
  // 开始私聊
  function startPrivateChat(recipient) {
    try {
      if (!recipient || !recipient.id) {
        console.error('私聊接收者无效:', recipient);
        showSystemMessage('无法开始私聊: 用户信息无效');
        return;
      }
      
      console.log(`开始私聊: ${recipient.nickname}`);
      
      state.currentChatMode = 'private';
      state.currentPrivateRecipient = recipient;
      
      let privateStatus = document.getElementById('private-chat-status');
      if (!privateStatus) {
        privateStatus = document.createElement('div');
        privateStatus.id = 'private-chat-status';
        privateStatus.className = 'private-chat-status';
        document.body.appendChild(privateStatus);
      }
      
      privateStatus.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="color: #4299e1; font-weight: bold; font-size: 16px;">💬</span>
          <span style="font-weight: 600; color: #2b6cb0; font-size: 14px;">私聊: ${recipient.nickname}</span>
        </div>
        <button class="exit-private-btn">✕</button>
      `;
      
      privateStatus.style.display = 'flex';
      
      const exitBtn = privateStatus.querySelector('.exit-private-btn');
      if (exitBtn) {
        exitBtn.addEventListener('click', switchToGroupChat);
      }
      
      if (elements.messageInput) {
        elements.messageInput.placeholder = `私聊 ${recipient.nickname}（Shift+Enter换行）...`;
        elements.messageInput.setAttribute('data-private-mode', 'true');
        elements.messageInput.focus();
      }
      
      if (elements.messagesContainer) {
        elements.messagesContainer.innerHTML = '';
      }
      
      renderUserList();
      
      if (state.socket && state.isConnected) {
        state.socket.emit('request_private_history', { recipientId: recipient.id });
      }
      
    } catch (error) {
      console.error('开始私聊失败:', error);
      showSystemMessage('开始私聊失败');
    }
  }
  
  // ========== 6. 消息处理系统（修复重复问题）==========
  
  // 添加消息到界面（带防重复检查）
  function addMessage(messageData, options = {}) {
    if (!elements.messagesContainer || !messageData) return;
    
    const {
      isSelf = false,
      isPrivate = false,
      isHistory = false,
      isSystem = false,
      isPending = false,
      messageId = null
    } = options;
    
    // 系统消息直接显示
    if (isSystem) {
      return showSystemMessage(messageData.content);
    }
    
    // 检查是否重复消息
    if (!isPending && isDuplicateMessage(messageData)) {
      console.log('检测到重复消息，跳过显示:', messageData.content);
      return;
    }
    
    // 消息过滤
    if (state.currentChatMode === 'private' && !isPrivate && !isHistory) {
      return;
    }
    
    if (state.currentChatMode === 'group' && isPrivate && !isHistory) {
      return;
    }
    
    // 私聊模式下的额外过滤
    if (state.currentChatMode === 'private' && state.currentPrivateRecipient) {
      const senderId = String(messageData.sender?._id || messageData.sender?.id);
      const recipientId = String(messageData.recipient?._id || messageData.recipient);
      const currentUserId = String(state.user?.id);
      const recipientUserId = String(state.currentPrivateRecipient?.id);
      
      const isRelevantPrivateMessage = 
        (senderId === currentUserId && recipientId === recipientUserId) ||
        (senderId === recipientUserId && (recipientId === currentUserId || !recipientId));
      
      if (!isRelevantPrivateMessage && isPrivate) {
        return;
      }
    }
    
    try {
      // 如果是待处理消息，先标记为已处理
      if (messageId && state.pendingMessages.has(messageId)) {
        state.pendingMessages.delete(messageId);
      }
      
      const messageDiv = document.createElement('div');
      
      // 构建CSS类
      const classes = ['message'];
      if (isSelf) classes.push('self');
      if (isPrivate) classes.push('private');
      if (isHistory) classes.push('history');
      if (isPending) classes.push('pending');
      messageDiv.className = classes.join(' ');
      
      // 如果是待处理消息，添加特殊标记
      if (isPending) {
        messageDiv.setAttribute('data-pending-id', messageId || '');
      }
      
      // 消息元信息
      const metaDiv = document.createElement('div');
      metaDiv.className = 'message-meta';
      
      // 发送者
      const senderSpan = document.createElement('span');
      senderSpan.className = 'message-sender';
      senderSpan.textContent = isSelf ? '我' : (messageData.sender?.nickname || '未知用户');
      metaDiv.appendChild(senderSpan);
      
      // 时间
      const timeSpan = document.createElement('span');
      timeSpan.className = 'message-time';
      timeSpan.textContent = formatTime(messageData.timestamp);
      
      // 如果是待处理消息，添加发送中标志
      if (isPending) {
        const pendingSpan = document.createElement('span');
        pendingSpan.className = 'message-pending';
        pendingSpan.textContent = ' 🕐';
        pendingSpan.style.color = '#718096';
        pendingSpan.style.fontSize = '10px';
        timeSpan.appendChild(pendingSpan);
      }
      
      metaDiv.appendChild(timeSpan);
      messageDiv.appendChild(metaDiv);
      
      // 消息内容
      const contentDiv = document.createElement('div');
      contentDiv.className = 'message-content';
      contentDiv.textContent = messageData.content || '';
      messageDiv.appendChild(contentDiv);
      
      // 添加到容器
      elements.messagesContainer.appendChild(messageDiv);
      
      // 滚动到底部
      setTimeout(scrollToBottom, CONFIG.AUTO_SCROLL_DELAY);
      
      // 限制消息数量
      limitMessageCount();
      
    } catch (error) {
      console.error('添加消息失败:', error);
    }
  }
  
  // 更新待处理消息状态
  function updatePendingMessage(messageId, serverMessage) {
    const pendingMessage = document.querySelector(`[data-pending-id="${messageId}"]`);
    if (pendingMessage) {
      // 移除待处理标记
      pendingMessage.classList.remove('pending');
      
      // 更新时间显示
      const timeSpan = pendingMessage.querySelector('.message-time');
      if (timeSpan && serverMessage.timestamp) {
        timeSpan.textContent = formatTime(serverMessage.timestamp);
      }
      
      // 移除待处理属性
      pendingMessage.removeAttribute('data-pending-id');
    }
  }
  
  // 限制消息数量
  function limitMessageCount() {
    if (!elements.messagesContainer) return;
    
    const messages = elements.messagesContainer.querySelectorAll('.message, .system-message');
    if (messages.length > CONFIG.MESSAGE_LIMIT) {
      const messagesToRemove = messages.length - CONFIG.MESSAGE_LIMIT;
      for (let i = 0; i < messagesToRemove; i++) {
        if (messages[i].parentNode === elements.messagesContainer) {
          elements.messagesContainer.removeChild(messages[i]);
        }
      }
    }
  }
  
  // 发送消息
  function sendMessage() {
    if (state.isProcessingMessage) {
      console.log('正在处理上一条消息，请稍候...');
      return;
    }
    
    if (!elements.messageInput) return;
    
    const content = elements.messageInput.value.trim();
    if (!content) {
      elements.messageInput.focus();
      return;
    }
    
    if (content.length > CONFIG.MAX_MESSAGE_LENGTH) {
      showSystemMessage(`消息过长，最多允许${CONFIG.MAX_MESSAGE_LENGTH}个字符`);
      return;
    }
    
    state.isProcessingMessage = true;
    
    try {
      if (state.currentChatMode === 'group') {
        sendGroupMessage(content);
      } else if (state.currentChatMode === 'private' && state.currentPrivateRecipient) {
        sendPrivateMessage(content);
      } else {
        showSystemMessage('无法发送消息: 聊天模式无效');
      }
      
      // 清空输入框
      elements.messageInput.value = '';
      autoResizeInput();
      
      // 重置处理状态
      setTimeout(() => {
        state.isProcessingMessage = false;
      }, 500);
      
    } catch (error) {
      console.error('发送消息失败:', error);
      showSystemMessage('发送消息失败，请重试');
      state.isProcessingMessage = false;
    }
  }
  
  // 发送群聊消息（修复版）
  function sendGroupMessage(content) {
    if (!content || !state.socket || !state.isConnected) {
      showSystemMessage('无法发送消息: 连接已断开');
      return;
    }
    
    const timestamp = new Date().toISOString();
    const messageId = generateMessageId(content, timestamp);
    
    // 记录最后发送的消息（用于去重）
    state.lastMessageSent = {
      content: content,
      timestamp: timestamp,
      isPrivate: false
    };
    
    // 创建临时消息（乐观更新）
    const tempMessage = {
      content,
      sender: {
        _id: state.user.id,
        nickname: state.user.nickname
      },
      timestamp: timestamp
    };
    
    // 添加为待处理消息
    addMessage(tempMessage, { 
      isSelf: true, 
      isPending: true,
      messageId: messageId 
    });
    
    // 存储待确认消息
    state.pendingMessages.set(messageId, {
      content: content,
      timestamp: timestamp,
      type: 'group'
    });
    
    // 发送到服务器
    state.socket.emit('group_message', content, (error) => {
      if (error) {
        console.error('发送群聊消息失败:', error);
        showSystemMessage('发送失败: ' + (error.message || '网络错误'));
        
        // 标记消息为发送失败
        const pendingMessage = document.querySelector(`[data-pending-id="${messageId}"]`);
        if (pendingMessage) {
          pendingMessage.classList.add('failed');
          const timeSpan = pendingMessage.querySelector('.message-time');
          if (timeSpan) {
            timeSpan.textContent += ' ❌';
          }
        }
        
        // 从待处理列表中移除
        state.pendingMessages.delete(messageId);
      }
    });
    
    // 设置超时处理
    setTimeout(() => {
      if (state.pendingMessages.has(messageId)) {
        console.warn(`消息发送超时: ${messageId}`);
        state.pendingMessages.delete(messageId);
      }
    }, CONFIG.MESSAGE_TIMEOUT);
  }
  
  // 发送私聊消息（修复版）
  function sendPrivateMessage(content) {
    if (!content || !state.currentPrivateRecipient || !state.socket || !state.isConnected) {
      showSystemMessage('无法发送私聊消息: 连接或接收者信息无效');
      return;
    }
    
    const timestamp = new Date().toISOString();
    const messageId = generateMessageId(content, timestamp);
    
    // 记录最后发送的消息
    state.lastMessageSent = {
      content: content,
      timestamp: timestamp,
      isPrivate: true,
      recipientId: state.currentPrivateRecipient.id
    };
    
    // 创建临时消息
    const tempMessage = {
      content,
      sender: {
        _id: state.user.id,
        nickname: state.user.nickname
      },
      recipient: state.currentPrivateRecipient.id,
      timestamp: timestamp
    };
    
    // 添加为待处理消息
    addMessage(tempMessage, { 
      isSelf: true, 
      isPrivate: true,
      isPending: true,
      messageId: messageId 
    });
    
    // 存储待确认消息
    state.pendingMessages.set(messageId, {
      content: content,
      timestamp: timestamp,
      type: 'private',
      recipientId: state.currentPrivateRecipient.id
    });
    
    // 发送到服务器
    state.socket.emit('private_message', {
      recipientId: state.currentPrivateRecipient.id,
      content: content
    }, (error) => {
      if (error) {
        console.error('发送私聊消息失败:', error);
        showSystemMessage('私聊发送失败: ' + (error.message || '网络错误'));
        
        // 标记消息为发送失败
        const pendingMessage = document.querySelector(`[data-pending-id="${messageId}"]`);
        if (pendingMessage) {
          pendingMessage.classList.add('failed');
          const timeSpan = pendingMessage.querySelector('.message-time');
          if (timeSpan) {
            timeSpan.textContent += ' ❌';
          }
        }
        
        // 从待处理列表中移除
        state.pendingMessages.delete(messageId);
      }
    });
    
    // 设置超时处理
    setTimeout(() => {
      if (state.pendingMessages.has(messageId)) {
        console.warn(`私聊消息发送超时: ${messageId}`);
        state.pendingMessages.delete(messageId);
      }
    }, CONFIG.MESSAGE_TIMEOUT);
  }
  
  // ========== 7. Socket.IO 连接管理 ==========
  
  // 连接Socket
  function connectSocket() {
    try {
      if (state.socket) {
        state.socket.disconnect();
        state.socket = null;
      }
      
      const socketUrl = window.location.origin;
      console.log('连接Socket服务器:', socketUrl);
      
      state.socket = io(socketUrl, {
        auth: { token: state.token },
        reconnection: true,
        reconnectionAttempts: state.maxReconnectAttempts,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 20000,
        transports: ['websocket', 'polling'],
        query: {
          userId: state.user?.id,
          nickname: state.user?.nickname
        }
      });
      
      setupSocketEvents();
      
      const connectionTimeout = setTimeout(() => {
        if (state.socket && !state.isConnected) {
          console.warn('Socket连接超时');
          state.socket.disconnect();
          showSystemMessage('连接超时，正在重试...');
          setTimeout(connectSocket, CONFIG.RECONNECT_DELAY);
        }
      }, 15000);
      
      state.socket.once('connect', () => {
        clearTimeout(connectionTimeout);
      });
      
    } catch (error) {
      console.error('创建Socket连接失败:', error);
      showSystemMessage('连接服务器失败，将在3秒后重试...');
      setTimeout(connectSocket, CONFIG.RECONNECT_DELAY);
    }
  }
  
  // 设置Socket事件监听
  function setupSocketEvents() {
    if (!state.socket) return;
    
    const socket = state.socket;
    
    // 连接成功
    socket.on('connect', () => {
      console.log('Socket连接成功');
      state.isConnected = true;
      state.reconnectAttempts = 0;
      showSystemMessage('已连接到聊天服务器');
      
      socket.emit('request_online_users');
      
      // 重新发送未确认的消息
      resendPendingMessages();
    });
    
    // 连接错误
    socket.on('connect_error', (error) => {
      console.error('Socket连接错误:', error);
      state.isConnected = false;
      showSystemMessage(`连接错误: ${error.message}`);
      
      if (state.reconnectAttempts < state.maxReconnectAttempts) {
        state.reconnectAttempts++;
        const delay = Math.min(1000 * Math.pow(2, state.reconnectAttempts), 10000);
        console.log(`将在 ${delay}ms 后重连 (尝试 ${state.reconnectAttempts}/${state.maxReconnectAttempts})`);
        setTimeout(connectSocket, delay);
      }
    });
    
    // 断开连接
    socket.on('disconnect', (reason) => {
      console.log('Socket断开连接:', reason);
      state.isConnected = false;
      
      if (reason === 'io server disconnect') {
        showSystemMessage('服务器主动断开连接');
      } else if (reason !== 'io client disconnect') {
        showSystemMessage('连接已断开，正在尝试重连...');
      }
    });
    
    // 重连成功
    socket.on('reconnect', (attemptNumber) => {
      console.log(`Socket重连成功 (尝试 ${attemptNumber} 次)`);
      state.isConnected = true;
      showSystemMessage('重新连接成功');
      socket.emit('request_online_users');
    });
    
    // 重连失败
    socket.on('reconnect_failed', () => {
      console.error('Socket重连失败');
      state.isConnected = false;
      showSystemMessage('重连失败，请刷新页面或检查网络');
    });
    
    // 用户列表更新
    socket.on('online_users', (users) => {
      if (!Array.isArray(users)) return;
      
      state.onlineUsers = users.map(user => ({
        id: String(user._id || user.id),
        nickname: user.nickname || '未知用户',
        isSelf: String(user._id || user.id) === String(state.user?.id)
      }));
      
      console.log('用户列表更新:', state.onlineUsers.length, '人在线');
      
      updateOnlineCount(state.onlineUsers.length);
      renderUserList();
      
      if (state.currentChatMode === 'private' && state.currentPrivateRecipient) {
        const updatedRecipient = state.onlineUsers.find(u => u.id === state.currentPrivateRecipient.id);
        if (updatedRecipient) {
          state.currentPrivateRecipient = updatedRecipient;
          updatePrivateChatStatusBar(updatedRecipient);
        }
      }
    });
    
    // 系统消息
    socket.on('system_message', (data) => {
      if (!data || !data.content) return;
      addMessage(data, { isSystem: true });
    });
    
    // 历史消息
    socket.on('history_message', (msg) => {
      if (!msg || !msg.content) return;
      
      const isSelf = String(msg.sender?._id) === String(state.user?.id);
      const isPrivate = msg.type === 'private' || msg.isPrivate;
      
      addMessage(msg, { isSelf, isPrivate, isHistory: true });
    });
    
    // 新群聊消息（修复重复问题）
    socket.on('new_message', (msg) => {
      if (!msg || !msg.sender) return;
      
      const isSelf = String(msg.sender._id) === String(state.user?.id);
      
      // 如果是自己发送的消息，检查是否是待处理消息
      if (isSelf) {
        // 查找对应的待处理消息ID
        const pendingMessage = Array.from(state.pendingMessages.entries()).find(
          ([, pending]) => pending.content === msg.content && pending.type === 'group'
        );
        
        if (pendingMessage) {
          const [messageId] = pendingMessage;
          // 更新待处理消息状态
          updatePendingMessage(messageId, msg);
          state.pendingMessages.delete(messageId);
          return; // 不重复添加消息
        }
      }
      
      addMessage(msg, { isSelf });
    });
    
    // 私聊消息（修复重复问题）
    socket.on('private_message', (msg) => {
      if (!msg || !msg.sender || !msg.recipient) return;
      
      const userId = String(state.user?.id);
      const senderId = String(msg.sender._id);
      const recipientId = String(msg.recipient);
      const isSelf = senderId === userId;
      
      // 检查是否是发给我的消息
      if (recipientId === userId) {
        // 如果是自己发送的消息，检查是否是待处理消息
        if (isSelf) {
          const pendingMessage = Array.from(state.pendingMessages.entries()).find(
            ([, pending]) => 
              pending.content === msg.content && 
              pending.type === 'private' &&
              pending.recipientId === recipientId
          );
          
          if (pendingMessage) {
            const [messageId] = pendingMessage;
            updatePendingMessage(messageId, msg);
            state.pendingMessages.delete(messageId);
            return; // 不重复添加消息
          }
        }
        
        // 如果是当前私聊对象的消息，直接显示
        if (state.currentChatMode === 'private' && 
            state.currentPrivateRecipient && 
            String(state.currentPrivateRecipient.id) === senderId) {
          addMessage(msg, { isSelf, isPrivate: true });
        }
        // 否则显示通知
        else if (state.currentChatMode !== 'private' || 
                (state.currentPrivateRecipient && String(state.currentPrivateRecipient.id) !== senderId)) {
          showSystemMessage(`${msg.sender.nickname} 给你发送了私聊消息`);
        }
      }
    });
    
    // 用户加入
    socket.on('user_join', () => {
      if (socket) {
        socket.emit('request_online_users');
      }
    });
    
    // 用户离开
    socket.on('user_leave', () => {
      if (socket) {
        socket.emit('request_online_users');
      }
    });
    
    // 会话过期
    socket.on('session_expired', (data) => {
      console.error('会话过期:', data);
      showSystemMessage('会话已过期，请重新登录');
      
      setTimeout(() => {
        localStorage.clear();
        window.location.href = '/login.html';
      }, 2000);
    });
  }
  
  // 重新发送未确认的消息
  function resendPendingMessages() {
    if (state.pendingMessages.size === 0) return;
    
    console.log(`尝试重新发送 ${state.pendingMessages.size} 条未确认消息`);
    
    for (const [messageId, pending] of state.pendingMessages.entries()) {
      setTimeout(() => {
        if (pending.type === 'group') {
          sendGroupMessage(pending.content);
        } else if (pending.type === 'private') {
          sendPrivateMessage(pending.content);
        }
      }, 100);
    }
  }
  
  // 更新私聊状态栏
  function updatePrivateChatStatusBar(recipient) {
    const privateStatus = document.getElementById('private-chat-status');
    if (privateStatus && recipient) {
      const statusText = privateStatus.querySelector('span:nth-child(2)');
      if (statusText) {
        statusText.textContent = `私聊: ${recipient.nickname}`;
      }
    }
  }
  
  // ========== 8. 下载聊天记录功能 ==========
  
  // 添加隐藏下载按钮
  function addHiddenDownloadFeature() {
    if (document.getElementById('downloadButtonContainer')) {
      return;
    }
    
    try {
      const container = document.createElement('div');
      container.id = 'downloadButtonContainer';
      container.className = 'download-button-container';
      container.title = '下载完整聊天记录';
      
      const downloadBtn = document.createElement('button');
      downloadBtn.id = 'hiddenDownloadBtn';
      downloadBtn.innerHTML = '💾';
      downloadBtn.title = '下载完整聊天记录';
      
      container.appendChild(downloadBtn);
      document.body.appendChild(container);
      
      // 拖拽功能
      let isDragging = false;
      let startX, startY, initialX, initialY;
      
      container.addEventListener('mousedown', startDrag);
      container.addEventListener('touchstart', startDrag);
      
      function startDrag(e) {
        isDragging = true;
        
        if (e.type === 'mousedown') {
          startX = e.clientX;
          startY = e.clientY;
        } else {
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
        }
        
        const rect = container.getBoundingClientRect();
        initialX = rect.left;
        initialY = rect.top;
        
        document.addEventListener('mousemove', drag);
        document.addEventListener('touchmove', drag);
        document.addEventListener('mouseup', stopDrag);
        document.addEventListener('touchend', stopDrag);
        
        e.preventDefault();
      }
      
      function drag(e) {
        if (!isDragging) return;
        
        let clientX, clientY;
        if (e.type === 'mousemove') {
          clientX = e.clientX;
          clientY = e.clientY;
        } else {
          clientX = e.touches[0].clientX;
          clientY = e.touches[0].clientY;
        }
        
        const deltaX = clientX - startX;
        const deltaY = clientY - startY;
        
        container.style.right = 'auto';
        container.style.top = `${initialY + deltaY}px`;
        container.style.left = `${initialX + deltaX}px`;
      }
      
      function stopDrag() {
        isDragging = false;
        document.removeEventListener('mousemove', drag);
        document.removeEventListener('touchmove', drag);
        document.removeEventListener('mouseup', stopDrag);
        document.removeEventListener('touchend', stopDrag);
      }
      
      // 下载功能
      downloadBtn.addEventListener('click', async () => {
        try {
          const originalHTML = downloadBtn.innerHTML;
          downloadBtn.innerHTML = '⏳';
          
          const infoRes = await fetch('/api/chat/logs/info');
          if (!infoRes.ok) throw new Error('获取文件信息失败');
          
          const info = await infoRes.json();
          
          const confirmed = confirm(
            `📁 完整聊天记录下载\n\n` +
            `📊 统计信息：\n` +
            `- 总消息数：${info.totalMessages}\n` +
            `- 群聊消息：${info.groupMessages}\n` +
            `- 私聊消息：${info.privateMessages}\n` +
            `- 文件大小：${info.fileSize}\n\n` +
            `确定下载吗？`
          );
          
          if (confirmed) {
            window.open('/api/chat/logs/download', '_blank');
          }
          
          setTimeout(() => {
            downloadBtn.innerHTML = originalHTML;
          }, 1000);
          
        } catch (error) {
          console.error('下载聊天记录失败:', error);
          alert('下载失败：' + error.message);
          downloadBtn.innerHTML = '💾';
        }
      });
      
    } catch (error) {
      console.error('添加下载功能失败:', error);
    }
  }
  
  // ========== 9. 事件监听器绑定 ==========
  
  // 绑定输入框事件
  function bindInputEvents() {
    if (!elements.messageInput) return;
    
    elements.messageInput.addEventListener('input', autoResizeInput);
    
    elements.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      } else if (e.key === 'Enter' && e.shiftKey) {
        setTimeout(autoResizeInput, 0);
      }
    });
    
    autoResizeInput();
  }
  
  // 绑定发送按钮事件
  function bindSendButton() {
    if (!elements.sendBtn) return;
    
    elements.sendBtn.addEventListener('click', sendMessage);
  }
  
  // 绑定用户列表切换事件
  function bindUserListToggle() {
    if (!elements.userListToggle) return;
    
    elements.userListToggle.addEventListener('click', () => {
      state.isUserListOpen = !state.isUserListOpen;
      
      if (state.isUserListOpen) {
        elements.userListContainer.classList.add('active');
        elements.userListToggle.classList.add('active');
        
        if (window.innerWidth <= 480) {
          addMobileCloseButton();
        }
        
        if (state.socket && state.isConnected) {
          state.socket.emit('request_online_users');
        }
      } else {
        elements.userListContainer.classList.remove('active');
        elements.userListToggle.classList.remove('active');
      }
    });
  }
  
  // 移动端添加关闭按钮
  function addMobileCloseButton() {
    if (elements.userListContainer.querySelector('.user-list-close-btn')) {
      return;
    }
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'user-list-close-btn';
    closeBtn.innerHTML = '✕';
    closeBtn.title = '关闭用户列表';
    
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.isUserListOpen = false;
      elements.userListContainer.classList.remove('active');
      elements.userListToggle.classList.remove('active');
      closeBtn.remove();
    });
    
    elements.userListContainer.appendChild(closeBtn);
  }
  
  // 绑定窗口事件
  function bindWindowEvents() {
    // 窗口大小调整
    window.addEventListener('resize', () => {
      autoResizeInput();
      
      if (window.innerWidth > 480) {
        const closeBtn = elements.userListContainer.querySelector('.user-list-close-btn');
        if (closeBtn) {
          closeBtn.remove();
        }
      }
    });
    
    // 页面可见性变化
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.socket && !state.isConnected) {
        setTimeout(connectSocket, 1000);
      }
    });
    
    // 页面卸载
    window.addEventListener('beforeunload', () => {
      if (state.socket) {
        state.socket.disconnect();
        state.socket = null;
      }
    });
  }
  
  // ========== 10. 初始化应用 ==========
  
  function initializeApp() {
    console.log('初始化聊天应用...');
    
    try {
      // 1. 验证登录状态
      if (!validateAuth()) {
        return;
      }
      
      // 2. 验证DOM元素
      if (!validateElements()) {
        showSystemMessage('页面加载失败，请刷新页面');
        return;
      }
      
      // 3. 绑定事件监听器
      bindInputEvents();
      bindSendButton();
      bindUserListToggle();
      bindWindowEvents();
      
      // 4. 初始化功能
      addHiddenDownloadFeature();
      renderUserList();
      
      // 5. 连接Socket
      connectSocket();
      
      // 6. 显示欢迎消息
      setTimeout(() => {
        showSystemMessage(`欢迎回来，${state.user.nickname}！`);
      }, 500);
      
      console.log('应用初始化完成');
      
    } catch (error) {
      console.error('应用初始化失败:', error);
      showSystemMessage('应用初始化失败，请刷新页面');
    }
  }
  
  // 启动应用
  setTimeout(initializeApp, 100);
  
});