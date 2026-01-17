// 等待DOM加载完成
document.addEventListener('DOMContentLoaded', async () => {
  // 1. 登录验证：未登录/登录过期跳登录页
  const token = localStorage.getItem('token');
  if (!token) {
    window.location.href = '/login';
    return;
  }

  // 验证token有效性
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers: { 
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errData = await res.json().catch(() => ({ message: '登录状态过期' }));
      throw new Error(errData.message);
    }
  } catch (error) {
    console.error('Token验证异常:', error);
    // 清除无效状态
    localStorage.clear();
    // 延迟跳转
    setTimeout(() => window.location.href = '/login', 100);
    return;
  }

  // 2. 进入聊天室
  document.getElementById('enter-chat').addEventListener('click', () => {
    window.location.href = '/chat';
  });

  // 3. 退出登录
  document.getElementById('logout-btn').addEventListener('click', () => {
    if (confirm('确定要退出登录吗？')) {
      localStorage.clear();
      setTimeout(() => window.location.href = '/login', 100);
    }
  });
});