// src/controllers/danhMucDieuKhien.js - Bộ điều khiển RESTful API Quản lý Danh mục thiết bị
const prisma = require('../config/coSoDuLieu');
const { boDau, lamSachDuLieu, sapXepDanhMucThietBi } = require('../utils/tienIch');

const REGEX_BIEU_TUONG = /^[a-z0-9-]+$/;

/**
 * GET /api/danh-muc-thiet-bi - Lấy danh sách danh mục thiết bị kèm số lượt báo hỏng
 */
async function layDanhSachDanhMucThietBi(req, res) {
  try {
    const tuKhoa = String(req.query?.tu_khoa || '').trim();
    const tatCa = await prisma.danh_muc_thiet_bi.findMany({
      include: {
        _count: {
          select: { danh_sach_yeu_cau: true }
        }
      },
      orderBy: { ma_danh_muc: 'asc' }
    });

    const ketQua = sapXepDanhMucThietBi(tatCa)
      .map((dm) => ({
        ma_danh_muc: dm.ma_danh_muc,
        ten_loai: dm.ten_loai,
        bieu_tuong: dm.bieu_tuong,
        mo_ta: dm.mo_ta,
        so_luot_bao_hong: dm._count?.danh_sach_yeu_cau || 0
      }))
      .filter((dm) => {
        if (!tuKhoa) return true;
        const tuKhoaKd = boDau(tuKhoa);
        return (
          boDau(dm.ten_loai).includes(tuKhoaKd) ||
          boDau(dm.mo_ta || '').includes(tuKhoaKd)
        );
      });

    return res.status(200).json({
      thanhCong: true,
      duLieu: ketQua
    });
  } catch (loi) {
    console.error('❌ Lỗi lấy danh sách danh mục thiết bị:', loi);
    return res.status(500).json({
      thanhCong: false,
      loi: 'Lỗi máy chủ khi lấy danh sách danh mục thiết bị.'
    });
  }
}

/**
 * POST /api/danh-muc-thiet-bi - Thêm danh mục thiết bị mới (Chỉ ADMIN)
 */
async function taoDanhMucThietBi(req, res) {
  try {
    const { ten_loai, mo_ta, bieu_tuong } = req.body || {};
    const tenLoaiSach = lamSachDuLieu(ten_loai).slice(0, 100);
    if (!tenLoaiSach) {
      return res.status(400).json({
        thanhCong: false,
        loi: 'Tên danh mục thiết bị không được để trống.'
      });
    }

    const moTaSach = mo_ta ? lamSachDuLieu(mo_ta).slice(0, 500) : null;
    const bieuTuongSach = String(bieu_tuong || 'other').trim().toLowerCase();
    if (!REGEX_BIEU_TUONG.test(bieuTuongSach)) {
      return res.status(400).json({
        thanhCong: false,
        loi: 'Mã biểu tượng chỉ được chứa chữ thường không dấu, số và dấu gạch ngang.'
      });
    }

    const danhSachHienCo = await prisma.danh_muc_thiet_bi.findMany({
      select: { ma_danh_muc: true, ten_loai: true }
    });
    const tenLoaiKd = boDau(tenLoaiSach);
    const daTonTai = danhSachHienCo.some((dm) => boDau(dm.ten_loai) === tenLoaiKd);
    if (daTonTai) {
      return res.status(409).json({
        thanhCong: false,
        loi: `Danh mục [${tenLoaiSach}] đã tồn tại trong hệ thống.`
      });
    }

    const danhMucMoi = await prisma.danh_muc_thiet_bi.create({
      data: {
        ten_loai: tenLoaiSach,
        bieu_tuong: bieuTuongSach.slice(0, 50),
        mo_ta: moTaSach
      }
    });

    return res.status(201).json({
      thanhCong: true,
      thongBao: `Đã thêm danh mục [${danhMucMoi.ten_loai}] thành công.`,
      duLieu: {
        ...danhMucMoi,
        so_luot_bao_hong: 0
      }
    });
  } catch (loi) {
    console.error('❌ Lỗi tạo danh mục thiết bị:', loi);
    return res.status(500).json({
      thanhCong: false,
      loi: 'Lỗi máy chủ khi thêm danh mục thiết bị.'
    });
  }
}

/**
 * PUT /api/danh-muc-thiet-bi/:id - Cập nhật danh mục thiết bị (Chỉ ADMIN)
 */
async function capNhatDanhMucThietBi(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id || Number.isNaN(id)) {
      return res.status(400).json({ thanhCong: false, loi: 'Mã danh mục không hợp lệ.' });
    }

    const hienTai = await prisma.danh_muc_thiet_bi.findUnique({
      where: { ma_danh_muc: id }
    });
    if (!hienTai) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy danh mục thiết bị.' });
    }

    const { ten_loai, mo_ta, bieu_tuong } = req.body || {};
    const tenLoaiSach = lamSachDuLieu(ten_loai).slice(0, 100);
    if (!tenLoaiSach) {
      return res.status(400).json({
        thanhCong: false,
        loi: 'Tên danh mục thiết bị không được để trống.'
      });
    }

    const moTaSach = mo_ta !== undefined ? (mo_ta ? lamSachDuLieu(mo_ta).slice(0, 500) : null) : hienTai.mo_ta;
    const bieuTuongSach = bieu_tuong !== undefined
      ? String(bieu_tuong || 'other').trim().toLowerCase()
      : (hienTai.bieu_tuong || 'other');

    if (!REGEX_BIEU_TUONG.test(bieuTuongSach)) {
      return res.status(400).json({
        thanhCong: false,
        loi: 'Mã biểu tượng chỉ được chứa chữ thường không dấu, số và dấu gạch ngang.'
      });
    }

    const danhSachHienCo = await prisma.danh_muc_thiet_bi.findMany({
      where: { ma_danh_muc: { not: id } },
      select: { ma_danh_muc: true, ten_loai: true }
    });
    const tenLoaiKd = boDau(tenLoaiSach);
    const biTrung = danhSachHienCo.some((dm) => boDau(dm.ten_loai) === tenLoaiKd);
    if (biTrung) {
      return res.status(409).json({
        thanhCong: false,
        loi: `Danh mục [${tenLoaiSach}] đã tồn tại trong hệ thống.`
      });
    }

    const daCapNhat = await prisma.danh_muc_thiet_bi.update({
      where: { ma_danh_muc: id },
      data: {
        ten_loai: tenLoaiSach,
        bieu_tuong: bieuTuongSach.slice(0, 50),
        mo_ta: moTaSach
      },
      include: {
        _count: { select: { danh_sach_yeu_cau: true } }
      }
    });

    return res.status(200).json({
      thanhCong: true,
      thongBao: 'Đã cập nhật danh mục thiết bị thành công.',
      duLieu: {
        ma_danh_muc: daCapNhat.ma_danh_muc,
        ten_loai: daCapNhat.ten_loai,
        bieu_tuong: daCapNhat.bieu_tuong,
        mo_ta: daCapNhat.mo_ta,
        so_luot_bao_hong: daCapNhat._count?.danh_sach_yeu_cau || 0
      }
    });
  } catch (loi) {
    console.error('❌ Lỗi cập nhật danh mục thiết bị:', loi);
    return res.status(500).json({
      thanhCong: false,
      loi: 'Lỗi máy chủ khi cập nhật danh mục thiết bị.'
    });
  }
}

/**
 * DELETE /api/danh-muc-thiet-bi/:id - Xóa danh mục thiết bị (Chỉ ADMIN, chặn 409 nếu đã có sự cố)
 */
async function xoaDanhMucThietBi(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id || Number.isNaN(id)) {
      return res.status(400).json({ thanhCong: false, loi: 'Mã danh mục không hợp lệ.' });
    }

    const danhMuc = await prisma.danh_muc_thiet_bi.findUnique({
      where: { ma_danh_muc: id },
      include: {
        _count: { select: { danh_sach_yeu_cau: true } }
      }
    });
    if (!danhMuc) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy danh mục thiết bị.' });
    }

    const soLuot = danhMuc._count?.danh_sach_yeu_cau || 0;
    if (soLuot > 0) {
      return res.status(409).json({
        thanhCong: false,
        loi: `Không thể xóa danh mục này vì đã có ${soLuot} yêu cầu báo hỏng liên kết.`
      });
    }

    await prisma.danh_muc_thiet_bi.delete({
      where: { ma_danh_muc: id }
    });

    return res.status(200).json({
      thanhCong: true,
      thongBao: `Đã xóa danh mục [${danhMuc.ten_loai}] thành công.`
    });
  } catch (loi) {
    console.error('❌ Lỗi xóa danh mục thiết bị:', loi);
    return res.status(500).json({
      thanhCong: false,
      loi: 'Lỗi máy chủ khi xóa danh mục thiết bị.'
    });
  }
}

module.exports = {
  layDanhSachDanhMucThietBi,
  taoDanhMucThietBi,
  capNhatDanhMucThietBi,
  xoaDanhMucThietBi
};
