// tests/danhMucDieuKhien.test.js - Kiểm thử CRUD Danh mục thiết bị & nhận diện 7 danh mục động
const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = require('../src/config/coSoDuLieu');
const {
  layDanhSachDanhMucThietBi,
  taoDanhMucThietBi,
  capNhatDanhMucThietBi,
  xoaDanhMucThietBi
} = require('../src/controllers/danhMucDieuKhien');
const {
  taoMenuChonThietBiZalo,
  nhanDienDanhMucThietBi,
  sapXepDanhMucThietBi
} = require('../src/utils/tienIch');

function taoResGia() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

const DANH_MUC_7_MAU = [
  { ma_danh_muc: 1, ten_loai: 'Máy chiếu & Màn chiếu', bieu_tuong: 'projector', mo_ta: 'Máy chiếu' },
  { ma_danh_muc: 2, ten_loai: 'Điều hòa & Máy lạnh', bieu_tuong: 'air-conditioner', mo_ta: 'Điều hòa' },
  { ma_danh_muc: 3, ten_loai: 'Máy tính & Ngoại vi', bieu_tuong: 'desktop', mo_ta: 'PC' },
  { ma_danh_muc: 4, ten_loai: 'Hệ thống Âm thanh', bieu_tuong: 'speaker', mo_ta: 'Loa, micro' },
  { ma_danh_muc: 6, ten_loai: 'Thiết bị Mạng & Internet', bieu_tuong: 'wifi', mo_ta: 'Wifi, Switch' },
  { ma_danh_muc: 8, ten_loai: 'Cơ sở vật chất khác', bieu_tuong: 'other', mo_ta: 'Bàn ghế, bảng' },
  { ma_danh_muc: 9, ten_loai: 'Hệ thống Điện, Đèn & Quạt', bieu_tuong: 'electric', mo_ta: 'Đèn, quạt, ổ cắm' }
];

test('nhanDienDanhMucThietBi nhận diện chuẩn cả viết hoa/thường và có dấu/không dấu', () => {
  assert.equal(nhanDienDanhMucThietBi('MÁY CHIẾU', DANH_MUC_7_MAU).ma_danh_muc, 1);
  assert.equal(nhanDienDanhMucThietBi('may chieu', DANH_MUC_7_MAU).ma_danh_muc, 1);
  assert.equal(nhanDienDanhMucThietBi('ĐÈN QUẠT', DANH_MUC_7_MAU).ma_danh_muc, 9);
  assert.equal(nhanDienDanhMucThietBi('quat tran hong', DANH_MUC_7_MAU).ma_danh_muc, 9);
  assert.equal(nhanDienDanhMucThietBi('7', DANH_MUC_7_MAU).ma_danh_muc, 9);
  assert.equal(nhanDienDanhMucThietBi('6', DANH_MUC_7_MAU).ma_danh_muc, 8);
});

test('nhanDienDanhMucThietBi tự khớp danh mục mới Admin thêm động trong DB', () => {
  const danhMucMoRong = [
    ...DANH_MUC_7_MAU,
    { ma_danh_muc: 10, ten_loai: 'Bảng tương tác thông minh', bieu_tuong: 'other', mo_ta: '' }
  ];
  const kq = nhanDienDanhMucThietBi('BANG TUONG TAC THONG MINH', danhMucMoRong);
  assert.equal(kq.ma_danh_muc, 10);

  const menu = taoMenuChonThietBiZalo(danhMucMoRong);
  assert.match(menu, /8\. Bảng tương tác thông minh/);
  assert.match(menu, /từ 1 đến 8/);
});

test('danhMucDieuKhien: GET /api/danh-muc-thiet-bi lọc đúng theo từ khóa không dấu', async () => {
  const gocFindMany = prisma.danh_muc_thiet_bi.findMany;
  prisma.danh_muc_thiet_bi.findMany = async () =>
    DANH_MUC_7_MAU.map((d) => ({ ...d, _count: { danh_sach_yeu_cau: d.ma_danh_muc === 9 ? 2 : 0 } }));

  try {
    const res = taoResGia();
    await layDanhSachDanhMucThietBi({ query: { tu_khoa: 'dien' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.duLieu.length, 1);
    assert.equal(res.body.duLieu[0].ma_danh_muc, 9);
    assert.equal(res.body.duLieu[0].so_luot_bao_hong, 2);
  } finally {
    prisma.danh_muc_thiet_bi.findMany = gocFindMany;
  }
});

test('danhMucDieuKhien: POST /api/danh-muc-thiet-bi trả 409 khi trùng tên không dấu', async () => {
  const gocFindMany = prisma.danh_muc_thiet_bi.findMany;
  prisma.danh_muc_thiet_bi.findMany = async () => DANH_MUC_7_MAU;

  try {
    const res = taoResGia();
    await taoDanhMucThietBi({ body: { ten_loai: 'may chieu & man chieu' } }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.thanhCong, false);
  } finally {
    prisma.danh_muc_thiet_bi.findMany = gocFindMany;
  }
});

test('danhMucDieuKhien: PUT /api/danh-muc-thiet-bi/:id cập nhật thành công', async () => {
  const gocFindUnique = prisma.danh_muc_thiet_bi.findUnique;
  const gocFindMany = prisma.danh_muc_thiet_bi.findMany;
  const gocUpdate = prisma.danh_muc_thiet_bi.update;

  prisma.danh_muc_thiet_bi.findUnique = async () => DANH_MUC_7_MAU[0];
  prisma.danh_muc_thiet_bi.findMany = async () => DANH_MUC_7_MAU.slice(1);
  prisma.danh_muc_thiet_bi.update = async ({ data }) => ({
    ma_danh_muc: 1,
    ...data,
    _count: { danh_sach_yeu_cau: 3 }
  });

  try {
    const res = taoResGia();
    await capNhatDanhMucThietBi({ params: { id: '1' }, body: { ten_loai: 'Máy chiếu giảng đường', mo_ta: 'Cập nhật' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.duLieu.ten_loai, 'Máy chiếu giảng đường');
    assert.equal(res.body.duLieu.so_luot_bao_hong, 3);
  } finally {
    prisma.danh_muc_thiet_bi.findUnique = gocFindUnique;
    prisma.danh_muc_thiet_bi.findMany = gocFindMany;
    prisma.danh_muc_thiet_bi.update = gocUpdate;
  }
});

test('danhMucDieuKhien: DELETE /api/danh-muc-thiet-bi/:id chặn 409 nếu đã có yêu cầu liên kết', async () => {
  const gocFindUnique = prisma.danh_muc_thiet_bi.findUnique;
  prisma.danh_muc_thiet_bi.findUnique = async () => ({
    ...DANH_MUC_7_MAU[6],
    _count: { danh_sach_yeu_cau: 2 }
  });

  try {
    const res = taoResGia();
    await xoaDanhMucThietBi({ params: { id: '9' } }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.loi, /2 yêu cầu báo hỏng/);
  } finally {
    prisma.danh_muc_thiet_bi.findUnique = gocFindUnique;
  }
});

test('danhMucDieuKhien: DELETE /api/danh-muc-thiet-bi/:id xóa thành công khi chưa có yêu cầu', async () => {
  const gocFindUnique = prisma.danh_muc_thiet_bi.findUnique;
  const gocDelete = prisma.danh_muc_thiet_bi.delete;
  let daXoa = false;

  prisma.danh_muc_thiet_bi.findUnique = async () => ({
    ...DANH_MUC_7_MAU[0],
    _count: { danh_sach_yeu_cau: 0 }
  });
  prisma.danh_muc_thiet_bi.delete = async () => {
    daXoa = true;
    return DANH_MUC_7_MAU[0];
  };

  try {
    const res = taoResGia();
    await xoaDanhMucThietBi({ params: { id: '1' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(daXoa, true);
  } finally {
    prisma.danh_muc_thiet_bi.findUnique = gocFindUnique;
    prisma.danh_muc_thiet_bi.delete = gocDelete;
  }
});

test('sapXepDanhMucThietBi: Luôn đưa Cơ sở vật chất khác xuống cuối danh sách', () => {
  const ketQua = sapXepDanhMucThietBi(DANH_MUC_7_MAU);
  assert.equal(ketQua.length, 7);
  assert.equal(ketQua[ketQua.length - 1].ma_danh_muc, 8);
  assert.equal(ketQua[ketQua.length - 1].ten_loai, 'Cơ sở vật chất khác');
});

test('nhanDienDanhMucThietBi: Phân biệt chính xác "bảng đen" (CSVC khác) và "bóng đèn" (Điện/Đèn/Quạt), nhận Tivi/Máy in và từ khóa mo_ta', () => {
  assert.equal(nhanDienDanhMucThietBi('bảng đen bị nứt', DANH_MUC_7_MAU).ma_danh_muc, 8);
  assert.equal(nhanDienDanhMucThietBi('bóng đèn nhấp nháy', DANH_MUC_7_MAU).ma_danh_muc, 9);
  assert.equal(nhanDienDanhMucThietBi('tivi không lên hình', DANH_MUC_7_MAU).ma_danh_muc, 1);
  assert.equal(nhanDienDanhMucThietBi('máy in kẹt giấy', DANH_MUC_7_MAU).ma_danh_muc, 3);

  const danhMucCoMoTa = [
    ...DANH_MUC_7_MAU.slice(0, 6),
    { ma_danh_muc: 9, ten_loai: 'Hệ thống Điện, Đèn & Quạt', bieu_tuong: 'electric', mo_ta: 'Quạt hơi nước, ổn áp Lioa' }
  ];
  assert.equal(nhanDienDanhMucThietBi('hỏng ổn áp Lioa', danhMucCoMoTa).ma_danh_muc, 9);
});
