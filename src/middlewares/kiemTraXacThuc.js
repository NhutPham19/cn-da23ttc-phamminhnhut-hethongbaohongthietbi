// src/middlewares/kiemTraXacThuc.js - Xác thực JWT Cookie & Phân quyền Admin / KTV
const jwt = require('jsonwebtoken');
const prisma = require('../config/coSoDuLieu');
const { biMatJwt } = require('../config/jwt');

const TUY_CHON_COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/'
};

/**
 * Kiểm tra người dùng đã đăng nhập chưa thông qua HttpOnly Cookie 'token' hoặc header Authorization
 */
async function kiemTraDangNhap(req, res, next) {
  let token = req.cookies?.token;

  // Dự phòng: đọc từ header Authorization nếu client gọi API REST
  if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      thanhCong: false,
      loi: 'Yêu cầu đăng nhập để truy cập tài nguyên này'
    });
  }

  let duLieuGiaiMa;
  try {
    duLieuGiaiMa = jwt.verify(token, biMatJwt, { algorithms: ['HS256'] });
  } catch (loi) {
    return res.status(401).json({
      thanhCong: false,
      loi: 'Phiên làm việc không hợp lệ hoặc đã hết hạn, vui lòng đăng nhập lại'
    });
  }

  try {
    const nguoiDungDb = await prisma.nguoi_dung.findUnique({
      where: { ma_nguoi_dung: duLieuGiaiMa.ma_nguoi_dung },
      select: {
        ma_nguoi_dung: true,
        trang_thai_hoat_dong: true,
        vai_tro: true,
        ho_ten: true
      }
    });

    if (!nguoiDungDb || !nguoiDungDb.trang_thai_hoat_dong) {
      res.clearCookie?.('token', TUY_CHON_COOKIE);
      return res.status(401).json({
        thanhCong: false,
        loi: 'Tài khoản đã bị khóa hoặc không còn tồn tại'
      });
    }

    req.nguoiDung = {
      ...duLieuGiaiMa,
      vai_tro: nguoiDungDb.vai_tro,
      ho_ten: nguoiDungDb.ho_ten
    };
    next();
  } catch (loi) {
    console.error('❌ Lỗi kiểm tra trạng thái tài khoản:', loi);
    return res.status(500).json({
      thanhCong: false,
      loi: 'Lỗi máy chủ khi xác thực phiên làm việc'
    });
  }
}

/**
 * Kiểm tra quyền Quản trị viên (ADMIN)
 */
function kiemTraQuyenAdmin(req, res, next) {
  if (!req.nguoiDung || req.nguoiDung.vai_tro !== 'ADMIN') {
    return res.status(403).json({
      thanhCong: false,
      loi: 'Quyền truy cập bị từ chối: Chức năng này chỉ dành cho Quản trị viên'
    });
  }
  next();
}

module.exports = {
  kiemTraDangNhap,
  kiemTraQuyenAdmin
};
