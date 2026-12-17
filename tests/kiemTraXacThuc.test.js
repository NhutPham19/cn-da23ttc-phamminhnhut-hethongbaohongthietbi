// tests/kiemTraXacThuc.test.js - Unit tests cho xác thực JWT và phân quyền RBAC
process.env.JWT_SECRET = 'khoa-bi-mat-chi-dung-cho-kiem-thu-0123456789abcdef';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { kiemTraDangNhap, kiemTraQuyenAdmin } = require('../src/middlewares/kiemTraXacThuc');

test('kiemTraDangNhap: Từ chối khi không có token trong cookie hoặc header', async () => {
  let maLoi = null;
  const req = { cookies: {}, headers: {} };
  const res = {
    status(code) {
      maLoi = code;
      return this;
    },
    json(data) {}
  };
  const next = () => {};

  await kiemTraDangNhap(req, res, next);
  assert.equal(maLoi, 401);
});

test('kiemTraDangNhap: Từ chối khi token sai hoặc bị giả mạo', async () => {
  let maLoi = null;
  const req = { cookies: { token: 'token_gia_mao_khong_hop_le' }, headers: {} };
  const res = {
    status(code) {
      maLoi = code;
      return this;
    },
    json(data) {}
  };
  const next = () => {};

  await kiemTraDangNhap(req, res, next);
  assert.equal(maLoi, 401);
});

test('kiemTraDangNhap: Cho phép khi có token hợp lệ trong HttpOnly Cookie và tài khoản đang hoạt động', async () => {
  const prisma = require('../src/config/coSoDuLieu');
  const banGocFindUnique = prisma.nguoi_dung.findUnique;
  prisma.nguoi_dung.findUnique = async () => ({
    ma_nguoi_dung: 1,
    trang_thai_hoat_dong: true,
    vai_tro: 'KTV',
    ho_ten: 'Nguyễn Văn An'
  });

  const payloadGoc = {
    ma_nguoi_dung: 1,
    tai_khoan: 'ktv_an',
    ho_ten: 'Nguyễn Văn An',
    vai_tro: 'KTV'
  };
  const tokenHopLe = jwt.sign(payloadGoc, process.env.JWT_SECRET, { expiresIn: '1h' });

  let daGoiNext = false;
  const req = { cookies: { token: tokenHopLe }, headers: {} };
  const res = {};
  const next = () => { daGoiNext = true; };

  try {
    await kiemTraDangNhap(req, res, next);
    assert.equal(daGoiNext, true);
    assert.equal(req.nguoiDung.tai_khoan, 'ktv_an');
    assert.equal(req.nguoiDung.vai_tro, 'KTV');
  } finally {
    prisma.nguoi_dung.findUnique = banGocFindUnique;
  }
});

test('kiemTraDangNhap: Từ chối (401) khi tài khoản đã bị khóa sau khi cấp JWT', async () => {
  const prisma = require('../src/config/coSoDuLieu');
  const banGocFindUnique = prisma.nguoi_dung.findUnique;
  prisma.nguoi_dung.findUnique = async () => ({
    ma_nguoi_dung: 2,
    trang_thai_hoat_dong: false,
    vai_tro: 'KTV',
    ho_ten: 'KTV Bị Khóa'
  });

  const tokenHopLe = jwt.sign({ ma_nguoi_dung: 2, tai_khoan: 'ktv_khoa', vai_tro: 'KTV' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  let maLoi = null;
  let daGoiNext = false;
  const req = { cookies: { token: tokenHopLe }, headers: {} };
  const res = {
    clearCookie() {},
    status(code) { maLoi = code; return this; },
    json() {}
  };

  try {
    await kiemTraDangNhap(req, res, () => { daGoiNext = true; });
    assert.equal(maLoi, 401);
    assert.equal(daGoiNext, false);
  } finally {
    prisma.nguoi_dung.findUnique = banGocFindUnique;
  }
});

test('kiemTraQuyenAdmin: Chặn người dùng có vai trò KTV', () => {
  let maLoi = null;
  const req = { nguoiDung: { ma_nguoi_dung: 2, tai_khoan: 'ktv_an', vai_tro: 'KTV' } };
  const res = {
    status(code) {
      maLoi = code;
      return this;
    },
    json(data) {}
  };
  const next = () => {};

  kiemTraQuyenAdmin(req, res, next);
  assert.equal(maLoi, 403);
});

test('kiemTraQuyenAdmin: Cho phép người dùng có vai trò ADMIN', () => {
  let daGoiNext = false;
  const req = { nguoiDung: { ma_nguoi_dung: 1, tai_khoan: 'admin', vai_tro: 'ADMIN' } };
  const res = {};
  const next = () => { daGoiNext = true; };

  kiemTraQuyenAdmin(req, res, next);
  assert.equal(daGoiNext, true);
});

test('xacThucDieuKhien: Cơ chế khóa chống brute-force sau 5 lần nhập sai liên tiếp', () => {
  const { danhSachDangNhapLoi, ghiNhanLoiDangNhap, SO_LAN_DANG_NHAP_SAI_TOI_DA } = require('../src/controllers/xacThucDieuKhien');

  const testKey = 'test_ip_127.0.0.1_baduser';
  danhSachDangNhapLoi.delete(testKey);

  // Thử 4 lần sai đầu tiên -> chưa bị khóa
  for (let i = 1; i <= 4; i++) {
    ghiNhanLoiDangNhap(testKey);
    const item = danhSachDangNhapLoi.get(testKey);
    assert.equal(item.soLanLoi, i);
    assert.equal(item.soLanLoi >= SO_LAN_DANG_NHAP_SAI_TOI_DA, false);
  }

  // Lần thứ 5 sai -> chạm ngưỡng khóa
  ghiNhanLoiDangNhap(testKey);
  const itemKhoa = danhSachDangNhapLoi.get(testKey);
  assert.equal(itemKhoa.soLanLoi, 5);
  assert.equal(itemKhoa.soLanLoi >= SO_LAN_DANG_NHAP_SAI_TOI_DA, true);

  danhSachDangNhapLoi.delete(testKey);
});

test('xacThucDieuKhien: Khóa tài khoản ở đúng lần sai thứ 5 bất kể khác IP/trình duyệt', async () => {
  const prisma = require('../src/config/coSoDuLieu');
  const { dangNhap, danhSachDangNhapLoi } = require('../src/controllers/xacThucDieuKhien');
  const banGocFindUnique = prisma.nguoi_dung.findUnique;
  prisma.nguoi_dung.findUnique = async () => null;
  danhSachDangNhapLoi.delete('lock_test_user');

  try {
    let statusCuoi = null;
    for (let i = 1; i <= 5; i++) {
      const req = { ip: `10.0.0.${i}`, body: { tai_khoan: 'lock_test_user', mat_khau: 'sai_mat_khau' } };
      const res = {
        status(code) { statusCuoi = code; return this; },
        json() {}
      };
      await dangNhap(req, res);
      assert.equal(statusCuoi, i < 5 ? 401 : 429);
    }
  } finally {
    prisma.nguoi_dung.findUnique = banGocFindUnique;
    danhSachDangNhapLoi.delete('lock_test_user');
  }
});
