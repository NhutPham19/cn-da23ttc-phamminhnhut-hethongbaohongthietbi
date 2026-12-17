// server.js - Điểm khởi động máy chủ Express (Kiến trúc Ponytail Modular)
require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const zaloTuyenDuong = require('./src/routes/zaloTuyenDuong');
const apiTuyenDuong = require('./src/routes/apiTuyenDuong');

const app = express();

// Thiết lập bảo mật và proxy
app.set('trust proxy', 1); // Render đứng sau 1 lớp proxy: req.ip mới là IP thật của người dùng
app.disable('x-powered-by');

// Các Middleware cơ bản
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());

// Phục vụ tệp tĩnh Web Dashboard (Giao diện) — luôn kiểm tra lại bản mới khi deploy
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// Endpoint siêu nhẹ dành cho UptimeRobot ping chống ngủ đông (không truy vấn DB)
app.get('/health', (req, res) => {
  res.status(200).json({ thanh_cong: true, trang_thai: 'OK' });
});

// Tuyến đường tiếp nhận Webhook Zalo Bot
app.use('/webhook/zalo', zaloTuyenDuong);

// Tuyến đường RESTful API cho Web Dashboard
app.use('/api', apiTuyenDuong);

// Middleware bắt lỗi 404
app.use((req, res) => {
  res.status(404).json({ thanhCong: false, loi: 'Đường dẫn không tồn tại trên máy chủ' });
});

// Middleware xử lý lỗi toàn cục (JSON không hợp lệ hoặc lỗi không lường trước)
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    return res.status(400).json({ thanhCong: false, loi: 'Dữ liệu JSON gửi lên không hợp lệ' });
  }
  console.error('❌ Lỗi không lường trước:', err);
  return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ nội bộ' });
});

// Khởi chạy máy chủ lắng nghe
const PORT = process.env.PORT || 7000;
app.listen(PORT, () => {
  console.log(`==================================================================`);
  console.log(`🚀 Máy chủ Backend đang chạy tại: http://localhost:${PORT}`);
  console.log(`📡 Zalo Webhook Gateway:        http://localhost:${PORT}/webhook/zalo`);
  console.log(`💻 RESTful API Dashboard:       http://localhost:${PORT}/api`);
  console.log(`==================================================================`);
});

module.exports = app;
