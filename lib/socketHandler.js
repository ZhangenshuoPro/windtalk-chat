// socketHandler.js - 重写系统消息处理逻辑

const jwt = require('jsonwebtoken');
const accountsManager = require('./accountsManager');
const config = require('./config');

module.exports = (io, appendChatToFile, getRecentMessages) => {
  const onlineUsers = new Map(); // userId -> socketId

  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('未授权'));

    try {
      const decoded = jwt.verify(token, config.security.jwtSecret);
      
      // 验证会话
      if (!accountsManager.validateSession(decoded.userId, decoded.sessionId)) {
        return next(new Error('会话已过期，请重新登录'));
      }
      
      socket.userId = decoded.userId;
      socket.sessionId = decoded.sessionId;
      next();
    } catch (error) {
      console.error('Socket认证失败:', error.message);
      next(new Error('授权失败: ' + error.message));
    }
  });

  io.on('connection', async (socket) => {
    try {
      // 获取用户信息
      const user = accountsManager.findUserById(socket.userId);
      
      if (!user) {
        socket.emit('error', { message: '用户不存在' });
        return socket.disconnect();
      }
  
      // 验证会话是否仍然有效
      if (!accountsManager.validateSession(socket.userId, socket.sessionId)) {
        socket.emit('session_expired', { message: '会话已过期，请重新登录' });
        return socket.disconnect();
      }
  
      // 更新用户在线状态
      accountsManager.updateUserStatus(socket.userId, true);
      onlineUsers.set(socket.userId.toString(), socket.id);
      
      socket.user = { 
        id: socket.userId.toString(), 
        nickname: user.nickname,
        sessionId: socket.sessionId
      };
      
      console.log(`✅ 用户 ${user.nickname}（ID: ${socket.userId}）连接，会话ID: ${socket.sessionId}`);
  
      // 加入默认群聊
      socket.join(config.app.defaultRoom);
      
      // 记录用户加入消息（注意：这里发送给前端的内容不要包含[系统]标记）
      // 但写入文件时可以记录为系统消息
      if (appendChatToFile) {
        appendChatToFile('group', 
          { content: `${user.nickname} 加入了聊天室` }, 
          { nickname: '系统' }
        );
      }
      
      // 发送用户加入系统消息给所有用户（包括自己）
      io.to(config.app.defaultRoom).emit('system_message', {
        content: `${user.nickname} 加入了聊天室`,
        timestamp: new Date()
      });

      // ========== 修改：发送最近100条历史消息给新用户 ==========
      if (getRecentMessages) {
        // 获取历史消息，并传入当前用户昵称进行标记
        const recentMessages = getRecentMessages(100, user.nickname);
        
        // 将历史消息发送给客户端
        recentMessages.forEach(msg => {
          // 清理系统消息内容，移除所有[系统]标记
          let cleanContent = msg.content;
          if (msg.isSystem || msg.type === 'system') {
            // 移除所有可能的[系统]标记
            cleanContent = cleanContent
              .replace(/^\[系统\]\s*/, '')
              .replace(/^系统:\s*/, '')
              .replace(/^系统\s*/, '')
              .replace(/\s*\[系统\]\s*/g, ' ')
              .trim();
            
            // 发送清理后的系统消息
            socket.emit('system_message', {
              content: cleanContent,
              timestamp: msg.timestamp || new Date(),
              isHistory: true
            });
          } else {
            // 发送普通消息
            const isSelf = msg.sender === user.nickname;
            const isPrivate = msg.type === 'private';
            
            socket.emit('history_message', {
              content: msg.content,
              sender: {
                _id: isSelf ? socket.userId.toString() : 'history_' + msg.sender,
                nickname: msg.sender
              },
              timestamp: msg.timestamp,
              isHistory: true,
              isSelf: isSelf,
              isPrivate: isPrivate
            });
          }
        });
        
        console.log(`📜 发送了 ${recentMessages.length} 条历史消息给用户 ${user.nickname}`);
      }
      
      // 广播用户上线通知（用于更新在线用户列表）
      io.to(config.app.defaultRoom).emit('user_join', {
        userId: socket.userId.toString(),
        nickname: user.nickname,
        timestamp: new Date()
      });

      // 响应在线用户请求
      socket.on('request_online_users', async () => {
        try {
          const onlineUsersData = accountsManager.getOnlineUsers().map(user => ({
            _id: user.id.toString(),
            nickname: user.nickname,
            lastSeen: user.lastSeen
          }));
          
          socket.emit('online_users', onlineUsersData);
        } catch (error) {
          console.error('获取在线用户失败:', error);
        }
      });

      // 处理群聊消息
      socket.on('group_message', async (content, callback) => {
        try {
          if (!content.trim() || content.length > config.app.maxMessageLength) {
            if (callback) callback({ message: `消息长度不能超过${config.app.maxMessageLength}字符` });
            return;
          }

          // 验证会话
          if (!accountsManager.validateSession(socket.userId, socket.sessionId)) {
            socket.emit('session_expired', { message: '会话已过期，请重新登录' });
            return socket.disconnect();
          }

          // 记录群聊消息到文件
          if (appendChatToFile) {
            appendChatToFile('group', 
              { content: content.trim() }, 
              { nickname: socket.user.nickname }
            );
          }
          
          // 构建消息对象
          const msgData = {
            content: content.trim(),
            sender: {
              _id: socket.userId.toString(),
              nickname: socket.user.nickname
            },
            timestamp: new Date()
          };
          
          // 广播消息
          io.to(config.app.defaultRoom).emit('new_message', msgData);
          
          if (callback) callback(null);
        } catch (error) {
          console.error('发送消息失败:', error);
          if (callback) callback({ message: '发送消息失败' });
        }
      });

	  // 在 socketHandler.js 中更新私聊消息处理
	  socket.on('private_message', async (data, callback) => {
	    try {
	      const { recipientId, content } = data;
	      
	      console.log(`私聊消息请求 - 发送者: ${socket.userId}, 接收者: ${recipientId}, 内容: ${content}`);
	      
	      if (!recipientId || !content.trim() || content.length > config.app.maxMessageLength) {
	        if (callback) callback({ message: `消息参数无效或长度超过${config.app.maxMessageLength}字符` });
	        return;
	      }
	  
	      // 验证会话
	      if (!accountsManager.validateSession(socket.userId, socket.sessionId)) {
	        socket.emit('session_expired', { message: '会话已过期，请重新登录' });
	        return socket.disconnect();
	      }
	  
	      // 验证接收者存在
	      const recipient = accountsManager.findUserById(recipientId);
	      if (!recipient) {
	        console.log(`接收者不存在: ${recipientId}`);
	        // 尝试转换为字符串格式查找
	        const recipientStr = accountsManager.findUserById(recipientId.toString());
	        if (!recipientStr) {
	          if (callback) callback({ message: '接收用户不存在' });
	          return;
	        }
	        // 使用字符串格式的用户
	        recipient = recipientStr;
	      }
	  
	      // 记录私聊消息到文件
	      if (appendChatToFile) {
	        appendChatToFile('private', 
	          { content: content.trim() }, 
	          { nickname: socket.user.nickname },
	          { nickname: recipient.nickname }
	        );
	      }
	      
	      // 构建消息对象
	      const msgData = {
	        content: content.trim(),
	        sender: {
	          _id: socket.userId.toString(),
	          nickname: socket.user.nickname
	        },
	        recipient: recipient.id.toString(), // 使用正确的ID格式
	        timestamp: new Date(),
	        type: 'private'
	      };
	      
	      console.log(`私聊消息对象:`, msgData);
	      
	      // 发送给接收者（如果在线）
	      const recipientSocketId = onlineUsers.get(recipient.id.toString());
	      
	      if (recipientSocketId) {
	        io.to(recipientSocketId).emit('private_message', msgData);
	        console.log(`私聊消息已发送给接收者: ${recipient.nickname}`);
	      } else {
	        console.log(`接收者 ${recipient.nickname} 不在线`);
	      }
	      
	      // 发送给发送者（确认发送成功）
	      socket.emit('private_message_sent', {
	        ...msgData,
	        recipientName: recipient.nickname
	      });
	      
	      if (callback) callback(null);
	    } catch (error) {
	      console.error('发送私聊消息失败:', error);
	      if (callback) callback({ message: '发送私聊消息失败' });
	    }
	  });

      // 断开连接处理
      socket.on('disconnect', async () => {
        console.log(`❌ 用户 ${socket.user?.nickname} 断开`);
        
        // 移除在线映射
        onlineUsers.delete(socket.userId.toString());
        
        // 更新用户离线状态（但不清除会话，用户可能暂时断开）
        if (socket.user) {
          accountsManager.updateUserStatus(socket.userId, false);
          
          // 记录用户离开消息（注意：发送给前端的内容不要包含[系统]标记）
          if (appendChatToFile) {
            appendChatToFile('group', 
              { content: `${socket.user.nickname} 离开了聊天室` }, 
              { nickname: '系统' }
            );
          }
          
          // 广播用户离开系统消息给所有用户
          io.to(config.app.defaultRoom).emit('system_message', {
            content: `${socket.user.nickname} 离开了聊天室`,
            timestamp: new Date()
          });
        }

        // 刷新在线用户列表
        const onlineUsersData = accountsManager.getOnlineUsers().map(user => ({
          _id: user.id.toString(),
          nickname: user.nickname
        }));
        
        io.emit('online_users', onlineUsersData);
      });

    } catch (error) {
      console.error('Socket连接异常:', error);
      socket.emit('error', { message: '连接失败，请刷新重试' });
      socket.disconnect();
    }
  });
};