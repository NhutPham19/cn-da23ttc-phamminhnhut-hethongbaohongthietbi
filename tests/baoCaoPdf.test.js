// tests/baoCaoPdf.test.js - Kiểm thử dịch vụ xuất báo cáo PDF khóa chống chỉnh sửa
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  taoBaoCaoPdfBuffer,
  dinhDangNgayGioVn,
  taoMoTaBoLoc
} = require('../src/services/baoCaoPdfDichVu');

test('dinhDangNgayGioVn định dạng đúng giờ Việt Nam UTC+7', () => {
  assert.equal(dinhDangNgayGioVn('2026-11-23T04:44:00.000Z'), '23/11/2026 11:44');
  assert.equal(dinhDangNgayGioVn(null), '-');
  assert.equal(dinhDangNgayGioVn('khong-hop-le'), '-');
});

test('taoMoTaBoLoc tạo mô tả bộ lọc rõ ràng bằng tiếng Việt', () => {
  assert.equal(taoMoTaBoLoc({}), 'Tất cả yêu cầu');
  const moTa = taoMoTaBoLoc({
    trang_thai: 'HOAN_THANH',
    muc_do_uu_tien: 'KHAN_CAP',
    tu_khoa: 'máy chiếu',
    cua_toi: true
  });
  assert.match(moTa, /Đã hoàn thành/);
  assert.match(moTa, /Khẩn cấp/);
  assert.match(moTa, /máy chiếu/);
  assert.match(moTa, /Chỉ yêu cầu tôi phụ trách/);
});

test('taoBaoCaoPdfBuffer sinh tệp PDF hợp lệ và có mã hóa khóa chống chỉnh sửa (/Encrypt)', async () => {
  const danhSachMau = [
    {
      ma_yeu_cau: '#YC202611237329',
      ten_thiet_bi: 'Loa hội trường / Micro không dây',
      vi_tri_phong: 'Hội trường E21.105',
      muc_do_uu_tien: 'CAO',
      trang_thai: 'HOAN_THANH',
      ky_thuat_vien: { ho_ten: 'Nguyễn Minh Thuận' },
      thoi_gian_tao: '2026-11-23T04:44:49.998Z',
      mo_ta_loi: 'Âm thanh bị rè, micro không bắt sóng khi giảng viên phát biểu.',
      ghi_chu_ket_qua: 'Đã thay pin micro và cân chỉnh lại bộ thu tín hiệu.'
    }
  ];

  const buffer = await taoBaoCaoPdfBuffer({
    danhSach: danhSachMau,
    nguoiXuat: { ho_ten: 'Phạm Văn Nhựt', vai_tro: 'ADMIN' },
    boLoc: { trang_thai: 'HOAN_THANH' },
    thoiDiemXuat: new Date('2026-12-14T04:30:00.000Z')
  });

  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 5000, 'File PDF nhúng font tiếng Việt phải có dung lượng hợp lệ');
  assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');

  const noiDungTho = buffer.toString('latin1');
  assert.ok(noiDungTho.includes('/Encrypt'), 'PDF phải được mã hóa khóa quyền chỉnh sửa (/Encrypt)');
  assert.ok(noiDungTho.includes('%%EOF'), 'PDF phải kết thúc đúng chuẩn %%EOF');
  const soTrang = (noiDungTho.match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(soTrang, 1, 'Danh sách 1 dòng phải gói gọn đúng 1 trang, không sinh trang trắng thừa');
});

test('taoBaoCaoPdfBuffer tự động ngắt nhiều trang khi danh sách dài', async () => {
  const danhSachDai = Array.from({ length: 28 }, (_, i) => ({
    ma_yeu_cau: `#YC20261123${String(1000 + i)}`,
    ten_thiet_bi: `Thiết bị giảng đường số ${i + 1}`,
    vi_tri_phong: `Phòng D71.${101 + (i % 10)}`,
    muc_do_uu_tien: i % 3 === 0 ? 'KHAN_CAP' : 'BINH_THUONG',
    trang_thai: i % 2 === 0 ? 'HOAN_THANH' : 'DANG_XU_LY',
    ky_thuat_vien: { ho_ten: 'Bùi Thanh Qui' },
    thoi_gian_tao: '2026-11-23T04:44:49.998Z',
    mo_ta_loi: 'Mô tả sự cố thiết bị dài để kiểm tra tự động xuống dòng và sang trang mới không bị chồng chữ.',
    ghi_chu_ket_qua: 'Đã kiểm tra và xử lý hoàn tất theo quy trình.'
  }));

  const buffer = await taoBaoCaoPdfBuffer({
    danhSach: danhSachDai,
    nguoiXuat: { ho_ten: 'Phạm Văn Nhựt', vai_tro: 'ADMIN' }
  });

  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
  const soTrang = (buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  assert.ok(soTrang >= 2, `Danh sách 28 dòng phải tạo từ 2 trang trở lên (thực tế: ${soTrang})`);
});
