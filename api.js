const express = require('express');
const router = express.Router();
const authRoutes = require('./auth');

// 认证路由
router.use('/auth', authRoutes);

// 健康检查
router.get('/status', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

module.exports = router;