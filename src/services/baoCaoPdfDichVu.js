// src/services/baoCaoPdfDichVu.js - Tạo báo cáo PDF chuẩn tiếng Việt, khóa chống chỉnh sửa
const crypto = require('crypto');
const path = require('path');
const PDFDocument = require('pdfkit');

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
  if (boLoc.tu_ngay || boLoc.den_ngay) {
    cacMuc.push(`Thời gian: ${boLoc.tu_ngay || '...'} đến ${boLoc.den_ngay || '...'}`);
  }
  return cacMuc.length > 0 ? cacMuc.join(' | ') : 'Tất cả yêu cầu';
}

/**
 * Tạo Buffer PDF báo cáo danh sách yêu cầu báo hỏng thiết bị.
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
          Title: 'Báo cáo danh sách yêu cầu báo hỏng thiết bị - TVU',
          Author: lamSachChuoiPdf(nguoiXuat.ho_ten, 'Hệ thống Quản lý Báo hỏng Thiết bị TVU'),
          Subject: 'Báo cáo tổng hợp sự cố thiết bị (Khóa chống chỉnh sửa)',
          Creator: 'Hệ thống Quản lý Báo hỏng Thiết bị TVU'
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

      // 1. Tiêu đề hành chính đầu trang
      const yDauTrang = 28;
      doc.font('BeVietnamBold').fontSize(9.5).fillColor('#1E3A8A')
        .text('TRƯỜNG ĐẠI HỌC TRÀ VINH', LE_TRAI, yDauTrang, { width: 320, align: 'left' });
      doc.font('BeVietnam').fontSize(8.5).fillColor('#475569')
        .text('HỆ THỐNG QUẢN LÝ BÁO HỎNG THIẾT BỊ', LE_TRAI, yDauTrang + 14, { width: 320, align: 'left' });

      doc.font('BeVietnamBold').fontSize(9).fillColor('#0F172A')
        .text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', LE_TRAI + CHIEU_RONG_NOI_DUNG - 280, yDauTrang, { width: 280, align: 'center' });
      doc.font('BeVietnam').fontSize(8.5).fillColor('#475569')
        .text('Độc lập - Tự do - Hạnh phúc', LE_TRAI + CHIEU_RONG_NOI_DUNG - 280, yDauTrang + 14, { width: 280, align: 'center' });

      // Đường kẻ phân cách
      doc.moveTo(LE_TRAI, yDauTrang + 32)
        .lineTo(LE_TRAI + CHIEU_RONG_NOI_DUNG, yDauTrang + 32)
        .strokeColor('#CBD5E1')
        .lineWidth(0.8)
        .stroke();

      // 2. Tên báo cáo & Thông tin ngữ cảnh
      doc.font('BeVietnamBold').fontSize(13.5).fillColor('#0F172A')
        .text('BÁO CÁO DANH SÁCH YÊU CẦU BÁO HỎNG THIẾT BỊ', LE_TRAI, yDauTrang + 42, {
          width: CHIEU_RONG_NOI_DUNG,
          align: 'center'
        });

      const tenNguoiXuat = lamSachChuoiPdf(nguoiXuat.ho_ten, 'Hệ thống');
      const vaiTroNguoiXuat = NHAN_VAI_TRO[nguoiXuat.vai_tro] || nguoiXuat.vai_tro || '';
      const chuoiNguoiXuat = vaiTroNguoiXuat ? `${tenNguoiXuat} (${vaiTroNguoiXuat})` : tenNguoiXuat;
      const chuoiThongTin = `Thời gian xuất: ${dinhDangNgayGioVn(thoiDiemXuat)}   |   Người xuất: ${chuoiNguoiXuat}   |   Phạm vi: ${taoMoTaBoLoc(boLoc)}`;

      doc.font('BeVietnam').fontSize(8.2).fillColor('#475569')
        .text(chuoiThongTin, LE_TRAI, yDauTrang + 62, {
          width: CHIEU_RONG_NOI_DUNG,
          align: 'center'
        });

      // 3. Dải thẻ tóm tắt số liệu
      const demTrangThai = {
        tong: danhSach.length,
        CHO_XU_LY: 0,
        DANG_XU_LY: 0,
        HOAN_THANH: 0,
        HUY: 0
      };
      danhSach.forEach((yc) => {
        if (demTrangThai[yc.trang_thai] !== undefined) {
          demTrangThai[yc.trang_thai] += 1;
        }
      });

      const cacTheTomTat = [
        { nhan: 'Tổng yêu cầu', giaTri: demTrangThai.tong, mauChu: '#1E3A8A', mauNen: '#EFF6FF', mauVien: '#BFDBFE' },
        { nhan: 'Chờ tiếp nhận', giaTri: demTrangThai.CHO_XU_LY, mauChu: '#B45309', mauNen: '#FFFBEB', mauVien: '#FDE68A' },
        { nhan: 'Đang xử lý', giaTri: demTrangThai.DANG_XU_LY, mauChu: '#1D4ED8', mauNen: '#EFF6FF', mauVien: '#BFDBFE' },
        { nhan: 'Đã hoàn thành', giaTri: demTrangThai.HOAN_THANH, mauChu: '#047857', mauNen: '#ECFDF5', mauVien: '#A7F3D0' },
        { nhan: 'Đã hủy', giaTri: demTrangThai.HUY, mauChu: '#B91C1C', mauNen: '#FEF2F2', mauVien: '#FECACA' }
      ];

      const yThe = yDauTrang + 80;
      const khoangCachThe = 10;
      const chieuRongThe = (CHIEU_RONG_NOI_DUNG - khoangCachThe * (cacTheTomTat.length - 1)) / cacTheTomTat.length;
      const chieuCaoThe = 34;

      cacTheTomTat.forEach((the, chiSo) => {
        const xThe = LE_TRAI + chiSo * (chieuRongThe + khoangCachThe);
        doc.save();
        doc.roundedRect(xThe, yThe, chieuRongThe, chieuCaoThe, 4)
          .fillAndStroke(the.mauNen, the.mauVien);
        doc.font('BeVietnam').fontSize(7.5).fillColor('#475569')
          .text(the.nhan, xThe + 8, yThe + 5, { width: chieuRongThe - 16, align: 'left' });
        doc.font('BeVietnamBold').fontSize(11).fillColor(the.mauChu)
          .text(String(the.giaTri), xThe + 8, yThe + 16, { width: chieuRongThe - 16, align: 'left' });
        doc.restore();
      });

      // 4. Cấu hình bảng danh sách chi tiết (Tổng chiều rộng = 774pt)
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

      const CHIEU_CAO_TIEU_DE_BANG = 24;
      const DEM_DOC = 5;
      const DEM_NGANG = 4;

      function veTieuDeBang(yBatDau) {
        let xHienTai = LE_TRAI;
        doc.save();
        doc.rect(LE_TRAI, yBatDau, CHIEU_RONG_NOI_DUNG, CHIEU_CAO_TIEU_DE_BANG).fill('#1E3A8A');
        cacCot.forEach((cot) => {
          doc.rect(xHienTai, yBatDau, cot.rong, CHIEU_CAO_TIEU_DE_BANG)
            .strokeColor('#1E3A8A')
            .lineWidth(0.5)
            .stroke();
          doc.font('BeVietnamBold').fontSize(8).fillColor('#FFFFFF')
            .text(cot.tieuDe, xHienTai + DEM_NGANG, yBatDau + 7, {
              width: cot.rong - DEM_NGANG * 2,
              align: cot.canLe
            });
          xHienTai += cot.rong;
        });
        doc.restore();
        return yBatDau + CHIEU_CAO_TIEU_DE_BANG;
      }

      let yHienTai = veTieuDeBang(yThe + chieuCaoThe + 12);

      // 5. Vẽ từng dòng dữ liệu (tự động tính chiều cao, ngắt trang, lặp lại tiêu đề bảng)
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

        // Tính chiều cao dòng lớn nhất trong tất cả các cột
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

        // Nếu không đủ chỗ trên trang hiện tại thì sang trang mới
        if (yHienTai + chieuCaoDong > GIOI_HAN_DUOI) {
          doc.addPage();
          yHienTai = veTieuDeBang(32);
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

      // 6. Khối ký xác nhận cuối báo cáo
      const CHIEU_CAO_KHOI_KY = 78;
      if (yHienTai + CHIEU_CAO_KHOI_KY + 12 > GIOI_HAN_DUOI) {
        doc.addPage();
        yHienTai = 40;
      } else {
        yHienTai += 14;
      }

      const { ngay, thang, nam } = layNgayThangNamVn(thoiDiemXuat);
      const xKhoiKy = LE_TRAI + CHIEU_RONG_NOI_DUNG - 220;
      doc.font('BeVietnam').fontSize(8.5).fillColor('#334155')
        .text(`Vĩnh Long, ngày ${ngay} tháng ${thang} năm ${nam}`, xKhoiKy, yHienTai, { width: 220, align: 'center' });
      doc.font('BeVietnamBold').fontSize(8.5).fillColor('#0F172A')
        .text('NGƯỜI LẬP BÁO CÁO', xKhoiKy, yHienTai + 14, { width: 220, align: 'center' });
      doc.font('BeVietnam').fontSize(7.8).fillColor('#64748B')
        .text('(Ký và ghi rõ họ tên)', xKhoiKy, yHienTai + 27, { width: 220, align: 'center' });
      doc.font('BeVietnamBold').fontSize(8.8).fillColor('#0F172A')
        .text(tenNguoiXuat, xKhoiKy, yHienTai + 62, { width: 220, align: 'center' });

      // 7. Đánh số trang & ghi chú khóa chống chỉnh sửa cho mọi trang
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
            'Tài liệu được xuất trực tiếp từ Hệ thống Quản lý Báo hỏng Thiết bị TVU — Đã khóa chỉnh sửa để bảo toàn số liệu.',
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
  dinhDangNgayGioVn,
  taoMoTaBoLoc
};
