// src/utils/tienIch.js - Các hàm tiện ích hỗ trợ toàn hệ thống
// Quy chuẩn Ponytail: Thực dụng, không dùng thư viện ngoài nếu Node.js có sẵn

/**
 * Làm sạch dữ liệu chữ đầu vào để chống tấn công XSS / ký tự lạ
 * @param {string} chuoi - Chuỗi ký tự cần làm sạch
 * @returns {string} Chuỗi an toàn tối đa 500 ký tự
 */
function lamSachDuLieu(chuoi) {
  if (!chuoi) return '';
  return String(chuoi).replace(/<[^>]*>?/gm, '').trim().substring(0, 500);
}

/**
 * Chuyển chuỗi tiếng Việt có dấu thành không dấu, chuyển chữ thường và cắt khoảng trắng thừa
 * Giúp nhận diện lệnh từ Zalo Bot mềm dẻo (Báo hỏng, BAOHONG, bao hong...)
 * @param {string} chuoi 
 * @returns {string}
 */
function boDau(chuoi) {
  if (!chuoi) return '';
  return String(chuoi)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Sinh mã yêu cầu tự động: #YC + NămThángNgày (Asia/Ho_Chi_Minh) + 4 số ngẫu nhiên
 * Ví dụ: #YC202610298492 (Tổng 15 ký tự, phù hợp VarChar(20))
 * @returns {string}
 */
function taoMaYeuCau() {
  const bayGio = new Date();
  const formatNgay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(bayGio);
  const ngay = formatNgay.replace(/-/g, '');
  const soNgauNhien = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `#YC${ngay}${soNgauNhien}`;
}

/**
 * Chuyển mã trạng thái CSDL sang tiếng Việt thân thiện
 * @param {string} trangThai 
 * @returns {string}
 */
function dinhDangTrangThai(trangThai) {
  switch (trangThai) {
    case 'CHO_XU_LY': return 'Chờ xử lý';
    case 'DANG_XU_LY': return 'Đang xử lý';
    case 'HOAN_THANH': return 'Đã hoàn thành';
    case 'HUY': return 'Đã hủy';
    default: return trangThai || 'Không xác định';
  }
}

/**
 * Kiểm tra tính hợp lệ của việc chuyển đổi trạng thái
 * Quy tắc:
 * - CHO_XU_LY -> DANG_XU_LY hoặc HUY
 * - DANG_XU_LY -> HOAN_THANH hoặc HUY
 * - HOAN_THANH, HUY: Trạng thái cuối, không thể đổi sang bất kỳ trạng thái nào khác
 * @param {string} trangThaiHienTai 
 * @param {string} trangThaiMoi 
 * @returns {boolean}
 */
function kiemTraChuyenTrangThai(trangThaiHienTai, trangThaiMoi) {
  const cacChuyenDoiHopLe = {
    'CHO_XU_LY': ['DANG_XU_LY', 'HUY'],
    'DANG_XU_LY': ['HOAN_THANH', 'HUY'],
    'HOAN_THANH': [],
    'HUY': []
  };

  const danhSachHopLe = cacChuyenDoiHopLe[trangThaiHienTai] || [];
  return danhSachHopLe.includes(trangThaiMoi);
}

/**
 * Chuẩn hóa lệnh Zalo Bot: nhận diện linh hoạt các biến thể và quy về bộ lệnh chuẩn
 * Bộ lệnh chuẩn: 'baohong', 'tracuu', 'huyyeucau', 'id', 'trogiup'
 * @param {string} vanBan - Chuỗi tin nhắn người dùng nhập
 * @returns {{ lenh: string, doiSo: string, chuoiGoc: string }}
 */
function chuanHoaLenhZalo(vanBan) {
  if (!vanBan) return { lenh: '', doiSo: '', chuoiGoc: '' };
  const chuoiGoc = String(vanBan).trim();
  const khongDau = boDau(chuoiGoc);

  // 1. Lệnh baohong (báo hỏng, bao hong, start, bat dau)
  if (khongDau === 'baohong' || khongDau === 'bao hong' || khongDau === 'start' || khongDau === '/start' || khongDau === '/baohong' || khongDau === 'bat dau' || khongDau === 'batdau' || khongDau === '/batdau') {
    return { lenh: 'baohong', doiSo: '', chuoiGoc };
  }

  // 2. Lệnh id
  if (khongDau === 'id' || khongDau === '/id') {
    return { lenh: 'id', doiSo: '', chuoiGoc };
  }

  // 3. Lệnh trogiup (trợ giúp, tro giup, help)
  if (khongDau === 'trogiup' || khongDau === 'tro giup' || khongDau === 'help' || khongDau === '/help' || khongDau === '/trogiup') {
    return { lenh: 'trogiup', doiSo: '', chuoiGoc };
  }

  // 4. Lệnh tracuu: "tracuu [MÃ]", "tra cuu [MÃ]"
  if (/^(tracuu|tra\s+cuu)(\s+|$)/i.test(khongDau)) {
    const doiSo = chuoiGoc.replace(/^(tracuu|tra\s+c[uứ]u)\s*/i, '').trim();
    return { lenh: 'tracuu', doiSo, chuoiGoc };
  }

  // 5. Lệnh huyyeucau: "huyyeucau [MÃ] [Lý do]", "huy yeu cau...", "huy..."
  if (/^(huyyeucau|huy\s+yeu\s+cau|huy)(\s+|$)/i.test(khongDau)) {
    const doiSo = chuoiGoc.replace(/^(huyyeucau|h[uủ]y\s+y[eê]u\s+c[aầ]u|h[uủ]y)\s*/i, '').trim();
    return { lenh: 'huyyeucau', doiSo, chuoiGoc };
  }

  return { lenh: '', doiSo: '', chuoiGoc };
}

// =========================================================================
// 6. PHÂN LOẠI & CHUẨN HÓA DỮ LIỆU TỰ ĐỘNG CHO ZALO BOT (4 BƯỚC THÔNG MINH)
// =========================================================================

const TEN_DANH_MUC_CHUAN = {
  1: 'Máy chiếu, Màn chiếu & Tivi',
  2: 'Điều hòa & Máy lạnh',
  3: 'Máy tính & Ngoại vi',
  4: 'Hệ thống Âm thanh',
  5: 'Thiết bị Mạng & Internet',
  6: 'Hệ thống Điện, Đèn & Quạt',
  7: 'Cơ sở vật chất khác'
};

const TU_DIEN_DANH_MUC = [
  {
    nhom: 1, // Máy chiếu, Màn chiếu & Tivi
    tuKhoa: [
      'man hinh chieu', 'may chieu', 'man chieu', 'chieu', 'projector',
      'bong chieu', 'remote chieu', 'day hdmi', 'day vga', 'cap chieu', 'may chiu',
      'tivi', 'tv', 'man hinh led', 'bang tuong tac', 'bo chia tin hieu',
      'cap type-c', 'gia treo may chieu', 'but trinh chieu'
    ]
  },
  {
    nhom: 2, // Điều hòa & Máy lạnh
    tuKhoa: [
      'remote dieu hoa', 'remote lanh', 'chay nuoc may lanh', 'dieu hoa nhiet do',
      'dieu hoa', 'may lanh', 'lanh', 'ac', 'aircon', 'cuc lanh', 'cuc nong',
      'may dieu hoa', 'dieu khien may lanh', 'dan lanh', 'dan nong', 'ong thoat nuoc'
    ]
  },
  {
    nhom: 3, // Máy tính & Ngoại vi
    tuKhoa: [
      'may vi tinh', 'may tinh ban', 'may tram', 'may tinh', 'thung may',
      'ban phim', 'keyboard', 'chuot', 'mouse', 'pc', 'man hinh', 'lcd',
      'monitor', 'cpu', 'case',
      'may in', 'printer', 'may scan', 'webcam', 'tai nghe', 'ups', 'bo luu dien', 'o cung', 'ram'
    ]
  },
  {
    nhom: 4, // Hệ thống Âm thanh
    tuKhoa: [
      'mic khong day', 'khong keu', 'hu mic', 'am thanh', 'micro', 'mic',
      'loa', 'amply', 'ampli', 'mixer',
      'dau thu mic', 'chan micro', 'day loa', 'jack 3.5', 'cuc day', 'vang so', 'pin mic', 'bo sac mic'
    ]
  },
  {
    nhom: 5, // Thiết bị Mạng & Internet
    tuKhoa: [
      'day mang', 'cap mang', 'mat mang', 'rot mang', 'mang', 'wifi',
      'internet', 'switch', 'router', 'modem', 'rj45', 'access point',
      'wi-fi', 'lan', 'cong mang', 'hat mang', 'tu mang', 'bo phat wifi'
    ]
  },
  {
    nhom: 7, // Hệ thống Điện, Đèn & Quạt
    tuKhoa: [
      'bong den', 'den tuyp', 'den led', 'quat tran', 'quat treo', 'o cam',
      'cong tac', 'cau dao', 'aptomat', 'mat dien', 'chap dien', 'dien', 'den', 'quat', 'cb',
      'quat hut', 'quat thong gio', 'o dien', 'day dien', 'tu dien', 'hop so quat', 'dieu khien quat', 'den bang'
    ]
  },
  {
    nhom: 6, // Cơ sở vật chất khác
    tuKhoa: [
      'khoa cua', 'ban ghe', 'cua', 'bang', 'rem', 'khac',
      'ban giang vien', 'buc giang', 'ghe', 'bang trang', 'bang den',
      'cua so', 'cua kinh', 'tay nam cua', 'ban le', 'rem cua', 'tu do',
      'camera', 'tran nha', 'voi nuoc', 'bon rua'
    ]
  }
];

const TU_KHOA_BO_QUA_MO_TA = new Set([
  'va', 'cac', 'thiet bi', 'cac thiet bi phat sinh khac', 'thiet bi phat sinh khac',
  'phong hoc', 'hoi truong', 'ban giang vien', 'phong may'
]);

/**
 * Sắp xếp danh mục thiết bị: đưa nhóm "Cơ sở vật chất khác" xuống cuối cùng
 * @param {Array} danhSach
 * @returns {Array}
 */
function sapXepDanhMucThietBi(danhSach = []) {
  if (!Array.isArray(danhSach)) return [];
  const laNhomKhac = (dm) => dm?.bieu_tuong === 'other' || boDau(dm?.ten_loai || '').includes('khac');
  return [...danhSach].sort((a, b) => {
    const khacA = laNhomKhac(a) ? 1 : 0;
    const khacB = laNhomKhac(b) ? 1 : 0;
    if (khacA !== khacB) return khacA - khacB;
    return (a.ma_danh_muc || 0) - (b.ma_danh_muc || 0);
  });
}

/**
 * Tìm ma_danh_muc trong CSDL tương ứng với nhóm chuẩn (1..7)
 */
function layMaDanhMucTheoNhom(soNhom, danhSachDanhMucDB = []) {
  if (!Array.isArray(danhSachDanhMucDB) || danhSachDanhMucDB.length === 0) {
    const BAN_DO_MAC_DINH = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 6, 6: 8, 7: 9 };
    return BAN_DO_MAC_DINH[soNhom] || 8;
  }

  const timTheoTuKhoa = (tuKhoas) => {
    return danhSachDanhMucDB.find((dm) => {
      const tenKhongDau = boDau(dm.ten_loai);
      return tuKhoas.some((tk) => tenKhongDau.includes(tk));
    });
  };

  let dm = null;
  switch (soNhom) {
    case 1:
      dm = timTheoTuKhoa(['chieu', 'projector']);
      break;
    case 2:
      dm = timTheoTuKhoa(['dieu hoa', 'may lanh', 'air-conditioner']);
      break;
    case 3:
      dm = timTheoTuKhoa(['may tinh', 'pc', 'desktop', 'ngoai vi']);
      break;
    case 4:
      dm = timTheoTuKhoa(['am thanh', 'loa', 'micro', 'speaker']);
      break;
    case 5:
      dm = timTheoTuKhoa(['mang', 'wifi', 'internet', 'switch']);
      break;
    case 7:
      dm = timTheoTuKhoa(['dien', 'den', 'quat', 'electric']) || timTheoTuKhoa(['khac', 'other']);
      break;
    case 6:
    default:
      dm = timTheoTuKhoa(['khac', 'other', 'co so vat chat']);
      break;
  }

  if (dm) return dm.ma_danh_muc;
  const dmKhac = timTheoTuKhoa(['khac', 'other']) || danhSachDanhMucDB[danhSachDanhMucDB.length - 1];
  return dmKhac ? dmKhac.ma_danh_muc : 1;
}

/**
 * Tạo nội dung Menu Bước 1/4 Zalo Bot đọc động từ danh sách danh mục trong CSDL
 * @param {Array} danhSachDanhMucDB
 * @returns {string}
 */
function taoMenuChonThietBiZalo(danhSachDanhMucDB = []) {
  const danhSachHienThi = Array.isArray(danhSachDanhMucDB) && danhSachDanhMucDB.length > 0
    ? danhSachDanhMucDB.map((dm, idx) => `${idx + 1}. ${dm.ten_loai}`)
    : Object.entries(TEN_DANH_MUC_CHUAN).map(([so, ten]) => `${so}. ${ten}`);

  const tongSo = danhSachHienThi.length;
  return (
    `BƯỚC 1/4 - CHỌN THIẾT BỊ BÁO HỎNG:\n` +
    `Hãy chọn (từ 1 đến ${tongSo}) tương ứng với loại thiết bị hoặc gõ tên thiết bị:\n` +
    `${danhSachHienThi.join('\n')}\n` +
    `(💡 Gõ huyyeucau nếu muốn thoát)`
  );
}

/**
 * Nhận diện danh mục thiết bị kép (Số 1..N theo thứ tự DB hoặc Chữ tự do không phân biệt hoa/thường/dấu)
 * @param {string} vanBanNhap
 * @param {Array} danhSachDanhMucDB
 * @returns {{ ma_danh_muc: number, ten_thiet_bi: string, nhom: number }}
 */
function nhanDienDanhMucThietBi(vanBanNhap, danhSachDanhMucDB = []) {
  if (!vanBanNhap) {
    return {
      ma_danh_muc: layMaDanhMucTheoNhom(6, danhSachDanhMucDB),
      ten_thiet_bi: 'Thiết bị chưa đặt tên',
      nhom: 6
    };
  }

  const str = String(vanBanNhap).trim();
  const khongDau = boDau(str).toLowerCase();

  // TH1: Nhập số ở đầu câu (1..N) kèm hoặc không kèm tên chi tiết
  const khopSo = str.match(/^\s*(\d{1,2})(?:\s*[-.:)]?\s*(.*))?$/);
  if (khopSo) {
    const soThuTu = parseInt(khopSo[1], 10);
    const chiTiet = khopSo[2] ? khopSo[2].trim() : '';

    if (Array.isArray(danhSachDanhMucDB) && danhSachDanhMucDB.length > 0) {
      if (soThuTu >= 1 && soThuTu <= danhSachDanhMucDB.length) {
        const dmChon = danhSachDanhMucDB[soThuTu - 1];
        return {
          ma_danh_muc: dmChon.ma_danh_muc,
          ten_thiet_bi: chiTiet || dmChon.ten_loai,
          nhom: soThuTu
        };
      }
    } else if (soThuTu >= 1 && soThuTu <= 7) {
      return {
        ma_danh_muc: layMaDanhMucTheoNhom(soThuTu, danhSachDanhMucDB),
        ten_thiet_bi: chiTiet || TEN_DANH_MUC_CHUAN[soThuTu],
        nhom: soThuTu
      };
    }
  }

  // TH2a: Khớp trực tiếp theo tên danh mục động trong CSDL (hỗ trợ danh mục Admin tự thêm mới)
  if (Array.isArray(danhSachDanhMucDB) && danhSachDanhMucDB.length > 0) {
    const dmKhopTen = danhSachDanhMucDB.find((dm) => {
      const tenLoaiKd = boDau(dm.ten_loai);
      return tenLoaiKd && (khongDau === tenLoaiKd || khongDau.includes(tenLoaiKd) || (khongDau.length >= 4 && tenLoaiKd.includes(khongDau)));
    });
    if (dmKhopTen) {
      return {
        ma_danh_muc: dmKhopTen.ma_danh_muc,
        ten_thiet_bi: str,
        nhom: danhSachDanhMucDB.indexOf(dmKhopTen) + 1
      };
    }
  }

  // TH2a-bis: Khớp theo từ khóa trong cột mo_ta của DB (trừ nhóm "khác")
  let ketQuaMoTaTotNhat = null;
  if (Array.isArray(danhSachDanhMucDB) && danhSachDanhMucDB.length > 0) {
    for (const dm of danhSachDanhMucDB) {
      if (dm.bieu_tuong === 'other' || boDau(dm.ten_loai).includes('khac')) continue;
      if (!dm.mo_ta) continue;
      const cacCum = String(dm.mo_ta).split(/[,;/•()\n]+/);
      for (const cumGoc of cacCum) {
        const cum = boDau(cumGoc).replace(/^va\s+/, '').trim();
        if (cum.length < 3 || TU_KHOA_BO_QUA_MO_TA.has(cum)) continue;
        let khop = false;
        if (cum.length <= 3) {
          const regex = new RegExp('(?:^|\\s|[-.,/])' + cum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|\\s|[-.,/])', 'i');
          khop = regex.test(khongDau);
        } else {
          khop = khongDau.includes(cum);
        }
        if (khop && (!ketQuaMoTaTotNhat || cum.length > ketQuaMoTaTotNhat.doDai)) {
          ketQuaMoTaTotNhat = {
            ma_danh_muc: dm.ma_danh_muc,
            ten_thiet_bi: str,
            nhom: danhSachDanhMucDB.indexOf(dm) + 1,
            doDai: cum.length
          };
        }
      }
    }
  }

  // TH2b: Nhập chữ tự do -> quét qua bộ từ điển mở rộng, ưu tiên cụm từ khóa dài khớp chính xác nhất
  let ketQuaTuDienTotNhat = null;
  for (const item of TU_DIEN_DANH_MUC) {
    for (const tk of item.tuKhoa) {
      let khop = false;
      if (tk.length <= 3) {
        const regex = new RegExp('(?:^|\\s|[-.,/])' + tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|\\s|[-.,/])', 'i');
        khop = regex.test(khongDau);
      } else {
        khop = khongDau.includes(tk);
      }
      if (khop && (!ketQuaTuDienTotNhat || tk.length > ketQuaTuDienTotNhat.doDai)) {
        ketQuaTuDienTotNhat = {
          nhom: item.nhom,
          doDai: tk.length
        };
      }
    }
  }

  if (ketQuaMoTaTotNhat && (!ketQuaTuDienTotNhat || ketQuaMoTaTotNhat.doDai >= ketQuaTuDienTotNhat.doDai)) {
    return {
      ma_danh_muc: ketQuaMoTaTotNhat.ma_danh_muc,
      ten_thiet_bi: ketQuaMoTaTotNhat.ten_thiet_bi,
      nhom: ketQuaMoTaTotNhat.nhom
    };
  }
  if (ketQuaTuDienTotNhat) {
    return {
      ma_danh_muc: layMaDanhMucTheoNhom(ketQuaTuDienTotNhat.nhom, danhSachDanhMucDB),
      ten_thiet_bi: str,
      nhom: ketQuaTuDienTotNhat.nhom
    };
  }

  // Không khớp bất kỳ từ khóa nào -> xếp vào nhóm Cơ sở vật chất khác
  return {
    ma_danh_muc: layMaDanhMucTheoNhom(6, danhSachDanhMucDB),
    ten_thiet_bi: str,
    nhom: 6
  };
}

/**
 * Tự động chuẩn hóa tên phòng học theo Regex
 * Hỗ trợ D71.103, B3.204, B204, Lab 1, Hội trường E...
 * @param {string} vanBanPhong 
 * @returns {string} Tên phòng đã chuẩn hóa (VD: "Phòng D71.103", "Phòng Lab 1", "Hội trường E")
 */
function chuanHoaTenPhong(vanBanPhong) {
  if (!vanBanPhong) return 'Chưa rõ phòng';
  const str = String(vanBanPhong).trim();

  // Bỏ chữ 'phòng', 'phong', 'p.' hoặc 'p' đứng trước số (VD: p103 -> 103, p.103 -> 103)
  const sach = boDau(str).toLowerCase()
    .replace(/\bphong\b/g, '')
    .replace(/\bp\.?\s*(\d{3})\b/g, (m, p1) => p1)
    .trim();

  // Quy tắc 2.1: Hội trường (hội trường e, hoi truong a...)
  const khopHoiTruong = sach.match(/hoi\s*truong\s*([a-z0-9]+)/i);
  if (khopHoiTruong) {
    return 'Hội trường ' + khopHoiTruong[1].toUpperCase();
  }

  // Quy tắc 2.2: Phòng Lab (phòng lab 1, lab 02, lab1...)
  const khopLab = sach.match(/lab\s*(\d+)/i);
  if (khopLab) {
    const soLab = parseInt(khopLab[1], 10);
    return 'Phòng Lab ' + soLab;
  }

  // Quy tắc 1.1: Tòa nhà có chữ + số (d71, b3) và số phòng 3 chữ số (103, 204)
  const khopToa = sach.match(/\b([a-mo-z]\d{1,2})\b/i);
  const khopSoPhong = sach.match(/\b(\d{3})\b/);

  if (khopToa && khopSoPhong) {
    const maToa = khopToa[1].toUpperCase();
    const soPhong = khopSoPhong[1];
    return 'Phòng ' + maToa + '.' + soPhong;
  }

  // Quy tắc 1.2: Tòa 1 chữ cái + 3 số liền nhau (b204, c102, a101...)
  const khopLien = sach.match(/\b([a-mo-z])(\d{3})\b/i);
  if (khopLien) {
    const chuCai = khopLien[1].toUpperCase();
    const soPhong = khopLien[2];
    return 'Phòng ' + chuCai + soPhong;
  }

  // Quy tắc 1.3: Tòa 1 chữ cái và 3 số tách rời (b 204, c 102...)
  const khopTach = sach.match(/\b([a-mo-z])\s+(\d{3})\b/i);
  if (khopTach) {
    return 'Phòng ' + khopTach[1].toUpperCase() + khopTach[2];
  }

  // Fallback: Nếu không khớp regex nào, giữ nguyên chuỗi người dùng và thêm tiền tố Phòng nếu cần
  if (/^phòng\s+/i.test(str) || /^phong\s+/i.test(str)) {
    return 'Phòng ' + str.replace(/^phòng\s+/i, '').replace(/^phong\s+/i, '').trim();
  }

  return str;
}

const TU_KHOA_KHAN_CAP = [
  'chap dien', 'chay', 'no', 'boc khoi', 'khoi', 'mui khet', 'khet',
  'ro dien', 'giat dien', 'tia lua', 'ngap nuoc', 'vo ong nuoc', 'roi', 'sap'
];

const TU_KHOA_CAO = [
  'dang thi', 'coi thi', 'hoi truong', 'mat dien ca phong', 'mat nguon',
  'khong len nguon', 'khong len hinh', 'sap dien', 'khan cap', 'gap'
];

/**
 * Tự động nhận diện mức độ rủi ro & gán mức ưu tiên (KHAN_CAP, CAO, BINH_THUONG)
 * @param {string} moTaLoi 
 * @param {string} viTriPhong 
 * @returns {'KHAN_CAP' | 'CAO' | 'BINH_THUONG'}
 */
function tuDongGanMucDoUuTien(moTaLoi = '', viTriPhong = '') {
  const chuoiQuet = boDau(String(moTaLoi) + ' ' + String(viTriPhong)).toLowerCase();

  for (const tk of TU_KHOA_KHAN_CAP) {
    if (tk.length <= 4) {
      const regex = new RegExp('(?:^|\\s|[-.,/])' + tk + '(?:$|\\s|[-.,/])', 'i');
      if (regex.test(chuoiQuet)) return 'KHAN_CAP';
    } else {
      if (chuoiQuet.includes(tk)) return 'KHAN_CAP';
    }
  }

  for (const tk of TU_KHOA_CAO) {
    if (tk.length <= 4) {
      const regex = new RegExp('(?:^|\\s|[-.,/])' + tk + '(?:$|\\s|[-.,/])', 'i');
      if (regex.test(chuoiQuet)) return 'CAO';
    } else {
      if (chuoiQuet.includes(tk)) return 'CAO';
    }
  }

  return 'BINH_THUONG';
}

/**
 * Phân loại vai trò người dùng (SINH_VIEN / GIANG_VIEN) qua địa chỉ email
 * Quy tắc:
 * 1. Email hợp lệ (CHỈ chấp nhận email trường ĐH Trà Vinh cấp):
 *    - Đuôi @st.tvu.edu.vn hoặc @tvu.edu.vn
 * 2. Phân loại vai trò:
 *    - SINH_VIEN: Nếu đuôi @st.tvu.edu.vn HOẶC tiền tố trước @ bắt đầu bằng dãy số >= 8 chữ số (MSSV)
 *    - GIANG_VIEN: Nếu đuôi @tvu.edu.vn (và tiền tố không phải MSSV)
 * @param {string} email
 * @returns {{ hopLe: boolean, vaiTro?: 'SINH_VIEN'|'GIANG_VIEN', email?: string, tienTo?: string, lyDoLoi?: string }}
 */
function phanLoaiVaiTroQuaEmail(email) {
  const emailSach = String(email || '').trim().toLowerCase();
  if (!emailSach || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailSach)) {
    return { hopLe: false, lyDoLoi: 'Địa chỉ email không đúng định dạng.' };
  }

  const [tienTo, tenMien] = emailSach.split('@');
  const laDomainSinhVien = tenMien === 'st.tvu.edu.vn';
  const laDomainTvu = tenMien === 'tvu.edu.vn';

  if (!laDomainSinhVien && !laDomainTvu) {
    return {
      hopLe: false,
      lyDoLoi: 'Vui lòng sử dụng địa chỉ email ĐH Trà Vinh cấp (@st.tvu.edu.vn hoặc @tvu.edu.vn).'
    };
  }

  // Nhận diện Sinh viên: Có đuôi @st.tvu.edu.vn HOẶC tiền tố trước @ bắt đầu bằng dãy số >= 8 chữ số (MSSV)
  const laMssv = /^\d{8,}/.test(tienTo);
  if (laDomainSinhVien || laMssv) {
    return { hopLe: true, vaiTro: 'SINH_VIEN', email: emailSach, tienTo };
  }

  // Còn lại là Giảng viên / Cán bộ (@tvu.edu.vn)
  return { hopLe: true, vaiTro: 'GIANG_VIEN', email: emailSach, tienTo };
}

/**
 * Kiểm tra xem người dùng có phải là Sinh viên hay không.
 * Nếu không có tài khoản (người dùng chưa định danh trên Zalo) -> MẶC ĐỊNH là Sinh viên.
 * Nếu có tài khoản:
 *  - vai_tro === 'SINH_VIEN'
 *  - HOẶC email có đuôi @st.tvu.edu.vn
 *  - HOẶC email có tiền tố bắt đầu bằng MSSV (>= 8 chữ số)
 * @param {object|null} nguoiDung
 * @returns {boolean}
 */
function kiemTraLaSinhVien(nguoiDung) {
  if (!nguoiDung) return true; // Chưa định danh trên Zalo -> Mặc định áp dụng quy tắc Sinh viên
  if (nguoiDung.vai_tro === 'SINH_VIEN') return true;
  const email = String(nguoiDung.email || '').trim().toLowerCase();
  if (!email) return false;
  const [tienTo, tenMien] = email.split('@');
  if (tenMien === 'st.tvu.edu.vn') return true;
  if (/^\d{8,}/.test(tienTo)) return true;
  return false;
}

/**
 * Kiểm tra xem người dùng có được phép bỏ qua bước gửi ảnh (lệnh "boqua") ở Bước 4 hay không.
 * CHỈ cho phép Giảng viên hoặc KTV/Admin nội bộ có email Đại học Trà Vinh hợp lệ (không phải email sinh viên).
 * Người dùng chưa định danh hoặc là Sinh viên -> TUYỆT ĐỐI KHÔNG ĐƯỢC BỎ QUA.
 * @param {object|null} nguoiDung
 * @returns {boolean}
 */
function kiemTraDuocPhepBoQuaAnh(nguoiDung) {
  if (!nguoiDung) return false;
  if (kiemTraLaSinhVien(nguoiDung)) return false;
  const vaiTroHopLe = ['GIANG_VIEN', 'ADMIN', 'KTV', 'KY_THUAT_VIEN'];
  return vaiTroHopLe.includes(nguoiDung.vai_tro);
}

module.exports = {
  lamSachDuLieu,
  boDau,
  taoMaYeuCau,
  dinhDangTrangThai,
  kiemTraChuyenTrangThai,
  chuanHoaLenhZalo,
  TEN_DANH_MUC_CHUAN,
  TU_DIEN_DANH_MUC,
  taoMenuChonThietBiZalo,
  nhanDienDanhMucThietBi,
  sapXepDanhMucThietBi,
  chuanHoaTenPhong,
  tuDongGanMucDoUuTien,
  phanLoaiVaiTroQuaEmail,
  kiemTraLaSinhVien,
  kiemTraDuocPhepBoQuaAnh
};
