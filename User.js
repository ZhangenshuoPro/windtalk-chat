// file name: User.js
// 移除原来的Mongoose模型，改为使用accountsManager
const accountsManager = require('./accountsManager');

// 为了保持向后兼容，我们创建一个User类来封装账户管理
class User {
  // 查找用户（昵称和邀请码）
  static async findOne({ nickname, inviteCode }) {
    return accountsManager.findUserByNicknameAndInviteCode(nickname, inviteCode);
  }

  // 查找用户（ID）
  static async findById(id) {
    return accountsManager.findUserById(id);
  }

  // 创建用户
  static async create({ nickname, password, inviteCode }) {
    // 这里我们只返回用户信息，密码加密在外部处理
    // 实际创建在accountsManager中处理
    const userInfo = accountsManager.createUser(nickname, password, inviteCode);
    return {
      _id: userInfo.id,
      nickname: userInfo.nickname,
      createdAt: userInfo.createdAt
    };
  }

  // 更新用户状态
  static async findByIdAndUpdate(id, update, options = {}) {
    const user = accountsManager.findUserById(id);
    if (!user) return null;
    
    if (update.isOnline !== undefined) {
      accountsManager.updateUserStatus(id, update.isOnline);
    }
    
    if (update.lastSeen !== undefined) {
      user.lastSeen = update.lastSeen;
      accountsManager.saveAccounts();
    }
    
    return {
      _id: user.id,
      nickname: user.nickname,
      isOnline: user.isOnline,
      lastSeen: user.lastSeen
    };
  }

  // 检查邀请码是否已注册
  static async checkRegistered(inviteCode) {
    return accountsManager.inviteCodeUsed(inviteCode);
  }

  // 获取所有在线用户
  static async find(conditions = {}, projection = '') {
    if (conditions._id && conditions._id.$in) {
      // 根据ID列表查找用户
      const ids = conditions._id.$in;
      return accountsManager.accounts.users
        .filter(user => ids.includes(user.id))
        .map(user => ({
          _id: user.id,
          nickname: user.nickname
        }));
    }
    
    // 默认返回所有在线用户
    return accountsManager.getOnlineUsers().map(user => ({
      _id: user.id,
      nickname: user.nickname
    }));
  }

  // 密码验证方法
  async comparePassword(password) {
    // 由于密码验证使用bcrypt，需要在外部处理
    // 这里返回一个promise，在auth.js中处理
    return Promise.reject(new Error('Use bcrypt.compare directly'));
  }
}

module.exports = User;