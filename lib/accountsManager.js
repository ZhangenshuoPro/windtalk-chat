// file name: accountsManager.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class AccountsManager {
  constructor() {
    this.accountsFile = path.join(__dirname, 'accounts.json');
    this.accounts = this.loadAccounts();
    this.sessions = new Map(); // userId -> {sessionId, createdAt}
  }

  // 加载账户数据
  loadAccounts() {
    try {
      if (!fs.existsSync(this.accountsFile)) {
        // 创建空的账户文件
        const initialData = {
          users: [],
          nextId: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        fs.writeFileSync(this.accountsFile, JSON.stringify(initialData, null, 2), 'utf8');
        console.log('✅ 创建账户文件:', this.accountsFile);
        return initialData;
      }
      
      const data = fs.readFileSync(this.accountsFile, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      console.error('加载账户文件失败:', error);
      return { users: [], nextId: 1 };
    }
  }

  // 保存账户数据
  saveAccounts() {
    try {
      this.accounts.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.accountsFile, JSON.stringify(this.accounts, null, 2), 'utf8');
      return true;
    } catch (error) {
      console.error('保存账户文件失败:', error);
      return false;
    }
  }

  // === 会话管理方法 ===
  
  // 创建会话
  createSession(userId) {
    const sessionId = crypto.randomBytes(16).toString('hex');
    const session = {
      sessionId,
      userId: userId.toString(),
      createdAt: new Date().toISOString()
    };
    this.sessions.set(userId.toString(), session);
    return sessionId;
  }

  // 验证会话
  validateSession(userId, sessionId) {
    const session = this.sessions.get(userId.toString());
    if (!session) return false;
    return session.sessionId === sessionId;
  }

  // 清除会话
  clearSession(userId) {
    this.sessions.delete(userId.toString());
  }

  // 检查用户是否已登录
  isUserAlreadyLoggedIn(userId) {
    return this.sessions.has(userId.toString());
  }

  // 获取会话数量
  getSessionCount() {
    return this.sessions.size;
  }

  // 获取所有会话
  getAllSessions() {
    return Array.from(this.sessions.values());
  }

  // === 用户管理方法 ===
  
  // 检查昵称是否已存在
  nicknameExists(nickname) {
    return this.accounts.users.some(user => 
      user.nickname.toLowerCase() === nickname.toLowerCase()
    );
  }

  // 检查邀请码是否已使用
  inviteCodeUsed(inviteCode) {
    return this.accounts.users.some(user => user.inviteCode === inviteCode);
  }

  // 创建用户
  createUser(nickname, passwordHash, inviteCode) {
    const user = {
      id: this.accounts.nextId++,
      nickname: nickname,
      password: passwordHash, // bcrypt 哈希
      inviteCode: inviteCode,
      isOnline: false,
      lastSeen: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };
    
    this.accounts.users.push(user);
    this.saveAccounts();
    
    return {
      id: user.id,
      nickname: user.nickname,
      createdAt: user.createdAt,
      inviteCode: user.inviteCode
    };
  }

  // 根据昵称和邀请码查找用户
  findUserByNicknameAndInviteCode(nickname, inviteCode) {
    return this.accounts.users.find(user => 
      user.nickname === nickname && user.inviteCode === inviteCode
    );
  }

  // 根据ID查找用户
  findUserById(id) {
    return this.accounts.users.find(user => user.id === id);
  }

  // 根据昵称查找用户
  findUserByNickname(nickname) {
    return this.accounts.users.find(user => 
      user.nickname.toLowerCase() === nickname.toLowerCase()
    );
  }

  // 更新用户在线状态
  updateUserStatus(id, isOnline) {
    const user = this.findUserById(id);
    if (user) {
      user.isOnline = isOnline;
      user.lastSeen = new Date().toISOString();
      this.saveAccounts();
      return true;
    }
    return false;
  }

  // 获取所有在线用户
  getOnlineUsers() {
    return this.accounts.users
      .filter(user => user.isOnline)
      .map(user => ({
        id: user.id,
        nickname: user.nickname,
        lastSeen: user.lastSeen,
        createdAt: user.createdAt
      }));
  }

  // 获取所有用户
  getAllUsers() {
    return this.accounts.users.map(user => ({
      id: user.id,
      nickname: user.nickname,
      isOnline: user.isOnline,
      lastSeen: user.lastSeen,
      createdAt: user.createdAt,
      inviteCode: user.inviteCode
    }));
  }

  // 获取统计信息
  getStats() {
    return {
      totalUsers: this.accounts.users.length,
      onlineUsers: this.accounts.users.filter(u => u.isOnline).length,
      activeSessions: this.getSessionCount(),
      createdAt: this.accounts.createdAt,
      updatedAt: this.accounts.updatedAt
    };
  }
}

module.exports = new AccountsManager();