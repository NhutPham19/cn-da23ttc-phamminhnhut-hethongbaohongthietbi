// src/controllers/yeuCauDieuKhien.js - Quản lý nghiệp vụ yêu cầu báo hỏng (REST API)
const prisma = require('../config/coSoDuLieu');
const { guiTinNhanZalo } = require('../services/zaloDichVu');
const { dinhDangTrangThai, kiemTraChuyenTrangThai, sapXepDanhMucThietBi } = require('../utils/tienIch');
const { taoBaoCaoPdfBuffer } = require('../services/baoCaoPdfDichVu');

const TRANG_THAI_HOP_LE = ['CHO_XU_LY', 'DANG_XU_LY', 'HOAN_THANH', 'HUY'];
const MUC_DO_UU_TIEN_HOP_LE = ['KHAN_CAP', 'CAO', 'BINH_THUONG', 'THAP'];

/**
 * Tạo điều kiện tìm kiếm yêu cầu theo ID số hoặc mã dạng #YC...
 * - Nhận ID số nguyên (1–9 chữ số)
 * - Nhận mã có hoặc không có '#', hoặc dạng đã mã hóa (%23)
 * - Giá trị lạ → trả điều kiện không khớp (-1) để API trả 404, không gây lỗi 500
 */
function taoDieuKienTimKiemYeuCau(idParam) {
  const KHONG_TIM_THAY = { ma_yeu_cau_bao_hong: -1 };
  if (idParam === undefined || idParam === null) return KHONG_TIM_THAY;

  let chuoiId = String(idParam).trim();

  // Express đã giải mã 1 lần; chỉ giải mã thêm nếu còn dạng %XX, và không để ném lỗi
  if (/%[0-9a-fA-F]{2}/.test(chuoiId)) {
    try {
      chuoiId = decodeURIComponent(chuoiId);
    } catch (loi) {
      return KHONG_TIM_THAY;
    }
  }

  if (/^\d{1,9}$/.test(chuoiId)) {
    return { ma_yeu_cau_bao_hong: parseInt(chuoiId, 10) };
  }

  const maChuan = (chuoiId.startsWith('#') ? chuoiId : `#${chuoiId}`).toUpperCase();
  if (!/^#YC\d{1,17}$/.test(maChuan)) return KHONG_TIM_THAY;

  return { ma_yeu_cau: maChuan };
}

/**
 * Đọc khóa ngoại gửi lên: null/'' → null; số nguyên 1–9 chữ số → số; còn lại → không hợp lệ
 */
function docMaKhoaNgoai(giaTri) {
  if (giaTri === null || giaTri === '') return { hopLe: true, giaTri: null };
  if (/^\d{1,9}$/.test(String(giaTri))) return { hopLe: true, giaTri: parseInt(giaTri, 10) };
  return { hopLe: false };
}

/**
 * Đọc ngày dạng YYYY-MM-DD theo giờ Việt Nam (+07:00), không phụ thuộc múi giờ máy chủ.
 * Trả null nếu sai định dạng.
 */
function docNgayVietNam(chuoi, cuoiNgay) {
  const giaTri = String(chuoi).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giaTri)) return null;
  const ngay = new Date(`${giaTri}T${cuoiNgay ? '23:59:59.999' : '00:00:00.000'}+07:00`);
  return Number.isNaN(ngay.getTime()) ? null : ngay;
}

function taoLoiXungDot() {
  const loi = new Error('XUNG_DOT');
  loi.maLoi = 'XUNG_DOT';
  return loi;
}

/**
 * Xây dựng bộ lọc Prisma dùng chung cho danh sách yêu cầu và xuất báo cáo PDF
 */
function xayDungDieuKienLocYeuCau(query = {}, nguoiDung = null) {
  const {
    trang_thai,
    muc_do_uu_tien,
    ma_danh_muc,
    phong,
    tu_ngay,
    den_ngay,
    tu_khoa,
    cua_toi
  } = query;

  const dieuKienLoc = {};
  const thongTinLoc = {};

  if (trang_thai && String(trang_thai).trim() !== '') {
    const trangThaiChuan = String(trang_thai).trim().toUpperCase();
    if (!TRANG_THAI_HOP_LE.includes(trangThaiChuan)) {
      return { loi: 'Trạng thái lọc không hợp lệ' };
    }
    dieuKienLoc.trang_thai = trangThaiChuan;
    thongTinLoc.trang_thai = trangThaiChuan;
  }

  if (muc_do_uu_tien && String(muc_do_uu_tien).trim() !== '') {
    const mucUuTienChuan = String(muc_do_uu_tien).trim().toUpperCase();
    if (!MUC_DO_UU_TIEN_HOP_LE.includes(mucUuTienChuan)) {
      return { loi: 'Mức độ ưu tiên lọc không hợp lệ' };
    }
    dieuKienLoc.muc_do_uu_tien = mucUuTienChuan;
    thongTinLoc.muc_do_uu_tien = mucUuTienChuan;
  }

  if (ma_danh_muc !== undefined && String(ma_danh_muc).trim() !== '') {
    if (!/^\d{1,9}$/.test(String(ma_danh_muc).trim())) {
      return { loi: 'Mã danh mục lọc không hợp lệ' };
    }
    dieuKienLoc.ma_danh_muc = parseInt(String(ma_danh_muc).trim(), 10);
    thongTinLoc.ma_danh_muc = dieuKienLoc.ma_danh_muc;
  }

  if (phong) {
    if (/^\d{1,9}$/.test(String(phong))) {
      dieuKienLoc.ma_phong = parseInt(phong, 10);
    } else {
      dieuKienLoc.vi_tri_phong = { contains: String(phong).slice(0, 100), mode: 'insensitive' };
    }
  }

  if (tu_ngay || den_ngay) {
    dieuKienLoc.thoi_gian_tao = {};
    let ngayBatDau = null;
    let ngayKetThuc = null;
    if (tu_ngay) {
      ngayBatDau = docNgayVietNam(tu_ngay, false);
      if (!ngayBatDau) {
        return { loi: 'Ngày bắt đầu phải có dạng YYYY-MM-DD' };
      }
      dieuKienLoc.thoi_gian_tao.gte = ngayBatDau;
      thongTinLoc.tu_ngay = String(tu_ngay).trim();
    }
    if (den_ngay) {
      ngayKetThuc = docNgayVietNam(den_ngay, true);
      if (!ngayKetThuc) {
        return { loi: 'Ngày kết thúc phải có dạng YYYY-MM-DD' };
      }
      dieuKienLoc.thoi_gian_tao.lte = ngayKetThuc;
      thongTinLoc.den_ngay = String(den_ngay).trim();
    }
    if (ngayBatDau && ngayKetThuc && ngayBatDau > ngayKetThuc) {
      return { loi: 'Ngày bắt đầu không được lớn hơn ngày kết thúc' };
    }
  }

  if (tu_khoa) {
    const tuKhoaTimKiem = String(tu_khoa).trim().slice(0, 100);
    dieuKienLoc.OR = [
      { ma_yeu_cau: { contains: tuKhoaTimKiem, mode: 'insensitive' } },
      { ten_thiet_bi: { contains: tuKhoaTimKiem, mode: 'insensitive' } },
      { mo_ta_loi: { contains: tuKhoaTimKiem, mode: 'insensitive' } },
      { vi_tri_phong: { contains: tuKhoaTimKiem, mode: 'insensitive' } },
      { phong_hoc: { ten_phong: { contains: tuKhoaTimKiem, mode: 'insensitive' } } }
    ];
    thongTinLoc.tu_khoa = tuKhoaTimKiem;
  }

  if (cua_toi === 'true' && nguoiDung) {
    dieuKienLoc.ma_ky_thuat_vien = nguoiDung.ma_nguoi_dung;
    thongTinLoc.cua_toi = true;
  }

  return { dieuKienLoc, thongTinLoc };
}

async function layDanhSachYeuCau(req, res) {
  try {
    const { trang = 1, so_luong = 20 } = req.query;

    const soLuongTrang = Math.min(Math.max(parseInt(so_luong) || 20, 1), 1000);
    const trangHienTai = Math.max(parseInt(trang) || 1, 1);
    const boQua = (trangHienTai - 1) * soLuongTrang;

    const ketQuaLoc = xayDungDieuKienLocYeuCau(req.query, req.nguoiDung);
    if (ketQuaLoc.loi) {
      return res.status(400).json({ thanhCong: false, loi: ketQuaLoc.loi });
    }
    const { dieuKienLoc } = ketQuaLoc;

    const [tongSo, danhSach, nhomTrangThai] = await Promise.all([
      prisma.yeu_cau_bao_hong.count({ where: dieuKienLoc }),
      prisma.yeu_cau_bao_hong.findMany({
        where: dieuKienLoc,
        skip: boQua,
        take: soLuongTrang,
        orderBy: { thoi_gian_tao: 'desc' },
        include: {
          ky_thuat_vien: {
            select: { ma_nguoi_dung: true, ho_ten: true, email: true, so_dien_thoai: true }
          },
          danh_muc: true,
          phong_hoc: true
        }
      }),
      typeof prisma.yeu_cau_bao_hong.groupBy === 'function'
        ? prisma.yeu_cau_bao_hong.groupBy({
            by: ['trang_thai'],
            _count: { trang_thai: true }
          }).catch(() => [])
        : Promise.resolve([])
    ]);

    const thongKeTrangThai = {
      tongSo: 0,
      choXuLy: 0,
      dangXuLy: 0,
      hoanThanh: 0,
      huy: 0
    };
    if (Array.isArray(nhomTrangThai)) {
      nhomTrangThai.forEach((item) => {
        const sl = item._count?.trang_thai || 0;
        thongKeTrangThai.tongSo += sl;
        if (item.trang_thai === 'CHO_XU_LY') thongKeTrangThai.choXuLy = sl;
        else if (item.trang_thai === 'DANG_XU_LY') thongKeTrangThai.dangXuLy = sl;
        else if (item.trang_thai === 'HOAN_THANH') thongKeTrangThai.hoanThanh = sl;
        else if (item.trang_thai === 'HUY') thongKeTrangThai.huy = sl;
      });
    }

    let danhSachKetQua = danhSach;
    const danhSachZaloId = danhSach.map((y) => y.ma_nguoi_bao_zalo).filter(Boolean);
    if (danhSachZaloId.length > 0) {
      try {
        const danhSachNguoiBao = await prisma.nguoi_dung.findMany({
          where: { chat_id_zalo: { in: danhSachZaloId } },
          select: { chat_id_zalo: true, ho_ten: true, email: true, vai_tro: true, trang_thai_hoat_dong: true }
        });
        const mapNguoiBao = new Map();
        danhSachNguoiBao.forEach((nb) => {
          if (nb.chat_id_zalo) mapNguoiBao.set(nb.chat_id_zalo, nb);
        });
        danhSachKetQua = danhSach.map((y) => ({
          ...y,
          nguoi_bao: mapNguoiBao.get(y.ma_nguoi_bao_zalo) || null
        }));
      } catch (e) {
        console.warn('⚠️ Không thể gắn thông tin người báo:', e.message);
      }
    }

    return res.status(200).json({
      thanhCong: true,
      tongSo,
      trang: trangHienTai,
      soTrang: Math.ceil(tongSo / soLuongTrang) || 1,
      soLuong: soLuongTrang,
      thongKeTrangThai,
      duLieu: danhSachKetQua
    });
  } catch (loi) {
    console.error('❌ Lỗi lấy danh sách yêu cầu:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi lấy danh sách yêu cầu' });
  }
}

async function layChiTietYeuCau(req, res) {
  try {
    const whereClause = taoDieuKienTimKiemYeuCau(req.params.id || req.query.ma_yeu_cau);

    const yeuCau = await prisma.yeu_cau_bao_hong.findFirst({
      where: whereClause,
      include: {
        ky_thuat_vien: {
          select: { ma_nguoi_dung: true, ho_ten: true, email: true, so_dien_thoai: true }
        },
        danh_muc: true,
        phong_hoc: true,
        lich_su_xu_ly: {
          orderBy: { thoi_gian_ghi: 'asc' }
        }
      }
    });

    if (!yeuCau) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy yêu cầu báo hỏng' });
    }

    let nguoiBao = null;
    if (yeuCau.ma_nguoi_bao_zalo) {
      try {
        nguoiBao = await prisma.nguoi_dung.findFirst({
          where: { chat_id_zalo: yeuCau.ma_nguoi_bao_zalo },
          select: { chat_id_zalo: true, ho_ten: true, email: true, vai_tro: true, trang_thai_hoat_dong: true }
        });
      } catch (e) {
        console.warn('⚠️ Lỗi tìm thông tin người báo chi tiết:', e.message);
      }
    }

    return res.status(200).json({ thanhCong: true, duLieu: { ...yeuCau, nguoi_bao: nguoiBao } });
  } catch (loi) {
    console.error('❌ Lỗi lấy chi tiết yêu cầu:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi lấy chi tiết yêu cầu' });
  }
}

async function capNhatTrangThaiYeuCau(req, res) {
  try {
    const { trang_thai_moi, ghi_chu_ket_qua } = req.body || {};
    const ghiChuSach = String(ghi_chu_ket_qua || '').trim();
    const nguoiThaoTac = req.nguoiDung;

    if (!trang_thai_moi) {
      return res.status(400).json({ thanhCong: false, loi: 'Vui lòng cung cấp trạng thái mới' });
    }

    const whereClause = taoDieuKienTimKiemYeuCau(req.params.id || req.query.ma_yeu_cau);

    const yeuCauHienTai = await prisma.yeu_cau_bao_hong.findFirst({
      where: whereClause,
      include: { ky_thuat_vien: true }
    });

    if (!yeuCauHienTai) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy yêu cầu cần cập nhật' });
    }

    const hopLe = kiemTraChuyenTrangThai(yeuCauHienTai.trang_thai, trang_thai_moi);
    if (!hopLe) {
      return res.status(400).json({
        thanhCong: false,
        loi: `Không thể chuyển trạng thái từ [${dinhDangTrangThai(yeuCauHienTai.trang_thai)}] sang [${dinhDangTrangThai(trang_thai_moi)}]`
      });
    }

    if (String(nguoiThaoTac?.vai_tro || '').toUpperCase() !== 'ADMIN') {
      if (yeuCauHienTai.ma_ky_thuat_vien && yeuCauHienTai.ma_ky_thuat_vien !== nguoiThaoTac.ma_nguoi_dung) {
        return res.status(403).json({
          thanhCong: false,
          loi: 'Yêu cầu này đang được phân công cho kỹ thuật viên khác xử lý'
        });
      }
    }

    if ((trang_thai_moi === 'HOAN_THANH' || trang_thai_moi === 'HUY') && !ghiChuSach) {
      return res.status(400).json({
        thanhCong: false,
        loi: 'Vui lòng nhập ghi chú kết quả xử lý trước khi hoàn thành hoặc hủy yêu cầu'
      });
    }

    const duLieuCapNhat = { trang_thai: trang_thai_moi };
    if (ghiChuSach) duLieuCapNhat.ghi_chu_ket_qua = ghiChuSach;

    if (trang_thai_moi === 'DANG_XU_LY') {
      duLieuCapNhat.thoi_gian_tiep_nhan = new Date();
      if (!yeuCauHienTai.ma_ky_thuat_vien) duLieuCapNhat.ma_ky_thuat_vien = nguoiThaoTac.ma_nguoi_dung;
    } else if (trang_thai_moi === 'HOAN_THANH') {
      duLieuCapNhat.thoi_gian_hoan_thanh = new Date();
    }

    const ketQua = await prisma.$transaction(async (tx) => {
      // Cập nhật CÓ ĐIỀU KIỆN: chỉ thành công nếu trạng thái và người phụ trách vẫn như lúc kiểm tra.
      // Nếu có người khác vừa cập nhật xong thì count = 0 → báo xung đột, không ghi đè.
      const ketQuaCapNhat = await tx.yeu_cau_bao_hong.updateMany({
        where: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: yeuCauHienTai.trang_thai,
          ma_ky_thuat_vien: yeuCauHienTai.ma_ky_thuat_vien
        },
        data: duLieuCapNhat
      });

      if (ketQuaCapNhat.count === 0) throw taoLoiXungDot();

      await tx.lich_su_xu_ly.create({
        data: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: trang_thai_moi,
          nguoi_thuc_hien: nguoiThaoTac.ho_ten || 'Kỹ thuật viên',
          ghi_chu: ghiChuSach || `Chuyển trạng thái sang ${dinhDangTrangThai(trang_thai_moi)}`
        }
      });

      return tx.yeu_cau_bao_hong.findUnique({
        where: { ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong },
        include: { ky_thuat_vien: true }
      });
    });

    if (yeuCauHienTai.ma_nguoi_bao_zalo) {
      let tenNguoiPhuTrach = ketQua.ky_thuat_vien ? ketQua.ky_thuat_vien.ho_ten : nguoiThaoTac.ho_ten;

      if (!ketQua.ky_thuat_vien && (nguoiThaoTac.vai_tro === 'ADMIN' || /admin|quản trị/i.test(tenNguoiPhuTrach))) {
        tenNguoiPhuTrach = 'Quản trị';
      } else if (/admin|quản trị/i.test(tenNguoiPhuTrach)) {
        tenNguoiPhuTrach = 'Quản trị';
      } else {
        tenNguoiPhuTrach = tenNguoiPhuTrach.replace(/\s*\([^)]*\)/g, '').trim();
      }

      const ghiChuZalo = ghiChuSach ? `\n• Ghi chú: ${ghiChuSach}` : '';

      guiTinNhanZalo(
        yeuCauHienTai.ma_nguoi_bao_zalo,
        `🛎️ CẬP NHẬT TIẾN ĐỘ XỬ LÝ\n\n` +
        `• Mã yêu cầu: ${ketQua.ma_yeu_cau}\n` +
        `• Thiết bị: ${ketQua.ten_thiet_bi}\n` +
        `• Trạng thái mới: ${dinhDangTrangThai(trang_thai_moi)}\n` +
        `• Người phụ trách: ${tenNguoiPhuTrach}${ghiChuZalo}`
      ).catch((loiZalo) => console.error('⚠️ Không thể gửi tin Zalo thông báo:', loiZalo.message));
    }

    return res.status(200).json({
      thanhCong: true,
      thongBao: `Đã cập nhật trạng thái yêu cầu sang: ${dinhDangTrangThai(trang_thai_moi)}`,
      duLieu: ketQua
    });
  } catch (loi) {
    if (loi.maLoi === 'XUNG_DOT') {
      return res.status(409).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại',
        thong_bao: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại'
      });
    }
    console.error('❌ Lỗi cập nhật trạng thái:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi cập nhật trạng thái' });
  }
}

async function phanCongYeuCau(req, res) {
  try {
    const { ma_ky_thuat_vien } = req.body || {};

    if (!ma_ky_thuat_vien || !/^\d{1,9}$/.test(String(ma_ky_thuat_vien))) {
      return res.status(400).json({ thanhCong: false, loi: 'Vui lòng chọn kỹ thuật viên được phân công' });
    }

    const ktv = await prisma.nguoi_dung.findUnique({
      where: { ma_nguoi_dung: parseInt(ma_ky_thuat_vien, 10) }
    });

    if (!ktv) {
      return res.status(400).json({ thanhCong: false, loi: 'Kỹ thuật viên không tồn tại' });
    }

    if (!ktv.trang_thai_hoat_dong) {
      return res.status(400).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Không thể phân công cho kỹ thuật viên đang bị khóa tài khoản.',
        thongBao: 'Không thể phân công cho kỹ thuật viên đang bị khóa tài khoản.',
        thong_bao: 'Không thể phân công cho kỹ thuật viên đang bị khóa tài khoản.'
      });
    }

    if (ktv.vai_tro !== 'KTV') {
      return res.status(400).json({ thanhCong: false, loi: 'Kỹ thuật viên không tồn tại hoặc đã ngừng hoạt động' });
    }

    const whereClause = taoDieuKienTimKiemYeuCau(req.params.id || req.query.ma_yeu_cau);

    const yeuCauHienTai = await prisma.yeu_cau_bao_hong.findFirst({
      where: whereClause,
      include: { ky_thuat_vien: true }
    });
    if (!yeuCauHienTai) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy yêu cầu' });
    }

    if (yeuCauHienTai.trang_thai === 'HOAN_THANH' || yeuCauHienTai.trang_thai === 'HUY') {
      return res.status(400).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Không thể phân công yêu cầu đã hoàn thành hoặc đã hủy',
        thong_bao: 'Không thể phân công yêu cầu đã hoàn thành hoặc đã hủy'
      });
    }

    let ktvCu = (yeuCauHienTai.ma_ky_thuat_vien && yeuCauHienTai.ma_ky_thuat_vien !== ktv.ma_nguoi_dung)
      ? yeuCauHienTai.ky_thuat_vien
      : null;

    if (!ktvCu && yeuCauHienTai.ma_ky_thuat_vien && yeuCauHienTai.ma_ky_thuat_vien !== ktv.ma_nguoi_dung) {
      try {
        ktvCu = await prisma.nguoi_dung.findUnique({
          where: { ma_nguoi_dung: yeuCauHienTai.ma_ky_thuat_vien },
          select: { ma_nguoi_dung: true, ho_ten: true, chat_id_zalo: true }
        });
      } catch (e) {
        console.warn('⚠️ Lỗi tìm KTV cũ:', e.message);
      }
    }

    const laDoiNguoiPhuTrach = Boolean(ktvCu);
    const tenKtvCu = ktvCu?.ho_ten || 'kỹ thuật viên trước đó';
    const ghiChuLichSu = laDoiNguoiPhuTrach
      ? `Đổi phân công từ KTV ${tenKtvCu} sang KTV ${ktv.ho_ten}`
      : `Phân công xử lý cho KTV ${ktv.ho_ten}`;

    const ketQua = await prisma.$transaction(async (tx) => {
      const ketQuaCapNhat = await tx.yeu_cau_bao_hong.updateMany({
        where: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: yeuCauHienTai.trang_thai,
          ma_ky_thuat_vien: yeuCauHienTai.ma_ky_thuat_vien
        },
        data: { ma_ky_thuat_vien: ktv.ma_nguoi_dung }
      });

      if (ketQuaCapNhat.count === 0) throw taoLoiXungDot();

      await tx.lich_su_xu_ly.create({
        data: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: yeuCauHienTai.trang_thai,
          nguoi_thuc_hien: req.nguoiDung.ho_ten || 'Quản trị viên',
          ghi_chu: ghiChuLichSu
        }
      });

      return tx.yeu_cau_bao_hong.findUnique({
        where: { ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong },
        include: { ky_thuat_vien: true }
      });
    });

    // 1. Gửi thông báo cho KTV mới
    if (ktv.chat_id_zalo) {
      const thongBaoMoi = laDoiNguoiPhuTrach
        ? `📋 BẠN ĐƯỢC ĐIỀU CHUYỂN PHÂN CÔNG SỰ CỐ\n\n` +
          `• Mã yêu cầu: ${ketQua.ma_yeu_cau}\n` +
          `• Thiết bị: ${ketQua.ten_thiet_bi}\n` +
          `• Vị trí: ${ketQua.vi_tri_phong}\n` +
          `• Mô tả sự cố: ${ketQua.mo_ta_loi || 'Không có mô tả'}\n` +
          `• KTV trước đó: ${tenKtvCu}\n\n` +
          `💡 Quản trị viên vừa điều chuyển yêu cầu này cho bạn phụ trách xử lý.`
        : `📋 BẠN CÓ CÔNG VIỆC BÁO HỎNG MỚI ĐƯỢC PHÂN CÔNG\n\n` +
          `• Mã yêu cầu: ${ketQua.ma_yeu_cau}\n` +
          `• Thiết bị: ${ketQua.ten_thiet_bi}\n` +
          `• Vị trí: ${ketQua.vi_tri_phong}\n` +
          `• Mô tả sự cố: ${ketQua.mo_ta_loi || 'Không có mô tả'}`;

      guiTinNhanZalo(ktv.chat_id_zalo, thongBaoMoi)
        .catch((loiZalo) => console.error('⚠️ Lỗi gửi thông báo phân công qua Zalo:', loiZalo.message));
    }

    // 2. Gửi thông báo cho KTV cũ rằng đã đổi người phụ trách
    if (laDoiNguoiPhuTrach && ktvCu?.chat_id_zalo) {
      guiTinNhanZalo(
        ktvCu.chat_id_zalo,
        `ℹ️ ĐIỀU CHUYỂN PHÂN CÔNG SỰ CỐ\n\n` +
        `• Mã yêu cầu: ${ketQua.ma_yeu_cau}\n` +
        `• Thiết bị: ${ketQua.ten_thiet_bi}\n` +
        `• Vị trí: ${ketQua.vi_tri_phong}\n\n` +
        `Quản trị viên đã chuyển giao yêu cầu này cho Kỹ thuật viên [${ktv.ho_ten}] phụ trách.\n` +
        `Bạn không còn phụ trách xử lý yêu cầu này.`
      ).catch((loiZalo) => console.error('⚠️ Lỗi gửi thông báo chuyển KTV cũ qua Zalo:', loiZalo.message));
    }

    // 3. Gửi thông báo cho người báo sự cố trên Zalo
    if (yeuCauHienTai.ma_nguoi_bao_zalo) {
      const tieuDeNguoiBao = laDoiNguoiPhuTrach ? 'THAY ĐỔI KỸ THUẬT VIÊN PHỤ TRÁCH' : 'PHÂN CÔNG KỸ THUẬT VIÊN XỬ LÝ';
      guiTinNhanZalo(
        yeuCauHienTai.ma_nguoi_bao_zalo,
        `🛎️ ${tieuDeNguoiBao}\n\n` +
        `• Mã yêu cầu: ${ketQua.ma_yeu_cau}\n` +
        `• Thiết bị: ${ketQua.ten_thiet_bi}\n` +
        `• Vị trí: ${ketQua.vi_tri_phong}\n` +
        `• KTV phụ trách: ${ktv.ho_ten}\n` +
        `💡 Kỹ thuật viên sẽ sớm có mặt để kiểm tra và xử lý sự cố.`
      ).catch((loiZalo) => console.error('⚠️ Lỗi gửi thông báo phân công cho người báo:', loiZalo.message));
    }

    const thongBaoKetQua = laDoiNguoiPhuTrach
      ? `Đã đổi người phụ trách từ ${tenKtvCu} sang ${ktv.ho_ten}`
      : `Đã phân công yêu cầu cho kỹ thuật viên: ${ktv.ho_ten}`;

    return res.status(200).json({
      thanhCong: true,
      thongBao: thongBaoKetQua,
      duLieu: ketQua
    });
  } catch (loi) {
    if (loi.maLoi === 'XUNG_DOT') {
      return res.status(409).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại',
        thong_bao: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại'
      });
    }
    console.error('❌ Lỗi phân công KTV:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi phân công yêu cầu' });
  }
}

async function chuanHoaYeuCau(req, res) {
  try {
    const { ma_phong, ma_danh_muc, muc_do_uu_tien } = req.body || {};
    const whereClause = taoDieuKienTimKiemYeuCau(req.params.id || req.query.ma_yeu_cau);

    // 1. Kiểm tra đầu vào (trước khi chạm CSDL)
    const duLieuCapNhat = {};

    if (ma_phong !== undefined) {
      const ketQuaPhong = docMaKhoaNgoai(ma_phong);
      if (!ketQuaPhong.hopLe) {
        return res.status(400).json({ thanhCong: false, loi: 'Mã phòng không hợp lệ' });
      }
      duLieuCapNhat.ma_phong = ketQuaPhong.giaTri;
    }

    if (ma_danh_muc !== undefined) {
      const ketQuaDanhMuc = docMaKhoaNgoai(ma_danh_muc);
      if (!ketQuaDanhMuc.hopLe) {
        return res.status(400).json({ thanhCong: false, loi: 'Mã danh mục không hợp lệ' });
      }
      duLieuCapNhat.ma_danh_muc = ketQuaDanhMuc.giaTri;
    }

    if (muc_do_uu_tien !== undefined) {
      if (!MUC_DO_UU_TIEN_HOP_LE.includes(muc_do_uu_tien)) {
        return res.status(400).json({
          thanhCong: false,
          loi: `Mức độ ưu tiên phải là một trong: ${MUC_DO_UU_TIEN_HOP_LE.join(', ')}`
        });
      }
      duLieuCapNhat.muc_do_uu_tien = muc_do_uu_tien;
    }

    if (Object.keys(duLieuCapNhat).length === 0) {
      return res.status(400).json({ thanhCong: false, loi: 'Không có thông tin nào để chuẩn hóa' });
    }

    // 2. Tìm yêu cầu
    const yeuCauHienTai = await prisma.yeu_cau_bao_hong.findFirst({ where: whereClause });
    if (!yeuCauHienTai) {
      return res.status(404).json({ thanhCong: false, loi: 'Không tìm thấy yêu cầu cần chuẩn hóa' });
    }

    if (['HOAN_THANH', 'HUY'].includes(yeuCauHienTai.trang_thai)) {
      return res.status(400).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Không thể chuẩn hóa yêu cầu đã hoàn thành hoặc đã hủy',
        thong_bao: 'Không thể chuẩn hóa yêu cầu đã hoàn thành hoặc đã hủy'
      });
    }

    // 3. Phân quyền: KTV không chuẩn hóa yêu cầu đang giao cho KTV khác
    if (String(req.nguoiDung?.vai_tro || '').toUpperCase() !== 'ADMIN') {
      if (yeuCauHienTai.ma_ky_thuat_vien && yeuCauHienTai.ma_ky_thuat_vien !== req.nguoiDung.ma_nguoi_dung) {
        return res.status(403).json({
          thanhCong: false,
          loi: 'Yêu cầu này đang được phân công cho kỹ thuật viên khác xử lý'
        });
      }
    }

    // 4. Phòng / danh mục phải tồn tại
    if (duLieuCapNhat.ma_phong) {
      const phong = await prisma.phong.findUnique({ where: { ma_phong: duLieuCapNhat.ma_phong } });
      if (!phong) {
        return res.status(400).json({ thanhCong: false, loi: 'Phòng được chọn không tồn tại' });
      }
    }
    if (duLieuCapNhat.ma_danh_muc) {
      const danhMuc = await prisma.danh_muc_thiet_bi.findUnique({ where: { ma_danh_muc: duLieuCapNhat.ma_danh_muc } });
      if (!danhMuc) {
        return res.status(400).json({ thanhCong: false, loi: 'Danh mục được chọn không tồn tại' });
      }
    }

    // 5. Cập nhật + ghi nhật ký trong một giao dịch
    const yeuCau = await prisma.$transaction(async (tx) => {
      const ketQuaCapNhat = await tx.yeu_cau_bao_hong.updateMany({
        where: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: yeuCauHienTai.trang_thai,
          ma_ky_thuat_vien: yeuCauHienTai.ma_ky_thuat_vien
        },
        data: duLieuCapNhat
      });

      if (ketQuaCapNhat.count === 0) throw taoLoiXungDot();

      await tx.lich_su_xu_ly.create({
        data: {
          ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong,
          trang_thai: yeuCauHienTai.trang_thai,
          nguoi_thuc_hien: req.nguoiDung.ho_ten || 'Kỹ thuật viên',
          ghi_chu: 'Chuẩn hóa thông tin yêu cầu (phòng, danh mục, mức ưu tiên)'
        }
      });

      return tx.yeu_cau_bao_hong.findUnique({
        where: { ma_yeu_cau_bao_hong: yeuCauHienTai.ma_yeu_cau_bao_hong },
        include: { danh_muc: true, phong_hoc: true }
      });
    });

    return res.status(200).json({
      thanhCong: true,
      thongBao: 'Đã chuẩn hóa thông tin yêu cầu thành công',
      duLieu: yeuCau
    });
  } catch (loi) {
    if (loi.maLoi === 'XUNG_DOT') {
      return res.status(409).json({
        thanhCong: false,
        thanh_cong: false,
        loi: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại',
        thong_bao: 'Yêu cầu vừa được người khác cập nhật, vui lòng tải lại danh sách rồi thử lại'
      });
    }
    console.error('❌ Lỗi chuẩn hóa yêu cầu:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi chuẩn hóa yêu cầu' });
  }
}

async function layDanhMuc(req, res) {
  try {
    const [danhMucThietBi, danhSachPhong, danhSachKtv] = await Promise.all([
      prisma.danh_muc_thiet_bi.findMany({ orderBy: { ma_danh_muc: 'asc' } }),
      prisma.phong.findMany({ orderBy: { ten_phong: 'asc' } }),
      prisma.nguoi_dung.findMany({
        where: { vai_tro: 'KTV', trang_thai_hoat_dong: true },
        select: { ma_nguoi_dung: true, ho_ten: true, email: true, so_dien_thoai: true },
        orderBy: { ho_ten: 'asc' }
      })
    ]);

    return res.status(200).json({
      thanhCong: true,
      duLieu: { danhMucThietBi: sapXepDanhMucThietBi(danhMucThietBi), danhSachPhong, danhSachKtv }
    });
  } catch (loi) {
    console.error('❌ Lỗi lấy danh mục:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi lấy danh mục' });
  }
}

async function xuatBaoCaoPdf(req, res) {
  try {
    const ketQuaLoc = xayDungDieuKienLocYeuCau(req.query, req.nguoiDung);
    if (ketQuaLoc.loi) {
      return res.status(400).json({ thanhCong: false, loi: ketQuaLoc.loi });
    }

    const danhSach = await prisma.yeu_cau_bao_hong.findMany({
      where: ketQuaLoc.dieuKienLoc,
      take: 1000,
      orderBy: { thoi_gian_tao: 'desc' },
      include: {
        ky_thuat_vien: {
          select: { ma_nguoi_dung: true, ho_ten: true }
        },
        danh_muc: {
          select: { ten_loai: true }
        },
        phong_hoc: {
          select: { ten_phong: true }
        }
      }
    });

    if (danhSach.length === 0) {
      return res.status(404).json({
        thanhCong: false,
        loi: 'Không có dữ liệu yêu cầu trong khoảng thời gian hoặc bộ lọc đã chọn'
      });
    }

    const thoiDiemXuat = new Date();
    const pdfBuffer = await taoBaoCaoPdfBuffer({
      danhSach,
      nguoiXuat: req.nguoiDung || {},
      boLoc: ketQuaLoc.thongTinLoc,
      thoiDiemXuat
    });

    const ngayVn = new Date(thoiDiemXuat.getTime() + 7 * 60 * 60 * 1000);
    const homNay = ngayVn.toISOString().slice(0, 10).replace(/-/g, '');
    const tuNgayTep = ketQuaLoc.thongTinLoc.tu_ngay ? ketQuaLoc.thongTinLoc.tu_ngay.replace(/-/g, '') : '';
    const denNgayTep = ketQuaLoc.thongTinLoc.den_ngay ? ketQuaLoc.thongTinLoc.den_ngay.replace(/-/g, '') : '';
    const tenTep = (tuNgayTep || denNgayTep)
      ? `BaoCao_SuCo_TVU_${tuNgayTep || 'dau'}_den_${denNgayTep || homNay}.pdf`
      : `BaoCao_SuCo_TVU_ToanBo_${homNay}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${tenTep}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (loi) {
    console.error('❌ Lỗi xuất báo cáo PDF:', loi);
    return res.status(500).json({ thanhCong: false, loi: 'Lỗi máy chủ khi xuất báo cáo PDF' });
  }
}

module.exports = {
  layDanhSachYeuCau,
  layChiTietYeuCau,
  capNhatTrangThaiYeuCau,
  phanCongYeuCau,
  chuanHoaYeuCau,
  layDanhMuc,
  xuatBaoCaoPdf,
  taoDieuKienTimKiemYeuCau
};
