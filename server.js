const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

// 复用原有文件
const authRoutes = require('./auth');
const apiRoutes = require('./api');
const socketHandler = require('./socketHandler');
const config = require('./config');

const app = express();
const server = http.createServer(app);

// ========== 新增：聊天记录文件路径 ==========
const CHAT_LOG_FILE = path.join(__dirname, 'chat_history.txt');

// ========== 新增：初始化聊天记录文件 ==========
const initChatLogFile = () => {
  try {
    // 检查文件是否存在，不存在则创建
    if (!fs.existsSync(CHAT_LOG_FILE)) {
      let initialContent = `=== WindTalk 聊天记录 ===\n`;
      initialContent += `创建时间: ${new Date().toLocaleString('zh-CN')}\n`;
      initialContent += `服务器启动: http://localhost:${config.server.port || 3000}\n`;
      initialContent += `=======================\n\n`;
      
      fs.writeFileSync(CHAT_LOG_FILE, initialContent, 'utf8');
      console.log('✅ 创建聊天记录文件:', CHAT_LOG_FILE);
      return [];
    } else {
      // 文件已存在，读取并返回历史消息
      const fileContent = fs.readFileSync(CHAT_LOG_FILE, 'utf8');
      const lines = fileContent.split('\n').filter(line => line.trim());
      
      // 从文件中解析出群聊和私聊消息
      const messages = [];
      for (const line of lines) {
        // 跳过文件头信息
        if (line.includes('===') || line.includes('创建时间') || line.includes('服务器启动')) {
          continue;
        }
        
        // 解析消息格式: [日期 时间] [类型] 发送者: 消息内容
        const match = line.match(/\[(.*?)\] \[(群聊|私聊)\] (.*?): (.*)/);
        if (match) {
          const [_, timestamp, type, sender, content] = match;
          
          // 检查是否是系统消息（发送者包含"系统"或消息内容以"系统"开头）
          const isSystemMessage = sender.includes('系统') || content.startsWith('系统') || 
                                 sender.includes('system') || content.startsWith('[系统]');
          
          if (isSystemMessage) {
            // 处理系统消息
            let systemContent = content;
            
            // 移除所有[系统]标记，因为前端CSS会添加蓝色的[系统]
            systemContent = systemContent.replace(/^\[系统\]\s*/, '');
            systemContent = systemContent.replace(/^系统:\s*/, '');
            systemContent = systemContent.replace(/^系统\s*/, '');
            
            // 如果还有其他地方的[系统]，也移除
            systemContent = systemContent.replace(/\s*\[系统\]\s*/g, ' ');
            
            messages.push({
              timestamp,
              type: 'system',
              sender: '系统',
              content: systemContent.trim(), // 移除[系统]后的纯净内容
              raw: line,
              isSystem: true
            });
          } else {
            messages.push({
              timestamp,
              type: type === '群聊' ? 'group' : 'private',
              sender: sender,
              content: content,
              raw: line,
              isSystem: false
            });
          }
        } else {
          // 尝试解析其他格式的消息
          console.log('无法解析的消息行:', line);
        }
      }
      
      const fileSize = fs.statSync(CHAT_LOG_FILE).size;
      console.log(`📝 聊天记录文件已加载，大小: ${(fileSize / 1024).toFixed(2)} KB`);
      console.log(`📊 总消息数: ${messages.length} 条`);
      
      return messages;
    }
  } catch (error) {
    console.error('初始化聊天记录文件失败:', error);
    try {
      const basicContent = `=== WindTalk 聊天记录 ===\n创建时间: ${new Date().toLocaleString('zh-CN')}\n\n`;
      fs.writeFileSync(CHAT_LOG_FILE, basicContent, 'utf8');
      console.log('🔄 重新创建聊天记录文件');
    } catch (err) {
      console.error('无法创建聊天记录文件:', err);
    }
    return [];
  }
};

// 初始化聊天记录文件并获取历史消息
const allChatHistory = initChatLogFile();

// ========== 新增：获取最近消息 ==========
const getRecentMessages = (count = 100, currentUserNickname = null) => {
  try {
    // 返回最近count条消息（包括群聊、私聊和系统消息）
    const recentMessages = allChatHistory.slice(-count);
    
    // 如果提供了当前用户昵称，标记哪些消息是当前用户发送的
    if (currentUserNickname) {
      return recentMessages.map(msg => {
        const isSelf = msg.sender === currentUserNickname;
        return {
          ...msg,
          isSelf: isSelf
        };
      });
    }
    
    return recentMessages;
  } catch (error) {
    console.error('获取历史消息失败:', error);
    return [];
  }
};

// ========== 新增：聊天记录写入函数 ==========
const appendChatToFile = (type, message, sender, recipient = null) => {
  try {
    const now = new Date();
    const dateStr = now.toLocaleDateString('zh-CN');
    const timeStr = now.toLocaleTimeString('zh-CN', { 
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    
    // 构建日志行
    let logLine = '';
    
    // 处理发送者昵称
    let senderName = sender.nickname;
    
    if (type === 'group') {
      // 如果是系统消息，写入文件时不要添加[系统]标记
      if (senderName === '系统') {
        // 系统消息：直接写入内容，不要加[系统]
        logLine = `[${dateStr} ${timeStr}] [群聊] 系统: ${message.content}\n`;
      } else {
        logLine = `[${dateStr} ${timeStr}] [群聊] ${senderName}: ${message.content}\n`;
      }
    } else if (type === 'private') {
      const recipientName = recipient ? recipient.nickname : '未知用户';
      logLine = `[${dateStr} ${timeStr}] [私聊] ${senderName} -> ${recipientName}: ${message.content}\n`;
    }
    
    // 追加写入文件
    fs.appendFileSync(CHAT_LOG_FILE, logLine, 'utf8');
    
    // 更新内存中的历史记录
    const newMessage = {
      timestamp: `${dateStr} ${timeStr}`,
      type: type,
      sender: senderName,
      content: message.content,
      raw: logLine.trim(),
      isSystem: senderName === '系统'
    };
    
    allChatHistory.push(newMessage);
    
    console.log(`💾 聊天记录已保存: ${logLine.trim()}`);
  } catch (error) {
    console.error('保存聊天记录到文件失败:', error);
  }
};

// ========== 新增：获取本机局域网IP ==========
const getLocalIP = () => {
  const interfaces = require('os').networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
};

const localIP = getLocalIP();
console.log('局域网 IP:', localIP);

// CSP中间件
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    [
      `default-src 'self' http://localhost:${config.server.port} http://${localIP}:${config.server.port}`,
      `connect-src 'self' http://localhost:${config.server.port} ws://localhost:${config.server.port} http://${localIP}:${config.server.port} ws://${localIP}:${config.server.port}`,
      "script-src 'self' 'unsafe-inline' http://localhost:3000",
      "style-src 'self' 'unsafe-inline' http://localhost:3000",
      "img-src 'self' data:;",
      "font-src 'self';",
      "frame-src 'none';",
      "object-src 'none';"
    ].join('; ')
  );
  next();
});

// Socket.IO配置（允许局域网）
const io = socketIo(server, {
  cors: { 
    origin: (origin, callback) => {
      if (!origin || origin.includes('localhost') || origin.includes('127.0.0.1') || origin.includes(localIP) || origin.includes('192.168.')) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true 
  },
  auth: {
    authenticate: (socket, next) => {
      const token = socket.handshake.auth.token;
      if (!token) return next(new Error('未登录'));
      try {
        const decoded = jwt.verify(token, config.security.jwtSecret);
        socket.userId = decoded.userId;
        next();
      } catch (err) {
        next(new Error('授权失败'));
      }
    }
  }
});

// 全局中间件（允许局域网）
app.use(cors({
  origin: (origin, callback) => {
    // 允许的域名列表
    const allowedOrigins = [
      // 本地开发
      'http://localhost',
      'http://localhost:3000',
      'http://localhost:5173', // Vite 等开发服务器
      'http://127.0.0.1',
      'http://127.0.0.1:3000',
      
      // 局域网 IP（根据你的网络修改）
      /^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/,
      /^http:\/\/10\.\d+\.\d+\.\d+(:\d+)?$/,
      
      // Cloudflare 托管网站的域名
      'https://你的网站.pages.dev', // Cloudflare Pages 默认域名
      'https://你的自定义域名.com', // 如果你有自定义域名
      'https://www.你的自定义域名.com',
    ];
    
    // 生产环境可能需要更严格的检查
    const isProduction = process.env.NODE_ENV === 'production';
    
    // 如果请求没有 origin 头（比如服务器间调用），允许访问
    if (!origin && !isProduction) {
      return callback(null, true);
    }
    
    // 如果是本地开发环境，允许所有本地请求
    if (!isProduction && (
      !origin || 
      origin.includes('localhost') || 
      origin.includes('127.0.0.1') || 
      origin.includes('192.168.')
    )) {
      return callback(null, true);
    }
    
    // 检查是否在允许列表中
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    
    // 使用正则匹配局域网 IP
    const localIPPattern = /^(http:\/\/192\.168\.\d+\.\d+:\d+|http:\/\/192\.168\.\d+\.\d+)$/;
    if (localIPPattern.test(origin)) {
      return callback(null, true);
    }
    
    // 生产环境：严格检查
    if (isProduction) {
      console.log('CORS blocked origin:', origin);
      return callback(new Error('Not allowed by CORS'), false);
    }
    
    // 开发环境：允许其他来源（可选，用于测试）
    callback(null, true);
  },
  credentials: true,
  optionsSuccessStatus: 200
}));

app.use(express.json());
const publicPath = path.join(__dirname, 'public');
app.use(express.static(publicPath, {
  index: false, // 不自动提供 index.html
  extensions: ['html', 'htm', 'js', 'css', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'ico', 'json']
}));

// ========== 聊天记录相关API ==========

// 获取聊天记录文件信息
app.get('/api/chat/logs/info', (req, res) => {
  try {
    if (!fs.existsSync(CHAT_LOG_FILE)) {
      return res.status(404).json({ message: '聊天记录文件不存在' });
    }
    
    const stats = fs.statSync(CHAT_LOG_FILE);
    const fileSizeMB = stats.size / (1024 * 1024);
    const totalMessages = allChatHistory.length;
    const groupMessages = allChatHistory.filter(msg => msg.type === '群聊').length;
    const privateMessages = allChatHistory.filter(msg => msg.type === '私聊').length;
    
    res.json({
      file: 'chat_history.txt',
      totalMessages: totalMessages,
      groupMessages: groupMessages,
      privateMessages: privateMessages,
      fileSize: `${fileSizeMB.toFixed(2)} MB`,
      createdDate: stats.birthtime.toLocaleString('zh-CN'),
      lastModified: stats.mtime.toLocaleString('zh-CN'),
      note: '聊天记录永久保存，不会自动删除'
    });
  } catch (error) {
    console.error('获取聊天记录信息失败:', error);
    res.status(500).json({ message: '获取聊天记录信息失败' });
  }
});

// 下载完整聊天记录
app.get('/api/chat/logs/download', (req, res) => {
  try {
    if (!fs.existsSync(CHAT_LOG_FILE)) {
      return res.status(404).json({ message: '聊天记录文件不存在' });
    }
    
    res.download(CHAT_LOG_FILE, 'windtalk_complete_chat_history.txt');
  } catch (error) {
    console.error('下载聊天记录失败:', error);
    res.status(500).json({ message: '下载聊天记录失败' });
  }
});

// 根路径重定向
app.get('/', (req, res) => {
  res.redirect('/login');
});

// 处理Chrome DevTools的404路径
app.get('/.well-known/appspecific/com.chrome.devtools.json', (req, res) => {
  res.status(204).end();
});

// 登录验证中间件
const authMiddleware = (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.query.token;
    if (!token) return res.redirect('/login');
    const decoded = jwt.verify(token, config.security.jwtSecret);
    req.user = decoded;
    next();
  } catch (err) {
    return res.redirect('/login');
  }
};

// 页面路由
app.get('/home', authMiddleware, (req, res) => {
  res.sendFile(__dirname + '/public/home.html');
});

app.get('/chat', authMiddleware, (req, res) => {
  res.sendFile(__dirname + '/public/chat.html');
});

// 挂载接口
app.use('/api/auth', authRoutes);
app.use('/api', apiRoutes);

// 挂载Socket（传递日志函数和最近消息函数）
socketHandler(io, appendChatToFile, getRecentMessages);

// 启动服务器（监听所有网络接口）
const PORT = config.server.port || 3000;
const HOST = config.server.host || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`服务器启动：http://localhost:${PORT}`);
  console.log(`局域网访问：http://${localIP}:${PORT}`);
  console.log(`聊天记录文件：${CHAT_LOG_FILE}`);
  
  try {
    if (fs.existsSync(CHAT_LOG_FILE)) {
      const stats = fs.statSync(CHAT_LOG_FILE);
      const groupMessages = allChatHistory.filter(msg => msg.type === '群聊').length;
      const privateMessages = allChatHistory.filter(msg => msg.type === '私聊').length;
      
      console.log(`文件大小：${(stats.size / 1024).toFixed(2)} KB`);
      console.log(`总消息数：${allChatHistory.length} 条`);
      console.log(`群聊消息：${groupMessages} 条`);
      console.log(`私聊消息：${privateMessages} 条`);
      console.log(`新用户显示：最近100条群聊消息`);
      console.log(`记录保存策略：永久保存，不自动删除`);
    } else {
      console.log(`文件大小：0 KB（新文件）`);
    }
  } catch (error) {
    console.log(`文件信息：无法获取`);
  }
});