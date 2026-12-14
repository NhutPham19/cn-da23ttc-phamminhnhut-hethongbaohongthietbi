// src/services/baoCaoPdfDichVu.js - Tạo báo cáo PDF tổng hợp & thống kê (Đại học Trà Vinh), khóa chống chỉnh sửa
const crypto = require('crypto');
const path = require('path');
const PDFDocument = require('pdfkit');
const { tinhChiSoSla } = require('../controllers/thongKeDieuKhien');

const DUONG_DAN_FONT_THUONG = path.join(__dirname, '..', 'taiNguyen', 'fonts', 'BeVietnamPro-Regular.ttf');
const DUONG_DAN_FONT_DAM = path.join(__dirname, '..', 'taiNguyen', 'fonts', 'BeVietnamPro-Bold.ttf');

const NHAN_TRANG_THAI = {
  CHO_XU_LY: 'Chờ tiếp nhận',
  DANG_XU_LY: 'Đang xử lý',
  HOAN_THANH: 'Đã hoàn thành',
  HUY: 'Đã hủy'
};

const NHAN_UU_TIEN = {
  KHAN_CAP: 'Khẩn cấp',
  CAO: 'Cao',
  BINH_THUONG: 'Bình thường',
  THAP: 'Thấp'
};

const NHAN_VAI_TRO = {
  ADMIN: 'Quản trị viên',
  KTV: 'Kỹ thuật viên',
  KY_THUAT_VIEN: 'Kỹ thuật viên'
};

/**
 * Định dạng mốc thời gian theo giờ Việt Nam (UTC+7): DD/MM/YYYY HH:mm
 */
function dinhDangNgayGioVn(giaTri) {
  if (!giaTri) return '-';
  const ngay = new Date(giaTri);
  if (Number.isNaN(ngay.getTime())) return '-';
  const gioVn = new Date(ngay.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(gioVn.getUTCDate()).padStart(2, '0');
  const mm = String(gioVn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = gioVn.getUTCFullYear();
  const hh = String(gioVn.getUTCHours()).padStart(2, '0');
  const min = String(gioVn.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function dinhDangNgayIsoSangVn(chuoiIso) {
  const s = String(chuoiIso || '').trim();
  const khop = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return khop ? `${khop[3]}/${khop[2]}/${khop[1]}` : s;
}

function layNgayThangNamVn(ngay = new Date()) {
  const gioVn = new Date(ngay.getTime() + 7 * 60 * 60 * 1000);
  return {
    ngay: String(gioVn.getUTCDate()).padStart(2, '0'),
    thang: String(gioVn.getUTCMonth() + 1).padStart(2, '0'),
    nam: gioVn.getUTCFullYear()
  };
}

function lamSachChuoiPdf(giaTri, macDinh = '-') {
  const chuoi = String(giaTri ?? '').replace(/\s+/g, ' ').trim();
  return chuoi || macDinh;
}

function taoMoTaBoLoc(boLoc = {}) {
  const cacMuc = [];
  if (boLoc.tu_ngay || boLoc.den_ngay) {
    const tu = boLoc.tu_ngay ? dinhDangNgayIsoSangVn(boLoc.tu_ngay) : '...';
    const den = boLoc.den_ngay ? dinhDangNgayIsoSangVn(boLoc.den_ngay) : '...';
    cacMuc.push(`Từ ngày ${tu} đến ${den}`);
  } else {
    cacMuc.push('Toàn bộ dữ liệu');
  }
  if (boLoc.trang_thai) {
    cacMuc.push(`Trạng thái: ${NHAN_TRANG_THAI[boLoc.trang_thai] || boLoc.trang_thai}`);
  }
  if (boLoc.muc_do_uu_tien) {
    cacMuc.push(`Ưu tiên: ${NHAN_UU_TIEN[boLoc.muc_do_uu_tien] || boLoc.muc_do_uu_tien}`);
  }
  if (boLoc.tu_khoa) {
    cacMuc.push(`Từ khóa: "${boLoc.tu_khoa}"`);
  }
  if (boLoc.cua_toi === 'true' || boLoc.cua_toi === true) {
    cacMuc.push('Chỉ yêu cầu tôi phụ trách');
  }
  return cacMuc.join(' | ');
}

/**
 * Tổng hợp toàn bộ số liệu thống kê (Trạng thái, SLA/MTTR, Top phòng, Danh mục, Hiệu suất KTV)
 * trực tiếp từ tập danh sách yêu cầu đang xuất báo cáo.
 */
function tongHopThongKeBaoCao(danhSach = []) {
  const demTrangThai = {
    tong: danhSach.length,
    CHO_XU_LY: 0,
    DANG_XU_LY: 0,
    HOAN_THANH: 0,
    HUY: 0
  };
  const gomPhong = {};
  const gomDanhMuc = {};
  const gomKtv = {};

  danhSach.forEach((yc) => {
    if (demTrangThai[yc.trang_thai] !== undefined) {
      demTrangThai[yc.trang_thai] += 1;
    }

    const tenPhong = lamSachChuoiPdf(yc.phong_hoc?.ten_phong || yc.vi_tri_phong, 'Chưa phân loại');
    gomPhong[tenPhong] = (gomPhong[tenPhong] || 0) + 1;

    const tenDanhMuc = lamSachChuoiPdf(yc.danh_muc?.ten_loai, 'Chưa phân loại');
    gomDanhMuc[tenDanhMuc] = (gomDanhMuc[tenDanhMuc] || 0) + 1;

    const tenKtv = yc.ky_thuat_vien?.ho_ten ? lamSachChuoiPdf(yc.ky_thuat_vien.ho_ten) : 'Chưa phân công';
    if (!gomKtv[tenKtv]) {
      gomKtv[tenKtv] = { ten: tenKtv, tong: 0, hoanThanh: 0, dangXuLy: 0 };
    }
    gomKtv[tenKtv].tong += 1;
    if (yc.trang_thai === 'HOAN_THANH') gomKtv[tenKtv].hoanThanh += 1;
    if (yc.trang_thai === 'DANG_XU_LY') gomKtv[tenKtv].dangXuLy += 1;
  });

  const tongSo = demTrangThai.tong;
  const tiLeHoanThanh = tongSo > 0 ? Number(((demTrangThai.HOAN_THANH / tongSo) * 100).toFixed(1)) : 0;
  const sla = tinhChiSoSla(danhSach);

  const topPhong = Object.entries(gomPhong)
    .map(([ten, soLuong]) => ({
      ten,
      soLuong,
      tiLe: tongSo > 0 ? Number(((soLuong / tongSo) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.soLuong - a.soLuong)
    .slice(0, 5);

  const topDanhMuc = Object.entries(gomDanhMuc)
    .map(([ten, soLuong]) => ({
      ten,
      soLuong,
      tiLe: tongSo > 0 ? Number(((soLuong / tongSo) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.soLuong - a.soLuong);

  const thongKeKtv = Object.values(gomKtv)
    .map((item) => ({
      ...item,
      tiLeHoanThanh: item.tong > 0 ? Number(((item.hoanThanh / item.tong) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.tong - a.tong);

  return {
    demTrangThai,
    tiLeHoanThanh,
    sla,
    topPhong,
    topDanhMuc,
    thongKeKtv
  };
}

/**
 * Tạo Buffer PDF báo cáo tổng hợp & thống kê sự cố thiết bị (Đại học Trà Vinh).
 * File PDF được mã hóa với ownerPassword và khóa toàn bộ quyền chỉnh sửa (modifying: false)
 * để đảm bảo tính minh bạch, không thể sửa đổi số liệu sau khi xuất.
 */
function taoBaoCaoPdfBuffer({ danhSach = [], nguoiXuat = {}, boLoc = {}, thoiDiemXuat = new Date() }) {
  return new Promise((resolve, reject) => {
    try {
      const matKhauChuSoHuu = process.env.PDF_OWNER_PASSWORD || crypto.randomBytes(24).toString('hex');

      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margins: { top: 32, bottom: 36, left: 34, right: 34 },
        bufferPages: true,
        ownerPassword: matKhauChuSoHuu,
        userPassword: '',
        permissions: {
          printing: 'highResolution',
          modifying: false,
          copying: false,
          annotating: false,
          fillingForms: false,
          contentAccessibility: true,
          documentAssembly: false
        },
        info: {
          Title: 'Báo cáo tổng hợp và thống kê sự cố thiết bị - Đại học Trà Vinh',
          Author: lamSachChuoiPdf(nguoiXuat.ho_ten, 'Hệ thống Quản lý Báo hỏng Thiết bị - Đại học Trà Vinh'),
          Subject: 'Báo cáo tổng hợp & thống kê sự cố thiết bị (Khóa chống chỉnh sửa)',
          Creator: 'Hệ thống Quản lý Báo hỏng Thiết bị - Đại học Trà Vinh'
        }
      });

      const cacDoan = [];
      doc.on('data', (doan) => cacDoan.push(doan));
      doc.on('end', () => resolve(Buffer.concat(cacDoan)));
      doc.on('error', reject);

      doc.registerFont('BeVietnam', DUONG_DAN_FONT_THUONG);
      doc.registerFont('BeVietnamBold', DUONG_DAN_FONT_DAM);

      const LE_TRAI = 34;
      const CHIEU_RONG_NOI_DUNG = doc.page.width - LE_TRAI * 2; // ~773.89pt
      const GIOI_HAN_DUOI = doc.page.height - 46;
      const thongKe = tongHopThongKeBaoCao(danhSach);

      function damBaoChoTrong(chieuCaoCan, yHienTai) {
        if (yHienTai + chieuCaoCan > GIOI_HAN_DUOI) {
          doc.addPage();
          return 32;
        }
        return yHienTai;
      }

      function veTieuDeMuc(tieuDe, yBatDau) {
        const y = damBaoChoTrong(28, yBatDau);
        doc.save();
        doc.rect(LE_TRAI, y + 1, 3, 12).fill('#1E3A8A');
        doc.font('BeVietnamBold').fontSize(9.5).fillColor('#1E3A8A')
          .text(tieuDe, LE_TRAI + 8, y, { width: CHIEU_RONG_NOI_DUNG - 8 });
        doc.restore();
        return y + 18;
      }

      // =========================================================================
      // ĐẦU TRANG HÀNH CHÍNH (ĐẠI HỌC TRÀ VINH)
      // =========================================================================
      const yDauTrang = 26;
      doc.font('BeVietnamBold').fontSize(10).fillColor('#1E3A8A')
        .text('ĐẠI HỌC TRÀ VINH', LE_TRAI, yDauTrang, { width: 320, align: 'left' });
      doc.font('BeVietnam').fontSize(8.5).fillColor('#475569')
        .text('HỆ THỐNG QUẢN LÝ BÁO HỎNG THIẾT BỊ', LE_TRAI, yDauTrang + 14, { width: 320, align: 'left' });

      doc.font('BeVietnamBold').fontSize(9).fillColor('#0F172A')
        .text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', LE_TRAI + CHIEU_RONG_NOI_DUNG - 280, yDauTrang, { width: 280, align: 'center' });
      doc.font('BeVietnam').fontSize(8.5).fillColor('#475569')
        .text('Độc lập - Tự do - Hạnh phúc', LE_TRAI + CHIEU_RONG_NOI_DUNG - 280, yDauTrang + 14, { width: 280, align: 'center' });

      doc.moveTo(LE_TRAI, yDauTrang + 31)
        .lineTo(LE_TRAI + CHIEU_RONG_NOI_DUNG, yDauTrang + 31)
        .strokeColor('#CBD5E1')
        .lineWidth(0.8)
        .stroke();

      doc.font('BeVietnamBold').fontSize(13.5).fillColor('#0F172A')
        .text('BÁO CÁO TỔNG HỢP & THỐNG KÊ SỰ CỐ THIẾT BỊ', LE_TRAI, yDauTrang + 39, {
          width: CHIEU_RONG_NOI_DUNG,
          align: 'center'
        });

      const tenNguoiXuat = lamSachChuoiPdf(nguoiXuat.ho_ten, 'Hệ thống');
      const vaiTroNguoiXuat = NHAN_VAI_TRO[nguoiXuat.vai_tro] || nguoiXuat.vai_tro || '';
      const chuoiNguoiXuat = vaiTroNguoiXuat ? `${tenNguoiXuat} (${vaiTroNguoiXuat})` : tenNguoiXuat;
      const chuoiThongTin = `Thời gian xuất: ${dinhDangNgayGioVn(thoiDiemXuat)}   |   Người xuất: ${chuoiNguoiXuat}   |   Phạm vi: ${taoMoTaBoLoc(boLoc)}`;

      doc.font('BeVietnam').fontSize(8.2).fillColor('#475569')
        .text(chuoiThongTin, LE_TRAI, yDauTrang + 59, {
          width: CHIEU_RONG_NOI_DUNG,
          align: 'center'
        });

      // =========================================================================
      // PHẦN I: TỔNG QUAN & CHỈ SỐ HIỆU SUẤT XỬ LÝ (SLA / MTTR)
      // =========================================================================
      let yHienTai = veTieuDeMuc('I. TỔNG QUAN & CHỈ SỐ HIỆU SUẤT XỬ LÝ (SLA / MTTR)', yDauTrang + 76);

      // Hàng 1: 5 thẻ đếm trạng thái
      const cacTheTrangThai = [
        { nhan: 'Tổng yêu cầu', giaTri: thongKe.demTrangThai.tong, mauChu: '#1E3A8A', mauNen: '#EFF6FF', mauVien: '#BFDBFE' },
        { nhan: 'Chờ tiếp nhận', giaTri: thongKe.demTrangThai.CHO_XU_LY, mauChu: '#B45309', mauNen: '#FFFBEB', mauVien: '#FDE68A' },
        { nhan: 'Đang xử lý', giaTri: thongKe.demTrangThai.DANG_XU_LY, mauChu: '#1D4ED8', mauNen: '#EFF6FF', mauVien: '#BFDBFE' },
        { nhan: 'Đã hoàn thành', giaTri: thongKe.demTrangThai.HOAN_THANH, mauChu: '#047857', mauNen: '#ECFDF5', mauVien: '#A7F3D0' },
        { nhan: 'Đã hủy', giaTri: thongKe.demTrangThai.HUY, mauChu: '#B91C1C', mauNen: '#FEF2F2', mauVien: '#FECACA' }
      ];

      const khoangCachThe = 10;
      const chieuRongThe5 = (CHIEU_RONG_NOI_DUNG - khoangCachThe * 4) / 5;
      const chieuCaoThe5 = 32;

      cacTheTrangThai.forEach((the, chiSo) => {
        const xThe = LE_TRAI + chiSo * (chieuRongThe5 + khoangCachThe);
        doc.save();
        doc.roundedRect(xThe, yHienTai, chieuRongThe5, chieuCaoThe5, 4)
          .fillAndStroke(the.mauNen, the.mauVien);
        doc.font('BeVietnam').fontSize(7.5).fillColor('#475569')
          .text(the.nhan, xThe + 8, yHienTai + 4, { width: chieuRongThe5 - 16 });
        doc.font('BeVietnamBold').fontSize(11).fillColor(the.mauChu)
          .text(String(the.giaTri), xThe + 8, yHienTai + 15, { width: chieuRongThe5 - 16 });
        doc.restore();
      });

      yHienTai += chieuCaoThe5 + 8;

      // Hàng 2: 4 thẻ KPI hiệu suất SLA / MTTR
      const cacTheKpi = [
        {
          nhan: 'Tỷ lệ hoàn thành sự cố',
          giaTri: `${thongKe.tiLeHoanThanh}%`,
          moTa: `${thongKe.demTrangThai.HOAN_THANH} / ${thongKe.demTrangThai.tong} yêu cầu đã khắc phục xong`,
          mauChu: '#047857'
        },
        {
          nhan: 'Tỷ lệ tiếp nhận đúng hạn (<= 30 phút)',
          giaTri: `${thongKe.sla.tiLeTiepNhanDungHanPhanTram}%`,
          moTa: `${thongKe.sla.soLuongTiepNhanDungHan} / ${thongKe.sla.soLuongCoPhanHoi} yêu cầu đạt cam kết SLA`,
          mauChu: '#1D4ED8'
        },
        {
          nhan: 'Thời gian tiếp nhận trung bình',
          giaTri: thongKe.sla.thoiGianPhanHoiDinhDang,
          moTa: 'Từ lúc gửi yêu cầu đến khi KTV nhận',
          mauChu: '#0F172A'
        },
        {
          nhan: 'Thời gian xử lý trung bình (MTTR)',
          giaTri: `Tổng: ${thongKe.sla.thoiGianKhacPhucTrungBinhGio}g  |  Sửa: ${thongKe.sla.thoiGianSuaChuaThucTeTrungBinhGio}g`,
          moTa: 'Tổng giải quyết / Thời gian KTV sửa thực tế',
          mauChu: '#1E3A8A'
        }
      ];

      const chieuRongThe4 = (CHIEU_RONG_NOI_DUNG - khoangCachThe * 3) / 4;
      const chieuCaoThe4 = 44;

      cacTheKpi.forEach((the, chiSo) => {
        const xThe = LE_TRAI + chiSo * (chieuRongThe4 + khoangCachThe);
        doc.save();
        doc.roundedRect(xThe, yHienTai, chieuRongThe4, chieuCaoThe4, 4)
          .fillAndStroke('#FFFFFF', '#CBD5E1');
        doc.font('BeVietnam').fontSize(7.4).fillColor('#475569')
          .text(the.nhan, xThe + 8, yHienTai + 5, { width: chieuRongThe4 - 16 });
        doc.font('BeVietnamBold').fontSize(10.2).fillColor(the.mauChu)
          .text(the.giaTri, xThe + 8, yHienTai + 16, { width: chieuRongThe4 - 16 });
        doc.font('BeVietnam').fontSize(7).fillColor('#64748B')
          .text(the.moTa, xThe + 8, yHienTai + 31, { width: chieuRongThe4 - 16 });
        doc.restore();
      });

      yHienTai += chieuCaoThe4 + 14;

      // =========================================================================
      // PHẦN II: THỐNG KÊ PHÂN TÍCH (TOP PHÒNG, DANH MỤC, KỸ THUẬT VIÊN)
      // =========================================================================
      yHienTai = veTieuDeMuc('II. THỐNG KÊ PHÂN TÍCH THEO PHÒNG HỌC, DANH MỤC & KỸ THUẬT VIÊN', yHienTai);

      function veBangThongKeNho({ x, y, rong, tieuDeBang, cacCotNho, duLieu }) {
        let yCurr = y;
        doc.save();
        doc.font('BeVietnamBold').fontSize(8.2).fillColor('#0F172A')
          .text(tieuDeBang, x, yCurr, { width: rong });
        yCurr += 14;

        // Tiêu đề cột
        const caoHeader = 19;
        doc.rect(x, yCurr, rong, caoHeader).fill('#334155');
        let xCot = x;
        cacCotNho.forEach((cot) => {
          doc.rect(xCot, yCurr, cot.rong, caoHeader).strokeColor('#334155').lineWidth(0.5).stroke();
          doc.font('BeVietnamBold').fontSize(7.6).fillColor('#FFFFFF')
            .text(cot.tieuDe, xCot + 4, yCurr + 5, { width: cot.rong - 8, align: cot.canLe });
          xCot += cot.rong;
        });
        yCurr += caoHeader;

        const caoDong = 18;
        if (duLieu.length === 0) {
          doc.rect(x, yCurr, rong, caoDong).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
          doc.font('BeVietnam').fontSize(7.6).fillColor('#64748B')
            .text('Không có dữ liệu', x + 4, yCurr + 5, { width: rong - 8, align: 'center' });
          yCurr += caoDong;
        } else {
          duLieu.forEach((dong, idx) => {
            const nen = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
            doc.rect(x, yCurr, rong, caoDong).fill(nen);
            let xO = x;
            cacCotNho.forEach((cot) => {
              doc.rect(xO, yCurr, cot.rong, caoDong).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
              doc.font(cot.dam ? 'BeVietnamBold' : 'BeVietnam')
                .fontSize(7.6)
                .fillColor('#1E293B')
                .text(String(dong[cot.khoa] ?? '-'), xO + 4, yCurr + 4.5, {
                  width: cot.rong - 8,
                  align: cot.canLe,
                  ellipsis: true,
                  lineBreak: false
                });
              xO += cot.rong;
            });
            yCurr += caoDong;
          });
        }
        doc.restore();
        return yCurr;
      }

      const soDongSongSong = Math.max(thongKe.topPhong.length, thongKe.topDanhMuc.length, 1);
      const chieuCaoKhoiSongSong = 14 + 19 + soDongSongSong * 18 + 6;
      yHienTai = damBaoChoTrong(chieuCaoKhoiSongSong, yHienTai);

      const khoangCachCot = 14;
      const rongMoiCot = (CHIEU_RONG_NOI_DUNG - khoangCachCot) / 2; // ~379.94pt
      const rongSttNho = 28;
      const rongSlNho = 62;
      const rongTiLeNho = 58;
      const rongTenNho = rongMoiCot - rongSttNho - rongSlNho - rongTiLeNho;

      const yTrai = veBangThongKeNho({
        x: LE_TRAI,
        y: yHienTai,
        rong: rongMoiCot,
        tieuDeBang: '1. Top 5 Phòng phát sinh sự cố nhiều nhất',
        cacCotNho: [
          { khoa: 'stt', tieuDe: 'STT', rong: rongSttNho, canLe: 'center' },
          { khoa: 'ten', tieuDe: 'Phòng học / Khu vực', rong: rongTenNho, canLe: 'left' },
          { khoa: 'soLuong', tieuDe: 'Số sự cố', rong: rongSlNho, canLe: 'center', dam: true },
          { khoa: 'tiLe', tieuDe: 'Tỷ lệ', rong: rongTiLeNho, canLe: 'center' }
        ],
        duLieu: thongKe.topPhong.map((p, i) => ({
          stt: i + 1,
          ten: p.ten,
          soLuong: p.soLuong,
          tiLe: `${p.tiLe}%`
        }))
      });

      const yPhai = veBangThongKeNho({
        x: LE_TRAI + rongMoiCot + khoangCachCot,
        y: yHienTai,
        rong: rongMoiCot,
        tieuDeBang: '2. Phân bổ sự cố theo Danh mục thiết bị',
        cacCotNho: [
          { khoa: 'stt', tieuDe: 'STT', rong: rongSttNho, canLe: 'center' },
          { khoa: 'ten', tieuDe: 'Danh mục thiết bị', rong: rongTenNho, canLe: 'left' },
          { khoa: 'soLuong', tieuDe: 'Số sự cố', rong: rongSlNho, canLe: 'center', dam: true },
          { khoa: 'tiLe', tieuDe: 'Tỷ lệ', rong: rongTiLeNho, canLe: 'center' }
        ],
        duLieu: thongKe.topDanhMuc.map((dm, i) => ({
          stt: i + 1,
          ten: dm.ten,
          soLuong: dm.soLuong,
          tiLe: `${dm.tiLe}%`
        }))
      });

      yHienTai = Math.max(yTrai, yPhai) + 12;

      // Bảng 3: Khối lượng xử lý theo Kỹ thuật viên
      const chieuCaoBangKtv = 14 + 19 + Math.max(thongKe.thongKeKtv.length, 1) * 18 + 6;
      yHienTai = damBaoChoTrong(chieuCaoBangKtv, yHienTai);

      const rongKtvStt = 34;
      const rongKtvSo = 110;
      const rongKtvTen = CHIEU_RONG_NOI_DUNG - rongKtvStt - rongKtvSo * 4;

      yHienTai = veBangThongKeNho({
        x: LE_TRAI,
        y: yHienTai,
        rong: CHIEU_RONG_NOI_DUNG,
        tieuDeBang: '3. Khối lượng xử lý theo Kỹ thuật viên phụ trách',
        cacCotNho: [
          { khoa: 'stt', tieuDe: 'STT', rong: rongKtvStt, canLe: 'center' },
          { khoa: 'ten', tieuDe: 'Kỹ thuật viên phụ trách', rong: rongKtvTen, canLe: 'left', dam: true },
          { khoa: 'tong', tieuDe: 'Tổng phụ trách', rong: rongKtvSo, canLe: 'center', dam: true },
          { khoa: 'hoanThanh', tieuDe: 'Đã hoàn thành', rong: rongKtvSo, canLe: 'center' },
          { khoa: 'dangXuLy', tieuDe: 'Đang xử lý', rong: rongKtvSo, canLe: 'center' },
          { khoa: 'tiLe', tieuDe: 'Tỷ lệ hoàn thành', rong: rongKtvSo, canLe: 'center' }
        ],
        duLieu: thongKe.thongKeKtv.map((ktv, i) => ({
          stt: i + 1,
          ten: ktv.ten,
          tong: ktv.tong,
          hoanThanh: ktv.hoanThanh,
          dangXuLy: ktv.dangXuLy,
          tiLe: `${ktv.tiLeHoanThanh}%`
        }))
      }) + 14;

      // =========================================================================
      // PHẦN III: DANH SÁCH CHI TIẾT YÊU CẦU BÁO HỎNG
      // =========================================================================
      yHienTai = damBaoChoTrong(70, yHienTai);
      yHienTai = veTieuDeMuc(`III. DANH SÁCH CHI TIẾT YÊU CẦU BÁO HỎNG (${danhSach.length} yêu cầu)`, yHienTai);

      const cacCot = [
        { khoa: 'stt', tieuDe: 'STT', rong: 26, canLe: 'center' },
        { khoa: 'ma', tieuDe: 'Mã yêu cầu', rong: 94, canLe: 'left' },
        { khoa: 'thietBi', tieuDe: 'Thiết bị', rong: 100, canLe: 'left' },
        { khoa: 'phong', tieuDe: 'Phòng học', rong: 76, canLe: 'left' },
        { khoa: 'uuTien', tieuDe: 'Ưu tiên', rong: 58, canLe: 'center' },
        { khoa: 'trangThai', tieuDe: 'Trạng thái', rong: 72, canLe: 'center' },
        { khoa: 'ktv', tieuDe: 'KTV phụ trách', rong: 84, canLe: 'left' },
        { khoa: 'ngayTao', tieuDe: 'Ngày tạo', rong: 80, canLe: 'center' },
        { khoa: 'moTa', tieuDe: 'Mô tả sự cố', rong: 96, canLe: 'left' },
        { khoa: 'ghiChu', tieuDe: 'Ghi chú xử lý', rong: 88, canLe: 'left' }
      ];

      const CHIEU_CAO_TIEU_DE_BANG = 23;
      const DEM_DOC = 5;
      const DEM_NGANG = 4;

      function veTieuDeBangChiTiet(yBatDau) {
        let xHienTai = LE_TRAI;
        doc.save();
        doc.rect(LE_TRAI, yBatDau, CHIEU_RONG_NOI_DUNG, CHIEU_CAO_TIEU_DE_BANG).fill('#1E3A8A');
        cacCot.forEach((cot) => {
          doc.rect(xHienTai, yBatDau, cot.rong, CHIEU_CAO_TIEU_DE_BANG)
            .strokeColor('#1E3A8A')
            .lineWidth(0.5)
            .stroke();
          doc.font('BeVietnamBold').fontSize(8).fillColor('#FFFFFF')
            .text(cot.tieuDe, xHienTai + DEM_NGANG, yBatDau + 6.5, {
              width: cot.rong - DEM_NGANG * 2,
              align: cot.canLe
            });
          xHienTai += cot.rong;
        });
        doc.restore();
        return yBatDau + CHIEU_CAO_TIEU_DE_BANG;
      }

      yHienTai = veTieuDeBangChiTiet(yHienTai);

      danhSach.forEach((yc, chiSo) => {
        const duLieuDong = {
          stt: String(chiSo + 1),
          ma: lamSachChuoiPdf(yc.ma_yeu_cau),
          thietBi: lamSachChuoiPdf(yc.ten_thiet_bi),
          phong: lamSachChuoiPdf(yc.phong_hoc?.ten_phong || yc.vi_tri_phong),
          uuTien: NHAN_UU_TIEN[yc.muc_do_uu_tien] || lamSachChuoiPdf(yc.muc_do_uu_tien),
          trangThai: NHAN_TRANG_THAI[yc.trang_thai] || lamSachChuoiPdf(yc.trang_thai),
          ktv: yc.ky_thuat_vien?.ho_ten ? lamSachChuoiPdf(yc.ky_thuat_vien.ho_ten) : 'Chưa phân công',
          ngayTao: dinhDangNgayGioVn(yc.thoi_gian_tao),
          moTa: lamSachChuoiPdf(yc.mo_ta_loi),
          ghiChu: lamSachChuoiPdf(yc.ghi_chu_ket_qua)
        };

        doc.font('BeVietnam').fontSize(8);
        let chieuCaoNoiDungLonNhat = 12;
        cacCot.forEach((cot) => {
          const chieuCaoO = doc.heightOfString(duLieuDong[cot.khoa], {
            width: cot.rong - DEM_NGANG * 2,
            lineGap: 1.5
          });
          if (chieuCaoO > chieuCaoNoiDungLonNhat) {
            chieuCaoNoiDungLonNhat = chieuCaoO;
          }
        });
        const chieuCaoDong = Math.max(22, chieuCaoNoiDungLonNhat + DEM_DOC * 2);

        if (yHienTai + chieuCaoDong > GIOI_HAN_DUOI) {
          doc.addPage();
          yHienTai = veTieuDeBangChiTiet(32);
        }

        const mauNenDong = chiSo % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
        doc.save();
        doc.rect(LE_TRAI, yHienTai, CHIEU_RONG_NOI_DUNG, chieuCaoDong).fill(mauNenDong);

        let xHienTai = LE_TRAI;
        cacCot.forEach((cot) => {
          doc.rect(xHienTai, yHienTai, cot.rong, chieuCaoDong)
            .strokeColor('#CBD5E1')
            .lineWidth(0.5)
            .stroke();

          const laCotMa = cot.khoa === 'ma';
          doc.font(laCotMa ? 'BeVietnamBold' : 'BeVietnam')
            .fontSize(8)
            .fillColor(laCotMa ? '#1E3A8A' : '#1E293B')
            .text(duLieuDong[cot.khoa], xHienTai + DEM_NGANG, yHienTai + DEM_DOC, {
              width: cot.rong - DEM_NGANG * 2,
              align: cot.canLe,
              lineGap: 1.5
            });

          xHienTai += cot.rong;
        });
        doc.restore();

        yHienTai += chieuCaoDong;
      });

      // =========================================================================
      // KHỐI KÝ XÁC NHẬN 2 BÊN (LÃNH ĐẠO ĐƠN VỊ & NGƯỜI LẬP BÁO CÁO)
      // =========================================================================
      const CHIEU_CAO_KHOI_KY = 82;
      if (yHienTai + CHIEU_CAO_KHOI_KY + 14 > GIOI_HAN_DUOI) {
        doc.addPage();
        yHienTai = 40;
      } else {
        yHienTai += 16;
      }

      const { ngay, thang, nam } = layNgayThangNamVn(thoiDiemXuat);

      // Bên trái: Xác nhận lãnh đạo đơn vị
      const xKhoiKyTrai = LE_TRAI + 30;
      doc.font('BeVietnamBold').fontSize(8.5).fillColor('#0F172A')
        .text('XÁC NHẬN CỦA LÃNH ĐẠO ĐƠN VỊ', xKhoiKyTrai, yHienTai + 14, { width: 240, align: 'center' });
      doc.font('BeVietnam').fontSize(7.8).fillColor('#64748B')
        .text('(Ký, đóng dấu và ghi rõ họ tên)', xKhoiKyTrai, yHienTai + 27, { width: 240, align: 'center' });

      // Bên phải: Người lập báo cáo
      const xKhoiKyPhai = LE_TRAI + CHIEU_RONG_NOI_DUNG - 260;
      doc.font('BeVietnam').fontSize(8.5).fillColor('#334155')
        .text(`Vĩnh Long, ngày ${ngay} tháng ${thang} năm ${nam}`, xKhoiKyPhai, yHienTai, { width: 240, align: 'center' });
      doc.font('BeVietnamBold').fontSize(8.5).fillColor('#0F172A')
        .text('NGƯỜI LẬP BÁO CÁO', xKhoiKyPhai, yHienTai + 14, { width: 240, align: 'center' });
      doc.font('BeVietnam').fontSize(7.8).fillColor('#64748B')
        .text('(Ký và ghi rõ họ tên)', xKhoiKyPhai, yHienTai + 27, { width: 240, align: 'center' });
      doc.font('BeVietnamBold').fontSize(8.8).fillColor('#0F172A')
        .text(tenNguoiXuat, xKhoiKyPhai, yHienTai + 64, { width: 240, align: 'center' });

      // =========================================================================
      // CHÂN TRANG & ĐÁNH SỐ TRANG
      // =========================================================================
      const phamViTrang = doc.bufferedPageRange();
      const tongSoTrang = phamViTrang.count;
      for (let i = 0; i < tongSoTrang; i++) {
        doc.switchToPage(i);
        const leDuoiCu = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        const yChanTrang = doc.page.height - 26;
        doc.moveTo(LE_TRAI, yChanTrang - 5)
          .lineTo(LE_TRAI + CHIEU_RONG_NOI_DUNG, yChanTrang - 5)
          .strokeColor('#E2E8F0')
          .lineWidth(0.6)
          .stroke();

        doc.font('BeVietnam').fontSize(7.5).fillColor('#64748B')
          .text(
            'Tài liệu được xuất trực tiếp từ Hệ thống Quản lý Báo hỏng Thiết bị — Đại học Trà Vinh (Đã khóa chỉnh sửa để bảo toàn số liệu).',
            LE_TRAI,
            yChanTrang,
            { width: CHIEU_RONG_NOI_DUNG - 90, align: 'left', lineBreak: false }
          );

        doc.font('BeVietnam').fontSize(7.5).fillColor('#475569')
          .text(
            `Trang ${i + 1} / ${tongSoTrang}`,
            LE_TRAI + CHIEU_RONG_NOI_DUNG - 85,
            yChanTrang,
            { width: 85, align: 'right', lineBreak: false }
          );
        doc.page.margins.bottom = leDuoiCu;
      }

      doc.end();
    } catch (loi) {
      reject(loi);
    }
  });
}

module.exports = {
  taoBaoCaoPdfBuffer,
  tongHopThongKeBaoCao,
  dinhDangNgayGioVn,
  taoMoTaBoLoc
};
