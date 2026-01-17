// file name: auth.js (后端)
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const accountsManager = require('./accountsManager');
const config = require('./config');

// 注册验证规则
const registerValidation = [
  body('nickname').trim().isLength({ min: 2, max: 20 }).withMessage('昵称2-20字符')
    .custom(async (nickname) => {
      // 检查昵称是否已存在
      if (accountsManager.nicknameExists(nickname)) {
        throw new Error('昵称已被使用');
      }
      return true;
    }),
  body('password').isLength({ min: 6 }).withMessage('密码至少6位'),
  body('inviteCode').custom(async (inviteCode) => {
    // 检查邀请码是否有效
    if (!config.security.allowedInviteCodes.includes(inviteCode)) {
      throw new Error('无效的SHA256邀请码');
    }
    // 检查邀请码是否已使用
    if (accountsManager.inviteCodeUsed(inviteCode)) {
      throw new Error('该邀请码已被使用');
    }
    return true;
  })
];

// 注册接口
router.post('/register', registerValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { nickname, password, inviteCode } = req.body;
    
    // 生成密码哈希
    const salt = await bcrypt.genSalt(config.security.bcryptRounds);
    const passwordHash = await bcrypt.hash(password, salt);
    
    // 创建用户（使用 accountsManager）
    const user = accountsManager.createUser(nickname, passwordHash, inviteCode);
    
    // 创建会话
    const sessionId = accountsManager.createSession(user.id);
    
    // 生成JWT（包含sessionId）
    const token = jwt.sign({ 
      userId: user.id,
      sessionId: sessionId
    }, config.security.jwtSecret, {
      expiresIn: config.security.jwtExpiry
    });

    // 更新用户在线状态
    accountsManager.updateUserStatus(user.id, true);

    res.status(201).json({
      message: '注册成功',
      token,
      sessionId,
      user: { 
        id: user.id, 
        nickname: user.nickname,
        createdAt: user.createdAt 
      }
    });
  } catch (error) {
    console.error('注册失败:', error);
    res.status(500).json({ message: '注册失败: ' + error.message });
  }
});

// 登录接口
router.post('/login', async (req, res) => {
  try {
    const { nickname, password, inviteCode } = req.body;
    
    // 查找用户
    const user = accountsManager.findUserByNicknameAndInviteCode(nickname, inviteCode);
    if (!user) {
      return res.status(401).json({ message: '昵称或SHA256邀请码错误' });
    }

    // 验证密码
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: '密码错误' });
    }

    // 检查是否已登录（跨设备登录检查）
    if (accountsManager.isUserAlreadyLoggedIn(user.id)) {
      // 强制踢出之前的登录
      accountsManager.clearSession(user.id);
      // 可以添加日志记录
      console.log(`🔄 强制踢出用户 ${nickname} 的旧会话`);
    }
    
    // 创建新会话
    const sessionId = accountsManager.createSession(user.id);

    // 更新用户在线状态
    accountsManager.updateUserStatus(user.id, true);

    // 生成JWT（包含sessionId）
    const token = jwt.sign({ 
      userId: user.id,
      sessionId: sessionId
    }, config.security.jwtSecret, {
      expiresIn: config.security.jwtExpiry
    });

    res.json({
      message: '登录成功',
      token,
      sessionId,
      user: { 
        id: user.id, 
        nickname: user.nickname,
        isOnline: true,
        lastSeen: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('登录失败:', error);
    res.status(500).json({ message: '登录失败: ' + error.message });
  }
});

// 验证登录状态（带会话验证）
router.get('/me', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: '未登录' });
    }

    const decoded = jwt.verify(token, config.security.jwtSecret);
    const user = accountsManager.findUserById(decoded.userId);
    
    if (!user) {
      return res.status(401).json({ message: '用户不存在' });
    }
    
    // 验证会话是否有效
    if (!accountsManager.validateSession(decoded.userId, decoded.sessionId)) {
      // 清除无效会话
      accountsManager.clearSession(decoded.userId);
      return res.status(401).json({ message: '会话已过期，请重新登录' });
    }

    res.json({ 
      user: { 
        id: user.id, 
        nickname: user.nickname,
        isOnline: user.isOnline,
        lastSeen: user.lastSeen
      } 
    });
  } catch (error) {
    // 修复：先尝试解码token获取userId
    let userId = null;
    try {
      // 尝试解码token获取信息
      const token = req.headers.authorization?.split(' ')[1];
      if (token) {
        const decoded = jwt.decode(token); // 只解码不验证
        userId = decoded?.userId;
      }
    } catch (decodeError) {
      // 忽略解码错误
    }
    
    // 清除无效会话
    if (userId) {
      accountsManager.clearSession(userId);
    }
    
    res.status(401).json({ message: '登录过期: ' + error.message });
  }
});

// 退出登录接口
router.post('/logout', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.decode(token); // 只解码不验证，因为可能已过期
        if (decoded && decoded.userId) {
          // 清除会话
          accountsManager.clearSession(decoded.userId);
          // 更新用户离线状态
          accountsManager.updateUserStatus(decoded.userId, false);
        }
      } catch (jwtError) {
        // JWT解码失败，忽略继续执行
      }
    }
    
    res.json({ message: '退出成功' });
  } catch (error) {
    console.error('退出失败:', error);
    res.status(500).json({ message: '退出失败: ' + error.message });
  }
});

// 强制退出其他设备接口
router.post('/force-logout', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: '未登录' });
    }

    const decoded = jwt.verify(token, config.security.jwtSecret);
    const user = accountsManager.findUserById(decoded.userId);
    
    if (!user) {
      return res.status(401).json({ message: '用户不存在' });
    }
    
    // 清除所有会话（除了当前会话）
    accountsManager.clearSession(decoded.userId);
    // 重新创建当前会话
    const newSessionId = accountsManager.createSession(decoded.userId);
    
    // 生成新的JWT
    const newToken = jwt.sign({ 
      userId: decoded.userId,
      sessionId: newSessionId
    }, config.security.jwtSecret, {
      expiresIn: config.security.jwtExpiry
    });

    res.json({
      message: '已强制退出其他设备',
      token: newToken,
      sessionId: newSessionId
    });
  } catch (error) {
    console.error('强制退出失败:', error);
    res.status(500).json({ message: '强制退出失败: ' + error.message });
  }
});

// 获取账户统计信息（管理员用）
router.get('/stats', (req, res) => {
  try {
    const stats = accountsManager.getStats();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ message: '获取统计信息失败: ' + error.message });
  }
});

// 获取所有用户（管理员用）
router.get('/users', (req, res) => {
  try {
    const users = accountsManager.getAllUsers();
    res.json({ users });
  } catch (error) {
    res.status(500).json({ message: '获取用户列表失败: ' + error.message });
  }
});

// 获取当前在线用户（带会话信息）
router.get('/online-users', (req, res) => {
  try {
    const onlineUsers = accountsManager.getOnlineUsers();
    const sessions = accountsManager.getAllSessions();
    
    // 合并在线用户和会话信息
    const usersWithSessions = onlineUsers.map(user => {
      const session = sessions.find(s => s.userId === user.id.toString());
      return {
        ...user,
        sessionId: session?.sessionId,
        sessionCreated: session?.createdAt
      };
    });
    
    res.json({ users: usersWithSessions });
  } catch (error) {
    res.status(500).json({ message: '获取在线用户失败: ' + error.message });
  }
});

module.exports = router;