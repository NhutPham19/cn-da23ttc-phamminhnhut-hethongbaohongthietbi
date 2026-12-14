// tests/baoCaoPdf.test.js - Kiểm thử dịch vụ xuất báo cáo PDF khóa chống chỉnh sửa
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  taoBaoCaoPdfBuffer,
  tongHopThongKeBaoCao,
  dinhDangNgayGioVn,
  taoMoTaBoLoc
} = require('../src/services/baoCaoPdfDichVu');

test('dinhDangNgayGioVn định dạng đúng giờ Việt Nam UTC+7', () => {
  assert.equal(dinhDangNgayGioVn('2026-11-23T04:44:00.000Z'), '23/11/2026 11:44');
  assert.equal(dinhDangNgayGioVn(null), '-');
  assert.equal(dinhDangNgayGioVn('khong-hop-le'), '-');
});

test('taoMoTaBoLoc tạo mô tả bộ lọc rõ ràng bằng tiếng Việt', () => {
  assert.equal(taoMoTaBoLoc({}), 'Toàn bộ dữ liệu');
  const moTa = taoMoTaBoLoc({
    tu_ngay: '2026-11-01',
    den_ngay: '2026-11-30',
    trang_thai: 'HOAN_THANH',
    muc_do_uu_tien: 'KHAN_CAP',
    tu_khoa: 'máy chiếu',
    cua_toi: true
  });
  assert.match(moTa, /Từ ngày 01\/11\/2026 đến 30\/11\/2026/);
  assert.match(moTa, /Đã hoàn thành/);
  assert.match(moTa, /Khẩn cấp/);
  assert.match(moTa, /máy chiếu/);
  assert.match(moTa, /Chỉ yêu cầu tôi phụ trách/);
});

test('tongHopThongKeBaoCao tính đúng tỷ lệ hoàn thành, SLA, Top phòng, Danh mục và KTV', () => {
  const mau = [
    {
      trang_thai: 'HOAN_THANH',
      vi_tri_phong: 'Phòng D71.103',
      danh_muc: { ten_loai: 'Máy tính để bàn (PC)' },
      ky_thuat_vien: { ho_ten: 'Nguyễn Minh Thuận' },
      thoi_gian_tao: '2026-11-20T01:00:00.000Z',
      thoi_gian_tiep_nhan: '2026-11-20T01:15:00.000Z',
      thoi_gian_hoan_thanh: '2026-11-20T02:00:00.000Z'
    },
    {
      trang_thai: 'DANG_XU_LY',
      vi_tri_phong: 'Phòng D71.103',
      danh_muc: { ten_loai: 'Điều hòa / Máy lạnh' },
      ky_thuat_vien: { ho_ten: 'Nguyễn Minh Thuận' },
      thoi_gian_tao: '2026-11-21T01:00:00.000Z',
      thoi_gian_tiep_nhan: '2026-11-21T02:00:00.000Z',
      thoi_gian_hoan_thanh: null
    }
  ];
  const kq = tongHopThongKeBaoCao(mau);
  assert.equal(kq.demTrangThai.tong, 2);
  assert.equal(kq.demTrangThai.HOAN_THANH, 1);
  assert.equal(kq.demTrangThai.DANG_XU_LY, 1);
  assert.equal(kq.tiLeHoanThanh, 50);
  assert.equal(kq.sla.tiLeTiepNhanDungHanPhanTram, 50);
  assert.equal(kq.topPhong[0].ten, 'Phòng D71.103');
  assert.equal(kq.topPhong[0].soLuong, 2);
  assert.equal(kq.thongKeKtv[0].ten, 'Nguyễn Minh Thuận');
  assert.equal(kq.thongKeKtv[0].tong, 2);
  assert.equal(kq.thongKeKtv[0].hoanThanh, 1);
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
  assert.ok(soTrang >= 1 && soTrang <= 2, `Danh sách 1 dòng phải gói gọn 1-2 trang, không sinh trang trắng thừa (thực tế: ${soTrang})`);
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
