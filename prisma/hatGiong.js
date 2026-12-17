// prisma/hatGiong.js - Hạt giống dữ liệu ban đầu cho hệ thống (Seed Data)
require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../src/config/coSoDuLieu');

async function khoiTaoDuLieuMau() {
  console.log('🌱 Bắt đầu gieo hạt giống dữ liệu ban đầu...');

  const matKhauMacDinh = process.env.MAT_KHAU_ADMIN_BAN_DAU || '123456';
  const SO_VONG_BAM = 10; // Khớp với SO_VONG_BAM trong xacThucDieuKhien.js
  const matKhauHash = await bcrypt.hash(matKhauMacDinh, SO_VONG_BAM);

  // 1. Khởi tạo tài khoản Quản trị viên (ADMIN)
  const admin = await prisma.nguoi_dung.upsert({
    where: { tai_khoan: 'admin' },
    update: {
      mat_khau_hash: matKhauHash,
      trang_thai_hoat_dong: true
    },
    create: {
      tai_khoan: 'admin',
      mat_khau_hash: matKhauHash,
      ho_ten: 'Quản Trị Viên Hệ Thống',
      email: 'admin@tvu.edu.vn',
      so_dien_thoai: '0987654321',
      vai_tro: 'ADMIN',
      trang_thai_hoat_dong: true
    }
  });
  console.log('✅ Đã tạo/cập nhật tài khoản ADMIN:', admin.tai_khoan);

  // 2. Khởi tạo tài khoản Kỹ thuật viên (KTV)
  const ktv1 = await prisma.nguoi_dung.upsert({
    where: { tai_khoan: 'ktv_an' },
    update: {
      mat_khau_hash: matKhauHash,
      trang_thai_hoat_dong: true
    },
    create: {
      tai_khoan: 'ktv_an',
      mat_khau_hash: matKhauHash,
      ho_ten: 'Nguyễn Văn An',
      email: 'ktv_an@tvu.edu.vn',
      so_dien_thoai: '0912345678',
      vai_tro: 'KTV',
      trang_thai_hoat_dong: true
    }
  });

  const ktv2 = await prisma.nguoi_dung.upsert({
    where: { tai_khoan: 'ktv_binh' },
    update: {
      mat_khau_hash: matKhauHash,
      trang_thai_hoat_dong: true
    },
    create: {
      tai_khoan: 'ktv_binh',
      mat_khau_hash: matKhauHash,
      ho_ten: 'Trần Thị Bình',
      email: 'ktv_binh@tvu.edu.vn',
      so_dien_thoai: '0923456789',
      vai_tro: 'KTV',
      trang_thai_hoat_dong: true
    }
  });
  console.log('✅ Đã tạo/cập nhật 2 tài khoản KTV:', ktv1.tai_khoan, ktv2.tai_khoan);

  // 3. Khởi tạo Danh mục thiết bị (7 danh mục chuẩn TVU)
  const danhMucMau = [
    {
      ten_loai: 'Máy chiếu, Màn chiếu & Tivi',
      bieu_tuong: 'projector',
      mo_ta: 'Máy chiếu, màn chiếu, Tivi, màn hình LED, bảng tương tác, remote, bộ chia tín hiệu và cáp kết nối HDMI/VGA/Type-C'
    },
    {
      ten_loai: 'Điều hòa & Máy lạnh',
      bieu_tuong: 'air-conditioner',
      mo_ta: 'Máy lạnh, điều hòa nhiệt độ, dàn lạnh, dàn nóng, ống thoát nước và remote điều hòa phòng học/hội trường'
    },
    {
      ten_loai: 'Máy tính & Ngoại vi',
      bieu_tuong: 'desktop',
      mo_ta: 'Máy tính để bàn (PC), màn hình, bàn phím, chuột, máy in, máy scan, webcam, tai nghe và bộ lưu điện (UPS)'
    },
    {
      ten_loai: 'Hệ thống Âm thanh',
      bieu_tuong: 'speaker',
      mo_ta: 'Loa, micro có dây/không dây, đầu thu mic, chân micro, amply, cục đẩy, vang số, mixer và dây loa/jack 3.5'
    },
    {
      ten_loai: 'Thiết bị Mạng & Internet',
      bieu_tuong: 'wifi',
      mo_ta: 'Bộ phát Wifi (Access Point), Switch, Router, Modem, tủ mạng, cổng mạng LAN và dây cáp mạng RJ45'
    },
    {
      ten_loai: 'Hệ thống Điện, Đèn & Quạt',
      bieu_tuong: 'electric',
      mo_ta: 'Bóng đèn chiếu sáng, đèn bảng, quạt trần, quạt treo, quạt hút, ổ cắm điện, công tắc, hộp số quạt, tủ điện và aptomat'
    },
    {
      ten_loai: 'Cơ sở vật chất khác',
      bieu_tuong: 'other',
      mo_ta: 'Bàn ghế, bục giảng, bảng viết/bảng đen/bảng trắng, cửa, khóa, rèm cửa, tủ đồ, camera, trần nhà, vòi nước và thiết bị phát sinh khác'
    }
  ];

  for (const dm of danhMucMau) {
    const daTonTai = await prisma.danh_muc_thiet_bi.findFirst({
      where: { ten_loai: dm.ten_loai }
    });
    if (!daTonTai) {
      await prisma.danh_muc_thiet_bi.create({ data: dm });
    }
  }
  console.log(`✅ Đã nạp ${danhMucMau.length} danh mục thiết bị chuẩn.`);

  // 4. Khởi tạo Danh mục Phòng học / Khu vực (180 phòng chuẩn TVU)
  const danhSachPhongTvu = require('../src/duLieu/danhSachPhongTvu.json');

  for (const phong of danhSachPhongTvu) {
    await prisma.phong.upsert({
      where: { ten_phong: phong.ten_phong },
      update: {},
      create: { ten_phong: phong.ten_phong }
    });
  }
  console.log(`✅ Đã nạp ${danhSachPhongTvu.length} phòng học chuẩn TVU.`);

  console.log('🎉 Hoàn thành gieo hạt giống dữ liệu (Seed Data thành công)!');
}

khoiTaoDuLieuMau()
  .catch((loi) => {
    console.error('❌ Lỗi gieo hạt giống:', loi);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
