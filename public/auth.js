// public/auth.js - 登录/注册核心交互逻辑（纯前端）
document.addEventListener('DOMContentLoaded', function() {
  // 1. 表单切换逻辑
  const switchToRegister = document.getElementById('switch-to-register');
  const switchToLogin = document.getElementById('switch-to-login');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const formTitle = document.getElementById('form-title');

  if (switchToRegister) {
    switchToRegister.addEventListener('click', () => {
      loginForm.style.display = 'none';
      registerForm.style.display = 'block';
      formTitle.textContent = '注册';
    });
  }

  if (switchToLogin) {
    switchToLogin.addEventListener('click', () => {
      registerForm.style.display = 'none';
      loginForm.style.display = 'block';
      formTitle.textContent = '登录';
    });
  }

  // 2. 显示错误消息（通用函数）
  const showError = (msg) => {
    const errorEl = document.getElementById('error-message');
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.style.display = 'block';
      // 5秒后清除错误
      setTimeout(() => {
        errorEl.textContent = '';
        errorEl.style.display = 'none';
      }, 5000);
    }
  };

  // 3. 登录表单提交（含记住我）
  const loginFormEl = document.getElementById('login-form');
  if (loginFormEl) {
    loginFormEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nickname = document.getElementById('nickname')?.value.trim() || '';
      const password = document.getElementById('password')?.value || '';
      const inviteCode = document.getElementById('inviteCode')?.value.trim() || '';
      const rememberMe = document.getElementById('rememberMe')?.checked || false;

      // 空值校验
      if (!nickname || !password || !inviteCode) {
        showError('昵称/密码/邀请码不能为空');
        return;
      }

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nickname, password, inviteCode })
        });
        
        if (!res.ok) {
          const data = await res.json().catch(() => ({ message: '登录失败' }));
          throw new Error(data.message || `登录失败 (${res.status})`);
        }
        
        const data = await res.json();
        
        // 保存登录状态
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        localStorage.setItem('rememberMe', rememberMe.toString());
        
        window.location.href = '/home';
      } catch (error) {
        showError(error.message || '网络错误，请稍后重试');
        console.error('登录异常:', error);
      }
    });
  }

  // 4. 注册表单提交
  const registerFormEl = document.getElementById('register-form');
  if (registerFormEl) {
    registerFormEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nickname = document.getElementById('reg-nickname')?.value.trim() || '';
      const password = document.getElementById('reg-password')?.value || '';
      const inviteCode = document.getElementById('reg-inviteCode')?.value.trim() || '';

      // 表单校验
      if (!nickname || nickname.length < 2 || nickname.length > 20) {
        showError('昵称长度需为2-20字符');
        return;
      }
      if (!password || password.length < 6) {
        showError('密码长度需至少6位');
        return;
      }
      if (!inviteCode) {
        showError('邀请码不能为空');
        return;
      }

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nickname, password, inviteCode })
        });
        
        if (!res.ok) {
          const data = await res.json().catch(() => ({ message: '注册失败' }));
          const errMsg = data.errors?.[0]?.msg || data.message || `注册失败 (${res.status})`;
          throw new Error(errMsg);
        }
        
        const data = await res.json();

        // 注册成功自动登录
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        localStorage.setItem('rememberMe', 'true');
        
        window.location.href = '/home';
      } catch (error) {
        showError(error.message || '网络错误，请稍后重试');
        console.error('注册异常:', error);
      }
    });
  }

  // 5. 页面加载时自动登录（记住我）
  const token = localStorage.getItem('token');
  const rememberMe = localStorage.getItem('rememberMe') === 'true';
  if (token && rememberMe) {
    window.location.href = '/home';
  }
});