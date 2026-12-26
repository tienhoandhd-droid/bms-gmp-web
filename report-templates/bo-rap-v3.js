'use strict';
/* ============================================================================
 * BỘ RÁP BÁO CÁO BMS — BẢN ĐÓNG GÓI TỰ CHỨA (sinh bởi dong-goi.js, ĐỪNG SỬA TAY)
 * Sửa ở bốn tệp nguồn trong n8n/wf5/bo-cuc-moi-2026-09-03/ rồi chạy lại
 * node dong-goi.js. Cách dùng trong node Code:
 *   const BO_RAP = ... (toàn bộ tệp này) ...
 *   const kq = BO_RAP.rapTatCa(d, duBao, cfg);
 *   // kq.bao_cao_html · kq.dashboard_html · kq.email_html
 * ========================================================================= */
var BO_RAP = (function () {
  var __kho = {}, __san = {};
  function __dinh_nghia(ten, ham) { __kho[ten] = ham; }
  function __require(ten) {
    ten = ten.replace(/^\.\//, '').replace(/\.js$/, '');
    if (__san[ten]) return __san[ten].exports;
    var m = { exports: {} };
    __san[ten] = m;
    __kho[ten](m, __require);
    return m.exports;
  }
__dinh_nghia("bao-cao-loi", function (module, require) {
'use strict';
/* ===========================================================================
 * LÕI BÁO CÁO GIÁM SÁT MÔI TRƯỜNG — dùng chung cho hai đầu ra
 *   · bản in (scorecard A4 → PDF)
 *   · bản xem trên máy (dashboard tương tác)
 *
 * Hai đầu ra phải nói CÙNG một ngôn ngữ và CÙNG một cách xếp hạng, nên mọi
 * từ ngữ, luật phân cấp và phép tính đều nằm ở đây, không viết lại hai lần.
 *
 * MỤC LỤC
 *   1. Từ điển tiếng Việt        — không để chữ viết tắt lọt ra bản đọc
 *   2. Hằng số nghiệp vụ
 *   3. Tiện ích chung
 *   4. Phân cấp việc phải xử lý  — luật cố định, không hỏi mô hình ngôn ngữ
 *   5. Phân tích theo chỉ tiêu   — chênh áp / nhiệt độ / độ ẩm
 *   6. Cây hệ thống → khu → cụm AHU → phòng
 *   7. Biểu đồ SVG
 * ========================================================================= */

/* ===== 1. TỪ ĐIỂN TIẾNG VIỆT ===========================================
 * Nguyên tắc: bản báo cáo cho người đọc KHÔNG được chứa chữ viết tắt kỹ thuật
 * chưa giải nghĩa. Mã gốc vẫn giữ trong phụ lục truy vết để đối chiếu hệ thống.
 * ===================================================================== */

// Loại cảm biến
const TEN_CHI_TIEU = {
  DP: 'Chênh áp',
  RH: 'Độ ẩm',
  T:  'Nhiệt độ'
};
const TEN_CHI_TIEU_DAY_DU = {
  DP: 'Chênh áp giữa các phòng',
  RH: 'Độ ẩm tương đối trong phòng',
  T:  'Nhiệt độ trong phòng'
};
// Vì sao chỉ tiêu này quan trọng — dùng làm câu dẫn đầu mỗi mục
const Y_NGHIA_CHI_TIEU = {
  DP: 'Chênh áp giữ cho không khí luôn đi từ phòng sạch hơn sang phòng kém sạch hơn. '
    + 'Tụt dưới giới hạn dưới thì dòng khí có thể đảo chiều, kéo theo nguy cơ nhiễm chéo — đây là hướng nặng nhất. '
    + 'Vượt trên giới hạn trên cũng là sai lệch: nó phá cân bằng dòng khí giữa các phòng, gây khó mở cửa '
    + 'và hao năng lượng; và nếu phòng vượt áp là phòng kém sạch hơn phòng bên cạnh thì dòng khí vẫn có '
    + 'thể đi sai chiều. Mức độ nguy hiểm tuỳ tương quan áp giữa hai phòng liền kề, nên không xếp sẵn '
    + 'là nhẹ hơn hay nặng hơn hướng tụt dưới.',
  RH: 'Độ ẩm vượt giới hạn trên kéo dài làm tăng nguy cơ phát triển vi sinh vật; '
    + 'độ ẩm quá thấp gây tích điện và ảnh hưởng thao tác.',
  T:  'Nhiệt độ ra ngoài giới hạn cho phép ảnh hưởng tới điều kiện thao tác và độ ổn định của sản phẩm.'
};
// Hướng nguy hiểm của từng chỉ tiêu (khớp với luật trong rpc_chi_so_cam_bien)
const HUONG_NGUY_HIEM = {
  DP: 'thấp hơn giới hạn dưới',
  RH: 'cao hơn giới hạn trên',
  T:  'ra ngoài cả hai phía'
};

// Truy vấn trả hai con số cho mỗi phòng: `gio_lech` là giờ ngoài giới hạn theo HƯỚNG NGUY
// HIỂM của chỉ tiêu đó, `gio_lech_nguoc` là giờ ngoài giới hạn theo hướng còn lại. Ý nghĩa
// của hai trường này ĐẢO NHAU giữa các chỉ tiêu, nên phải tra bảng chứ không
// được mặc định "gio_lech là tụt dưới".
//
// Cả hai hướng đều phải trình bày. Chênh áp vượt TRÊN giới hạn cũng là sai lệch:
// tuy không mang nguy cơ nhiễm chéo như tụt dưới, nhưng nó phá cân bằng dòng khí
// giữa các phòng, gây khó mở cửa, hao năng lượng, và ở phòng bẩn hơn thì có thể
// đẩy khí ngược sang phòng sạch hơn.
const HAI_HUONG = {
  DP: {
    chinh:      { ten: 'Tụt dưới giới hạn dưới', ngan: 'tụt dưới',
                  he_qua: 'dòng khí có thể đảo chiều — nguy cơ nhiễm chéo' },
    nguoc:      { ten: 'Vượt trên giới hạn trên', ngan: 'vượt trên',
                  he_qua: 'phá cân bằng dòng khí giữa các phòng, khó mở cửa, hao năng lượng; '
                        + 'ở phòng kém sạch hơn còn có thể đẩy khí ngược sang phòng sạch hơn' }
  },
  RH: {
    chinh:      { ten: 'Vượt trên giới hạn trên', ngan: 'vượt trên',
                  he_qua: 'nguy cơ phát triển vi sinh vật' },
    nguoc:      { ten: 'Tụt dưới giới hạn dưới', ngan: 'tụt dưới',
                  he_qua: 'tích điện, ảnh hưởng thao tác và vật liệu' }
  },
  T: {
    chinh:      { ten: 'Ra ngoài giới hạn cho phép', ngan: 'ngoài giới hạn',
                  he_qua: 'ảnh hưởng điều kiện thao tác và độ ổn định của sản phẩm' },
    nguoc:      null   // truy vấn đã gộp cả hai phía cho nhiệt độ
  }
};

// Mức cảnh báo
const TEN_MUC_CANH_BAO = {
  CRITICAL: 'nghiêm trọng',
  WARNING:  'cảnh báo',
  OK:       'đạt',
  NORMAL:   'đạt'
};

// Mức ưu tiên phòng
const TEN_UU_TIEN = {
  P1: 'Mức 1 — theo dõi đặc biệt',
  P2: 'Mức 2',
  P3: 'Mức 3'
};
const TEN_UU_TIEN_NGAN = { P1: 'Mức 1', P2: 'Mức 2', P3: 'Mức 3' };

// Trạng thái sự cố
const TEN_TRANG_THAI = {
  CHUA_XU_LY:      'Chưa xử lý',
  IPC_BAT_THUONG:  'Giám sát trong quá trình xác nhận là bất thường',
  IPC_BINH_THUONG: 'Giám sát trong quá trình xác nhận là bình thường',
  DA_KHAC_PHUC:    'Đã khắc phục',
  DONG_TU_DONG:    'Hệ thống tự đóng khi số đo trở lại trong giới hạn',
  DANG_XU_LY:      'Đang xử lý'
};

// Ngoại lệ khi thu dữ liệu — viết thành câu người vận hành hiểu được
const TEN_NGOAI_LE = {
  FMS_HTTP_LOI:      'Máy chủ giám sát báo lỗi khi hệ thống hỏi dữ liệu',
  FMS_RONG:          'Máy chủ giám sát trả lời nhưng không kèm điểm đo nào',
  FMS_LOGIN_LOI:     'Không đăng nhập được vào máy chủ giám sát',
  MAT_DU_LIEU:       'Khoảng trống không có dữ liệu',
  SENSOR_DUNG_HINH:  'Cảm biến đứng hình — giá trị không đổi bất thường'
};

// Cách một đợt ngoài giới hạn kết thúc
const TEN_KET_THUC = {
  HET_KY:      'còn đang ở ngoài giới hạn khi hết kỳ',
  TRO_LAI:     'số đo đã trở lại trong giới hạn',
  MAT_DU_LIEU: 'mất dữ liệu nên không xác định được'
};

// Kết luận độ tin cậy dữ liệu
const TEN_KET_LUAN_DU_LIEU = {
  DAY_DU:      'Dữ liệu đầy đủ',
  CO_HAN_CHE:  'Dữ liệu có hạn chế',
  KHONG_DU:    'Dữ liệu không đủ để kết luận'
};

// Ra ngoài phía nào
const TEN_HUONG = { CAO: 'vượt giới hạn trên', THAP: 'tụt dưới giới hạn dưới' };

const TEN_KY = { TUAN: 'tuần', THANG: 'tháng', QUY: 'quý' };

// Tra từ điển an toàn: không có thì trả lại nguyên văn, KHÔNG nuốt mất giá trị
function dich(tuDien, ma, macDinh) {
  if (ma == null || ma === '') return macDinh == null ? '—' : macDinh;
  const k = String(ma);
  return Object.prototype.hasOwnProperty.call(tuDien, k) ? tuDien[k] : k;
}

// Một số chuỗi do truy vấn sinh sẵn có lẫn thuật ngữ viết tắt. Dịch lại trước
// khi đưa ra bản đọc — không sửa ở tầng dữ liệu vì tầng đó còn dùng để đối chiếu.
const CUM_KY_THUAT = [
  // AI hay dùng từ cũ; đọc lẫn với tỷ lệ chênh áp nên phải ghi rõ phạm vi.
  [/Tỉ lệ tuân thủ|Tỷ lệ tuân thủ/g, 'Tỷ lệ đạt toàn bộ chỉ tiêu'],
  [/tỉ lệ tuân thủ|tỷ lệ tuân thủ/g, 'tỷ lệ đạt toàn bộ chỉ tiêu'],
  [/Giảm tuân thủ/g, 'Giảm tỷ lệ đạt'],
  [/Tỉ lệ/g, 'Tỷ lệ'],
  [/tỉ lệ/g, 'tỷ lệ'],
  [/t[íi]n hi[ệe]u SPC ngo[àa]i ki[ểe]m so[áa]t\s*\(EWMA\/CUSUM\/Nelson\)/gi,
   'tín hiệu vượt kiểm soát thống kê'],
  [/t[íi]n hi[ệe]u SPC ngo[àa]i ki[ểe]m so[áa]t/gi, 'tín hiệu vượt kiểm soát thống kê'],
  [/\bSPC\b/g, 'kiểm soát thống kê'],
  [/\bEWMA\b/g, 'trung bình trượt có trọng số'],
  [/\bCUSUM\b/g, 'tổng tích luỹ sai lệch'],
  [/\bNelson\s*\d*\b/g, 'quy tắc Nelson'],
  [/\bR²\s*=\s*/g, 'mức độ tin cậy R² '],
  [/\bMTTR\b/g, 'thời gian khắc phục trung bình'],
  [/\bOOS\b/g, 'ngoài ngưỡng'],
  [/\bDQ\b/g, 'độ đầy đủ dữ liệu'],
  // Người đọc yêu cầu không dùng chữ viết tắt: "điểm %" phải viết đủ.
  // Người đọc quen ký hiệu hơn chữ, và câu luôn kèm cả hai số gốc trong ngoặc
  // nên không sợ hiểu nhầm sang phần trăm tương đối.
  [/điểm\s+phần\s+trăm/g, 'điểm %'],   // không dùng \b: chữ có dấu không phải ký tự từ trong biểu thức JavaScript
  // Chuỗi từ truy vấn dùng dấu chấm thập phân kiểu Anh — đổi sang lối Việt.
  // Chỉ khớp khi cả hai bên đều là chữ số, nên mã phòng "C1.R19" không bị đụng.
  // Không đụng dấu chấm hàng nghìn đã viết lối Việt ("1.000 giờ" — chấm rồi đúng ba
  // chữ số rồi hết số); riêng số mở đầu bằng 0 như "0.818" luôn là thập phân (rà soát 04/09/2026).
  [/\b0\.(\d)/g, '0,$1'],
  [/(\d)\.(\d)(?!\d{2}\b)/g, '$1,$2']
];
function vietLai(s) {
  if (s == null) return '';
  let r = String(s);
  CUM_KY_THUAT.forEach(function (c) { r = r.replace(c[0], c[1]); });
  return r;
}

/* ===== 2. HẰNG SỐ NGHIỆP VỤ ============================================= */

const NGUONG_HANH_DONG   = 80;   // % thời gian trong ngưỡng — dưới mức này là không đạt
const GIO_SU_CO_CAP_A    = 24;   // sự cố mở quá số giờ này thì lên cấp A
// Luật A3 tính theo TỈ LỆ trên giờ có số đo của chính phòng: 100 giờ tuyệt đối là 13% của
// một tháng nhưng 60% của một tuần — cùng một con số, hai ý nghĩa (rà soát 04/09/2026, đợt 2).
const TI_LE_GIO_VUOT_A   = 15;   // % số giờ có số đo của phòng bị dán nhãn vượt giới hạn hành động → cấp A
const GIO_NGHIEM_TRONG_A = 100;  // CŨ, không dùng nữa — giữ export cho nơi khác còn tham chiếu
const SUT_GIAM_CAP_B     = 10;   // giảm bao nhiêu điểm % so kỳ trước thì vào cấp B
const NGOAI_LE_HE_THONG  = 100;  // số lần lỗi thu dữ liệu đủ để coi là sự cố hệ thống
const TOI_DA_CAP_A       = 7;    // trần số dòng cấp A ở phần chính
const DOT_LECH_DANG_KE   = 4;    // đợt ngoài giới hạn từ mấy giờ trở lên mới đưa vào bảng
// Dưới ngưỡng này thì bỏ hai tầng so sánh khu và cụm, đi thẳng vào từng phòng:
// chia 12 phòng cho 3 khu thì mỗi khu còn vài phòng, so sánh không nói lên điều gì
// mà vẫn tốn hai biểu đồ người đọc phải lướt qua.
const DU_PHONG_DE_SO_SANH = 20;

// Ngưỡng nghi ngờ số đo hỏng: phòng sạch không thể có nhiệt độ 0 °C hay độ ẩm 0 %.
// Không tự ý xoá khỏi dữ liệu — chỉ đánh dấu để người đọc biết mà đối chiếu.
const NGHI_LOI_DO = { T: 5, RH: 5, DP: null };   // DP có thể bằng 0 thật (mất áp hoàn toàn)

/* ===== 3. TIỆN ÍCH CHUNG ================================================ */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const so = (v, n) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(n == null ? 1 : n);
const ngayNgan = (iso) => String(iso || '').slice(8, 10) + '/' + String(iso || '').slice(5, 7);
const ngayDai  = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
const gioPhut  = (iso) => String(iso || '').slice(11, 16);

// Thời điểm ISO CÓ múi giờ ("…T08:14:12+00:00", "…Z") → giờ Việt Nam (+7), viết
// "dd/mm/yyyy hh:mm:ss" hoặc chỉ ngày. Tự cộng bù 7 giờ rồi đọc lại bằng getUTC*
// thay vì dùng Intl, vì môi trường n8n không chắc có dữ liệu múi giờ. Chuỗi không
// có múi giờ thì trả nguyên văn — không đoán (rà soát 04/09/2026).
function gioVietNam(iso, chiNgay) {
  if (!iso) return '—';
  const chuoi = String(iso);
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(chuoi)) return chiNgay ? ngayDai(chuoi) : chuoi;
  const t = Date.parse(chuoi);
  if (!isFinite(t)) return chuoi;
  const v = new Date(t + 7 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const ngay = p(v.getUTCDate()) + '/' + p(v.getUTCMonth() + 1) + '/' + v.getUTCFullYear();
  return chiNgay ? ngay
    : ngay + ' ' + p(v.getUTCHours()) + ':' + p(v.getUTCMinutes()) + ':' + p(v.getUTCSeconds());
}
// Ngày (yyyy-mm-dd) theo giờ Việt Nam, để so với mốc chốt kỳ. Chuỗi có múi giờ thì
// cộng 7 giờ rồi mới lấy ngày; chuỗi không múi giờ giữ nguyên 10 ký tự đầu (rà soát 04/09/2026).
function ngayVietNamISO(iso) {
  if (!iso) return null;
  const chuoi = String(iso);
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(chuoi)) return chuoi.slice(0, 10);
  const t = Date.parse(chuoi);
  if (!isFinite(t)) return chuoi.slice(0, 10);
  return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// Số giờ viết cho người đọc: 162 giờ → "162 giờ (6,8 ngày)"
// Không quy đổi ra ngày: phần lớn số giờ trong báo cáo là CỘNG DỒN của nhiều phòng
// (57 phòng × 31 ngày), "535,9 ngày" trong một báo cáo tháng chỉ gây hiểu lầm
// (góp ý 04/09/2026). Chỗ nào là giờ cộng dồn thì câu chữ bên cạnh phải nói rõ.
function gioDoc(g) {
  if (g == null || !isFinite(g)) return '—';
  const n = Number(g);
  return soVN(n, n % 1 ? 1 : 0) + ' giờ';
}

// Viết một con số theo lối Việt Nam: dấu phẩy ngăn phần thập phân, dấu chấm
// ngăn hàng nghìn — 12861.6 đọc rất khó, 12.861,6 thì nhìn là biết mười hai nghìn.
// Tự viết thay vì dùng Intl để không phụ thuộc vào việc môi trường chạy n8n có
// nạp đủ dữ liệu ngôn ngữ hay không.
function soVN(v, n) {
  if (v == null || !isFinite(v)) return '—';
  n = n == null ? 1 : n;
  const am = Number(v) < 0;
  const x = Math.abs(Number(v)).toFixed(n).split('.');
  const nguyen = x[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (am ? '-' : '') + nguyen + (x[1] ? ',' + x[1] : '');
}

// Viết một tỷ lệ phần trăm. Không có số thì trả dấu gạch TRỌN VẸN — nối tay
// so(v,1) + '%' sẽ cho ra "—%", một thứ vô nghĩa lọt vào bản báo cáo.
function phanTram(v, n) {
  return (v == null || !isFinite(v)) ? '—' : soVN(v, n == null ? 1 : n) + '%';
}

// Số giờ trần trụi rất khó hình dung: "12.861,6 giờ" là nhiều hay ít? Kèm thêm
// tỷ lệ trên tổng thời gian THỰC SỰ CÓ SỐ ĐO thì đọc phát biết ngay mức độ.
// Mẫu số phải là giờ có số đo, không phải giờ kỳ vọng — lấy giờ kỳ vọng thì
// những kỳ mất dữ liệu sẽ bị làm nhẹ đi một cách giả tạo.
function gioTyLe(gio, tongGioDo) {
  const g = gioDoc(gio);
  if (gio == null || !tongGioDo) return g;
  return g + ' · ' + phanTram(100 * Number(gio) / tongGioDo, 1);
}

/** Mã + tên phòng, nhưng nhiều phòng có tên trùng luôn mã (C1.PAL3) — in cả
 * hai thành "C1.PAL3 · C1.PAL3". Hàm này bỏ phần lặp. */
function tenPhongGon(ma, ten) {
  const m = String(ma || ''), t = String(ten || '').trim();
  return (!t || t === m) ? m : m + ' · ' + t;
}

function delta(nay, truoc, donVi, tangLaTot) {
  if (nay == null || truoc == null) return { chu: '—', huong: 'khong' };
  const d = nay - truoc;
  if (Math.abs(d) < 0.05) return { chu: 'không đổi', huong: 'khong' };
  const tot = tangLaTot ? d > 0 : d < 0;
  return { chu: (d > 0 ? '+' : '') + soVN(d, 1) + (donVi || ''), huong: tot ? 'tot' : 'xau' };
}

/* ===== 4. PHÂN CẤP VIỆC PHẢI XỬ LÝ =====================================
 * Cấp A: đe dọa chất lượng sản phẩm, phải xử lý trong kỳ này.
 * Cấp B: xu hướng xấu, cần theo dõi trước kỳ sau.
 * Cấp C: khảo cứu, đẩy xuống phụ lục.
 *
 * Toàn bộ do luật cố định quyết định. Mô hình ngôn ngữ KHÔNG tham gia bước này.
 * ===================================================================== */

function phanCap(d) {
  const phongTheoMa = {};
  (d.tat_ca_phong || []).forEach((p) => { phongTheoMa[p.ma_phong] = p; });

  // Tỷ lệ thời gian chênh áp TỤT DƯỚI giới hạn dưới của từng phòng. Đây là con
  // số đáng lo nhất — tụt dưới thì dòng khí có thể đảo chiều — và nó KHÁC với
  // ngưỡng hành động 80%: ngưỡng 80% gộp cả ba chỉ tiêu, còn con số này chỉ nói
  // riêng chênh áp và chỉ nói riêng hướng nguy hiểm.
  const lechDuoiDP = {};
  const gioDoDP = {};
  Object.keys(d.chuoi_cam_bien || {}).forEach(function (kh) {
    const v = kh.split('|');
    if (v[1] !== 'DP') return;
    (d.chuoi_cam_bien[kh].chuoi || []).forEach(function (x) {
      gioDoDP[v[0]] = (gioDoDP[v[0]] || 0) + (x.gio_co_dl || 0);
    });
  });
  (((d.chi_so_cam_bien || {}).DP || {}).top_phong || []).forEach(function (r) {
    const gd = gioDoDP[r.ma_phong];
    if (gd) lechDuoiDP[r.ma_phong] = 100 * (r.gio_lech || 0) / gd;
  });
  // Giờ có số đo của từng phòng, cộng mọi cảm biến mọi ngày — cùng nguồn dungCay dùng làm
  // gio_do. Là mẫu số cho luật A3 (rà soát 04/09/2026, đợt 2).
  const gioDoPhong = {};
  Object.keys(d.chuoi_cam_bien || {}).forEach(function (kh) {
    const ma = kh.split('|')[0];
    (d.chuoi_cam_bien[kh].chuoi || []).forEach(function (x) {
      gioDoPhong[ma] = (gioDoPhong[ma] || 0) + (x.gio_co_dl || 0);
    });
  });

  // Gom theo ĐỐI TƯỢNG: mỗi phòng đúng một dòng, dù trúng nhiều luật.
  const theoPhong = {};
  function ghi(maPhong, muc) {
    const p = phongTheoMa[maPhong] || {};
    const o = theoPhong[maPhong] || (theoPhong[maPhong] = {
      ma_phong: maPhong,
      ten: p.ten_phong || maPhong,
      khu: p.khu_vuc || '—',
      uu_tien: p.muc_uu_tien || 'P3',
      ahu: p.ahu || '—',
      tuan_thu: p.ty_le_tuan_thu,
      gio_nghiem_trong: p.so_gio_critical || 0,
      su_co_qua_han: 0,
      loai: [], can_cu: [], viec: [], nguon: []
    });
    if (o.loai.indexOf(muc.loai) === -1) o.loai.push(muc.loai);
    o.can_cu.push(muc.can_cu);
    if (o.viec.indexOf(muc.viec) === -1) o.viec.push(muc.viec);
    if (o.nguon.indexOf(muc.nguon) === -1) o.nguon.push(muc.nguon);
    if (muc.su_co_gio) o.su_co_qua_han = Math.max(o.su_co_qua_han, muc.su_co_gio);
  }

  /* Truy vấn trả về sự cố ĐANG MỞ TẠI LÚC CHẠY, không phải sự cố thuộc kỳ. Với
   * báo cáo tháng 08 chạy ngày 03/09 thì cả bốn sự cố còn mở đều bắt đầu từ
   * tháng 09 — nằm ngoài kỳ. Đưa chúng vào danh sách việc phải xử lý của kỳ là
   * sai phạm vi: kết quả kỳ 08 lại chứa sự việc của kỳ 09, mà số giờ kéo dài
   * cũng đo tới lúc chạy chứ không tới ngày chốt kỳ.
   * Vẫn giữ lại để báo, nhưng tách riêng và ghi rõ là ngoài kỳ. */
  const chotKy = d.den_ngay ? String(d.den_ngay).slice(0, 10) : null;
  // So theo NGÀY VIỆT NAM: bat_dau của sự cố là UTC (+00:00), lấy thô 10 ký tự đầu thì sự cố
  // mở 17:00–24:00 UTC (00:00–07:00 sáng hôm sau giờ VN) bị gán sai ngày (rà soát 04/09/2026)
  const trongKy = (s) => !chotKy || !s.bat_dau || ngayVietNamISO(s.bat_dau) <= chotKy;
  const suCoDangMo = (d.su_co && d.su_co.danh_sach_dang_mo || []);
  const suCoNgoaiKy = suCoDangMo.filter((s) => !trongKy(s))
    .sort((a, b) => (b.keo_dai_gio || 0) - (a.keo_dai_gio || 0));

  // A1. Sự cố mức nghiêm trọng còn mở quá lâu ở phòng mức 1 hoặc mức 2
  // Câu mô tả nói "mức nghiêm trọng" thì luật phải lọc đúng mức đó (rà soát 04/09/2026).
  suCoDangMo
    .filter(trongKy)
    .filter((s) => s.muc_canh_bao === 'CRITICAL')
    .filter((s) => s.keo_dai_gio >= GIO_SU_CO_CAP_A && (s.uu_tien === 'P1' || s.uu_tien === 'P2'))
    .forEach((s) => {
      ghi(s.phong, {
        loai: 'Sự cố chưa xử lý',
        su_co_gio: s.keo_dai_gio,
        // Câu ngắn, số đứng trước, giải thích sau — người quản lý lướt qua là nắm.
        can_cu: 'Sự cố số ' + s.ma_su_co + ' mức ' + dich(TEN_MUC_CANH_BAO, s.muc_canh_bao)
              + ' — ' + dich(TEN_TRANG_THAI, s.trang_thai).toLowerCase() + ', đã '
              + gioDoc(s.keo_dai_gio) + ' kể từ ' + gioVietNam(s.bat_dau, true) + '.',   // ngày VN (rà soát 04/09/2026)
        // Phân vai người dùng chốt 09/11/2026: IPC xác minh thực tế phòng, Cơ điện điều chỉnh chênh áp, Trực điều phối.
        viec: 'IPC xác minh tình trạng thực tế của phòng (cửa đóng mở). Cơ điện điều chỉnh chênh áp phòng nếu cần. '
            + 'Trực hồ sơ lô điều phối đóng sự cố.',
        nguon: 'su_co.danh_sach_dang_mo'
      });
    });

  // A2. Phòng theo dõi đặc biệt (mức 1) dưới ngưỡng hành động
  (d.tat_ca_phong || [])
    // null < 80 cho true trong JavaScript — phòng thiếu số liệu không phải phòng dưới ngưỡng (rà soát 04/09/2026)
    .filter((p) => p.muc_uu_tien === 'P1' && p.ty_le_tuan_thu != null && p.ty_le_tuan_thu < NGUONG_HANH_DONG)
    .forEach((p) => {
      ghi(p.ma_phong, {
        loai: 'Phòng theo dõi đặc biệt dưới ngưỡng',
        can_cu: 'Tỷ lệ đạt ' + phanTram(p.ty_le_tuan_thu) + ', phải đạt '
              + NGUONG_HANH_DONG + '%. '
              + (lechDuoiDP[p.ma_phong] != null
                  ? 'Chênh áp tụt dưới giới hạn ' + phanTram(lechDuoiDP[p.ma_phong])
                    + ' thời gian, đây là hướng gây nhiễm chéo. ' : '')
              + gioDoc(p.so_gio_critical) + ' vượt giới hạn hành động.',
        viec: 'IPC xác minh tình trạng thực tế của phòng (cửa đóng mở) trong khung giờ ngoài giới hạn. '
            + 'Cơ điện điều chỉnh chênh áp phòng, kiểm cụm ' + (p.ahu || 'xử lý không khí liên quan') + ': lọc, van gió, cài đặt chênh áp.',
        nguon: 'tat_ca_phong (mức ưu tiên 1)'
      });
    });

  // A3. Phòng ngoài mức 1 nhưng tỷ lệ giờ vượt giới hạn hành động quá cao.
  // Phòng không có giờ đo thì KHÔNG xét — thiếu số liệu không phải bằng 0 (rà soát 04/09/2026, đợt 2).
  (d.tat_ca_phong || [])
    .filter((p) => p.muc_uu_tien !== 'P1' && gioDoPhong[p.ma_phong]
      && 100 * (p.so_gio_critical || 0) / gioDoPhong[p.ma_phong] >= TI_LE_GIO_VUOT_A)
    .forEach((p) => {
      const gd = gioDoPhong[p.ma_phong];
      ghi(p.ma_phong, {
        loai: 'Nhiều giờ vượt giới hạn hành động',
        can_cu: 'Tỷ lệ đạt ' + phanTram(p.ty_le_tuan_thu) + '. '
              + (lechDuoiDP[p.ma_phong] != null
                  ? 'Chênh áp tụt dưới giới hạn ' + phanTram(lechDuoiDP[p.ma_phong])
                    + ' thời gian, đây là hướng gây nhiễm chéo. ' : '')
              + 'Từ ' + TI_LE_GIO_VUOT_A + '% số giờ có số đo trở lên vượt giới hạn hành động ('
              + gioDoc(p.so_gio_critical) + ' / ' + gioDoc(gd) + ', tức '
              + phanTram(100 * (p.so_gio_critical || 0) / gd) + ').',
        viec: 'IPC xác minh tình trạng thực tế của phòng (cửa đóng mở), đối chiếu lịch sản xuất xem có trùng ca không. '
            + 'Cơ điện điều chỉnh chênh áp phòng, kiểm cụm ' + (p.ahu || 'xử lý không khí liên quan') + '.',
        nguon: 'tat_ca_phong (tỷ lệ giờ vượt giới hạn hành động trên giờ có số đo)'
      });
    });

  // Xếp hạng theo THỨ TỰ TỪ ĐIỂN — giải thích được bằng một câu khi bị hỏi:
  //   mức ưu tiên phòng → có sự cố quá hạn → thiếu hụt so ngưỡng → số giờ ngoài giới hạn
  const hangUuTien = { P1: 0, P2: 1, P3: 2 };
  const thieuHut = (o) => Math.max(0, NGUONG_HANH_DONG - (o.tuan_thu == null ? NGUONG_HANH_DONG : o.tuan_thu));
  const capA = Object.keys(theoPhong).map((k) => theoPhong[k]).sort((a, b) =>
       (hangUuTien[a.uu_tien] - hangUuTien[b.uu_tien])
    || ((b.su_co_qua_han > 0 ? 1 : 0) - (a.su_co_qua_han > 0 ? 1 : 0))
    || (thieuHut(b) - thieuHut(a))
    || (b.gio_nghiem_trong - a.gio_nghiem_trong));

  // Toàn vẹn dữ liệu: hạng mục HỆ THỐNG, đứng trước cấp A và không tranh chỗ
  // với các phòng — số đo không tin được thì mọi kết luận phía dưới đều treo.
  const tc = d.do_tin_cay_du_lieu || {};
  const nl = d.ngoai_le || {};
  const tongNgoaiLe = tc.tong_ngoai_le != null ? tc.tong_ngoai_le : (nl.tong_so || 0);
  let heThong = null;
  if (tongNgoaiLe >= NGOAI_LE_HE_THONG || (tc.ket_luan && tc.ket_luan !== 'DAY_DU')) {
    const dsLoai = (tc.ngoai_le_theo_loai || nl.theo_loai || []).slice()
      .sort((a, b) => b.so_lan - a.so_lan)
      .map((t) => ({ ten: dich(TEN_NGOAI_LE, t.ma_loi || t.loai), so_lan: t.so_lan }));
    heThong = {
      ket_luan: dich(TEN_KET_LUAN_DU_LIEU, tc.ket_luan, 'Dữ liệu có hạn chế'),
      do_phu_pct: tc.do_phu_pct,
      gio_rong: tc.gio_rong,
      gio_co_du_lieu: tc.gio_co_du_lieu,
      gio_ky_vong: tc.gio_ky_vong,
      tong_ngoai_le: tongNgoaiLe,
      danh_sach: dsLoai,
      viec: 'Bộ phận công nghệ thông tin và bộ phận quản lý hệ thống toà nhà: kiểm nguồn dữ liệu '
          + 'giám sát, xác nhận các giờ trống đã được lấp đủ trước khi phát hành kỳ sau.'
    };
  }

  // Không cắt: cắt ở đây thì bản in cũng mất phòng, thư lại hứa "xem đầy đủ trong tệp đính kèm" (rà soát 04/09/2026)
  const capB = (d.phong_xau_bat_thuong || []).filter((p) => p.delta <= -SUT_GIAM_CAP_B);
  const spcXau = (d.xu_huong_dang_chu_y || []).filter((x) => x.huong === 'worsening').slice(0, 5);

  return { capA: capA.slice(0, TOI_DA_CAP_A), capA_tat_ca: capA, capA_tong: capA.length,
           heThong: heThong, capB: capB, spcXau: spcXau, suCoNgoaiKy: suCoNgoaiKy };
}

/* ===== 5. PHÂN TÍCH THEO CHỈ TIÊU ======================================
 * Ba chỉ tiêu KHÔNG cộng chéo với nhau: Pa, %RH và °C là ba thang khác nhau.
 * Mỗi chỉ tiêu được xếp hạng riêng, trong phạm vi các phòng thực sự có đo.
 * ===================================================================== */

// Bóc chuỗi theo cảm biến: khóa gốc dạng "C1.R19|DP"
function bocChuoiCamBien(d) {
  const raw = d.chuoi_cam_bien || {};
  const theoLoai = { DP: {}, RH: {}, T: {} };
  Object.keys(raw).forEach((k) => {
    const v = k.split('|');
    const maPhong = v[0], loai = v[1];
    if (!theoLoai[loai]) theoLoai[loai] = {};
    theoLoai[loai][maPhong] = raw[k];
  });
  return theoLoai;
}

// Đánh dấu điểm nghi số đo hỏng — KHÔNG xoá, chỉ gắn cờ để hiển thị khác đi
function danhDauNghiLoi(chuoi, loai) {
  const nguong = NGHI_LOI_DO[loai];
  return (chuoi || []).map((c) => {
    const nghi = nguong != null && c.min != null && c.min < nguong && c.tb != null && c.tb >= nguong;
    return Object.assign({}, c, { nghi_loi_do: !!nghi });
  });
}

// Gom các đợt ngoài giới hạn (rpc_su_kien_vuot_nguong) theo chỉ tiêu
function docSuKien(d, loai) {
  const sk = d.su_kien_vuot_nguong || {};
  return (sk.danh_sach || [])
    .filter((s) => s.loai_cam_bien === loai && (s.so_gio || 0) >= DOT_LECH_DANG_KE)
    .sort((a, b) => (b.so_gio || 0) - (a.so_gio || 0));
}

/**
 * Tổng hợp một chỉ tiêu: dùng cho cả ba mục Chênh áp / Nhiệt độ / Độ ẩm.
 * Trả về đủ thứ để dựng mục mà không phải đụng lại dữ liệu gốc.
 */
function tongHopChiTieu(d, loai) {
  const chiSo = (d.chi_so_cam_bien || {})[loai] || {};
  const chuoi = bocChuoiCamBien(d)[loai] || {};
  const phongTheoMa = {};
  (d.tat_ca_phong || []).forEach((p) => { phongTheoMa[p.ma_phong] = p; });

  // Quy hai trường của truy vấn về đúng hướng vật lý: giờ tụt dưới và giờ vượt trên.
  // Dữ liệu T cũ gộp hai phía. Chỉ mở biểu đồ hai chiều khi có dữ liệu
  // giờ thực, đối chiếu đủ từng phòng với tổng đã dùng trong báo cáo.
  const huongT = loai === 'T' && Object.prototype.hasOwnProperty.call(d, 'nhiet_do_hai_huong')
    ? d.nhiet_do_hai_huong : null;
  if (loai === 'T' && Object.prototype.hasOwnProperty.call(d, 'nhiet_do_hai_huong')) {
    for (const r of chiSo.top_phong || []) {
      const h = huongT && huongT[r.ma_phong];
      const gioDo = ((chuoi[r.ma_phong] || {}).chuoi || [])
        .reduce((tong, x) => tong + (x.gio_co_dl || 0), 0);
      if (!h || !Number.isFinite(h.gio_duoi) || !Number.isFinite(h.gio_tren)
          || h.gio_duoi < 0 || h.gio_tren < 0
          || !Number.isFinite(h.gio_do) || h.gio_do <= 0
          || h.gio_duoi + h.gio_tren > h.gio_do + 0.11
          || Math.abs(h.gio_do - gioDo) > 0.001
          || !Number.isFinite(r.gio_lech)
          || Math.abs(h.gio_duoi + h.gio_tren - r.gio_lech) > 0.051) {
        throw new Error('INVALID_TEMPERATURE_DIRECTIONS:' + r.ma_phong);
      }
    }
  }
  const hh = huongT ? {
    chinh: { ten: 'Vượt trên giới hạn trên', ngan: 'vượt trên',
      he_qua: 'nhiệt độ cao hơn dải cho phép, ảnh hưởng điều kiện thao tác và sản phẩm' },
    nguoc: { ten: 'Tụt dưới giới hạn dưới', ngan: 'tụt dưới',
      he_qua: 'nhiệt độ thấp hơn dải cho phép, ảnh hưởng điều kiện thao tác và sản phẩm' }
  } : (HAI_HUONG[loai] || {});
  const chinhLaDuoi = hh.chinh && hh.chinh.ngan === 'tụt dưới';
  const xepHang = (chiSo.top_phong || []).map((r) => {
    const gChinh = r.gio_lech || 0;
    const gNguoc = r.gio_lech_nguoc || 0;
    return Object.assign({}, r, {
      chuoi: danhDauNghiLoi((chuoi[r.ma_phong] || {}).chuoi, loai),
      ghd: (chuoi[r.ma_phong] || {}).ghd,
      ght: (chuoi[r.ma_phong] || {}).ght,
      gio_do: ((chuoi[r.ma_phong] || {}).chuoi || [])
                .reduce(function (t, x) { return t + (x.gio_co_dl || 0); }, 0),
      gio_duoi: huongT ? huongT[r.ma_phong].gio_duoi : hh.nguoc ? (chinhLaDuoi ? gChinh : gNguoc) : null,
      gio_tren: huongT ? huongT[r.ma_phong].gio_tren : hh.nguoc ? (chinhLaDuoi ? gNguoc : gChinh) : null,
      gio_lech_tong: gChinh + gNguoc
    });
  });

  // Phòng theo dõi đặc biệt (mức 1) CÓ đo chỉ tiêu này
  const dacBiet = Object.keys(chuoi)
    .filter((ma) => (phongTheoMa[ma] || {}).muc_uu_tien === 'P1')
    .map((ma) => {
      const p = phongTheoMa[ma];
      const c = chuoi[ma];
      const ds = danhDauNghiLoi(c.chuoi, loai);
      const gioNgh = ds.reduce((t, x) => t + (x.ngh || 0), 0);
      const gioCb  = ds.reduce((t, x) => t + (x.cb || 0), 0);
      const gioTong = ds.reduce((t, x) => t + (x.gio_co_dl || 0), 0);
      const xh = xepHang.filter((r) => r.ma_phong === ma)[0];
      return {
        ma_phong: ma, ten_phong: p.ten_phong, khu: p.khu_vuc, ahu: p.ahu,
        ghd: c.ghd, ght: c.ght, don_vi: chiSo.don_vi,
        chuoi: ds, gio_nghiem_trong: gioNgh, gio_canh_bao: gioCb, gio_co_du_lieu: gioTong,
        ty_le_trong_nguong: xh ? xh.ty_le_trong_nguong : null,
        gio_lech: xh ? xh.gio_lech : null,
        // Cả hai hướng, để ô từng phòng không chỉ in một phía (rà soát 04/09/2026)
        gio_duoi: xh ? xh.gio_duoi : null,
        gio_tren: xh ? xh.gio_tren : null,
        gio_lech_tong: xh ? xh.gio_lech_tong : null,
        so_dot: xh ? xh.so_dot : null,
        dot_dai_nhat: xh ? xh.dot_dai_nhat : null,
        con_lech_cuoi_ky: xh ? xh.con_lech_cuoi_ky : null
      };
    })
    .sort((a, b) => (a.ty_le_trong_nguong == null ? 999 : a.ty_le_trong_nguong)
                  - (b.ty_le_trong_nguong == null ? 999 : b.ty_le_trong_nguong));

  // Phòng cần vẽ biểu đồ chuỗi ngày: phòng theo dõi đặc biệt CỘNG các phòng ra ngoài
  // nặng nhất. Chỉ vẽ phòng mức 1 thì có chỉ tiêu chỉ còn đúng một biểu đồ, trong
  // khi tám phòng ra ngoài giới hạn nhiều hơn hẳn lại không ai nhìn thấy đường đi của số đo.
  const suKien = docSuKien(d, loai);
  const soPhongDo = Object.keys(chuoi).length;
  // Tổng thời gian có số đo của riêng chỉ tiêu này, cộng qua mọi phòng mọi ngày.
  let tongGioDo = 0;
  Object.keys(chuoi).forEach(function (ma) {
    (chuoi[ma].chuoi || []).forEach(function (x) { tongGioDo += (x.gio_co_dl || 0); });
  });
  const soPhongDat = xepHang.filter((r) => r.ty_le_trong_nguong >= NGUONG_HANH_DONG).length;

  const TOI_DA_VE = 6;
  const daCo = {};
  dacBiet.forEach(function (x) { daCo[x.ma_phong] = 1; });
  const themVe = xepHang.slice()
    .sort(function (a, b) { return (b.gio_lech_tong || 0) - (a.gio_lech_tong || 0); })
    .filter(function (r) { return !daCo[r.ma_phong] && (r.gio_lech_tong || 0) > 0; })
    .slice(0, Math.max(0, TOI_DA_VE - dacBiet.length))
    .map(function (r) {
      const c = chuoi[r.ma_phong] || {};
      const ds = danhDauNghiLoi(c.chuoi, loai);
      return {
        ma_phong: r.ma_phong, ten_phong: r.ten_phong, khu: r.khu_vuc, ahu: r.ahu,
        uu_tien: r.muc_uu_tien,
        ghd: c.ghd, ght: c.ght, don_vi: chiSo.don_vi, chuoi: ds,
        gio_nghiem_trong: ds.reduce(function (t, x) { return t + (x.ngh || 0); }, 0),
        gio_co_du_lieu: ds.reduce(function (t, x) { return t + (x.gio_co_dl || 0); }, 0),
        gio_do: r.gio_do,
        ty_le_trong_nguong: r.ty_le_trong_nguong, gio_lech: r.gio_lech,
        gio_duoi: r.gio_duoi, gio_tren: r.gio_tren, gio_lech_tong: r.gio_lech_tong,
        so_dot: r.so_dot, dot_dai_nhat: r.dot_dai_nhat, con_lech_cuoi_ky: r.con_lech_cuoi_ky
      };
    });

  return {
    loai: loai,
    ten: dich(TEN_CHI_TIEU, loai),
    ten_day_du: dich(TEN_CHI_TIEU_DAY_DU, loai),
    y_nghia: Y_NGHIA_CHI_TIEU[loai],
    huong_nguy_hiem: HUONG_NGUY_HIEM[loai],
    don_vi: chiSo.don_vi || '',
    so_phong_do: soPhongDo,
    so_phong_trong_bang: (chiSo.top_phong || []).length,
    so_phong_dat_trong_bang: soPhongDat,
    xep_hang: xepHang,
    dac_biet: dacBiet,
    them_ve: themVe,
    su_kien: suKien,
    hai_huong: hh,
    tong_gio_do: tongGioDo,
    tong_gio_lech: xepHang.reduce((t, r) => t + (r.gio_lech || 0), 0),
    tong_gio_duoi: hh.nguoc ? xepHang.reduce((t, r) => t + (r.gio_duoi || 0), 0) : null,
    tong_gio_tren: hh.nguoc ? xepHang.reduce((t, r) => t + (r.gio_tren || 0), 0) : null,
    so_phong_lech_duoi: hh.nguoc ? xepHang.filter((r) => (r.gio_duoi || 0) > 0).length : null,
    so_phong_lech_tren: hh.nguoc ? xepHang.filter((r) => (r.gio_tren || 0) > 0).length : null
  };
}

/**
 * Gom một chỉ tiêu lên cấp KHU và cấp CỤM, để đọc từ tổng thể xuống chi tiết.
 *
 * Chỉ gom những đại lượng CỘNG ĐƯỢC: số phòng, số phòng đạt, tổng giờ ngoài giới hạn.
 * KHÔNG lấy trung bình của các tỷ lệ phần trăm — mỗi phòng có số giờ đo khác
 * nhau nên trung bình cộng của các tỷ lệ là con số không bảo vệ được khi bị hỏi.
 * Thay vào đó nêu phòng kém nhất và trung vị, đều là số có thật.
 */
function gomChiTieuTheoCap(ct) {
  function trungVi(ds) {
    if (!ds.length) return null;
    const s = ds.slice().sort((a, b) => a - b);
    const g = Math.floor(s.length / 2);
    return s.length % 2 ? s[g] : (s[g - 1] + s[g]) / 2;
  }
  function gom(rows) {
    const tyLe = rows.map((r) => r.ty_le_trong_nguong).filter((v) => v != null);
    const kem = rows.slice().sort((a, b) =>
      (a.ty_le_trong_nguong == null ? 999 : a.ty_le_trong_nguong)
      - (b.ty_le_trong_nguong == null ? 999 : b.ty_le_trong_nguong))[0];
    return {
      so_phong: rows.length,
      so_phong_dat: rows.filter((r) => r.ty_le_trong_nguong >= NGUONG_HANH_DONG).length,
      tong_gio_lech: rows.reduce((t, r) => t + (r.gio_lech || 0), 0),
      tong_gio_duoi: rows.reduce((t, r) => t + (r.gio_duoi || 0), 0),
      tong_gio_tren: rows.reduce((t, r) => t + (r.gio_tren || 0), 0),
      tong_gio_do:   rows.reduce((t, r) => t + (r.gio_do || 0), 0),
      trung_vi: trungVi(tyLe),
      kem_nhat: kem || null,
      so_con_lech: rows.filter((r) => r.con_lech_cuoi_ky).length
    };
  }

  const theoKhu = {}, theoCum = {};
  (ct.xep_hang || []).forEach((r) => {
    (theoKhu[r.khu_vuc] || (theoKhu[r.khu_vuc] = [])).push(r);
    const k = (r.khu_vuc || '—') + ' | ' + (r.ahu || '—');
    (theoCum[k] || (theoCum[k] = [])).push(r);
  });

  // Xếp theo TỈ LỆ thời gian ngoài giới hạn, không theo số giờ cộng dồn — cùng lý do khi vẽ:
  // nhóm đông phòng luôn nhiều giờ hơn dù chất lượng có khi tốt hơn.
  // Nhiệt độ không tách hai hướng (cả hai bằng 0) thì lấy tổng giờ ngoài dải, nếu không
  // mọi nhóm đều nặng 0 và phép xếp không làm gì (rà soát 04/09/2026)
  const nang = (x) => {
    const g = (x.tong_gio_duoi + x.tong_gio_tren) || (x.tong_gio_lech || 0);
    return x.tong_gio_do ? g / x.tong_gio_do : g;
  };
  const khu = Object.keys(theoKhu).map((k) => Object.assign({ khu: k }, gom(theoKhu[k])))
    .sort((a, b) => nang(b) - nang(a));
  const cum = Object.keys(theoCum).map((k) => {
    const v = k.split(' | ');
    return Object.assign({ khu: v[0], ahu: v[1], nhan: v[1] + ' (khu ' + v[0] + ')' }, gom(theoCum[k]));
  }).sort((a, b) => nang(b) - nang(a));

  return { khu: khu, cum: cum };
}

/* ===== 6. CÂY HỆ THỐNG → KHU → CỤM AHU → PHÒNG =========================
 * Trình bày từ lớn tới nhỏ: toàn nhà máy, rồi so sánh các khu, trong mỗi khu
 * so sánh các cụm xử lý không khí, trong mỗi cụm liệt kê phòng.
 * ===================================================================== */

function dungCay(d) {
  // Giờ thực sự có số đo của từng phòng, cộng qua mọi chỉ tiêu và mọi ngày —
  // dùng làm mẫu số khi viết tỷ lệ, thay vì lấy giờ kỳ vọng.
  const gioDoPhong = {};
  Object.keys(d.chuoi_cam_bien || {}).forEach(function (kh) {
    const ma = kh.split('|')[0];
    (d.chuoi_cam_bien[kh].chuoi || []).forEach(function (x) {
      gioDoPhong[ma] = (gioDoPhong[ma] || 0) + (x.gio_co_dl || 0);
    });
  });
  const theoKhu = ((d.xu_huong || {}).theo_khu || []);
  const theoAhu = ((d.xu_huong || {}).theo_ahu || []);
  const ahuTheoTen = {};
  theoAhu.forEach((a) => { ahuTheoTen[a.ahu] = a; });

  const gom = {};
  (d.tat_ca_phong || []).forEach((p) => {
    const khu = p.khu_vuc || '—', ahu = p.ahu || '(chưa gán cụm)';
    const k = gom[khu] || (gom[khu] = { khu: khu, ten_khu: khu, cum: {}, so_phong: 0 });
    const c = k.cum[ahu] || (k.cum[ahu] = { ahu: ahu, phong: [] });
    c.phong.push(p);
    k.so_phong++;
  });

  const cay = Object.keys(gom).map((khu) => {
    const k = gom[khu];
    const tt = theoKhu.filter((x) => x.khu_vuc === khu)[0] || {};
    const cum = Object.keys(k.cum).map((ahu) => {
      const c = k.cum[ahu];
      const a = ahuTheoTen[ahu] || {};
      const phong = c.phong.slice().sort((x, y) => x.ty_le_tuan_thu - y.ty_le_tuan_thu);
      return {
        ahu: ahu,
        ty_le_tb: a.ty_le_tb,
        chuoi: a.chuoi || [],
        so_phong: phong.length,
        so_phong_dat: phong.filter((p) => p.ty_le_tuan_thu >= NGUONG_HANH_DONG).length,
        so_phong_dac_biet: phong.filter((p) => p.muc_uu_tien === 'P1').length,
        gio_nghiem_trong: phong.reduce((t, p) => t + (p.so_gio_critical || 0), 0),
        gio_do: phong.reduce((t, p) => t + (gioDoPhong[p.ma_phong] || 0), 0),
        phong: phong
      };
    }).sort((x, y) => (x.ty_le_tb == null ? 999 : x.ty_le_tb) - (y.ty_le_tb == null ? 999 : y.ty_le_tb));

    return {
      khu: khu,
      ty_le_tb: tt.ty_le_tb,
      chuoi: tt.chuoi || [],
      so_phong: k.so_phong,
      so_phong_dat: cum.reduce((t, c) => t + c.so_phong_dat, 0),
      so_cum: cum.length,
      gio_nghiem_trong: cum.reduce((t, c) => t + c.gio_nghiem_trong, 0),
      gio_do: cum.reduce((t, c) => t + c.gio_do, 0),
      cum: cum
    };
  }).sort((a, b) => (a.ty_le_tb == null ? 999 : a.ty_le_tb) - (b.ty_le_tb == null ? 999 : b.ty_le_tb));

  return cay;
}

/* ===== 7. BIỂU ĐỒ SVG ==================================================
 * Bảng màu đã qua scripts/validate_palette.js của skill dataviz:
 *   · nhấn #1D4ED8 với vượt ngưỡng #DC2626 — cách nhau ΔE 28.0 dưới mắt mù màu
 *   · thang nghiêm trọng một tông #F87171 → #DC2626 → #7F1D1D — đạt toàn bộ
 * Nguyên tắc: CHỈ tô màu chỗ bất thường; đạt ngưỡng thì để trung tính.
 * Mọi chỗ có màu đều kèm số hoặc chữ, không bao giờ chỉ dựa vào màu.
 * ===================================================================== */

const MAU = {
  muc: '#111820', muc2: '#3B4652', mo: '#6B7686', nhat: '#9AA6B2',
  vien: '#E4E9EF', vien2: '#F1F4F8', giay: '#FFFFFF', nen: '#FAFAF9',
  nhan: '#1D4ED8', nhanNhat: '#DBEAFE',
  cap1: '#F87171', cap2: '#DC2626', cap3: '#7F1D1D',
  dat: '#E7E5E4',
  // Hai phía ra ngoài giới hạn — cặp đã qua kiểm định: ΔE 30.9 dưới mắt mù màu đỏ-lục.
  // Tím dùng cho 'vượt trên' để không lẫn với xanh nhấn của đường dữ liệu.
  lechDuoi: '#DC2626', lechTren: '#7C3AED'
};

function mauTheoTyLe(v) {
  if (v == null) return '#F4F4F5';
  if (v >= NGUONG_HANH_DONG) return '#FFFFFF';
  if (v >= 50) return MAU.cap1;
  if (v >= 20) return MAU.cap2;
  return MAU.cap3;
}

// Bản đồ phòng × ngày có gần 900 ô. Lặp fill/stroke/rx trên từng ô làm tệp phình
// hơn 100 KB, nên mỗi mức là một lớp CSS, ô chỉ mang toạ độ và tên lớp.
function lopTheoTyLe(v) {
  if (v == null) return 'k0';
  if (v >= NGUONG_HANH_DONG) return 'k1';
  if (v >= 50) return 'k2';
  if (v >= 20) return 'k3';
  return 'k4';
}
const CSS_BAN_DO =
  '.o-bd rect{rx:2;stroke:' + MAU.vien + ';stroke-width:.6}'
  + '.o-bd .k0{fill:#F4F4F5}.o-bd .k1{fill:#FFF}'
  + '.o-bd .k2{fill:' + MAU.cap1 + '}.o-bd .k3{fill:' + MAU.cap2 + '}.o-bd .k4{fill:' + MAU.cap3 + '}';

/**
 * Tóm tắt một chuỗi ngày thành một câu ngắn cho phần chú giải khi rê chuột.
 * Liệt kê đủ mọi ngày làm tệp phình rất nhanh (một kỳ tháng có 29 điểm, nhân với
 * hơn trăm biểu đồ nhỏ), mà người đọc cũng không đọc hết dãy số đó.
 */
function tomTatChuoi(chuoi) {
  const ds = (chuoi || []).filter((c) => c.ty_le != null);
  if (!ds.length) return 'không có số đo';
  const dau = ds[0], cuoi = ds[ds.length - 1];
  let thap = ds[0];
  ds.forEach((c) => { if (c.ty_le < thap.ty_le) thap = c; });
  const s1 = ngayNgan(dau.ngay) + ': ' + phanTram(dau.ty_le, 0) + ' → ' + ngayNgan(cuoi.ngay) + ': '
           + phanTram(cuoi.ty_le, 0);
  return thap === dau || thap === cuoi ? s1
    : s1 + '; thấp nhất ' + phanTram(thap.ty_le, 0) + ' ngày ' + ngayNgan(thap.ngay);
}

/** Sparkline đặt trong ô bảng — có mốc ngưỡng hành động. */
function svgSpark(chuoi, rong, cao) {
  const w = rong || 96, h = cao || 24;
  const pts = (chuoi || []).map((c) => c.ty_le);
  if (pts.length < 2) return '<span class="mo">—</span>';
  const x = (i) => (i / (pts.length - 1)) * (w - 2) + 1;
  const y = (v) => h - 2 - (Math.max(0, Math.min(100, v)) / 100) * (h - 4);
  const dd = pts.map((v, i) => (i ? 'L' : 'M') + Math.round(x(i)) + ' ' + Math.round(y(v))).join(' ');
  const cuoi = pts[pts.length - 1];
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '"'
    + ' role="img" aria-label="Diễn biến trong kỳ, ngày cuối ' + soVN(cuoi, 1) + ' phần trăm">'
    + '<title>' + tomTatChuoi(chuoi) + '</title>'
    + '<line x1="1" x2="' + (w - 1) + '" y1="' + Math.round(y(NGUONG_HANH_DONG)) + '" y2="' + Math.round(y(NGUONG_HANH_DONG))
    + '" stroke="' + MAU.nhat + '" stroke-width="1" stroke-dasharray="2 2"/>'
    + '<path d="' + dd + '" fill="none" stroke="' + MAU.nhan + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>'
    + '<circle cx="' + Math.round(x(pts.length - 1)) + '" cy="' + Math.round(y(cuoi)) + '" r="2.2" fill="'
    + (cuoi < NGUONG_HANH_DONG ? MAU.cap2 : MAU.nhan) + '"/></svg>';
}

/** Đường tỷ lệ trong ngưỡng theo ngày, tô phần còn thiếu so với ngưỡng hành động. */
function svgDuongNgay(chuoi, nhan) {
  const W = 760, H = 190, L = 42, R = 14, T = 14, B = 26;
  const pts = chuoi || [];
  if (pts.length < 2) return '<p class="mo">Không đủ điểm để vẽ.</p>';
  const iw = W - L - R, ih = H - T - B;
  const buoc = Math.max(1, Math.ceil(pts.length / 12));   // thưa nhãn khi kỳ dài
  const x = (i) => L + (i / (pts.length - 1)) * iw;
  const y = (v) => T + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const duong = pts.map((p, i) => (i ? 'L' : 'M') + so(x(i), 1) + ' ' + so(y(p.ty_le), 1)).join(' ');
  const vung = duong + ' L' + so(x(pts.length - 1), 1) + ' ' + so(y(NGUONG_HANH_DONG), 1)
             + ' L' + so(x(0), 1) + ' ' + so(y(NGUONG_HANH_DONG), 1) + ' Z';
  let g = '';
  [0, 20, 40, 60, 80, 100].forEach((v) => {
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + so(y(v), 1) + '" y2="' + so(y(v), 1)
       + '" stroke="' + MAU.vien2 + '"/>'
       + '<text x="' + (L - 8) + '" y="' + so(y(v) + 3.5, 1) + '" text-anchor="end" class="svg-truc">' + v + '</text>';
  });
  let diem = '';
  pts.forEach((p, i) => {
    diem += '<circle cx="' + so(x(i), 1) + '" cy="' + so(y(p.ty_le), 1) + '" r="'
         + (pts.length > 14 ? 2.2 : 3.4) + '" fill="' + MAU.nhan + '" stroke="#fff" stroke-width="1.2">'
         + '<title>' + ngayNgan(p.ngay) + ': ' + phanTram(p.ty_le) + '</title></circle>';
    if (i % buoc === 0 || (i === pts.length - 1 && i % buoc >= buoc / 2)) {
      diem += '<text x="' + so(x(i), 1) + '" y="' + (H - 8) + '" text-anchor="middle" class="svg-truc">'
            + ngayNgan(p.ngay) + '</text>';
    }
  });
  const dau = pts[0], cuoi = pts[pts.length - 1];
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img" aria-label="' + esc(nhan || '') + '">'
    + g + '<path d="' + vung + '" fill="' + MAU.cap1 + '" fill-opacity="0.14"/>'
    + '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + so(y(NGUONG_HANH_DONG), 1) + '" y2="'
    + so(y(NGUONG_HANH_DONG), 1) + '" stroke="' + MAU.cap2 + '" stroke-width="1.4" stroke-dasharray="5 3"/>'
    + '<text x="' + (W - R) + '" y="' + so(y(NGUONG_HANH_DONG) - 6, 1)
    + '" text-anchor="end" class="svg-nhan-nguong">ngưỡng hành động ' + NGUONG_HANH_DONG + '%</text>'
    + '<path d="' + duong + '" fill="none" stroke="' + MAU.nhan + '" stroke-width="2" stroke-linejoin="round"/>'
    + diem
    + '<text x="' + so(x(0) + 6, 1) + '" y="' + so(y(dau.ty_le) - 10, 1) + '" class="svg-nhan">' + phanTram(dau.ty_le) + '</text>'
    + '<text x="' + so(x(pts.length - 1) - 6, 1) + '" y="' + so(y(cuoi.ty_le) - 10, 1)
    + '" text-anchor="end" class="svg-nhan">' + phanTram(cuoi.ty_le) + '</text></svg>';
}

/**
 * Biểu đồ dải giới hạn — biểu đồ quan trọng nhất của mục chênh áp.
 * Vẽ dải cho phép (giới hạn dưới → giới hạn trên) làm nền, dải thấp nhất–cao nhất
 * mỗi ngày, và đường trung bình. Người đọc thấy ngay số đo nằm trong hay ngoài dải.
 */
function svgDaiGioiHan(o) {
  const pts = (o.chuoi || []).filter((c) => c.tb != null);
  if (pts.length < 2) return '<p class="mo">Không đủ điểm để vẽ.</p>';
  const W = 700, H = 168, L = 46, R = 62, T = 12, B = 24;
  const iw = W - L - R, ih = H - T - B;

  let lo = Infinity, hi = -Infinity;
  pts.forEach((c) => {
    [c.tb, c.min, c.max].forEach((v) => {
      if (v != null && isFinite(v) && !(c.nghi_loi_do && v === c.min)) {
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
    });
  });
  if (o.ghd != null) lo = Math.min(lo, o.ghd);
  if (o.ght != null) hi = Math.max(hi, o.ght);
  if (!isFinite(lo) || !isFinite(hi)) return '<p class="mo">Không đủ điểm để vẽ.</p>';
  const dem = (hi - lo) * 0.12 || 1;
  lo -= dem; hi += dem;

  const buoc = Math.max(1, Math.ceil(pts.length / 12));
  const x = (i) => L + (i / (pts.length - 1)) * iw;
  const y = (v) => T + ih - ((v - lo) / (hi - lo)) * ih;

  // dải cho phép
  let nen = '';
  if (o.ghd != null && o.ght != null) {
    nen = '<rect x="' + L + '" y="' + so(y(o.ght), 1) + '" width="' + iw + '" height="'
        + so(Math.max(0, y(o.ghd) - y(o.ght)), 1) + '" fill="' + MAU.nhanNhat + '" fill-opacity="0.55"/>'
      + '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + so(y(o.ghd), 1) + '" y2="' + so(y(o.ghd), 1)
      + '" stroke="' + MAU.nhan + '" stroke-width="1.2" stroke-dasharray="4 3"/>'
      + '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + so(y(o.ght), 1) + '" y2="' + so(y(o.ght), 1)
      + '" stroke="' + MAU.nhan + '" stroke-width="1.2" stroke-dasharray="4 3"/>'
      + '<text x="' + (W - R + 6) + '" y="' + so(y(o.ght) + 4, 1) + '" class="svg-nhan-gh">trên ' + soVN(o.ght, 1) + '</text>'
      + '<text x="' + (W - R + 6) + '" y="' + so(y(o.ghd) + 4, 1) + '" class="svg-nhan-gh">dưới ' + soVN(o.ghd, 1) + '</text>';
  }
  // vạch trục
  let truc = '';
  const mocs = [lo + (hi - lo) * 0.05, (lo + hi) / 2, hi - (hi - lo) * 0.05];
  mocs.forEach((v) => {
    truc += '<text x="' + (L - 8) + '" y="' + so(y(v) + 3.5, 1) + '" text-anchor="end" class="svg-truc">'
          + soVN(v, 1) + '</text>';
  });

  // dải thấp nhất–cao nhất mỗi ngày
  // Mỗi ngày một vạch dọc, nhưng gom hết vào MỘT <path> thay vì mỗi ngày một thẻ
  // <line> — cùng hình ảnh, mà kỳ tháng bớt được vài chục thẻ trên mỗi biểu đồ.
  let dDai = '';
  pts.forEach((c, i) => {
    if (c.min == null || c.max == null) return;
    const minVe = c.nghi_loi_do ? c.tb : c.min;   // điểm nghi lỗi đo thì không kéo dải xuống
    dDai += 'M' + so(x(i), 1) + ' ' + so(y(c.max), 1) + 'V' + so(y(minVe), 1);
  });
  const dai = dDai
    ? '<path d="' + dDai + '" stroke="' + MAU.nhat + '" stroke-width="' + (pts.length > 20 ? 2 : 4)
      + '" stroke-linecap="round" opacity="0.5" fill="none"/>'
    : '';

  const duong = pts.map((c, i) => (i ? 'L' : 'M') + so(x(i), 1) + ' ' + so(y(c.tb), 1)).join(' ');
  let diem = '', nhanNgay = '';
  pts.forEach((c, i) => {
    const ngoai = (o.ghd != null && c.tb < o.ghd) || (o.ght != null && c.tb > o.ght);
    diem += '<circle cx="' + so(x(i), 1) + '" cy="' + so(y(c.tb), 1) + '" r="'
         + (pts.length > 20 ? 2.4 : 3.6) + '" fill="' + (ngoai ? MAU.cap2 : MAU.nhan)
         + '" stroke="#fff" stroke-width="1.2"><title>' + ngayNgan(c.ngay) + ': ' + soVN(c.tb, 1)
         + ' (' + soVN(c.min, 1) + '–' + soVN(c.max, 1) + ')' + esc(o.don_vi ? ' ' + o.don_vi : '')
         + (c.ngh ? ', ' + c.ngh + 'h vượt giới hạn hành động' : '')
         + (c.nghi_loi_do ? ', nghi lỗi đo' : '') + '</title></circle>';
    if (c.nghi_loi_do) {
      diem += '<circle cx="' + so(x(i), 1) + '" cy="' + so(y(c.min), 1) + '" r="2.6" fill="#fff" stroke="'
           + MAU.mo + '" stroke-width="1.2" stroke-dasharray="1.5 1.5"/>';
    }
    if (i % buoc === 0 || (i === pts.length - 1 && i % buoc >= buoc / 2)) {
      nhanNgay += '<text x="' + so(x(i), 1) + '" y="' + (H - 7) + '" text-anchor="middle" class="svg-truc">'
                + ngayNgan(c.ngay) + '</text>';
    }
  });

  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img" aria-label="'
    + esc((o.ten_phong || o.ma_phong || '') + ' — ' + (o.don_vi || '')) + '">'
    + nen + truc + dai
    + '<path d="' + duong + '" fill="none" stroke="' + MAU.nhan + '" stroke-width="1.8" stroke-linejoin="round"/>'
    + diem + nhanNgay + '</svg>';
}

/** Thanh ngang xếp hạng — dùng cho bảng phòng ra ngoài giới hạn nhiều nhất theo từng chỉ tiêu. */
function svgThanhXepHang(rows, khoaGiaTri, donVi, nguocDau) {
  if (!rows || !rows.length) return '';
  // Vẽ theo tỷ lệ trên giờ có số đo của chính phòng đó: phòng mất dữ liệu vài
  // ngày sẽ có ít giờ ngoài giới hạn hơn dù thực tế ra ngoài giới hạn nhiều hơn.
  const coTyLe = rows.every((r) => r.gio_do);
  const lay = (r) => coTyLe ? 100 * Math.abs(r[khoaGiaTri] || 0) / r.gio_do : Math.abs(r[khoaGiaTri] || 0);
  const W = 700, hangCao = 22, L = 208, R = 66, T = 6;
  const H = T + rows.length * hangCao + 6;
  const iw = W - L - R;
  const max = Math.max.apply(null, rows.map(lay)) || 1;
  let s = '';
  rows.forEach((r, i) => {
    const v = lay(r);
    const gio = Math.abs(r[khoaGiaTri] || 0);
    const w = (v / max) * iw;
    const cy = T + i * hangCao;
    const dat = nguocDau ? (r.ty_le_trong_nguong >= NGUONG_HANH_DONG) : false;
    s += '<g><title>' + esc(tenPhongGon(r.ma_phong, r.ten_phong)) + ' — '
      + (coTyLe ? phanTram(v) + ' thời gian có số đo (' + soVN(gio, 1) + ' giờ)' : soVN(gio, 1) + ' ' + esc(donVi || ''))
      + (r.ty_le_trong_nguong != null ? ', tỷ lệ đạt ' + phanTram(r.ty_le_trong_nguong) : '') + '</title>'
      + '<text x="0" y="' + (cy + 15) + '" class="svg-hang">'
      + esc(tenPhongGon(r.ma_phong, String(r.ten_phong || '').slice(0, 20))) + '</text>'
      + '<rect x="' + L + '" y="' + (cy + 5) + '" width="' + so(Math.max(2, w), 1) + '" height="12" rx="3" fill="'
      + (dat ? MAU.dat : (v / max > 0.66 ? MAU.cap3 : v / max > 0.33 ? MAU.cap2 : MAU.cap1)) + '"/>'
      + '<text x="' + (L + Math.max(2, w) + 7) + '" y="' + (cy + 15) + '" class="svg-nhan">'
      + (coTyLe ? phanTram(v) : soVN(gio, 1)) + '</text>'
      + '</g>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img" aria-label="Xếp hạng phòng">' + s + '</svg>';
}

/**
 * So sánh cấp trên (khu hoặc cụm) cho MỘT chỉ tiêu.
 * Độ dài thanh là tổng giờ ngoài giới hạn — đại lượng cộng được. Bên phải ghi số phòng
 * đạt trên tổng, để người đọc thấy ngay "cả cụm hỏng" hay "một phòng hỏng".
 */
function svgSoSanhCap(rows, khoaNhan) {
  if (!rows || !rows.length) return '';
  // Cột cố định: tên | thanh | tỷ lệ | số phòng. Cột số phòng có hai dòng,
  // nên tỷ lệ ở cuối thanh dài không thể đè phần trạng thái của nhóm.
  const W = 780, hangCao = 48, Lx = 170, cotTyLe = 510, T = 6;
  const H = T + rows.length * hangCao + 6;
  const iw = cotTyLe - Lx - 14;
  const coTyLe = rows.every((r) => r.tong_gio_do);
  const lay = (r) => coTyLe ? 100 * (r.tong_gio_lech || 0) / r.tong_gio_do : (r.tong_gio_lech || 0);
  const max = Math.max.apply(null, rows.map(lay)) || 1;
  const tachNhan = function (nhan) {
    const tu = String(nhan == null ? '' : nhan).split(/\s+/);
    const dong = ['', ''];
    tu.forEach(function (x) {
      const i = dong[0].length + x.length + 1 <= 23 || !dong[0] ? 0 : 1;
      dong[i] += (dong[i] ? ' ' : '') + x;
    });
    return dong;
  };
  let s = '';
  rows.forEach((r, i) => {
    const v = lay(r);
    const gio = r.tong_gio_lech || 0;
    const w = Math.max(2, (v / max) * iw);
    const cy = T + i * hangCao;
    const nhan = tachNhan(r[khoaNhan]);
    const heo = r.so_phong ? (r.so_phong - r.so_phong_dat) / r.so_phong : 0;
    const mau = heo >= 0.8 ? MAU.cap3 : heo >= 0.4 ? MAU.cap2 : heo > 0 ? MAU.cap1 : MAU.dat;
    s += '<g><title>' + esc(r[khoaNhan]) + ' — ngoài giới hạn '
      + (coTyLe ? phanTram(v) + ' thời gian có số đo (' + soVN(gio, 0) + ' giờ)' : soVN(gio, 1) + ' giờ') + ', '
      + (coTyLe ? 'tỷ lệ tính trên ' + soVN(r.tong_gio_do, 0) + ' giờ có số đo, ' : '')
      + r.so_phong_dat + '/' + r.so_phong + ' phòng đạt ngưỡng'
      + (r.trung_vi != null ? ', trung vị tỷ lệ đạt ' + phanTram(r.trung_vi) : '')
      + (r.kem_nhat ? ', kém nhất ' + r.kem_nhat.ma_phong + ' ' + phanTram(r.kem_nhat.ty_le_trong_nguong) : '')
      + '</title>'
      + '<text x="0" y="' + (cy + 14) + '" class="svg-hang"><tspan x="0">' + esc(nhan[0]) + '</tspan>'
      + (nhan[1] ? '<tspan x="0" dy="21">' + esc(nhan[1]) + '</tspan>' : '') + '</text>'
      + '<rect x="' + Lx + '" y="' + (cy + 10) + '" width="' + so(w, 1) + '" height="13" rx="3" fill="' + mau + '"/>'
      + '<text x="' + cotTyLe + '" y="' + (cy + 21) + '" class="svg-nhan">'
      + (coTyLe ? phanTram(v) : soVN(gio, 0) + ' giờ') + '</text>'
      + '<text x="' + W + '" y="' + (cy + 13) + '" text-anchor="end" class="svg-hang">'
      + r.so_phong_dat + '/' + r.so_phong + ' phòng đạt</text>'
      + (r.so_con_lech ? '<text x="' + W + '" y="' + (cy + 35) + '" text-anchor="end" class="svg-hang">'
          + r.so_con_lech + ' còn ngoài giới hạn</text>' : '') + '</g>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img" aria-label="So sánh tổng giờ ngoài giới hạn">'
    + s + '</svg>';
}

/**
 * Thanh hai chiều: trục ở giữa, bên trái là giờ TỤT DƯỚI giới hạn dưới,
 * bên phải là giờ VƯỢT TRÊN giới hạn trên. Hai bên dùng hai màu khác hẳn nhau
 * (đã kiểm định ΔE 30.9 dưới mắt mù màu) và đều có số ghi kèm.
 *
 * Dùng thang chung cho cả hai bên để so sánh được độ nặng giữa hai hướng.
 */
function svgThanhHaiChieu(rows, khoaNhan, khoaDuoi, khoaTren) {
  const ds = (rows || []).filter((r) => (r[khoaDuoi] || 0) > 0 || (r[khoaTren] || 0) > 0);
  if (!ds.length) return '<p class="mo">Kỳ này không có giờ ngoài giới hạn nào theo cả hai hướng.</p>';
  const coSoPhong = ds.some((r) => r.so_phong != null);

  // Độ dài thanh vẽ theo TỈ LỆ, không theo số giờ cộng dồn. Khu C1 có 37 phòng
  // còn khu Q2 có 9 phòng: so bằng số giờ tuyệt đối thì khu đông phòng luôn thua
  // dù chất lượng có khi còn tốt hơn. Số giờ vẫn xem được khi rê chuột.
  const coTyLe = ds.every((r) => r.tong_gio_do);
  const gt = (r, kh) => coTyLe ? 100 * (r[kh] || 0) / r.tong_gio_do : (r[kh] || 0);
  // Bố cục cột cố định: [tên] [số trái] [thanh trái | thanh phải] [số phải] [phòng đạt].
  // Trước đây số đặt ngay sau đầu thanh nên thanh dài là số đè lên cột "phòng đạt"
  // (góp ý 04/09/2026). Nay số nằm trong cột riêng, thanh chỉ chạy trong vùng của nó.
  const W = 780, hangCao = 26, Lx = 150, colSo = 50, R = coSoPhong ? 196 : 8, T = 22;
  const H = T + ds.length * hangCao + 8;
  const nua = Math.floor((W - Lx - 2 * colSo - R) / 2);
  const giua = Lx + colSo + nua;
  const max = Math.max.apply(null, ds.map((r) => Math.max(gt(r, khoaDuoi), gt(r, khoaTren)))) || 1;
  const rong = (v) => Math.max(0, (v / max) * (nua - 4));

  let s = '<text x="' + (giua - 8) + '" y="12" text-anchor="end" class="svg-nhan-duoi">← tụt dưới giới hạn dưới</text>'
        + '<text x="' + (giua + 8) + '" y="12" class="svg-nhan-tren">vượt trên giới hạn trên →</text>'
        + '<line x1="' + giua + '" x2="' + giua + '" y1="' + (T - 4) + '" y2="' + (T + ds.length * hangCao)
        + '" stroke="' + MAU.muc2 + '" stroke-width="1"/>';
  ds.forEach((r, i) => {
    const d = gt(r, khoaDuoi) || 0, t = gt(r, khoaTren) || 0;
    const gioD = r[khoaDuoi] || 0, gioT = r[khoaTren] || 0;
    const viet = (v, gio) => coTyLe ? phanTram(v) : soVN(gio, 0);
    const cy = T + i * hangCao;
    s += '<g><title>' + esc(r[khoaNhan]) + ' — tụt dưới ' + viet(d, gioD) + ' ('
      + soVN(gioD, 0) + ' giờ), vượt trên ' + viet(t, gioT) + ' (' + soVN(gioT, 0) + ' giờ)'
      + (coTyLe ? '; tỷ lệ tính trên ' + soVN(r.tong_gio_do, 0) + ' giờ có số đo của nhóm' : '') + '</title>'
      + '<text x="0" y="' + (cy + 16) + '" class="svg-hang">' + esc(r[khoaNhan]) + '</text>'
      + (d > 0
          ? '<rect x="' + so(giua - rong(d), 1) + '" y="' + (cy + 5) + '" width="' + so(rong(d), 1)
            + '" height="13" rx="2" fill="' + MAU.lechDuoi + '"/>'
            + '<text x="' + (Lx + colSo - 8) + '" y="' + (cy + 16)
            + '" text-anchor="end" class="svg-nhan">' + viet(d, gioD) + '</text>' : '')
      + (t > 0
          ? '<rect x="' + giua + '" y="' + (cy + 5) + '" width="' + so(rong(t), 1)
            + '" height="13" rx="2" fill="' + MAU.lechTren + '"/>'
            + '<text x="' + (giua + nua + 8) + '" y="' + (cy + 16) + '" class="svg-nhan">'
            + viet(t, gioT) + '</text>' : '')
      + (coSoPhong && r.so_phong != null
          ? '<text x="' + W + '" y="' + (cy + 16) + '" text-anchor="end" class="svg-hang">'
            + r.so_phong_dat + '/' + r.so_phong + ' đạt'
            + (r.so_con_lech ? ' · ' + r.so_con_lech + ' ngoài giới hạn' : '') + '</text>'
          : '')
      + '</g>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img"'
    + ' aria-label="Số giờ ngoài giới hạn theo hai hướng">' + s + '</svg>'
    + '<p class="chu-thich">'
    + (coTyLe
        ? 'Độ dài thanh và con số là tỷ lệ thời gian ngoài giới hạn trên tổng thời gian có số đo của chính nhóm đó, '
          + 'nên khu ít phòng và khu nhiều phòng so được với nhau. Số giờ cộng dồn xem khi rê chuột.'
        : 'Đơn vị: giờ, cộng dồn các phòng trong nhóm.')
    + ' Hai bên dùng chung một thang nên so được độ nặng giữa hai hướng.</p>';
}

/**
 * Xu hướng dài: chuỗi ngày đã đo nối tiếp bằng phần ngoại suy.
 * Hai phần vẽ khác nhau — đã đo là đường liền, ngoại suy là đường đứt kèm dải
 * dao động — để không ai nhầm số dự đoán với số đã đo.
 */
function svgXuHuongDai(chuoi, duBao) {
  const ds = (chuoi || []).filter(function (c) { return c.y != null; });
  if (ds.length < 3) return '<p class="mo">Chưa đủ chuỗi ngày để vẽ xu hướng dài.</p>';
  const db = (duBao || []).filter(function (c) { return c.gia_tri != null; });
  const W = 760, H = 190, Lx = 42, R = 14, T = 14, B = 26;
  const iw = W - Lx - R, ih = H - T - B;
  const n = ds.length + db.length;
  const x = (i) => Lx + (i / (n - 1)) * iw;
  const y = (v) => T + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;

  let g = '';
  [0, 20, 40, 60, 80, 100].forEach(function (v) {
    g += '<line x1="' + Lx + '" x2="' + (W - R) + '" y1="' + so(y(v), 1) + '" y2="' + so(y(v), 1)
       + '" stroke="' + MAU.vien2 + '"/>'
       + '<text x="' + (Lx - 8) + '" y="' + so(y(v) + 3.5, 1) + '" text-anchor="end" class="svg-truc">'
       + v + '</text>';
  });
  g += '<line x1="' + Lx + '" x2="' + (W - R) + '" y1="' + so(y(NGUONG_HANH_DONG), 1) + '" y2="'
     + so(y(NGUONG_HANH_DONG), 1) + '" stroke="' + MAU.cap2 + '" stroke-width="1.4" stroke-dasharray="5 3"/>'
     + '<text x="' + (W - R) + '" y="' + so(y(NGUONG_HANH_DONG) - 6, 1)
     + '" text-anchor="end" class="svg-nhan-nguong">ngưỡng hành động ' + NGUONG_HANH_DONG + '%</text>';

  const dDo = ds.map(function (c, i) {
    return (i ? 'L' : 'M') + so(x(i), 1) + ' ' + so(y(c.y), 1); }).join(' ');

  let dDuBao = '', dai = '';
  if (db.length) {
    const noi = [{ gia_tri: ds[ds.length - 1].y }].concat(db);
    dDuBao = noi.map(function (c, i) {
      return (i ? 'L' : 'M') + so(x(ds.length - 1 + i), 1) + ' ' + so(y(c.gia_tri), 1); }).join(' ');
    const tren = db.map(function (c, i) {
      return (i ? 'L' : 'M') + so(x(ds.length + i), 1) + ' ' + so(y(c.canh_tren), 1); }).join(' ');
    const duoi = db.slice().reverse().map(function (c, i) {
      return 'L' + so(x(n - 1 - i), 1) + ' ' + so(y(c.canh_duoi), 1); }).join(' ');
    dai = '<path d="' + tren + ' ' + duoi + ' Z" fill="' + MAU.nhan + '" fill-opacity="0.10"/>';
    g += '<line x1="' + so(x(ds.length - 1), 1) + '" x2="' + so(x(ds.length - 1), 1) + '" y1="' + T
       + '" y2="' + (T + ih) + '" stroke="' + MAU.nhat + '" stroke-width="1" stroke-dasharray="2 3"/>'
       + '<text x="' + so(x(ds.length - 1) + 5, 1) + '" y="' + (T + 10) + '" class="svg-truc">hôm nay</text>';
  }

  let nhan = '';
  const buoc = Math.max(1, Math.ceil(ds.length / 8));
  ds.forEach(function (c, i) {
    if (i % buoc === 0 || (i === ds.length - 1 && i % buoc >= buoc / 2)) {
      nhan += '<text x="' + so(x(i), 1) + '" y="' + (H - 8) + '" text-anchor="middle" class="svg-truc">'
            + ngayNgan(c.ngay) + '</text>';
    }
  });

  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img"'
    + ' aria-label="Xu hướng tỷ lệ đạt qua ' + ds.length + ' ngày và phần ngoại suy">'
    + g + dai
    + '<path d="' + dDo + '" fill="none" stroke="' + MAU.nhan + '" stroke-width="2" stroke-linejoin="round"/>'
    + (dDuBao ? '<path d="' + dDuBao + '" fill="none" stroke="' + MAU.nhan + '" stroke-width="2"'
              + ' stroke-dasharray="5 4" opacity="0.75"/>' : '')
    + nhan + '</svg>'
    + '<p class="chu-thich">Đường liền là số đã đo. Đường đứt và vùng mờ là phần ngoại suy — '
    + 'không phải số đo, chỉ đúng khi không có thay đổi nào về thiết bị hay cách vận hành.</p>';
}

/** Dumbbell kỳ trước → kỳ này. */
function svgDumbbell(rows) {
  if (!rows || !rows.length) return '<p class="mo">Không có phòng nào tụt quá ngưỡng.</p>';
  const W = 760, hangCao = 26, L = 210, R = 56, T = 18;
  const H = T + rows.length * hangCao + 22;
  const iw = W - L - R;
  const x = (v) => L + (Math.max(0, Math.min(100, v)) / 100) * iw;
  let s = '';
  [0, 25, 50, 75, 100].forEach((v) => {
    s += '<line x1="' + so(x(v), 1) + '" x2="' + so(x(v), 1) + '" y1="' + T + '" y2="'
       + (T + rows.length * hangCao) + '" stroke="' + MAU.vien2 + '"/>'
       + '<text x="' + so(x(v), 1) + '" y="' + (H - 6) + '" text-anchor="middle" class="svg-truc">' + v + '%</text>';
  });
  s += '<line x1="' + so(x(NGUONG_HANH_DONG), 1) + '" x2="' + so(x(NGUONG_HANH_DONG), 1) + '" y1="' + T
     + '" y2="' + (T + rows.length * hangCao) + '" stroke="' + MAU.cap2 + '" stroke-width="1.2" stroke-dasharray="4 3"/>';
  rows.forEach((r, i) => {
    const cy = T + i * hangCao + hangCao / 2;
    const x1 = x(r.tuan_thu_ky_truoc), x2 = x(r.tuan_thu_ky_nay);
    s += '<g><title>' + esc(r.ma_phong) + ' — kỳ trước ' + phanTram(r.tuan_thu_ky_truoc) + ', kỳ này '
      + phanTram(r.tuan_thu_ky_nay) + '</title>'
      + '<text x="0" y="' + so(cy + 4, 1) + '" class="svg-hang">'
      + esc(tenPhongGon(r.ma_phong, String(r.ten_phong || '').slice(0, 22))) + '</text>'
      + '<line x1="' + so(x1, 1) + '" x2="' + so(x2, 1) + '" y1="' + so(cy, 1) + '" y2="' + so(cy, 1)
      + '" stroke="' + MAU.cap1 + '" stroke-width="3" stroke-linecap="round"/>'
      + '<circle cx="' + so(x1, 1) + '" cy="' + so(cy, 1) + '" r="4.5" fill="#fff" stroke="' + MAU.mo + '" stroke-width="1.6"/>'
      + '<circle cx="' + so(x2, 1) + '" cy="' + so(cy, 1) + '" r="4.5" fill="' + MAU.cap2 + '" stroke="#fff" stroke-width="1.4"/>'
      + '<text x="' + (W - R + 8) + '" y="' + so(cy + 4, 1) + '" class="svg-nhan">' + soVN(r.delta, 1) + '</text></g>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do" role="img" aria-label="Tuân thủ kỳ trước so kỳ này">'
    + s + '</svg>';
}

/** Small multiples — mỗi ô một cụm hoặc một khu, chung một trục. */
function svgSmallMultiples(ds, khoaTen, khoaTyLe) {
  if (!ds || !ds.length) return '';
  return '<div class="luoi-sm">' + ds.map((a) => {
    const v = a[khoaTyLe];
    const duoi = v != null && v < NGUONG_HANH_DONG;
    return '<figure class="o-sm"><figcaption><span class="sm-ten">' + esc(a[khoaTen]) + '</span>'
      + '<span class="sm-so' + (duoi ? ' sm-xau' : '') + '">' + phanTram(v) + '</span></figcaption>'
      + svgSpark(a.chuoi, 150, 34) + '</figure>';
  }).join('') + '</div>';
}

/** Bản đồ phòng × ngày. */
function svgBanDo(phongs, ngays) {
  if (!phongs.length || !ngays.length) return '';
  const oW = ngays.length > 15 ? 17 : 30, oH = 15, L = 122, T = 20;
  const W = L + ngays.length * oW + 8, H = T + phongs.length * oH + 6;
  const buoc = Math.max(1, Math.ceil(ngays.length / 16));
  let s = '';
  ngays.forEach((n, j) => {
    if (j % buoc === 0 || (j === ngays.length - 1 && j % buoc >= buoc / 2)) {
      s += '<text x="' + (L + j * oW + oW / 2) + '" y="' + (T - 7) + '" text-anchor="middle" class="svg-truc">'
         + ngayNgan(n) + '</text>';
    }
  });
  phongs.forEach((p, i) => {
    const y = T + i * oH;
    s += '<text x="' + (L - 6) + '" y="' + (y + oH - 4) + '" text-anchor="end" class="svg-hang-nho">'
       + esc(p.ma_phong) + (p.muc_uu_tien === 'P1' ? ' ◆' : '') + '</text>';
    const map = {};
    (p.chuoi || []).forEach((c) => { map[c.ngay] = c.ty_le; });
    ngays.forEach((n, j) => {
      const v = map[n];
      // Ô chỉ mang toạ độ và tên lớp; màu, bo góc, viền nằm trong CSS_BAN_DO.
      // Chỉ ô DƯỚI ngưỡng mới kèm chú giải rê chuột — ô đạt thì con số chính xác
      // không đáng để cõng thêm một thẻ cho mỗi ngày của mỗi phòng.
      const duoiNguong = v != null && v < NGUONG_HANH_DONG;
      s += '<rect x="' + (L + j * oW) + '" y="' + y + '" width="' + (oW - 2) + '" height="' + (oH - 2)
        + '" class="' + lopTheoTyLe(v) + '"'
        + (duoiNguong || v == null
            ? '><title>' + esc(p.ma_phong) + ' ' + ngayNgan(n) + ': '
              + (v == null ? 'không có số đo' : phanTram(v, 0)) + '</title></rect>'
            : '/>')
        + (duoiNguong && oW >= 24
            ? '<text x="' + Math.round(L + j * oW + (oW - 2) / 2) + '" y="' + (y + oH - 5)
              + '" text-anchor="middle" class="svg-o' + (v < 50 ? ' svg-o-dam' : '') + '">'
              + Math.round(v) + '</text>' : '');
    });
  });
  return '<div class="cuon-ngang o-bd"><svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H
    + '" class="bieu-do" role="img" aria-label="Bản đồ tỷ lệ đạt theo phòng và ngày">' + s + '</svg></div>';
}

/* ===== So với bốn kỳ trước =================================================
 * d.lich_su_ky do node Supabase của WF5 v3 cấp: 5 phần tử thu_tu 0..4 (0 = kỳ này),
 * mỗi phần tử { tu, den, tong: { ty_le, so_ngay }, khu: { C1: ty_le, ... } }.
 * Tính đúng như hàm tổng hợp tính "thời gian trong ngưỡng" của kỳ (trung bình
 * kpi_ngay_scope), nên con số kỳ này ở bảng trùng con số dẫn đầu thư.
 * Thiếu khối này (dữ liệu cũ, chạy thử tại chỗ) → trả null, khối tự ẩn.
 * ======================================================================= */
function nhanKyNgan(ky, tu, den) {
  const ma = String(ky || '').toUpperCase();
  const s = String(den || ''), nam = s.slice(0, 4), thang = s.slice(5, 7);
  if (ma === 'THANG' && nam) return 'tháng ' + thang + '/' + nam;
  if (ma === 'QUY' && nam) return 'quý ' + Math.ceil(Number(thang) / 3) + '/' + nam;
  return ngayNgan(tu) + ' – ' + ngayNgan(den);
}
function chuanHoaLichSu(d) {
  const ds = Array.isArray(d.lich_su_ky) ? d.lich_su_ky : null;
  if (!ds || !ds.length) return null;
  const ra = ds.map(function (x) {
    const tong = x.tong || {};
    return {
      thu_tu: Number(x.thu_tu) || 0, tu: x.tu, den: x.den,
      nhan: nhanKyNgan(d.ky, x.tu, x.den),
      ty_le: tong.ty_le == null ? null : Number(tong.ty_le),
      so_ngay: tong.so_ngay == null ? null : Number(tong.so_ngay),
      khu: x.khu || {}
    };
  }).sort(function (a, b) { return b.thu_tu - a.thu_tu; });   // cũ → mới
  ra.forEach(function (x, i) { x.la_ky_nay = i === ra.length - 1; });
  return ra;
}
// Một câu kết luận rút thẳng từ dãy số, không do máy viết.
function xuHuongLichSu(ds) {
  if (!ds) return null;
  const co = ds.filter(function (x) { return x.ty_le != null; });
  const soTrong = ds.length - co.length;
  const nay = ds[ds.length - 1];
  if (nay.ty_le == null || co.length < 2) return { chu: 'Chưa đủ kỳ có số liệu để so sánh.', huong: 'khong' };
  const truoc = co.slice(0, -1).map(function (x) { return x.ty_le; });
  const tb = truoc.reduce(function (t, v) { return t + v; }, 0) / truoc.length;
  const caoNhat = nay.ty_le >= Math.max.apply(null, truoc);
  const thapNhat = nay.ty_le <= Math.min.apply(null, truoc);
  // Đếm "liên tiếp" trên DÃY GỐC: gặp kỳ trống là ngắt, không nhảy qua kỳ trống rồi
  // vẫn gọi là liên tiếp (rà soát 04/09/2026, đợt 2)
  let lienTiep = 0;
  for (let i = ds.length - 1; i > 0 && ds[i - 1].ty_le != null && ds[i].ty_le > ds[i - 1].ty_le; i--) lienTiep++;
  let lienTiepGiam = 0;
  for (let i = ds.length - 1; i > 0 && ds[i - 1].ty_le != null && ds[i].ty_le < ds[i - 1].ty_le; i--) lienTiepGiam++;
  const ghiTrong = soTrong ? ' (có ' + soTrong + ' kỳ chưa có số liệu)' : '';
  const kq = function (chu, huong) { return { chu: chu.replace(/\.$/, '') + ghiTrong + '.', huong: huong }; };
  if (caoNhat && lienTiep >= 2) return kq('Tốt lên ' + lienTiep + ' kỳ liên tiếp; kỳ này cao nhất trong ' + co.length + ' kỳ.', 'tot');
  if (caoNhat) return kq('Kỳ này cao nhất trong ' + co.length + ' kỳ có số liệu.', 'tot');
  if (thapNhat && lienTiepGiam >= 2) return kq('Xấu đi ' + lienTiepGiam + ' kỳ liên tiếp; kỳ này thấp nhất trong ' + co.length + ' kỳ.', 'xau');
  if (thapNhat) return kq('Kỳ này thấp nhất trong ' + co.length + ' kỳ có số liệu.', 'xau');
  if (nay.ty_le > tb) return kq('Kỳ này (' + phanTram(nay.ty_le) + ') cao hơn trung bình các kỳ trước (' + phanTram(tb) + '), nhưng chưa phải cao nhất.', 'tot');
  return kq('Kỳ này (' + phanTram(nay.ty_le) + ') thấp hơn trung bình các kỳ trước (' + phanTram(tb) + ').', 'xau');
}

module.exports = {
  nhanKyNgan: nhanKyNgan, chuanHoaLichSu: chuanHoaLichSu, xuHuongLichSu: xuHuongLichSu,
  TEN_CHI_TIEU: TEN_CHI_TIEU, TEN_CHI_TIEU_DAY_DU: TEN_CHI_TIEU_DAY_DU,
  Y_NGHIA_CHI_TIEU: Y_NGHIA_CHI_TIEU, HUONG_NGUY_HIEM: HUONG_NGUY_HIEM,
  TEN_MUC_CANH_BAO: TEN_MUC_CANH_BAO, TEN_UU_TIEN: TEN_UU_TIEN, TEN_UU_TIEN_NGAN: TEN_UU_TIEN_NGAN,
  TEN_TRANG_THAI: TEN_TRANG_THAI, TEN_NGOAI_LE: TEN_NGOAI_LE, TEN_KET_THUC: TEN_KET_THUC,
  TEN_KET_LUAN_DU_LIEU: TEN_KET_LUAN_DU_LIEU, TEN_HUONG: TEN_HUONG, TEN_KY: TEN_KY,
  dich: dich, vietLai: vietLai,
  NGUONG_HANH_DONG: NGUONG_HANH_DONG, GIO_SU_CO_CAP_A: GIO_SU_CO_CAP_A,
  GIO_NGHIEM_TRONG_A: GIO_NGHIEM_TRONG_A, TI_LE_GIO_VUOT_A: TI_LE_GIO_VUOT_A, SUT_GIAM_CAP_B: SUT_GIAM_CAP_B,
  NGOAI_LE_HE_THONG: NGOAI_LE_HE_THONG, TOI_DA_CAP_A: TOI_DA_CAP_A, DOT_LECH_DANG_KE: DOT_LECH_DANG_KE,
  DU_PHONG_DE_SO_SANH: DU_PHONG_DE_SO_SANH,
  esc: esc, so: so, soVN: soVN, tenPhongGon: tenPhongGon, phanTram: phanTram, gioTyLe: gioTyLe, ngayNgan: ngayNgan, ngayDai: ngayDai, gioPhut: gioPhut, gioVietNam: gioVietNam, ngayVietNamISO: ngayVietNamISO, gioDoc: gioDoc, delta: delta,
  phanCap: phanCap, tongHopChiTieu: tongHopChiTieu, gomChiTieuTheoCap: gomChiTieuTheoCap, bocChuoiCamBien: bocChuoiCamBien, dungCay: dungCay,
  MAU: MAU, mauTheoTyLe: mauTheoTyLe, CSS_BAN_DO: CSS_BAN_DO,
  svgSpark: svgSpark, svgDuongNgay: svgDuongNgay, svgDaiGioiHan: svgDaiGioiHan,
  svgThanhXepHang: svgThanhXepHang, svgDumbbell: svgDumbbell, svgSoSanhCap: svgSoSanhCap,
  svgThanhHaiChieu: svgThanhHaiChieu, HAI_HUONG: HAI_HUONG, svgXuHuongDai: svgXuHuongDai,
  svgSmallMultiples: svgSmallMultiples, svgBanDo: svgBanDo
};

});
__dinh_nghia("bieu-do-thu", function (module, require) {
'use strict';
/* ===========================================================================
 * BIỂU ĐỒ TRONG THƯ, VẼ BẰNG Ô BẢNG HTML
 *
 * Bản in dùng đồ hoạ vector, nhưng hòm thư không vẽ được loại đó một cách tin cậy, còn
 * ảnh thì bị chặn mặc định. Ô bảng có nền màu và kích thước rõ ràng là cách hiển
 * thị được ở mọi hòm thư (yêu cầu 31/10/2026: đưa biểu đồ của bản in vào thư).
 * Mỗi hình đều có số ghi trực tiếp, nên không phụ thuộc vào màu.
 * ======================================================================== */

const MAU = {
  chinh: '#17324D',        // một chuỗi số: một màu
  ranh: '#E9EDF2',
  vach: '#33475B',
  duoi: '#DC2626',         // tụt dưới giới hạn, cùng màu với bản in
  tren: '#7C3AED',         // vượt trên giới hạn; cặp màu đã qua kiểm tra mù màu
  dat: '#15803D',
  chuaDat: '#C2362F',
  thieu: '#FBE3E1',        // phần còn thiếu so với mức yêu cầu
  thieuChu: '#7F1D1D',
  mo: '#6B7686',
  chu: '#33475B'
};

function kep(v, a, b) { return Math.max(a, Math.min(b, v)); }
function so1(v) { return (Math.round(Number(v) * 10) / 10).toFixed(1).replace('.', ','); }

// Viết gọn bằng thuộc tính của ô (width, height, bgcolor): mọi hòm thư đều hiểu, và mỗi hình
// tiết kiệm nhiều dung lượng. Gmail cắt thư vượt khoảng 102 KB nên phần này phải nhẹ.
function o(w, mau, cao) {
  if (w <= 0.05) return '';
  return '<td width="' + Math.round(w * 10) / 10 + '%" height="' + cao + '" bgcolor="' + mau + '" style="font-size:0"></td>';
}
function vach(mau, cao) {
  return '<td width="2" height="' + cao + '" bgcolor="' + mau + '" style="font-size:0"></td>';
}
function khung(ruot) {
  return '<table width="100%" cellpadding="0" cellspacing="0"><tr>' + ruot + '</tr></table>';
}

/* Thanh ngang 0–100%. Có nguong thì thêm vạch mức yêu cầu. Không có số (null) thì chỉ còn rãnh, không vẽ thành 0%. */
function thanh(pct, opt) {
  const c = opt || {}, cao = c.cao || 8, mau = c.mau || MAU.chinh;
  if (pct == null || !Number.isFinite(Number(pct))) return khung(o(100, MAU.ranh, cao));
  const p = kep(Number(pct), 0, 100), n = c.nguong;
  if (n == null) return khung(o(p, mau, cao) + o(100 - p, MAU.ranh, cao));
  if (p <= n) return khung(o(p, mau, cao) + o(n - p, MAU.ranh, cao) + vach(MAU.vach, cao) + o(100 - n, MAU.ranh, cao));
  return khung(o(n, mau, cao) + vach('#FFFFFF', cao) + o(p - n, mau, cao) + o(100 - p, MAU.ranh, cao));
}

/* Thanh hai chiều: trục ở giữa, trái tụt dưới, phải vượt trên, chung một thang. */
function thanhHaiChieu(pDuoi, pTren, thang) {
  const m = Math.max(1, thang || 100), cao = 12;
  const wD = kep(50 * (Number(pDuoi) || 0) / m, 0, 50), wT = kep(50 * (Number(pTren) || 0) / m, 0, 50);
  return khung(o(50 - wD, MAU.ranh, cao) + o(wD, MAU.duoi, cao) + vach(MAU.vach, cao) + o(wT, MAU.tren, cao) + o(50 - wT, MAU.ranh, cao));
}

/* Thang chung: tròn chục trên giá trị lớn nhất, tối thiểu 20%. */
function thangChung(ds) {
  const lon = ds.reduce(function (t, x) {
    return x.gio_do ? Math.max(t, 100 * (x.gio_duoi || 0) / x.gio_do, 100 * (x.gio_tren || 0) / x.gio_do) : t;
  }, 0);
  return Math.max(20, Math.ceil(lon / 10) * 10);
}

/* Bảng thanh hai chiều. ds: [{ ten, phu, gio_do, gio_duoi, gio_tren }]. Hàng không có giờ đo thì ghi "—". */
function bangHaiChieu(ds, thang) {
  if (!ds.length) return '';
  const oSo = function (chu, trai) {
    return '<td width="50" align="' + (trai ? 'right' : 'left') + '" class="hcs" style="font-size:13px;font-weight:600;">' + chu + '</td>';
  };
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">'
    + ds.map(function (x) {
      const co = x.gio_do > 0;
      const d = co ? 100 * (x.gio_duoi || 0) / x.gio_do : null, t = co ? 100 * (x.gio_tren || 0) / x.gio_do : null;
      return '<tr><td width="27%" class="hct" style="font-size:14px;font-weight:600;">' + x.ten
        + (x.phu ? '<div style="font-size:12px;font-weight:400;color:' + MAU.mo + ';">' + x.phu + '</div>' : '') + '</td>'
        + oSo(co ? so1(d) + '%' : '—', true)
        + '<td class="hcb">' + thanhHaiChieu(d, t, thang) + '</td>'
        + oSo(co ? so1(t) + '%' : '—', false) + '</tr>';
    }).join('') + '</table>';
}

/* Chú thích hai phía, dùng một lần cho cả nhóm hình. */
function chuThichHaiChieu() {
  const m = function (mau) { return '<span style="color:' + mau + ';font-size:14px;">■</span>'; };
  return '<div style="font-size:13px;color:' + MAU.chu + ';line-height:1.5;margin:0 0 8px;">' + m(MAU.duoi)
    + ' Tụt dưới giới hạn dưới &nbsp;&nbsp; ' + m(MAU.tren) + ' Vượt trên giới hạn trên</div>';
}

/* Biểu đồ cột 0–100% có trục, vạch mức yêu cầu và phần thiếu tô nền nhạt.
 * Cột dưới mức yêu cầu màu đỏ, đạt màu lục; chú thích và số ghi trực tiếp nên không phụ thuộc vào màu.
 * ds: [{ nhan, v }]; v null là không có số đo, để trống. */
function cot(ds, nguong, opt) {
  const c = opt || {}, CAO = c.cao || 150;
  if (!ds || ds.length < 2) return '';
  const yN = Math.round(CAO * nguong / 100);
  const it = ds.length <= 8;
  const cao = function (h, mau, noi) {
    return ' height="' + h + '"' + (mau ? ' bgcolor="' + mau + '"' : '') + ' style="font-size:' + (noi ? '12px;font-weight:700;color:' + MAU.thieuChu + ';text-align:center;vertical-align:bottom;padding-bottom:3px' : '0') + '"';
  };
  const le = '<td width="14%" style="font-size:0"></td>';
  const trong = function (h, noi) { return h <= 0 ? '' : '<tr><td colspan="3"' + cao(h) + '></td></tr>'; };
  const ke = '<tr><td colspan="3"' + cao(2, MAU.vach) + '></td></tr>';
  const giua = function (h, mau, noi) { return h <= 0 ? '' : '<tr>' + le + '<td width="72%"' + cao(h, mau, noi) + '>' + (noi || '') + '</td>' + le + '</tr>'; };
  const buoc = Math.max(1, Math.ceil(ds.length / 8));
  const cotTd = ds.map(function (x) {
    const h = x.v == null ? 0 : kep(Math.round(CAO * x.v / 100), 2, CAO);
    const dat = x.v != null && x.v >= nguong;
    const mau = dat ? MAU.dat : MAU.chuaDat;
    // Ít cột thì ghi số ngay trong phần thiếu; không đủ chỗ thì ghi ở hàng dưới.
    const coCho = it && x.v != null && !dat && yN - h >= 20;
    x.daGhi = coCho;
    const ruot = x.v == null
      ? trong(CAO - yN - 2) + ke + trong(yN)
      : dat
        ? trong(CAO - h) + giua(h - yN - 2, mau) + ke + giua(yN, mau)
        : trong(CAO - yN - 2) + ke + giua(yN - h, MAU.thieu, coCho ? so1(x.v) : '') + giua(h, mau);
    return '<td valign="bottom" style="vertical-align:bottom;"' + (x.v == null ? '' : ' title="' + x.nhan + ': ' + so1(x.v) + '%"') + '>'
      + '<table width="100%" cellpadding="0" cellspacing="0">' + ruot + '</table></td>';
  }).join('');
  const nhan = ds.map(function (x, i) {
    const cuoi = i === ds.length - 1;
    // Nhiều cột (thư quý 14 tuần, 09/11/2026): mỗi cột chỉ ~22 px nên số chỉ ghi ở cột đầu, cột cuối
    // (có nhãn ngày ngay dưới), và bỏ nhãn của cột sát cột cuối để hai nhãn không dính nhau.
    const ghiSo = x.v != null && !x.daGhi && (it || i === 0 || cuoi);
    const ghiNgay = it || cuoi || (i % buoc === 0 && i !== ds.length - 2);
    return '<td style="padding:4px 0 0;text-align:center;font-size:11px;line-height:1.35;color:' + MAU.mo + ';vertical-align:top;">'
      + (ghiSo ? '<b style="color:#0F172A;font-size:12px;">' + so1(x.v) + '</b><br>' : '')
      + (ghiNgay ? x.nhan : '') + '</td>';
  }).join('');
  const truc = function (chu, h, canh) {
    return '<tr><td height="' + h + '" align="right" style="font-size:11px;line-height:12px;color:' + MAU.mo + ';vertical-align:' + canh + ';padding-right:4px;white-space:nowrap;">' + chu + '</td></tr>';
  };
  const hTren = Math.max(12, CAO - yN - 7);
  const m = function (mau) { return '<span style="color:' + mau + ';font-size:13px;">■</span> '; };
  return '<table width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">'
    + '<tr><td width="30" valign="bottom" style="width:30px;vertical-align:bottom;"><table width="100%" cellpadding="0" cellspacing="0">'
    + truc('100', hTren, 'top') + truc('<b>' + nguong + '</b>', 14, 'middle') + truc('0', CAO - hTren - 14, 'bottom') + '</table></td>'
    + cotTd + '</tr><tr><td></td>' + nhan + '</tr></table>'
    + '<div style="font-size:12px;color:' + MAU.chu + ';margin-top:6px;line-height:1.5;">' + m(MAU.chuaDat) + 'Chưa đạt &nbsp; ' + m(MAU.dat) + 'Đạt &nbsp; '
    + m(MAU.thieu) + 'Phần còn thiếu so với mức yêu cầu ' + nguong + '% (đường ngang). Đơn vị %.</div>';
}

module.exports = { thanh: thanh, thanhHaiChieu: thanhHaiChieu, thangChung: thangChung, bangHaiChieu: bangHaiChieu, chuThichHaiChieu: chuThichHaiChieu, cot: cot };

});
__dinh_nghia("chenh-ap-phong-theo-doi", function (module, require) {
'use strict';
/* ===========================================================================
 * CHÊNH ÁP TẠI CÁC PHÒNG THEO DÕI TRỌNG ĐIỂM — BA KỲ
 *
 * Yêu cầu người dùng 20–21/10/2026: số liệu "toàn khu" trong báo cáo tính chung
 * cả những phòng không thuộc diện theo dõi, nên cần thêm một mục chỉ tính các
 * phòng đang được cảnh báo chênh áp, so ba kỳ:
 *   · báo cáo tuần : tuần này · tháng lịch trước · quý lịch trước
 *   · báo cáo tháng: tháng này · hai tháng liền trước
 *   · báo cáo quý  : quý này · hai quý liền trước
 *
 * Phạm vi phòng KHÔNG gõ cứng: lấy theo cấu hình cảnh báo đang chạy
 * (cau_hinh.canh_bao_khu_vuc, canh_bao_muc_uu_tien), để báo cáo và cảnh báo
 * luôn nói về cùng một nhóm phòng.
 *
 * 29/10/2026: thêm pham_vi.phong — danh sách mã phòng lấy bằng chính hàm
 * trong_pham_vi_canh_bao(ma_phong, muc_uu_tien, 'DP') của hệ cảnh báo. Có danh sách
 * này thì lọc theo nó (bắt được cả phòng đặc cách canh_bao_bat_buoc, ví dụ 7 phòng
 * Mức 3 của Q2); không có (dữ liệu cũ) thì quay về lọc khu × mức như trước.
 *
 * Dữ liệu vào: d.dp_phong_theo_doi do node Supabase của WF5 dựng —
 *   { pham_vi: { khu: 'C1,Q2', muc: 'P1,P2', phong: ['C1.R11', ...] },
 *     ky: [ { loai: 'TUAN'|'THANG'|'QUY', tu: 'yyyy-mm-dd', den: 'yyyy-mm-dd',
 *             dp: rpc_chi_so_cam_bien(tu, den, NULL, 200)->'DP' }, ... ] }
 * Thiếu khối này (dữ liệu cũ) thì mục không hiện — báo cáo vẫn dựng bình thường.
 *
 * 02/11/2026: so phòng theo dõi với toàn khu vực (mọi phòng có cảm biến chênh áp, kể cả
 * phòng theo dõi), thay cho nhóm "phòng còn lại" trước đây.
 *
 * 29/10/2026 (lần 3): người dùng chốt MỘT chỉ tiêu — tỷ lệ điểm đo đạt = tổng số điểm đo
 * chênh áp nằm trong giới hạn / tổng số điểm đo ghi được của các phòng trong nhóm (cộng
 * dồn điểm, không lấy trung bình theo phòng). Số điểm lấy từ ky[i].diem do WF5 dựng:
 *   diem: { 'C1.R11': [điểm ghi, điểm đạt], ... }   (du_lieu_gio: diem_hop_le, diem_oos)
 * Dữ liệu cũ không có diem: quay về tỷ lệ theo giờ của từng phòng, mỗi phòng một phiếu.
 *
 * Hai đầu ra:
 *   · htmlThu    — chỉ phần tổng hợp: khung "cần ưu tiên kiểm tra" và bảng theo khu.
 *   · htmlBanIn  — thêm bảng chi tiết từng phòng.
 * Cả hai viết kiểu dáng thẳng vào thẻ nên dùng chung được cho thư và bản in.
 * ========================================================================= */

const BD = require('./bieu-do-thu.js');
const NGUONG_DAT = 80;          // tô màu từng phòng: từ mức này trở lên là xanh — cùng NGUONG_HANH_DONG của bộ ráp
const NGUONG_UU_TIEN = 50;      // tỷ lệ điểm đo đạt của phòng dưới mức này: đưa vào khung "Cần ưu tiên kiểm tra"
const TEN_MUC = { P1: 'Mức 1', P2: 'Mức 2', P3: 'Mức 3' };
const SO_LA_MA = ['', 'I', 'II', 'III', 'IV'];

const MAU = {
  dat: { nen: '#E6F4EA', chu: '#1E6B3A', vach: '#2E8B57' },
  vua: { nen: '#FFF3DF', chu: '#8A4B00', vach: '#E08A00' },
  kem: { nen: '#FDE8E8', chu: '#A11A1A', vach: '#D33A3A' }
};
const MUC = '#1F2D3D', MUC2 = '#33475B', MO = '#6B7686', VIEN = '#E3E8EF', NEN = '#F7F9FB', XANH = '#1F4E79';

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function phanTram(v) { return (Math.round(Number(v) * 10) / 10).toFixed(1).replace('.', ',') + '%'; }
function so(v) { return String(Math.round(Number(v) * 10) / 10).replace('.', ','); }
function soNguyen(v) { return String(Math.round(Number(v))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function tachDs(v) {
  return String(v == null ? '' : v).replace(/[[\]"{}]/g, '').split(',')
    .map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean);
}
function mauCua(v) { return v >= NGUONG_DAT ? MAU.dat : v >= NGUONG_UU_TIEN ? MAU.vua : MAU.kem; }

/* ----- Nhãn kỳ: "Tuần 41/2026", "Tháng 9/2026", "Quý III/2026" + dòng ngày ----- */
function ngayISO(s) { const p = String(s).slice(0, 10).split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
function ddmm(x) { return String(x.d).padStart(2, '0') + '/' + String(x.m).padStart(2, '0'); }
function tuanISO(x) {
  const t = new Date(Date.UTC(x.y, x.m - 1, x.d));
  const thu = (t.getUTCDay() + 6) % 7;                  // thứ Hai = 0
  t.setUTCDate(t.getUTCDate() - thu + 3);               // thứ Năm của tuần đó
  const nam = t.getUTCFullYear();
  const dau = new Date(Date.UTC(nam, 0, 4));
  return { so: 1 + Math.round(((t - dau) / 86400000 - 3 + ((dau.getUTCDay() + 6) % 7)) / 7), nam: nam };
}
function nhanKy(k) {
  const tu = ngayISO(k.tu), den = ngayISO(k.den);
  const ngay = ddmm(tu) + ' – ' + ddmm(den);
  if (k.loai === 'THANG') return { ten: 'Tháng ' + tu.m + '/' + tu.y, ngay: ngay };
  if (k.loai === 'QUY') return { ten: 'Quý ' + SO_LA_MA[Math.ceil(tu.m / 3)] + '/' + tu.y, ngay: ngay };
  const w = tuanISO(tu);
  return { ten: 'Tuần ' + w.so + '/' + w.nam, ngay: ngay };
}

/* Hướng ra ngoài giới hạn: gio_lech là giờ thấp hơn giới hạn dưới (hướng nguy hiểm
 * của chênh áp), gio_lech_nguoc là giờ cao hơn giới hạn trên. */
function huong(c) {
  const lon = Math.max(c.duoi, c.tren), nho = Math.min(c.duoi, c.tren);
  if (lon <= 0) return '';
  if (nho >= lon / 3) return { ky_hieu: '↕', chu: 'ra ngoài cả hai phía giới hạn' };
  return c.duoi >= c.tren ? { ky_hieu: '↓', chu: 'thấp hơn giới hạn dưới' }
                          : { ky_hieu: '↑', chu: 'cao hơn giới hạn trên' };
}

/* ===== Gom số liệu ======================================================== */
function tongHop(d, khuBaoCao) {
  const goc = d && d.dp_phong_theo_doi;
  if (!goc || !Array.isArray(goc.ky) || !goc.ky.length) return null;
  const khuCB = tachDs((goc.pham_vi || {}).khu);
  const mucCB = tachDs((goc.pham_vi || {}).muc);
  const dsPhong = Array.isArray((goc.pham_vi || {}).phong) ? goc.pham_vi.phong.map(String) : null;
  if (!khuCB.length || (!mucCB.length && !dsPhong)) throw new Error('CHENH_AP_PHONG_THEO_DOI: thiếu cấu hình phạm vi cảnh báo');
  // Bản riêng một khu: chỉ giữ khu đó; khu nằm ngoài phạm vi cảnh báo thì không có mục này.
  const khuDung = khuBaoCao ? khuCB.filter(function (k) { return k === String(khuBaoCao).toUpperCase(); }) : khuCB;
  if (!khuDung.length) return null;

  const ky = goc.ky.map(function (k, i) {
    return Object.assign({ khoa: 'k' + i }, nhanKy(k),
      { loai: k.loai, tu: k.tu, den: k.den, dp: k.dp || {}, diem: k.diem || null });
  });
  const coDiem = ky.every(function (k) { return k.diem; });
  const phong = {}, tong = {}, toanKhu = {};
  // So phòng theo dõi với toàn khu vực: mọi phòng có cảm biến chênh áp, kể cả phòng theo dõi (yêu cầu 02/11/2026).
  // Mỗi nhóm cộng dồn: so = số phòng, ghi = điểm đo ghi được, dat = điểm đo trong giới hạn.
  const cong = function (bang, g, khoa, c) {
    const t = (bang[g] = bang[g] || {});
    const x = (t[khoa] = t[khoa] || { so: 0, ghi: 0, dat: 0 });
    x.so++; x.ghi += c.ghi; x.dat += c.dat;
  };
  ky.forEach(function (k) {
    (k.dp.top_phong || []).forEach(function (r) {
      const khu = String(r.khu_vuc || '').toUpperCase(), muc = String(r.muc_uu_tien || '').toUpperCase();
      if (khuBaoCao && khu !== String(khuBaoCao).toUpperCase()) return;
      const theoMuc = mucCB.indexOf(muc) >= 0;
      let c;
      if (coDiem) {
        const dm = k.diem[r.ma_phong];
        if (!Array.isArray(dm) || !(Number(dm[0]) > 0) || !(Number(dm[1]) >= 0) || Number(dm[1]) > Number(dm[0])) {
          throw new Error('CHENH_AP_PHONG_THEO_DOI: thiếu hoặc sai số điểm đo của ' + r.ma_phong + ' kỳ ' + k.loai);
        }
        c = { ghi: Number(dm[0]), dat: Number(dm[1]) };
      } else {
        const tl = Number(r.ty_le_trong_nguong);
        if (!Number.isFinite(tl)) throw new Error('CHENH_AP_PHONG_THEO_DOI: tỷ lệ không hợp lệ ' + r.ma_phong);
        c = { ghi: 1, dat: tl / 100 };          // dữ liệu cũ: mỗi phòng một phiếu
      }
      const v = 100 * c.dat / c.ghi;
      [khu, 'TAT_CA'].forEach(function (g) { cong(toanKhu, g, k.khoa, c); });
      if (khuDung.indexOf(khu) < 0 || !(dsPhong ? dsPhong.indexOf(String(r.ma_phong)) >= 0 : theoMuc)) return;
      const p = phong[r.ma_phong] || (phong[r.ma_phong] = {
        ma: r.ma_phong, ten: r.ten_phong, khu: khu, muc: TEN_MUC[muc] || muc, dac_cach: !theoMuc,
        gioi_han: String(r.gioi_han || '').split('–').map(function (x) { return so(x.trim()); }).join(' – ')
          + (k.dp.don_vi ? ' ' + k.dp.don_vi : ''),
        ky: {} });
      p.ky[k.khoa] = { v: v, duoi: Number(r.gio_lech) || 0, tren: Number(r.gio_lech_nguoc) || 0 };
      [khu, 'TAT_CA'].forEach(function (g) { cong(tong, g, k.khoa, c); });
    });
  });
  const ds = Object.keys(phong).map(function (m) { return phong[m]; });
  if (!ds.length) return null;
  const k0 = ky[0].khoa;
  const diem = function (p) { return p.ky[k0] ? p.ky[k0].v : 999; };
  ds.sort(function (a, b) {
    return khuDung.indexOf(a.khu) - khuDung.indexOf(b.khu) || diem(a) - diem(b)
      || String(a.ma).localeCompare(String(b.ma), 'vi', { numeric: true });
  });
  const khu = khuDung.filter(function (k) { return tong[k]; });
  // Khu không có phòng theo dõi (ngoài phạm vi cảnh báo) xếp sau, theo thứ tự chữ.
  const khuBang = khu.concat(Object.keys(toanKhu).filter(function (k) {
    return k !== 'TAT_CA' && khu.indexOf(k) < 0;
  }).sort());
  return {
    ky: ky, khu: khu, khu_bang: khuBang, phong: ds, tong: tong, doi_chieu: toanKhu, nhan_doi_chieu: 'Toàn khu vực',
    toan_nha_may: !khuBaoCao, co_diem: coDiem,
    muc: mucCB.map(function (m) { return TEN_MUC[m] || m; }),
    so_dac_cach: ds.filter(function (p) { return p.dac_cach; }).length,
    uu_tien: ds.filter(function (p) { return p.ky[k0] && p.ky[k0].v < NGUONG_UU_TIEN; })
      .sort(function (a, b) { return a.ky[k0].v - b.ky[k0].v; })
  };
}

/* ===== Mảnh dựng chung ====================================================
 * Bố cục: phạm vi → chỉ tiêu → nhận xét chính → 1. toàn nhà máy → 2. theo khu và ba kỳ
 *   → 3. phòng cần ưu tiên → ghi chú; bản in thêm 4. chi tiết từng phòng.
 * Một chỉ tiêu duy nhất: tỷ lệ điểm đo đạt (yêu cầu 29/10/2026). */
const XANH_DAT = MAU.dat.vach, HONG_KDAT = '#EBA3A3';

function noiKhu(ds) { return ds.length > 1 ? ds.slice(0, -1).join(', ') + ' và ' + ds[ds.length - 1] : ds[0]; }
function thuong(k) { return k.ten.charAt(0).toLowerCase() + k.ten.slice(1); }
function nhomChinh(t) { return t.toan_nha_may ? 'TAT_CA' : t.khu_bang[0]; }
function lay(bang, g, khoa) { return ((bang || {})[g] || {})[khoa] || null; }
function tyLe(x) { return x && x.ghi > 0 ? 100 * x.dat / x.ghi : null; }
function soPhongNhom(t, bang, g) {
  return t.ky.reduce(function (m, k) { return Math.max(m, (lay(bang, g, k.khoa) || {}).so || 0); }, 0);
}
/* "122.027 / 221.760 điểm" — chỉ khi có số điểm thật. */
function soDiem(t, x) { return t.co_diem ? soNguyen(x.dat) + ' / ' + soNguyen(x.ghi) + ' điểm' : x.so + ' phòng'; }

/* Thanh ngang đạt / không đạt theo tỷ lệ điểm đo, dựng bằng bảng lồng cho mọi hộp thư. */
function thanh(x, cao) {
  const v = tyLe(x);
  if (v == null) return '';
  const p = Math.round(v);
  const o = function (w, mau) {
    return w > 0 ? '<td width="' + w + '%" style="background:' + mau + ';height:' + cao + 'px;font-size:0;line-height:0;">&nbsp;</td>' : '';
  };
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>'
    + o(p, XANH_DAT) + o(100 - p, HONG_KDAT) + '</tr></table>';
}

function tieuDePhan(so, chu, phu) {
  return '<div style="margin:22px 0 10px;padding-bottom:5px;border-bottom:2px solid ' + XANH + ';">'
    + '<span style="font-size:15px;font-weight:700;color:' + XANH + ';">' + so + '. ' + chu + '</span>'
    + (phu ? ' <span style="font-size:12px;color:' + MO + ';">' + phu + '</span>' : '') + '</div>';
}

/* Phạm vi: hai nhóm phòng được so. */
function loiDan(t) {
  const g = nhomChinh(t), soCL = soPhongNhom(t, t.doi_chieu, g);
  return '<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:' + MUC2 + ';">'
    + 'So hai nhóm phòng có cảm biến chênh áp. <b>Phòng theo dõi</b> (' + t.phong.length + ' phòng): '
    + t.muc.join(' và ').toLowerCase() + ' tại khu ' + noiKhu(t.khu)
    + (t.so_dac_cach ? ' và ' + t.so_dac_cach + ' phòng mức thấp hơn được đặc cách' : '')
    + ', đúng nhóm đang được cảnh báo. '
    + (soCL ? '<b>' + t.nhan_doi_chieu + '</b> (' + soCL + ' phòng): '
        + 'mọi phòng có cảm biến chênh áp, gồm cả phòng theo dõi.'
            : '')
    + '</p>';
}

/* Chỉ tiêu: định nghĩa ngay đầu mục. */
function chiTieu(t) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 14px;'
    + 'border:1px solid ' + VIEN + ';border-radius:6px;background:' + NEN + ';"><tr><td style="padding:10px 14px;'
    + 'font-size:13px;line-height:1.6;color:' + MUC2 + ';">'
    + '<b style="color:' + MUC + ';">Chỉ tiêu: Tỷ lệ điểm đo đạt</b><br>'
    + (t.co_diem
        ? 'Tổng số điểm đo chênh áp nằm trong giới hạn chia cho tổng số điểm đo ghi được của các phòng trong nhóm '
          + '(mỗi cảm biến ghi khoảng một điểm mỗi phút). Phần còn lại là <b>tỷ lệ không đạt</b>.'
        : 'Trung bình tỷ lệ thời gian chênh áp nằm trong giới hạn của các phòng trong nhóm (dữ liệu kỳ này chưa có số điểm đo).')
    + '</td></tr></table>';
}

/* Nhận xét chính: câu kết luận rút từ số liệu. */
function diemChinh(t) {
  const g = nhomChinh(t), k0 = t.ky[0], k1 = t.ky[1];
  const a = lay(t.tong, g, k0.khoa), b = lay(t.doi_chieu, g, k0.khoa);
  if (!a) return '';
  const cau = [];
  cau.push('Phòng theo dõi: <b>' + phanTram(tyLe(a)) + '</b> điểm đo đạt, không đạt ' + phanTram(100 - tyLe(a))
    + (t.co_diem ? ' (' + soNguyen(a.dat) + ' trên ' + soNguyen(a.ghi) + ' điểm).' : '.'));
  if (b) {
    cau.push(t.nhan_doi_chieu + ': <b>' + phanTram(tyLe(b)) + '</b> điểm đo đạt, không đạt ' + phanTram(100 - tyLe(b))
      + (t.co_diem ? ' (' + soNguyen(b.dat) + ' trên ' + soNguyen(b.ghi) + ' điểm).' : '.'));
  }
  const a1 = k1 ? lay(t.tong, g, k1.khoa) : null;
  if (a1) {
    const lech = tyLe(a) - tyLe(a1);
    cau.push('So với ' + esc(thuong(k1)) + ' (' + phanTram(tyLe(a1)) + '), phòng theo dõi '
      + (Math.abs(lech) < 0.05 ? 'không đổi.' : (lech > 0 ? 'tăng ' : 'giảm ') + so(Math.abs(lech)) + ' điểm %.'));
  }
  if (t.toan_nha_may && t.khu.length > 1) {
    const xep = t.khu.map(function (k) { return { khu: k, v: tyLe(lay(t.tong, k, k0.khoa)) }; })
      .filter(function (x) { return x.v != null; }).sort(function (x, y) { return y.v - x.v; });
    if (xep.length > 1 && xep[0].v !== xep[xep.length - 1].v) {
      cau.push('Theo khu, phòng theo dõi đạt cao nhất ở khu ' + esc(xep[0].khu) + ' (' + phanTram(xep[0].v)
        + '), thấp nhất ở khu ' + esc(xep[xep.length - 1].khu) + ' (' + phanTram(xep[xep.length - 1].v) + ').');
    }
  }
  if (t.uu_tien.length) {
    cau.push('<b>' + t.uu_tien.length + ' phòng theo dõi</b> có tỷ lệ điểm đo đạt dưới ' + NGUONG_UU_TIEN
      + '%, cần ưu tiên kiểm tra (phần 3).');
  }
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 6px;'
    + 'background:#F4F8FC;border-left:4px solid ' + XANH + ';border-radius:6px;"><tr><td style="padding:10px 16px;">'
    + '<div style="font-size:14px;font-weight:700;color:' + XANH + ';margin-bottom:4px;">Nhận xét chính · ' + esc(thuong(k0))
    + ' <span style="font-weight:400;color:' + MO + ';font-size:12px;">(' + esc(k0.ngay) + ')</span></div>'
    + cau.map(function (c) {
      return '<div style="font-size:14px;line-height:1.6;color:' + MUC2 + ';padding:1px 0;">• ' + c + '</div>';
    }).join('')
    + '</td></tr></table>';
}

/* Phần 1 — toàn nhà máy (hoặc khu của bản riêng), kỳ này: mỗi nhóm một cột. */
function bangKyNay(t) {
  const g = nhomChinh(t), k0 = t.ky[0];
  const nhom = [['Phòng theo dõi', t.tong], [t.nhan_doi_chieu, t.doi_chieu]]
    .filter(function (n) { return soPhongNhom(t, n[1], g); });
  const O = 'padding:12px 12px;vertical-align:top;';
  const o = function (x) {
    if (!x) return '<td style="' + O + 'color:#9AA7B3;">—</td>';
    const v = tyLe(x);
    return '<td style="' + O + '">'
      + '<div style="font-size:12px;color:' + MO + ';margin-bottom:2px;">Tỷ lệ điểm đo đạt</div>'
      + '<div style="font-size:28px;font-weight:700;color:' + MUC + ';line-height:1.1;">' + phanTram(v) + '</div>'
      + '<div style="margin:8px 0 5px;">' + thanh(x, 10) + '</div>'
      + '<div style="font-size:12px;color:' + MUC2 + ';"><span style="color:' + XANH_DAT + ';">■</span> Đạt ' + phanTram(v)
      + ' &nbsp; <span style="color:' + HONG_KDAT + ';">■</span> Không đạt ' + phanTram(100 - v) + '</div>'
      + (t.co_diem ? '<div style="font-size:12px;color:' + MO + ';margin-top:4px;">' + soNguyen(x.dat) + ' / '
        + soNguyen(x.ghi) + ' điểm đo đạt</div>' : '')
      + '</td>';
  };
  return tieuDePhan(1, t.toan_nha_may ? 'Toàn nhà máy' : 'Khu ' + esc(g), esc(thuong(k0)) + ' (' + esc(k0.ngay) + ')')
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid #D9E1E8;">'
    + '<tr>' + nhom.map(function (n) {
      return '<th align="left" width="' + Math.floor(100 / nhom.length) + '%" style="' + TH + 'text-align:left;padding-left:12px;">' + n[0]
        + ' <span style="font-weight:400;color:#7A8A99;">· ' + soPhongNhom(t, n[1], g) + ' phòng</span></th>';
    }).join('') + '</tr>'
    + '<tr>' + nhom.map(function (n) { return o(lay(n[1], g, k0.khoa)); }).join('') + '</tr>'
    + '</table>';
}

/* Phần 2 — theo khu và qua ba kỳ: mỗi ô là tỷ lệ điểm đo đạt kèm thanh và tỷ lệ không đạt. */
function bangTongHop(t) {
  const O = 'padding:8px 6px;border-bottom:1px solid ' + VIEN + ';vertical-align:top;';
  const oKy = function (x) {
    if (!x) return '<td align="center" style="' + O + 'color:#9AA7B3;">—</td>';
    const v = tyLe(x);
    return '<td style="' + O + '">'
      + '<div style="font-size:15px;font-weight:700;color:' + MUC + ';margin-bottom:3px;">' + phanTram(v) + '</div>'
      + thanh(x, 5)
      + '<div style="font-size:11px;color:' + MO + ';margin-top:3px;white-space:nowrap;">không đạt ' + phanTram(100 - v) + '</div></td>';
  };
  const khoiKhu = function (nhanKhu, g, nen) {
    const nhom = [['Theo dõi', t.tong], ['Toàn khu vực', t.doi_chieu]].filter(function (n) { return soPhongNhom(t, n[1], g); });
    return nhom.map(function (n, i) {
      return '<tr' + (nen ? ' style="background:' + NEN + ';"' : '') + '>'
        + (i === 0 ? '<td rowspan="' + nhom.length + '" style="' + O + 'font-size:13px;font-weight:700;color:' + MUC
          + ';border-right:1px solid ' + VIEN + ';">' + nhanKhu + '</td>' : '')
        + '<td style="' + O + 'font-size:12px;color:' + MUC2 + ';">' + n[0]
        + '<div style="font-size:11px;color:' + MO + ';">' + soPhongNhom(t, n[1], g) + ' phòng</div></td>'
        + t.ky.map(function (k) { return oKy(lay(n[1], g, k.khoa)); }).join('') + '</tr>';
    }).join('');
  };
  return tieuDePhan(2, t.toan_nha_may ? 'Theo khu vực, qua ba kỳ' : 'Qua ba kỳ', 'tỷ lệ điểm đo đạt')
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid #D9E1E8;">'
    + '<tr><th align="left" style="' + TH + 'text-align:left;">Khu</th><th align="left" style="' + TH + 'text-align:left;">Nhóm</th>'
    + t.ky.map(function (k) {
      return '<th align="left" style="' + TH + 'text-align:left;">' + esc(k.ten)
        + '<br><span style="font-weight:400;color:#7A8A99;">' + esc(k.ngay) + '</span></th>';
    }).join('') + '</tr>'
    + t.khu_bang.map(function (khu) { return khoiKhu('Khu ' + esc(khu), khu, false); }).join('')
    + (t.toan_nha_may && t.khu_bang.length > 1 ? khoiKhu('Toàn nhà máy', 'TAT_CA', true) : '')
    + '</table>';
}

/* Ghi chú: những điều cần biết để đọc đúng số liệu. */
function ghiChu() {
  const dong = [
    ['Cách cộng', 'cộng dồn điểm đo của mọi phòng trong nhóm rồi mới chia, nên phòng có nhiều điểm đo hơn ảnh hưởng nhiều hơn.'],
    ['Hai phía giới hạn', 'điểm đo thấp hơn giới hạn dưới hay cao hơn giới hạn trên đều tính là không đạt.'],
    ['Ba kỳ', 'tuần, tháng và quý dài ngắn khác nhau; kỳ dài làm mịn dao động, nên dùng để xem xu hướng.'],
    ['Dữ liệu', 'chỉ tính điểm đo hợp lệ; khoảng thời gian mất dữ liệu không được tính.']
  ];
  return '<div style="margin-top:16px;padding:10px 14px;background:' + NEN + ';border-radius:6px;font-size:12px;line-height:1.6;color:#4A5D70;">'
    + '<b style="color:' + MUC2 + ';">Ghi chú</b>'
    + dong.map(function (d) { return '<div><b>' + d[0] + ':</b> ' + d[1] + '</div>'; }).join('') + '</div>';
}

function hopUuTien(t) {
  if (!t.uu_tien.length) return '';
  const k0 = t.ky[0];
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px;'
    + 'background:#FFF6F6;border:1px solid #F3C9C9;border-left:4px solid ' + MAU.kem.vach + ';border-radius:6px;">'
    + '<tr><td style="padding:12px 14px;">'
    + '<div style="font-size:14px;font-weight:700;color:' + MAU.kem.chu + ';margin-bottom:6px;">' + t.uu_tien.length
    + ' phòng theo dõi có tỷ lệ điểm đo đạt dưới ' + NGUONG_UU_TIEN + '% trong '
    + esc(thuong(k0)) + '</div>'
    + t.uu_tien.map(function (p) {
      const h = huong(p.ky[k0.khoa]);
      return '<div style="font-size:14px;color:' + MUC2 + ';padding:2px 0;line-height:1.5;"><b>' + esc(p.ma) + '</b> '
        + esc(p.ten) + ' — <b style="color:' + MAU.kem.chu + ';">' + phanTram(p.ky[k0.khoa].v) + '</b>'
        + (h ? ', ' + (h.ky_hieu === '↕' ? '' : 'chủ yếu ') + esc(h.chu) : '') + '</div>';
    }).join('')
    + '</td></tr></table>';
}

const TH = 'padding:10px 6px;background:#F3F6F9;border-bottom:1px solid #D9E1E8;font-size:12px;color:#4A5D70;font-weight:600;';
function dauCot(t, cot1) {
  return '<tr><th align="left" style="' + TH + 'text-align:left;">' + cot1 + '</th>'
    + t.ky.map(function (k) {
      return '<th align="center" style="' + TH + 'text-align:center;">' + esc(k.ten)
        + '<br><span style="font-weight:400;color:#7A8A99;">' + esc(k.ngay) + '</span></th>';
    }).join('') + '</tr>';
}

function chuGiai() {
  return '<div style="margin:0 0 10px;font-size:12px;line-height:1.8;color:#4A5D70;">'
    + [['dat', 'Từ ' + NGUONG_DAT + '% điểm đo đạt trở lên'], ['vua', 'Từ ' + NGUONG_UU_TIEN + '% đến dưới ' + NGUONG_DAT + '%'],
       ['kem', 'Dưới ' + NGUONG_UU_TIEN + '%']].map(function (x) {
      return '<span style="display:inline-block;margin-right:14px;white-space:nowrap;"><span style="display:inline-block;'
        + 'width:10px;height:10px;border-radius:2px;background:' + MAU[x[0]].vach + ';vertical-align:middle;"></span>&nbsp;' + x[1] + '</span>';
    }).join('') + '</div>';
}

function bangChiTiet(t) {
  const oPhong = function (c) {
    if (!c) return '<td align="center" style="padding:10px 4px;border-bottom:1px solid #EEF1F4;color:#9AA7B3;">—</td>';
    const m = mauCua(c.v), cao = c.v >= NGUONG_DAT, h = huong(c);
    return '<td align="center" style="padding:10px 4px;border-bottom:1px solid #EEF1F4;vertical-align:top;">'
      + '<div style="display:inline-block;min-width:52px;padding:3px 6px;border-radius:12px;background:' + m.nen
      + ';color:' + m.chu + ';font-size:13px;font-weight:700;">' + phanTram(c.v) + '</div>'
      // Chỉ ghi hướng lệch cho phòng dưới ngưỡng tô xanh; không dán nhãn "đạt" cho từng phòng
      // vì mục chỉ dùng một chỉ tiêu là tỷ lệ điểm đo đạt.
      + (cao ? '' : '<div style="font-size:11px;color:#5D6F80;margin-top:4px;line-height:1.35;">'
               + (h ? h.ky_hieu + ' ' + esc(h.chu) : '') + '</div>')
      + '</td>';
  };
  let than = '';
  t.khu.forEach(function (khu) {
    const ds = t.phong.filter(function (p) { return p.khu === khu; });
    than += '<tr><td colspan="' + (t.ky.length + 1) + '" style="padding:14px 8px 8px;border-bottom:2px solid ' + XANH
      + ';font-size:13px;font-weight:700;color:' + XANH + ';letter-spacing:.03em;">KHU ' + esc(khu)
      + ' <span style="font-weight:400;color:#7A8A99;letter-spacing:0;">· ' + ds.length + ' phòng theo dõi</span></td></tr>';
    than += ds.map(function (p) {
      return '<tr><td style="padding:10px 8px;border-bottom:1px solid #EEF1F4;vertical-align:top;">'
        + '<div style="font-size:13px;color:' + MUC + ';"><b>' + esc(p.ma) + '</b></div>'
        + '<div style="font-size:13px;color:' + MUC2 + ';">' + esc(p.ten) + '</div>'
        + '<div style="font-size:11px;color:#7A8A99;margin-top:2px;">' + esc(p.muc) + (p.dac_cach ? ' · đặc cách theo dõi' : '') + ' · giới hạn ' + esc(p.gioi_han) + '</div></td>'
        + t.ky.map(function (k) { return oPhong(p.ky[k.khoa]); }).join('') + '</tr>';
    }).join('');
  });
  return chuGiai()
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">'
    + dauCot(t, 'Phòng') + than + '</table>'
    + '<div style="margin-top:14px;padding:12px 14px;background:' + NEN + ';border-radius:6px;font-size:12px;line-height:1.6;color:#4A5D70;">'
    + '<div style="margin-bottom:4px;"><b>Hướng ra ngoài giới hạn:</b> với phòng dưới ' + NGUONG_DAT + '%, dòng chữ nhỏ cho biết chênh áp chủ yếu '
    + 'thấp hơn giới hạn dưới (↓), cao hơn giới hạn trên (↑) hay ra ngoài cả hai phía (↕). Chênh áp thấp hơn giới hạn dưới '
    + 'là hướng có nguy cơ nhiễm chéo, cần ưu tiên kiểm tra.</div>'
    + '<div><b>Thứ tự:</b> xếp theo khu vực; trong mỗi khu, phòng có tỷ lệ kỳ này thấp nhất đứng trước. '
    + 'Dấu “—” nghĩa là phòng không có dữ liệu đo trong kỳ đó.</div></div>';
}

/* ===== Hai đầu ra ========================================================= */
function phanChung(t) {
  return loiDan(t) + chiTieu(t) + diemChinh(t) + bangKyNay(t) + bangTongHop(t)
    + (t.uu_tien.length ? tieuDePhan(3, 'Phòng theo dõi cần ưu tiên kiểm tra') + hopUuTien(t) : '');
}

function htmlThu(t) {
  if (!t) return '';
  return phanChung(t) + ghiChu()
    + '<div style="font-size:13px;color:' + MO + ';margin-top:10px;">Tỷ lệ từng phòng và hướng ra ngoài giới hạn: '
    + 'xem bảng chi tiết trong bản in đính kèm.</div>';
}

/* Số tóm tắt cho phần Kết luận của thư. */
function tomTat(t) {
  if (!t) return null;
  const g = nhomChinh(t), k0 = t.ky[0], k1 = t.ky[1];
  const v = tyLe(lay(t.tong, g, k0.khoa));
  const vTruoc = k1 ? tyLe(lay(t.tong, g, k1.khoa)) : null;
  return {
    ty_le: v, so_phong: t.phong.length,
    phong_dat: t.phong.filter(function (p) { return p.ky[k0.khoa] && p.ky[k0.khoa].v >= NGUONG_DAT; }).length,
    so_uu_tien: t.uu_tien.length, nguong_uu_tien: NGUONG_UU_TIEN, nguong_dat: NGUONG_DAT,
    ty_le_truoc: vTruoc, ten_ky_truoc: k1 ? thuong(k1) : null,
    chenh: vTruoc == null ? null : Math.round((v - vTruoc) * 10) / 10
  };
}

/* Bảng rút gọn cho thư: hai khối, ba kỳ. Phòng dưới ngưỡng nằm ở mục "Ai làm gì"; chi tiết nằm trong bản in. */
function htmlThuGon(t) {
  if (!t) return '';
  const g = nhomChinh(t);
  const TDT = 'padding:5px 8px;border-bottom:1px solid ' + MUC2 + ';font-size:13px;font-weight:600;color:' + MUC2 + ';vertical-align:bottom;';
  const O = 'padding:8px;border-bottom:1px solid ' + VIEN + ';font-size:13px;color:' + MUC + ';vertical-align:top;';
  // doiChieu = true: dòng toàn khu vực, chữ nhạt và không có thanh để không lẫn với nhóm theo dõi.
  const dong = function (ten, bang, nhom, dam, doiChieu) {
    const n = soPhongNhom(t, bang, nhom);
    if (!n) return '';
    const s = (dam ? 'font-weight:700;background:' + NEN + ';' : '') + (doiChieu ? 'color:' + MUC2 + ';' : '');
    return '<tr><td style="' + O + s + 'padding-left:0;">' + ten
      + (dam ? '' : ' <span style="font-weight:400;color:' + MO + ';white-space:nowrap;">' + n + ' phòng</span>') + '</td>'
      + t.ky.map(function (k, i) {
        const x = lay(bang, nhom, k.khoa);
        return '<td class="d dp' + (i === t.ky.length - 1 ? ' dr' : '') + '" style="' + O + s + 'text-align:right;' + (i === 0 && !doiChieu ? 'font-weight:700;' : '') + '">' + (x ? phanTram(tyLe(x))
          // Chỉ kỳ này của nhóm theo dõi có thanh: ba kỳ đều có thanh thì thư quá nặng.
          + (i === 0 && !doiChieu ? '<div style="margin-top:3px;">' + BD.thanh(tyLe(x), { nguong: NGUONG_DAT, cao: 5 }) + '</div>' : '') : '—') + '</td>';
      }).join('') + '</tr>';
  };
  const khoiNhom = function (ten, nhanTong, bang, doiChieu) {
    const soPhong = soPhongNhom(t, bang, g);
    if (!soPhong) return '';
    return '<tr><td colspan="' + (t.ky.length + 1) + '" style="padding:' + (doiChieu ? '13px' : '8px') + ' 0 5px;font-size:13px;font-weight:700;color:' + XANH + ';">' + ten
      + ' <span style="font-weight:400;color:' + MO + ';">· ' + soPhong + ' phòng</span></td></tr>'
      + t.khu_bang.map(function (khu) { return dong('Khu ' + esc(khu), bang, khu, false, doiChieu); }).join('')
      + (t.toan_nha_may && t.khu_bang.length > 1 ? dong(nhanTong, bang, 'TAT_CA', true, doiChieu) : '');
  };
  return '<div style="font-size:13px;font-weight:700;color:' + XANH + ';line-height:1.4;margin:0 0 5px;">Chênh áp: phòng theo dõi và toàn khu vực</div>'
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>'
    + '<th class="h dl" style="' + TDT + 'text-align:left;padding-left:0;">Tỷ lệ đạt</th>'
    + t.ky.map(function (k, i) {
      return '<th class="h dp' + (i === t.ky.length - 1 ? ' dr' : '') + '" style="' + TDT + 'text-align:right;">' + esc(k.ten)
        + '<br><span style="font-weight:400;">' + esc(k.ngay) + '</span></th>';
    }).join('') + '</tr>'
    + khoiNhom('Phòng theo dõi', 'Toàn bộ', t.tong, false) + khoiNhom('Toàn khu vực', 'Toàn nhà máy', t.doi_chieu, true)
    + '</table><div style="margin-top:8px;font-size:13px;line-height:1.5;color:' + MO + ';">Phòng theo dõi là các phòng đang được cảnh báo chênh áp.</div>';
}

function htmlBanIn(t) {
  if (!t) return '';
  return phanChung(t)
    + tieuDePhan(t.uu_tien.length ? 4 : 3, 'Chi tiết từng phòng theo dõi', 'tỷ lệ điểm đo đạt của từng phòng')
    + bangChiTiet(t) + ghiChu();
}

module.exports = { huong: huong, tongHop: tongHop, htmlThu: htmlThu, htmlThuGon: htmlThuGon, tomTat: tomTat, htmlBanIn: htmlBanIn, nhanKy: nhanKy, NGUONG_DAT: NGUONG_DAT };

});
__dinh_nghia("phan-hoi-bo-phan", function (module, require) {
'use strict';
/* ===========================================================================
 * PHẢN HỒI VÀ KẾT QUẢ KHẮC PHỤC CỦA CÁC BỘ PHẬN
 *
 * Yêu cầu người dùng 31/10/2026: đưa tỷ lệ phản hồi của bộ phận và kết quả khắc
 * phục vào báo cáo tuần/tháng/quý. Cùng cách tính với trang "Phản hồi phiếu qua
 * email" trên web.
 *
 * Dữ liệu vào: d.phan_hoi_khac_phuc do hàm SQL bao_cao_phan_hoi_khac_phuc dựng —
 *   { ky: [ kỳ này, kỳ trước ] }, mỗi kỳ { tu, den, rows: [...], su_co: {...}, has_legacy }.
 * Thiếu khối này (dữ liệu cũ) thì mục không hiện — báo cáo vẫn dựng bình thường.
 *
 * Không xếp hạng và không tô màu theo ngưỡng: chưa có chỉ tiêu phản hồi được duyệt.
 * Không có mẫu thì ghi "không có mẫu", không ghi 0%.
 * "Tự về đạt" tách riêng khỏi "khắc phục": đó là hệ thống tự đóng khi số liệu về
 * dải, không phải bằng chứng bộ phận đã xử lý.
 * ======================================================================== */

const BD = require('./bieu-do-thu.js');
const TEN_BO_PHAN = { IPC: 'IPC', MEP: 'Cơ điện', LOT: 'Trực hồ sơ lô', QA: 'QA' };
const MUC = '#1F2D3D', MUC2 = '#33475B', MO = '#6B7686', NEN = '#F7F9FB', VIEN = '#D9E1E8';
const TH = 'padding:9px 6px;background:#F3F6F9;border-bottom:1px solid ' + VIEN + ';font-size:12px;color:#4A5D70;font-weight:600;';
const TD = 'padding:9px 6px;border-bottom:1px solid #E3E8EF;font-size:13px;color:' + MUC + ';';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function so1(v) { return (Math.round(Number(v) * 10) / 10).toFixed(1).replace('.', ','); }
function ddmm(s) { const p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1]; }
function nhanKy(k) { return ddmm(k.tu) + '–' + ddmm(k.den); }

/* Gộp kỳ này với kỳ trước theo bộ phận. Trả null nếu thiếu dữ liệu. */
/* IPC theo khu của kỳ này, kèm so với kỳ trước. Khu không có mẫu ở cả hai kỳ thì bỏ. */
function ipcTheoKhu(nay, truoc) {
  return (Array.isArray(nay.ipc_theo_khu) ? nay.ipc_theo_khu : []).map(function (r) {
    const rt = truoc && (truoc.ipc_theo_khu || []).find(function (x) { return x.khu === r.khu; });
    const coMau = Number(r.denominator) > 0 && r.rate_pct != null;
    const coMauTruoc = !!rt && Number(rt.denominator) > 0 && rt.rate_pct != null;
    return {
      ten: 'Khu ' + r.khu + (r.khu === 'Q2' ? ' (Vi sinh)' : ''),
      can: Number(r.denominator) || 0,
      da: Number(r.responded) || 0,
      ty_le: coMau ? Number(r.rate_pct) : null,
      chenh: coMau && coMauTruoc ? Number(r.rate_pct) - Number(rt.rate_pct) : null,
      co_mau_truoc: coMauTruoc
    };
  }).filter(function (h) { return h.can > 0 || h.co_mau_truoc; });
}

function tongHop(d) {
  const khoi = d && d.phan_hoi_khac_phuc;
  const ky = khoi && khoi.ky;
  if (!Array.isArray(ky) || !ky[0] || !Array.isArray(ky[0].rows)) return null;
  const truoc = ky[1] || null;
  const hang = ky[0].rows.map(function (r) {
    const rt = truoc && (truoc.rows || []).find(function (x) { return x.role === r.role; });
    const coMau = Number(r.denominator) > 0 && r.rate_pct != null;
    const coMauTruoc = !!rt && Number(rt.denominator) > 0 && rt.rate_pct != null;
    return {
      role: r.role,
      ten: TEN_BO_PHAN[r.role] || r.role,
      can: Number(r.denominator) || 0,
      da: Number(r.responded) || 0,
      ty_le: coMau ? Number(r.rate_pct) : null,
      ty_le_truoc: coMauTruoc ? Number(rt.rate_pct) : null,
      chenh: coMau && coMauTruoc ? Number(r.rate_pct) - Number(rt.rate_pct) : null,
      khac_phuc: r.khac_phuc == null ? null : Number(r.khac_phuc),
      tu_ve_dat: Number(r.tu_ve_dat) || 0,
      dong_khac: Number(r.dong_khac) || 0,
      con_mo: Number(r.con_mo) || 0,
      ph: r.ph_tu_ve_dat == null ? null : { khac_phuc: Number(r.ph_khac_phuc) || 0, tu_ve_dat: Number(r.ph_tu_ve_dat) || 0,
        dong_khac: Number(r.ph_dong_khac) || 0, con_mo: Number(r.ph_con_mo) || 0 }
    };
  });
  const sc = ky[0].su_co || {};
  return {
    ky: ky[0],
    ky_truoc: truoc,
    ipc_khu: ipcTheoKhu(ky[0], truoc),
    hang: hang,
    su_co: {
      tong: Number(sc.tong) || 0,
      khac_phuc: Number(sc.khac_phuc) || 0,
      tu_ve_dat: Number(sc.tu_ve_dat) || 0,
      dong_khac: Number(sc.dong_khac) || 0,
      con_mo: Number(sc.con_mo) || 0
    },
    co_thu_cu: !!ky[0].has_legacy,
    sau_phan_hoi: ky[0].sau_phan_hoi || null,
    chi_tiet: Array.isArray(ky[0].chi_tiet) ? ky[0].chi_tiet : []
  };
}

function chuChenh(h) {
  if (h.ty_le == null) return '—';
  if (h.chenh == null) return 'kỳ trước không có mẫu';
  const c = Math.round(h.chenh * 10) / 10;
  if (c === 0) return 'không đổi';
  return '<span style="white-space:nowrap;">' + (c > 0 ? '+' : '−') + so1(Math.abs(c)) + ' điểm %</span>';
}

function loiChinh(t) {
  const s = t.su_co;
  if (!s.tong) {
    return 'Trong kỳ ' + nhanKy(t.ky) + ' không có sự cố nào được gửi thư trong giờ làm việc, nên chưa có mẫu để tính.';
  }
  return 'Trong kỳ ' + nhanKy(t.ky) + ' có <b>' + s.tong + ' sự cố</b> được gửi thư trong giờ làm việc: '
    + '<b>' + s.khac_phuc + '</b> được bộ phận ghi nhận đã khắc phục, '
    + '<b>' + s.tu_ve_dat + '</b> tự về đạt và được hệ thống đóng, '
    + '<b>' + s.dong_khac + '</b> đóng theo cách khác, '
    + '<b>' + s.con_mo + '</b> còn mở lúc chốt kỳ.';
}

function bangPhanHoi(t) {
  const dong = function (h, phu) {
    return '<tr><td style="' + TD + (phu ? 'padding-left:21px;font-weight:400;' : 'font-weight:600;') + '">' + esc(h.ten) + '</td>'
      + '<td style="' + TD + 'text-align:right;">' + h.da + ' / ' + h.can + '</td>'
      + '<td style="' + TD + 'text-align:right;font-weight:' + (phu ? 400 : 700) + ';">' + (h.ty_le == null ? 'không có mẫu' : so1(h.ty_le) + '%') + '</td>'
      + '<td style="' + TD + 'text-align:right;color:' + MUC2 + ';">' + chuChenh(h) + '</td></tr>';
  };
  const hang = t.hang.map(function (h) {
    return dong(h) + (h.role === 'IPC' ? t.ipc_khu.map(function (x) { return dong(x, true); }).join('') : '');
  }).join('');
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ' + VIEN + ';">'
    + '<tr><td style="' + TH + '">Bộ phận</td><td style="' + TH + 'text-align:right;">Đã phản hồi / cần phản hồi</td>'
    + '<td style="' + TH + 'text-align:right;">Tỷ lệ phản hồi</td>'
    + '<td style="' + TH + 'text-align:right;">So với kỳ trước' + (t.ky_truoc ? ' (' + nhanKy(t.ky_truoc) + ')' : '') + '</td></tr>'
    + hang + '</table>';
}

function bangKetQua(t) {
  function dong(ten, kp, tu, khac, mo, dam) {
    const s = TD + 'text-align:right;' + (dam ? 'font-weight:700;background:' + NEN + ';' : '');
    return '<tr><td style="' + TD + 'font-weight:' + (dam ? 700 : 600) + ';' + (dam ? 'background:' + NEN + ';' : '') + '">' + esc(ten) + '</td>'
      + '<td style="' + s + '">' + (kp == null ? 'không áp dụng' : kp) + '</td><td style="' + s + '">' + tu + '</td>'
      + '<td style="' + s + '">' + khac + '</td><td style="' + s + '">' + mo + '</td></tr>';
  }
  const hang = t.hang.map(function (h) { return dong(h.ten, h.khac_phuc, h.tu_ve_dat, h.dong_khac, h.con_mo, false); }).join('');
  const s = t.su_co;
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ' + VIEN + ';margin-top:12px;">'
    + '<tr><td style="' + TH + '">Sự cố bộ phận được báo</td><td style="' + TH + 'text-align:right;">Bộ phận ghi nhận khắc phục</td>'
    + '<td style="' + TH + 'text-align:right;">Tự về đạt</td><td style="' + TH + 'text-align:right;">Đóng cách khác</td>'
    + '<td style="' + TH + 'text-align:right;">Còn mở</td></tr>'
    + hang + dong('Toàn bộ, mỗi sự cố tính một lần', s.khac_phuc, s.tu_ve_dat, s.dong_khac, s.con_mo, true)
    + '</table>';
}

function ghiChu(t) {
  const dong = [
    ['Cần phản hồi', 'mỗi cặp sự cố và bộ phận tính một lần, nếu bộ phận được gửi thư trong giờ làm việc; thư ngoài giờ không tính.'],
    ['Đã phản hồi', 'người của đúng bộ phận thao tác trên web hoặc từ thư, sau thư đầu tiên và trước lúc chốt kỳ.'],
    ['Bộ phận ghi nhận khắc phục', 'bộ phận tự bấm "đã khắc phục" hoặc "xử lý xong"; hệ thống không kiểm chứng việc đã làm. Trực hồ sơ lô chỉ điều phối nên không áp dụng.'],
    ['Tự về đạt', 'số liệu trở lại trong giới hạn đủ 2 giờ liên tục và hệ thống tự đóng; không có nghĩa bộ phận đã xử lý.'],
    ['Cộng theo hàng', 'một sự cố có thể gửi cho nhiều bộ phận, nên không cộng các hàng bộ phận với nhau.']
  ];
  if (t.co_thu_cu) dong.push(['Thư định dạng cũ', 'chỉ tính khi xác minh được liên kết thao tác trong thư.']);
  return '<div style="margin-top:12px;padding:10px 14px;background:' + NEN + ';border-radius:6px;font-size:12px;line-height:1.6;color:#4A5D70;">'
    + '<b style="color:' + MUC2 + ';">Ghi chú</b>'
    + dong.map(function (x) { return '<div><b>' + x[0] + ':</b> ' + x[1] + '</div>'; }).join('') + '</div>';
}

const HANH_DONG = {
  ipc_nhan_viec: 'IPC nhận kiểm tra', ipc_bao_co_dien: 'IPC chuyển Cơ điện', ipc_binh_thuong: 'IPC xác nhận bình thường',
  ipc_da_khac_phuc: 'IPC báo đã khắc phục', mep_tiep_nhan: 'Cơ điện tiếp nhận', mep_cho_xu_ly: 'Cơ điện chờ xử lý',
  mep_khong_xu_ly_duoc: 'Cơ điện báo không xử lý được', mep_xu_ly_xong: 'Cơ điện báo xử lý xong',
  qa_nhan_ra_soat: 'QA nhận rà soát', qa_da_khac_phuc: 'QA báo đã khắc phục', qa_mo_lai: 'QA mở lại'
};
const KET_QUA = { khac_phuc: 'Bộ phận ghi nhận đã khắc phục', tu_ve_dat: 'Tự về đạt, hệ thống đóng', dong_khac: 'Đóng cách khác', con_mo: 'Còn mở lúc chốt kỳ' };
const SO_DONG_CHI_TIET = 8;

function bang(dau, hang) {
  const TDT = 'padding:8px;background:' + NEN + ';border-bottom:1px solid ' + MUC2 + ';font-size:12px;font-weight:600;color:' + MUC2 + ';vertical-align:bottom;';
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>'
    + dau.map(function (x, i) {
      return '<th class="h ' + (i === 0 ? 'dl' : 'dp') + (i === dau.length - 1 ? ' dr' : '') + '" style="' + TDT + 'text-align:' + (i === 0 ? 'left;padding-left:0' : 'right') + ';">' + x + '</th>';
    }).join('') + '</tr>'
    + hang.map(function (r) {
      const O = 'padding:9px 8px;border-bottom:1px solid #E3E8EF;font-size:14px;color:' + MUC + ';vertical-align:top;' + (r.dam ? 'font-weight:700;background:' + NEN + ';' : '');
      return '<tr>' + r.o.map(function (x, i) {
        return '<td class="d ' + (i === 0 ? 'dl' : 'dp') + (i === r.o.length - 1 ? ' dr' : '') + '" style="' + O + 'text-align:' + (i === 0 ? 'left;padding-left:0;font-weight:600' : 'right') + ';">' + x + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</table>';
}
function tieuDeNho(chu) {
  return '<div style="margin:16px 0 6px;font-size:15px;font-weight:700;color:' + MUC + ';">' + chu + '</div>';
}

/* Trả lời "có phản hồi thì có khắc phục được không": so sự cố có và không có phản hồi của bên xử lý.
 * Chỉ nêu số quan sát, không kết luận nguyên nhân: số mẫu nhỏ và sự cố tự về đạt không chứng minh phản hồi có tác dụng. */
function khoiSauPhanHoi(t) {
  const sp = t.sau_phan_hoi;
  if (!sp || !sp.co || !sp.khong) return '';
  const so = function (x) { return Number(x) || 0; };
  const cau = so(sp.co.tong)
    ? 'Trong <b>' + so(sp.co.tong) + ' sự cố</b> có IPC, Cơ điện hoặc QA phản hồi: <b>' + so(sp.co.khac_phuc) + '</b> được bộ phận ghi nhận đã khắc phục, <b>'
      + so(sp.co.tu_ve_dat) + '</b> tự về đạt, <b>' + so(sp.co.dong_khac) + '</b> đóng cách khác, <b>' + so(sp.co.con_mo) + '</b> còn mở lúc chốt kỳ.'
    : 'Kỳ này không có sự cố nào được IPC, Cơ điện hoặc QA phản hồi.';
  const dong = function (ten, x) { return { o: [ten, so(x.tong), so(x.khac_phuc), so(x.tu_ve_dat), so(x.dong_khac), so(x.con_mo)] }; };
  const ct = t.chi_tiet.slice(0, SO_DONG_CHI_TIET);
  return tieuDeNho('Có phản hồi thì sự cố có được khắc phục không?')
    + '<p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:' + MUC2 + ';">' + cau + '</p>'
    + bang(['Nhóm sự cố', 'Số sự cố', 'Bộ phận khắc phục', 'Tự về đạt', 'Đóng cách khác', 'Còn mở'],
        [dong('Có phản hồi', sp.co), dong('Không có phản hồi', sp.khong)])
    + (ct.length
      ? tieuDeNho('Các sự cố đã có phản hồi')
        + bang(['Phòng · sự cố', 'Phản hồi', 'Kết quả'], ct.map(function (c) {
          return { o: [esc(c.ma_phong) + ' <span style="font-weight:400;color:' + MO + ';white-space:nowrap;">số ' + esc(c.ma_su_co) + '</span>',
            esc(HANH_DONG[c.hanh_dong] || c.hanh_dong),
            esc(KET_QUA[c.ket_qua] || c.ket_qua) + (c.gio_den_dong != null
              ? '<div style="font-size:12px;color:' + MO + ';">đóng sau ' + so1(c.gio_den_dong) + ' giờ từ thư đầu</div>' : '')] };
        }))
        + (t.chi_tiet.length > ct.length ? '<div style="font-size:13px;color:' + MO + ';margin-top:6px;">Còn ' + (t.chi_tiet.length - ct.length) + ' sự cố nữa có phản hồi.</div>' : '')
      : '')
    + '<div style="font-size:13px;color:' + MO + ';margin-top:8px;line-height:1.5;">Đây là số quan sát, chưa đủ để kết luận phản hồi làm sự cố hết: số mẫu nhỏ, và sự cố tự về đạt có thể do nguyên nhân khác.</div>';
}

/* Bản rút gọn cho thư: tỷ lệ theo bộ phận và một câu kết quả; từng sự cố nằm trong bản in. */
function htmlThu(t) {
  if (!t) return '';
  const sp = t.sau_phan_hoi;
  const so = function (x) { return Number(x) || 0; };
  const cau = function (ten, x) {
    return '<b>' + ten + ' (' + so(x.tong) + ' sự cố):</b> ' + so(x.khac_phuc) + ' bộ phận ghi nhận khắc phục, ' + so(x.tu_ve_dat) + ' tự về đạt, '
      + so(x.dong_khac) + ' đóng cách khác, ' + so(x.con_mo) + ' còn mở.';
  };
  return '<div style="margin:0 0 5px;font-size:13px;font-weight:700;color:' + MUC + ';">Tỷ lệ phản hồi</div>'
    + bang(['Bộ phận', 'Đã / cần', 'Tỷ lệ', 'So với kỳ trước'], t.hang.reduce(function (ra, h) {
      ra.push({ o: [esc(h.ten), h.da + '/' + h.can, '<b>' + (h.ty_le == null ? 'không có mẫu' : so1(h.ty_le) + '%') + '</b>', chuChenh(h)] });
      if (h.role === 'IPC') {
        t.ipc_khu.forEach(function (x) {
          ra.push({ o: ['<span style="font-weight:400;padding-left:13px;">' + esc(x.ten) + '</span>', x.da + '/' + x.can, x.ty_le == null ? 'không có mẫu' : so1(x.ty_le) + '%', chuChenh(x)] });
        });
      }
      return ra;
    }, []))
    + (sp && sp.co && sp.khong
      ? '<div style="margin-top:8px;font-size:13px;line-height:1.6;color:' + MUC2 + ';">' + cau('Có phản hồi', sp.co) + '<br>' + cau('Không có phản hồi', sp.khong)
        + '<br><span style="color:' + MO + ';">Đây là số quan sát, chưa đủ để kết luận phản hồi làm sự cố hết. "Tự về đạt" không có nghĩa bộ phận đã xử lý.</span></div>'
      : '');
}

/* Định nghĩa dùng khi cần ghi chú đầy đủ. */
function ghiChuThu(t) {
  if (!t) return [];
  const ds = [
    ['Tỷ lệ phản hồi', 'số sự cố bộ phận đã thao tác trên số sự cố bộ phận được gửi thư trong giờ làm việc, trước lúc chốt kỳ.'],
    ['Có phản hồi', 'IPC, Cơ điện hoặc QA đã thao tác; Trực hồ sơ lô chỉ nhắc và điều phối nên không tính vào nhóm này.'],
    ['Bộ phận khắc phục', 'bộ phận tự bấm "đã khắc phục" hoặc "xử lý xong", hệ thống không kiểm chứng việc đã làm. Trực hồ sơ lô chỉ điều phối nên không áp dụng.'],
    ['Tự về đạt', 'số liệu trở lại trong giới hạn đủ 2 giờ liên tục và hệ thống tự đóng; không có nghĩa bộ phận đã xử lý.']
  ];
  if (t.co_thu_cu) ds.push(['Thư định dạng cũ', 'chỉ tính khi xác minh được liên kết thao tác trong thư.']);
  return ds;
}

function html(t) {
  if (!t) return '';
  return '<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:' + MUC2 + ';">' + loiChinh(t) + '</p>'
    + bangPhanHoi(t) + bangKetQua(t) + khoiSauPhanHoi(t) + ghiChu(t);
}

module.exports = { tongHop: tongHop, html: html, htmlThu: htmlThu, ghiChuThu: ghiChuThu };

});
__dinh_nghia("bien-dong-phong-theo-doi", function (module, require) {
'use strict';
/* ===========================================================================
 * PHÒNG THEO DÕI: BIẾN ĐỘNG SO VỚI KỲ LIỀN TRƯỚC + CẢNH BÁO VÀ TÁC ĐỘNG
 *
 * Yêu cầu người dùng 09/11/2026 (người xử lý hệ thống BMS): đọc thư tuần là biết
 *   · tuần qua phòng theo dõi nào tốt nhất, tỷ lệ đạt tăng;
 *   · phòng nào kém, tỷ lệ đạt giảm, giảm ở phòng nào, khu nào;
 *   · phòng đó có cảnh báo không, có bộ phận nào tác động không.
 *
 * Chỉ tiêu: tỷ lệ điểm đo chênh áp đạt (cùng chỉ tiêu người dùng chốt 29/10/2026,
 * cùng cách tính với chenh-ap-phong-theo-doi.js): tổng điểm đạt / tổng điểm ghi.
 * Mức thay đổi = kỳ này − kỳ liền trước, đơn vị điểm phần trăm. Chênh dưới
 * NGUONG_BIEN_DONG điểm ghi "không đổi" để dao động nhỏ không thành tin tăng/giảm.
 *
 * Dữ liệu vào (node Supabase của WF5):
 *   · d.dp_phong_theo_doi            — phạm vi phòng theo dõi + ky[0].diem của kỳ này
 *   · d.dp_ky_truoc = { tu, den, diem: { 'C1.R11': [điểm ghi, điểm đạt] } } — kỳ liền trước
 *   · d.phan_hoi_khac_phuc.ky[0].theo_phong — mỗi phòng: so_su_co (sự cố được gửi thư
 *     cảnh báo trong giờ làm việc), co_tac_dong (có IPC/Cơ điện/QA thao tác), bo_phan,
 *     khac_phuc / tu_ve_dat / dong_khac / con_mo (migration 20261109a).
 * Thiếu dp_ky_truoc (dữ liệu cũ) thì tongHop trả null, thư bỏ mục này, không vỡ.
 * Thiếu theo_phong thì vẫn có phần biến động, cột cảnh báo ghi "—".
 *
 * Mô-đun chỉ gom số liệu và dựng bản in; thư (email.node.js) tự vẽ bằng mảnh
 * dựng sẵn của nó để cùng kiểu dáng với các mục khác.
 * ========================================================================= */

const PTD = require('./chenh-ap-phong-theo-doi.js');
const NGUONG_BIEN_DONG = 2;     // điểm %, người dùng chốt 09/11/2026
const TEN_BO_PHAN = { IPC: 'IPC', MEP: 'Cơ điện', QA: 'QA', LOT: 'Trực hồ sơ lô' };
const TEN_KY_TRUOC = { TUAN: 'tuần trước', THANG: 'tháng trước', QUY: 'quý trước' };
const TEN_KY_NAY = { TUAN: 'tuần này', THANG: 'tháng này', QUY: 'quý này' };

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function so1(v) { return (Math.round(Number(v) * 10) / 10).toFixed(1).replace('.', ','); }
function phanTram(v) { return v == null ? '—' : so1(v) + '%'; }
function hoaDau(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function tyLe(x) { return x && x.ghi > 0 ? 100 * x.dat / x.ghi : null; }

/* Xếp loại mức thay đổi. null = không so được (kỳ trước không có số đo). */
function xuHuong(chenh) {
  if (chenh == null) return null;
  if (chenh >= NGUONG_BIEN_DONG) return 'tang';
  if (chenh <= -NGUONG_BIEN_DONG) return 'giam';
  return 'giu';
}
/* "+3,2 điểm", "−3,2 điểm", "không đổi", "chưa có số kỳ trước". Dấu trừ là U+2212 cho dễ đọc. */
function chuChenh(chenh) {
  const h = xuHuong(chenh);
  if (h == null) return 'chưa có số kỳ trước';
  if (h === 'giu') return 'không đổi';
  return (chenh > 0 ? '+' : '−') + so1(Math.abs(chenh)) + ' điểm';
}

function docDiem(dm, ma, nhan) {
  if (dm == null) return null;
  if (!Array.isArray(dm) || !(Number(dm[0]) > 0) || !(Number(dm[1]) >= 0) || Number(dm[1]) > Number(dm[0])) {
    throw new Error('BIEN_DONG_PHONG_THEO_DOI: sai số điểm đo của ' + ma + ' (' + nhan + ')');
  }
  return { ghi: Number(dm[0]), dat: Number(dm[1]) };
}

/* Một câu tóm tắt cảnh báo của phòng: "4 cảnh báo · IPC thao tác 1/4". */
function chuCanhBao(cb) {
  if (!cb) return 'Không có cảnh báo';
  const bp = (cb.bo_phan || []).map(function (r) { return TEN_BO_PHAN[r] || r; });
  return cb.so_su_co + ' cảnh báo · ' + (cb.co_tac_dong
    ? (bp.length ? bp.join(', ') : 'Có bộ phận') + ' thao tác ' + cb.co_tac_dong + '/' + cb.so_su_co
    : 'không bộ phận nào thao tác');
}
function chuKetQua(cb) {
  if (!cb) return '—';
  const ds = [];
  if (cb.khac_phuc) ds.push(cb.khac_phuc + ' bộ phận khắc phục');
  if (cb.tu_ve_dat) ds.push(cb.tu_ve_dat + ' tự về đạt');
  if (cb.dong_khac) ds.push(cb.dong_khac + ' đóng cách khác');
  if (cb.con_mo) ds.push(cb.con_mo + ' còn mở');
  return ds.join(' · ') || '—';
}

/* ===== Gom số liệu ======================================================== */
function tongHop(d, khuBaoCao) {
  if (!d || !d.dp_ky_truoc || !d.dp_ky_truoc.diem || !d.dp_phong_theo_doi) return null;
  const td = PTD.tongHop(d, khuBaoCao);
  if (!td || !td.co_diem) return null;
  const maKy = String(d.ky || '').toUpperCase();
  const diemNay = td.ky[0].diem || {};
  const diemTruoc = d.dp_ky_truoc.diem;
  const kyPH = d.phan_hoi_khac_phuc && Array.isArray(d.phan_hoi_khac_phuc.ky) ? d.phan_hoi_khac_phuc.ky[0] : null;
  const coCanhBao = !!(kyPH && Array.isArray(kyPH.theo_phong));
  const cbTheoMa = {};
  (coCanhBao ? kyPH.theo_phong : []).forEach(function (r) {
    cbTheoMa[r.ma_phong] = {
      so_su_co: Number(r.so_su_co) || 0, co_tac_dong: Number(r.co_tac_dong) || 0,
      bo_phan: Array.isArray(r.bo_phan) ? r.bo_phan : [],
      khac_phuc: Number(r.khac_phuc) || 0, tu_ve_dat: Number(r.tu_ve_dat) || 0,
      dong_khac: Number(r.dong_khac) || 0, con_mo: Number(r.con_mo) || 0
    };
  });

  const phong = td.phong.map(function (p) {
    const nay = docDiem(diemNay[p.ma], p.ma, 'kỳ này');
    const truoc = docDiem(diemTruoc[p.ma], p.ma, 'kỳ trước');
    const vNay = tyLe(nay), vTruoc = tyLe(truoc);
    const chenh = vNay != null && vTruoc != null ? vNay - vTruoc : null;
    return { ma: p.ma, ten: p.ten, khu: p.khu, muc: p.muc, nay: nay, truoc: truoc,
      v: vNay, v_truoc: vTruoc, chenh: chenh, xu_huong: xuHuong(chenh),
      canh_bao: cbTheoMa[p.ma] || null };
  }).filter(function (p) { return p.nay; });
  if (!phong.length) return null;

  // Nhóm (khu và tất cả): kỳ trước chỉ cộng phòng có số ở cả hai kỳ, để hai con số so cùng một nhóm phòng.
  const gom = function (ds) {
    const n = { ghi: 0, dat: 0 }, t = { ghi: 0, dat: 0 }, nc = { ghi: 0, dat: 0 };
    ds.forEach(function (p) {
      n.ghi += p.nay.ghi; n.dat += p.nay.dat;
      if (p.truoc) { t.ghi += p.truoc.ghi; t.dat += p.truoc.dat; nc.ghi += p.nay.ghi; nc.dat += p.nay.dat; }
    });
    const v = tyLe(n), vt = tyLe(t), vnc = tyLe(nc);
    const chenh = vnc != null && vt != null ? vnc - vt : null;
    return { so_phong: ds.length, v: v, v_truoc: vt, chenh: chenh, xu_huong: xuHuong(chenh),
      so_tang: ds.filter(function (p) { return p.xu_huong === 'tang'; }).length,
      so_giam: ds.filter(function (p) { return p.xu_huong === 'giam'; }).length };
  };
  const khu = td.khu.map(function (k) {
    return Object.assign({ khu: k }, gom(phong.filter(function (p) { return p.khu === k; })));
  }).filter(function (x) { return x.so_phong; });
  const tatCa = gom(phong);

  const soSanh = phong.filter(function (p) { return p.chenh != null; });
  const tang = soSanh.filter(function (p) { return p.xu_huong === 'tang'; })
    .sort(function (a, b) { return b.chenh - a.chenh; });
  const giam = soSanh.filter(function (p) { return p.xu_huong === 'giam'; })
    .sort(function (a, b) { return a.chenh - b.chenh; });
  const theoTyLe = phong.slice().sort(function (a, b) { return b.v - a.v || String(a.ma).localeCompare(String(b.ma), 'vi', { numeric: true }); });
  // Phòng có cảnh báo: phòng không bộ phận nào thao tác xếp trước, rồi theo số cảnh báo.
  const canhBao = phong.filter(function (p) { return p.canh_bao && p.canh_bao.so_su_co > 0; })
    .sort(function (a, b) {
      return (a.canh_bao.co_tac_dong > 0) - (b.canh_bao.co_tac_dong > 0)
        || b.canh_bao.so_su_co - a.canh_bao.so_su_co
        || String(a.ma).localeCompare(String(b.ma), 'vi', { numeric: true });
    });
  const tongCB = canhBao.reduce(function (s, p) { return s + p.canh_bao.so_su_co; }, 0);
  const tongTD = canhBao.reduce(function (s, p) { return s + p.canh_bao.co_tac_dong; }, 0);

  return {
    ma_ky: maKy,
    ten_ky_nay: TEN_KY_NAY[maKy] || 'kỳ này',
    ten_ky_truoc: TEN_KY_TRUOC[maKy] || 'kỳ trước',
    ky_truoc: { tu: d.dp_ky_truoc.tu, den: d.dp_ky_truoc.den },
    nguong: NGUONG_BIEN_DONG,
    phong: phong, khu: khu, tat_ca: tatCa,
    tang: tang, giam: giam,
    so_giu: soSanh.filter(function (p) { return p.xu_huong === 'giu'; }).length,
    so_chua_so: phong.length - soSanh.length,
    cao_nhat: theoTyLe.slice(0, 3),
    thap_nhat: theoTyLe.slice().reverse().slice(0, 3),
    co_canh_bao: coCanhBao,
    canh_bao: canhBao,
    tong_canh_bao: tongCB, tong_tac_dong: tongTD,
    so_phong_khong_tac_dong: canhBao.filter(function (p) { return !p.canh_bao.co_tac_dong; }).length,
    // Phòng giảm mà không ai thao tác: điều người xử lý hệ thống cần nhìn thấy đầu tiên.
    giam_khong_tac_dong: giam.filter(function (p) { return p.canh_bao && p.canh_bao.so_su_co > 0 && !p.canh_bao.co_tac_dong; })
  };
}

/* Câu dẫn chung cho thư và bản in, rút thẳng từ số liệu. */
function cauDan(t) {
  const a = t.tat_ca;
  const khuGiam = t.khu.filter(function (k) { return k.xu_huong === 'giam'; }).map(function (k) { return 'khu ' + k.khu; });
  const khuTang = t.khu.filter(function (k) { return k.xu_huong === 'tang'; }).map(function (k) { return 'khu ' + k.khu; });
  return '<b>' + a.so_phong + ' phòng theo dõi: ' + phanTram(a.v) + '</b>, ' + t.ten_ky_truoc + ' ' + phanTram(a.v_truoc)
    + ' (' + chuChenh(a.chenh) + '). '
    + t.tang.length + ' phòng tăng, ' + t.giam.length + ' phòng giảm, ' + t.so_giu + ' phòng không đổi'
    + (t.so_chua_so ? ', ' + t.so_chua_so + ' phòng chưa có số ' + t.ten_ky_truoc : '') + '.'
    + (khuGiam.length ? ' Giảm ở ' + khuGiam.join(', ') + '.' : '')
    + (khuTang.length ? ' Tăng ở ' + khuTang.join(', ') + '.' : '');
}

function cauCanhBao(t) {
  if (!t.co_canh_bao) return '';
  if (!t.canh_bao.length) return 'Không phòng theo dõi nào có cảnh báo được gửi thư trong kỳ.';
  return '<b>' + t.canh_bao.length + ' phòng theo dõi có cảnh báo</b>, tổng ' + t.tong_canh_bao + ' sự cố được gửi thư; '
    + t.tong_tac_dong + ' sự cố có IPC, Cơ điện hoặc QA thao tác. '
    + (t.so_phong_khong_tac_dong
      ? '<b>' + t.so_phong_khong_tac_dong + ' phòng không có bộ phận nào thao tác.</b>'
      : 'Phòng nào có cảnh báo cũng có bộ phận thao tác.');
}

const GHI_CHU = [
  ['Tỷ lệ đạt', 'tỷ lệ điểm đo chênh áp đạt = tổng điểm đo trong giới hạn / tổng điểm đo ghi được, tính cả hai phía giới hạn.'],
  ['Thay đổi', 'kỳ này trừ kỳ liền trước, đơn vị điểm phần trăm; chênh dưới ' + NGUONG_BIEN_DONG + ' điểm ghi "không đổi". Số của khu và của cả nhóm chỉ so các phòng có số ở cả hai kỳ.'],
  ['Cảnh báo', 'sự cố của phòng (mọi chỉ tiêu) được gửi thư cảnh báo trong giờ làm việc của kỳ; cùng tập sự cố với tỷ lệ phản hồi.'],
  ['Thao tác', 'IPC, Cơ điện hoặc QA bấm một thao tác trong thư hoặc trên web sau thư đầu tiên. Trực hồ sơ lô chỉ nhắc và điều phối nên không tính. "Tự về đạt" không có nghĩa bộ phận đã xử lý.']
];

/* ===== Bản in: đủ mọi phòng theo dõi ===================================== */
function htmlBanIn(t) {
  if (!t) return '';
  const lop = function (v) { return v == null ? 'mo' : (v >= PTD.NGUONG_DAT ? 'ls-tot' : 'ls-xau'); };
  const oChenh = function (x) {
    const h = x.xu_huong;
    return '<td class="so"><span class="' + (h === 'tang' ? 'ls-tot' : h === 'giam' ? 'ls-xau' : 'mo') + '">' + chuChenh(x.chenh) + '</span></td>';
  };
  const dongKhu = t.khu.concat([Object.assign({ khu: null }, t.tat_ca)]);
  const dsPhong = t.phong.slice().sort(function (a, b) {
    return (a.chenh == null ? 999 : a.chenh) - (b.chenh == null ? 999 : b.chenh)
      || String(a.ma).localeCompare(String(b.ma), 'vi', { numeric: true });
  });
  return '<p class="mota">' + cauDan(t) + '</p>'
    + '<div class="cuon-ngang"><table><thead><tr><th>Khu</th><th class="so">' + esc(hoaDau(t.ten_ky_nay)) + '</th><th class="so">'
    + esc(hoaDau(t.ten_ky_truoc)) + '</th><th class="so">Thay đổi</th><th class="so">Phòng tăng / giảm</th></tr></thead><tbody>'
    + dongKhu.map(function (k) {
        return '<tr' + (k.khu ? '' : ' class="dong-nhan"') + '><td>' + (k.khu ? 'Khu ' + esc(k.khu) : 'Tất cả phòng theo dõi') + ' <span class="mo">(' + k.so_phong + ' phòng)</span></td>'
          + '<td class="so dam"><span class="' + lop(k.v) + '">' + phanTram(k.v) + '</span></td>'
          + '<td class="so">' + phanTram(k.v_truoc) + '</td>' + oChenh(k)
          + '<td class="so">' + k.so_tang + ' / ' + k.so_giam + '</td></tr>';
      }).join('')
    + '</tbody></table></div>'
    + '<h4>Từng phòng theo dõi, giảm nhiều nhất trước</h4>'
    + '<div class="cuon-ngang"><table><thead><tr><th>Phòng</th><th>Khu</th><th class="so">' + esc(hoaDau(t.ten_ky_nay)) + '</th><th class="so">'
    + esc(hoaDau(t.ten_ky_truoc)) + '</th><th class="so">Thay đổi</th><th>Cảnh báo trong kỳ</th><th>Kết quả</th></tr></thead><tbody>'
    + dsPhong.map(function (p) {
        const khongTD = p.canh_bao && p.canh_bao.so_su_co > 0 && !p.canh_bao.co_tac_dong;
        return '<tr><td><b>' + esc(p.ma) + '</b> ' + esc(p.ten || '') + '</td><td>' + esc(p.khu) + '</td>'
          + '<td class="so dam"><span class="' + lop(p.v) + '">' + phanTram(p.v) + '</span></td>'
          + '<td class="so">' + phanTram(p.v_truoc) + '</td>' + oChenh(p)
          + '<td' + (khongTD ? ' class="ls-xau"' : '') + '>' + (t.co_canh_bao ? esc(chuCanhBao(p.canh_bao)) : '—') + '</td>'
          + '<td>' + esc(chuKetQua(p.canh_bao)) + '</td></tr>';
      }).join('')
    + '</tbody></table></div>'
    + (t.co_canh_bao ? '<p class="mota">' + cauCanhBao(t) + '</p>' : '')
    + '<p class="mota">' + GHI_CHU.map(function (x) { return '<b>' + x[0] + ':</b> ' + x[1]; }).join('<br>') + '</p>';
}

module.exports = {
  tongHop: tongHop, htmlBanIn: htmlBanIn, cauDan: cauDan, cauCanhBao: cauCanhBao,
  chuChenh: chuChenh, chuCanhBao: chuCanhBao, chuKetQua: chuKetQua, xuHuong: xuHuong,
  GHI_CHU: GHI_CHU, NGUONG_BIEN_DONG: NGUONG_BIEN_DONG
};

});
__dinh_nghia("xu-huong-ky", function (module, require) {
'use strict';
/* ===========================================================================
 * XU HƯỚNG TUẦN VÀ XU HƯỚNG THÁNG CHO THƯ / BẢN IN THÁNG, QUÝ
 *
 * Yêu cầu người dùng 09/11/2026: báo cáo tháng và quý dùng form của báo cáo tuần,
 * thêm dữ liệu xu hướng tuần và xu hướng tháng để biết tình trạng chi tiết.
 * Chốt: xu hướng tháng lấy 3 tháng (thư tháng: tháng này + 2 tháng trước;
 * thư quý: 3 tháng của quý). Thư tuần không có mục này.
 *
 * Dữ liệu vào: d.xu_huong_chi_tiet do node Supabase của WF5 cấp (chỉ cho THANG, QUY):
 *   { phong_khu: { 'C1.R11': 'C1', ... }      — phòng theo dõi chênh áp và khu của phòng
 *     tuan:  [ đoạn ],  thang: [ đoạn ] }      — xếp cũ → mới
 *   đoạn = { tu, den, tong: { ty_le, so_ngay }, khu: { C1: ty_le, ... },
 *            diem: { 'C1.R11': [điểm ghi, điểm đạt] } }
 * Tuần là thứ Hai → Chủ nhật, cắt theo ngày đầu/cuối kỳ (tuần đầu, tuần cuối có thể ít ngày).
 *
 * Hai chỉ tiêu, cùng cách tính với phần còn lại của báo cáo:
 *   · Tỷ lệ đạt toàn bộ chỉ tiêu: trung bình tỷ lệ đạt theo ngày (kpi_ngay_scope),
 *     cùng cách tính số dẫn đầu thư và bảng "So với bốn kỳ trước".
 *   · Chênh áp phòng theo dõi: tổng điểm đo đạt / tổng điểm đo ghi (cùng chenh-ap-phong-theo-doi.js).
 * Thay đổi = đoạn này − đoạn liền trước, điểm %; dưới 2 điểm ghi "không đổi" (bien-dong-phong-theo-doi.js).
 * Thiếu khối dữ liệu thì tongHop trả null, thư và bản in bỏ mục, không vỡ.
 * ========================================================================= */

const BDP = require('./bien-dong-phong-theo-doi.js');
const PTD = require('./chenh-ap-phong-theo-doi.js');
const L = require('./bao-cao-loi.js');
const BDT = require('./bieu-do-thu.js');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function so1(v) { return (Math.round(Number(v) * 10) / 10).toFixed(1).replace('.', ','); }
function phanTram(v) { return v == null ? '—' : so1(v) + '%'; }
function soHoacNull(v) { return v == null || !Number.isFinite(Number(v)) ? null : Number(v); }
function soNgayGiua(tu, den) { return Math.round((Date.parse(den) - Date.parse(tu)) / 86400000) + 1; }
function ngayThang(s) { return String(s).slice(8, 10) + '/' + String(s).slice(5, 7); }

/* Nhãn ngắn cho vừa màn hình điện thoại: tuần "05–11/10" (cùng tháng) hoặc "27/07–02/08",
 * tháng "10/2026" (cột đã có tiêu đề "Tháng"). */
function nhanDoan(loai, x) {
  if (loai === 'thang') return String(x.tu).slice(5, 7) + '/' + String(x.tu).slice(0, 4);
  const cungThang = String(x.tu).slice(0, 7) === String(x.den).slice(0, 7);
  return (cungThang ? String(x.tu).slice(8, 10) : ngayThang(x.tu)) + '–' + ngayThang(x.den);
}

function docDiem(dm, ma, nhan) {
  if (dm == null) return null;
  if (!Array.isArray(dm) || !(Number(dm[0]) > 0) || !(Number(dm[1]) >= 0) || Number(dm[1]) > Number(dm[0])) {
    throw new Error('XU_HUONG_KY: sai số điểm đo của ' + ma + ' (' + nhan + ')');
  }
  return { ghi: Number(dm[0]), dat: Number(dm[1]) };
}

function chuanHoa(loai, ds, phongTD, khuBC) {
  const ra = (Array.isArray(ds) ? ds : []).map(function (x) {
    const nhan = nhanDoan(loai, x);
    const tong = x.tong || {};
    const khu = {};
    Object.keys(x.khu || {}).forEach(function (k) { khu[k] = soHoacNull(x.khu[k]); });
    const phong = {};
    const dp = { ghi: 0, dat: 0 };
    phongTD.forEach(function (ma) {
      const dm = docDiem((x.diem || {})[ma], ma, nhan);
      phong[ma] = dm ? 100 * dm.dat / dm.ghi : null;
      if (dm) { dp.ghi += dm.ghi; dp.dat += dm.dat; }
    });
    return {
      tu: x.tu, den: x.den, nhan: nhan,
      so_ngay_ky: soNgayGiua(x.tu, x.den),
      so_ngay: Number(tong.so_ngay) || 0,
      // Bản riêng một khu: chỉ tiêu dẫn đầu là của khu đó, không phải của toàn nhà máy.
      tl: khuBC ? soHoacNull(khu[khuBC]) : soHoacNull(tong.ty_le),
      khu: khu,
      dp: dp.ghi > 0 ? 100 * dp.dat / dp.ghi : null,
      phong: phong
    };
  });
  return ra;
}

/* Phòng theo dõi đổi nhiều nhất giữa đoạn đầu và đoạn cuối có số (để chỉ ra chỗ cụ thể). */
function bienDongPhong(ds, phongTD, phongKhu) {
  return phongTD.map(function (ma) {
    const co = ds.filter(function (x) { return x.phong[ma] != null; });
    if (co.length < 2) return null;
    const dau = co[0], cuoi = co[co.length - 1];
    const chenh = cuoi.phong[ma] - dau.phong[ma];
    return { ma: ma, khu: phongKhu[ma], dau: dau.phong[ma], cuoi: cuoi.phong[ma],
      nhan_dau: dau.nhan, nhan_cuoi: cuoi.nhan, chenh: chenh, xu_huong: BDP.xuHuong(chenh) };
  }).filter(Boolean);
}

/* ===== Đánh giá khách quan cả dãy (yêu cầu 09/11/2026, lần 2) ==========
 * Người dùng: bảng dọc khó nhìn tổng quát, chưa đánh giá khách quan được tương quan giữa
 * các tuần / tháng. Mỗi chỉ tiêu được đánh giá bằng số, không bằng cảm nhận:
 *   · trung bình kỳ, thấp nhất – cao nhất (biên độ dao động);
 *   · xu hướng = độ dốc đường hồi quy tuyến tính (bình phương nhỏ nhất) qua mọi điểm,
 *     đơn vị điểm % / tuần (hoặc / tháng). Mức thay đổi cả kỳ = độ dốc × số bước; nhỏ hơn
 *     ngưỡng 2 điểm là "đi ngang", để một tuần cao/thấp bất thường không thành xu hướng;
 *   · mỗi tuần lệch bao nhiêu so với trung bình kỳ của chính chỉ tiêu đó.
 * Mọi tuần nặng như nhau, kể cả tuần cắt ngắn ở đầu/cuối kỳ (ghi rõ trong chú thích). */
/* Nhãn cột biểu đồ: ngày đầu tuần "06/07", hoặc tháng "07/26". */
function nhanCot(loai, x) {
  return loai === 'thang' ? String(x.tu).slice(5, 7) + '/' + String(x.tu).slice(2, 4) : ngayThang(x.tu);
}
function giaTri(x, ma) {
  if (ma === 'tl') return x.tl;
  if (ma === 'dp') return x.dp;
  return x.khu[ma.slice(4)] == null ? null : x.khu[ma.slice(4)];
}
function danhGia(ds, ct) {
  const diem = [];
  ds.forEach(function (x, i) { const v = giaTri(x, ct.ma); if (v != null) diem.push({ i: i, v: v, nhan: x.nhan }); });
  const n = diem.length;
  if (!n) return null;
  const tb = diem.reduce(function (s, p) { return s + p.v; }, 0) / n;
  const thap = diem.reduce(function (a, p) { return p.v < a.v ? p : a; });
  const cao = diem.reduce(function (a, p) { return p.v > a.v ? p : a; });
  let doc = null, tongDoi = null, huong = null;
  if (n >= 3) {
    const ti = diem.reduce(function (s, p) { return s + p.i; }, 0) / n;
    const tu = diem.reduce(function (s, p) { return s + (p.i - ti) * (p.v - tb); }, 0);
    const mau = diem.reduce(function (s, p) { return s + (p.i - ti) * (p.i - ti); }, 0);
    doc = tu / mau;
    tongDoi = doc * (diem[n - 1].i - diem[0].i);
    huong = Math.abs(tongDoi) < BDP.NGUONG_BIEN_DONG ? 'ngang' : (tongDoi > 0 ? 'tang' : 'giam');
  }
  ds.forEach(function (x) {
    const v = giaTri(x, ct.ma);
    x.lech = x.lech || {};
    x.lech[ct.ma] = v == null ? null : v - tb;
  });
  return { ma: ct.ma, ten: ct.ten, nguong: ct.nguong, so_diem: n, tb: tb, thap: thap, cao: cao,
    doc: doc, tong_doi: tongDoi, huong: huong,
    so_dat: diem.filter(function (p) { return p.v >= ct.nguong; }).length };
}
/* "Giảm dần · −1,2 điểm/tuần", "Đi ngang", "Chưa đủ số". */
function chuXuHuong(dg, donVi) {
  if (!dg || dg.huong == null) return 'Chưa đủ 3 ' + donVi + ' có số';
  if (dg.huong === 'ngang') return 'Đi ngang';
  return (dg.huong === 'tang' ? 'Tăng dần' : 'Giảm dần') + ' · ' + (dg.doc > 0 ? '+' : '−') + so1(Math.abs(dg.doc)) + ' điểm/' + donVi;
}
/* Câu tổng quát: chỉ tiêu dẫn đầu trước, rồi gom các chỉ tiêu giảm / tăng. Rút thẳng từ số. */
function cauTongQuat(t, loai) {
  const dsDG = loai === 'thang' ? t.danh_gia_thang : t.danh_gia_tuan;
  const donVi = loai === 'thang' ? 'tháng' : 'tuần';
  const chinh = dsDG[0];
  if (!chinh) return '';
  const tenGon = function (dg) { return dg.ma === 'tl' ? esc(t.ten_tong) : dg.ma === 'dp' ? 'chênh áp phòng theo dõi' : esc(dg.ten); };
  const ra = ['<b>' + tenGon(chinh) + ': ' + chuXuHuong(chinh, donVi).toLowerCase() + '</b>, trung bình ' + phanTram(chinh.tb)
    + ', dao động ' + phanTram(chinh.thap.v) + ' (' + esc(chinh.thap.nhan) + ') đến ' + phanTram(chinh.cao.v) + ' (' + esc(chinh.cao.nhan) + ').'];
  const con = dsDG.slice(1);
  const giam = con.filter(function (x) { return x.huong === 'giam'; });
  const tang = con.filter(function (x) { return x.huong === 'tang'; });
  const ngang = con.filter(function (x) { return x.huong === 'ngang'; });
  const liet = function (a) { return a.map(function (x) { return tenGon(x) + ' (' + (x.doc > 0 ? '+' : '−') + so1(Math.abs(x.doc)) + ')'; }).join(', '); };
  if (giam.length) ra.push('<b>Giảm dần:</b> ' + liet(giam) + '.');
  if (tang.length) ra.push('Tăng dần: ' + liet(tang) + '.');
  if (ngang.length) ra.push('Đi ngang: ' + ngang.map(tenGon).join(', ') + '.');
  return ra.join(' ');
}

function tongHop(d, khuBaoCao) {
  const maKy = String((d && d.ky) || '').toUpperCase();
  const x = d && d.xu_huong_chi_tiet;
  if ((maKy !== 'THANG' && maKy !== 'QUY') || !x || typeof x !== 'object') return null;
  const khuBC = khuBaoCao ? String(khuBaoCao).toUpperCase() : null;
  const phongKhu = x.phong_khu || {};
  const phongTD = Object.keys(phongKhu).filter(function (ma) { return !khuBC || phongKhu[ma] === khuBC; })
    .sort(function (a, b) { return a.localeCompare(b, 'vi', { numeric: true }); });
  const tuan = chuanHoa('tuan', x.tuan, phongTD, khuBC);
  const thang = chuanHoa('thang', x.thang, phongTD, khuBC);
  if (!tuan.length && !thang.length) return null;
  const dsKhu = khuBC ? [] : Array.from(new Set([].concat.apply([], tuan.concat(thang).map(function (s) {
    return Object.keys(s.khu);
  })))).sort();
  const bdTuan = bienDongPhong(tuan, phongTD, phongKhu);
  const tenTong = khuBC ? 'Khu ' + khuBC : 'Toàn nhà máy';
  const chiTieu = [{ ma: 'tl', ten: tenTong, ten_ngan: khuBC ? 'Khu ' + khuBC : 'Toàn NM', nguong: L.NGUONG_HANH_DONG }]
    .concat(dsKhu.map(function (k) { return { ma: 'khu:' + k, ten: 'Khu ' + k, ten_ngan: k, nguong: L.NGUONG_HANH_DONG }; }))
    .concat(phongTD.length ? [{ ma: 'dp', ten: 'Chênh áp phòng theo dõi', ten_ngan: 'Chênh áp', nguong: PTD.NGUONG_DAT }] : []);
  const dgDay = function (ds) { return chiTieu.map(function (ct) { return danhGia(ds, ct); }).filter(Boolean); };
  return {
    chi_tieu: chiTieu,
    danh_gia_tuan: dgDay(tuan), danh_gia_thang: dgDay(thang),
    ma_ky: maKy, khu_bc: khuBC,
    ten_tong: khuBC ? 'Khu ' + khuBC : 'Toàn nhà máy',
    nguong_tl: L.NGUONG_HANH_DONG, nguong_dp: PTD.NGUONG_DAT, nguong_chenh: BDP.NGUONG_BIEN_DONG,
    ds_khu: dsKhu, phong_td: phongTD, phong_khu: phongKhu,
    tuan: tuan, thang: thang,
    phong_giam: bdTuan.filter(function (p) { return p.xu_huong === 'giam'; }).sort(function (a, b) { return a.chenh - b.chenh; }),
    phong_tang: bdTuan.filter(function (p) { return p.xu_huong === 'tang'; }).sort(function (a, b) { return b.chenh - a.chenh; })
  };
}

function hoaDau(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

/* Câu về phòng: phòng giảm / tăng nhiều nhất từ tuần đầu đến tuần cuối của kỳ. */
function cauPhong(t, soToiDa) {
  const n = soToiDa || 3;
  if (!t.tuan.length) return '';
  const ds = function (a) {
    return a.slice(0, n).map(function (p) {
      return '<span style="white-space:nowrap;">' + esc(p.ma) + '&nbsp;(' + BDP.chuChenh(p.chenh).replace(' điểm', '&nbsp;điểm') + ')</span>';
    }).join(', ');
  };
  const cau = [];
  if (t.phong_giam.length) cau.push('<b>' + t.phong_giam.length + ' phòng theo dõi giảm</b> từ tuần đầu đến tuần cuối kỳ: ' + ds(t.phong_giam)
    + (t.phong_giam.length > n ? '…' : '.'));
  if (t.phong_tang.length) cau.push(t.phong_tang.length + ' phòng tăng: ' + ds(t.phong_tang) + (t.phong_tang.length > n ? '…' : '.'));
  if (!cau.length && t.phong_td.length) cau.push('Không phòng theo dõi nào đổi quá ' + t.nguong_chenh + ' điểm từ tuần đầu đến tuần cuối kỳ.');
  return cau.join(' ');
}

/* Nền ô theo độ lệch so với trung bình kỳ: thang hai phía (xanh trên, đỏ dưới, xám ở giữa),
 * tông rất nhạt để chữ đen vẫn đọc rõ. Số lệch ghi ngay trong ô nên không phụ thuộc màu. */
const MAU_LECH = { tren: '#DBEAFE', duoi: '#FDE2E1', giua: '#F0EFEC', chu: '#0F172A', phu: '#475569' };
function mucLech(lech) {
  if (lech == null) return null;
  if (lech >= BDP.NGUONG_BIEN_DONG) return 'tren';
  if (lech <= -BDP.NGUONG_BIEN_DONG) return 'duoi';
  return 'giua';
}
function chuLech(lech) {
  if (lech == null) return '';
  const m = mucLech(lech);
  return m === 'giua' ? '≈ TB' : (lech > 0 ? '+' : '−') + so1(Math.abs(lech));
}

const GHI_CHU = [
  ['Xu hướng', 'độ dốc đường thẳng khớp nhất (hồi quy tuyến tính) qua mọi tuần hoặc tháng có số; mức thay đổi cả kỳ dưới '
    + BDP.NGUONG_BIEN_DONG + ' điểm ghi "đi ngang". Mọi tuần tính nặng như nhau.'],
  ['Màu ô', 'so với trung bình các tuần (hoặc các tháng) của chính chỉ tiêu đó; mỗi tuần nặng như nhau nên trung bình này có thể khác số dẫn đầu báo cáo (trung bình theo ngày). Màu: xanh là cao hơn từ ' + BDP.NGUONG_BIEN_DONG + ' điểm, đỏ nhạt là thấp hơn từ '
    + BDP.NGUONG_BIEN_DONG + ' điểm, xám là quanh trung bình (≈ TB). Số nhỏ trong ô là độ lệch, đơn vị điểm %.'],
  ['Tuần', 'thứ Hai đến Chủ nhật; tuần đầu và tuần cuối cắt theo ngày đầu, ngày cuối kỳ nên có thể ít hơn 7 ngày.'],
  ['Tỷ lệ đạt toàn bộ chỉ tiêu', 'trung bình tỷ lệ đạt theo ngày của chênh áp, nhiệt độ, độ ẩm; cùng cách tính số dẫn đầu báo cáo.'],
  ['Chênh áp phòng theo dõi', 'tổng điểm đo chênh áp đạt / tổng điểm đo ghi được của các phòng đang theo dõi cảnh báo.']
];

/* ===== Bản in ============================================================ */
function htmlBanIn(t) {
  if (!t) return '';
  const lop = function (v, nguong) { return v == null ? 'mo' : (v >= nguong ? 'ls-tot' : 'ls-xau'); };
  const bangDanhGia = function (loai) {
    const dsDG = loai === 'thang' ? t.danh_gia_thang : t.danh_gia_tuan;
    const donVi = loai === 'thang' ? 'tháng' : 'tuần';
    return '<div class="cuon-ngang"><table><thead><tr><th>Chỉ tiêu</th><th class="so">TB các ' + donVi + '</th><th class="so">Thấp nhất</th>'
      + '<th class="so">Cao nhất</th><th>Xu hướng cả kỳ</th><th class="so">' + hoaDau(donVi) + ' đạt mức yêu cầu</th></tr></thead><tbody>'
      + dsDG.map(function (g) {
          return '<tr><td><b>' + esc(g.ten) + '</b></td><td class="so dam">' + phanTram(g.tb) + '</td>'
            + '<td class="so">' + phanTram(g.thap.v) + ' <span class="mo">' + esc(g.thap.nhan) + '</span></td>'
            + '<td class="so">' + phanTram(g.cao.v) + ' <span class="mo">' + esc(g.cao.nhan) + '</span></td>'
            + '<td class="' + (g.huong === 'giam' ? 'ls-xau' : g.huong === 'tang' ? 'ls-tot' : '') + '">' + chuXuHuong(g, donVi) + '</td>'
            + '<td class="so">' + g.so_dat + '/' + g.so_diem + '</td></tr>';
        }).join('') + '</tbody></table></div>';
  };
  const bangLech = function (loai) {
    const ds = loai === 'thang' ? t.thang : t.tuan;
    const dsDG = loai === 'thang' ? t.danh_gia_thang : t.danh_gia_tuan;
    return '<div class="cuon-ngang"><table><thead><tr><th>' + (loai === 'thang' ? 'Tháng' : 'Tuần') + '</th>'
      + dsDG.map(function (g) { return '<th class="so">' + esc(g.ten) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + ds.map(function (x) {
          const ngan = loai === 'tuan' && x.so_ngay_ky < 7 ? ' <span class="mo">(' + x.so_ngay_ky + ' ngày)</span>' : '';
          return '<tr><td>' + esc(x.nhan) + ngan + '</td>' + dsDG.map(function (g) {
            const v = giaTri(x, g.ma), l = x.lech[g.ma], m = mucLech(l);
            return '<td class="so" style="border:2px solid #fff;' + (m ? 'background:' + MAU_LECH[m] + ';' : '') + 'color:' + MAU_LECH.chu + ';">'
              + phanTram(v) + (m ? ' <span style="font-size:0.85em;color:' + MAU_LECH.phu + ';">' + chuLech(l) + '</span>' : '') + '</td>';
          }).join('') + '</tr>';
        }).join('')
      + '<tr class="dong-nhan"><td>TB các ' + (loai === 'thang' ? 'tháng' : 'tuần') + '</td>' + dsDG.map(function (g) { return '<td class="so">' + phanTram(g.tb) + '</td>'; }).join('') + '</tr>'
      + '</tbody></table></div>';
  };
  // Ma trận phòng × đoạn: ô dưới mức đạt màu đỏ, giảm/tăng từ 2 điểm so với đoạn trước có ▼/▲.
  const maTran = function (loai) {
    const ds = loai === 'thang' ? t.thang : t.tuan;
    if (!ds.length || !t.phong_td.length) return '';
    return '<div class="cuon-ngang"><table><thead><tr><th>Phòng</th><th>Khu</th>'
      + ds.map(function (x) { return '<th class="so">' + esc(x.nhan) + '</th>'; }).join('')
      + '</tr></thead><tbody>'
      + t.phong_td.map(function (ma) {
          return '<tr><td><b>' + esc(ma) + '</b></td><td>' + esc(t.phong_khu[ma] || '') + '</td>'
            + ds.map(function (x, i) {
                const v = x.phong[ma], truoc = i > 0 ? ds[i - 1].phong[ma] : null;
                const h = v != null && truoc != null ? BDP.xuHuong(v - truoc) : null;
                return '<td class="so"><span class="' + lop(v, t.nguong_dp) + '">' + phanTram(v) + '</span>'
                  + (h === 'tang' ? ' <span class="ls-tot">▲</span>' : h === 'giam' ? ' <span class="ls-xau">▼</span>' : '') + '</td>';
              }).join('') + '</tr>';
        }).join('')
      + '</tbody></table></div>';
  };
  const bieuDo = function (loai) {
    const ds = loai === 'thang' ? t.thang : t.tuan;
    return BDT.cot(ds.map(function (x) { return { nhan: nhanCot(loai, x), v: x.tl }; }), t.nguong_tl, { cao: 120 });
  };
  return '<h4>Xu hướng tuần · ' + esc(t.ten_tong) + '</h4>'
    + '<p class="mota">' + cauTongQuat(t, 'tuan') + '</p>'
    + '<div class="khung-bd bd-o">' + bieuDo('tuan') + '</div>'
    + bangDanhGia('tuan') + '<h4>Từng tuần so với trung bình các tuần</h4>' + bangLech('tuan')
    + (t.thang.length ? '<h4>Xu hướng tháng</h4><p class="mota">' + cauTongQuat(t, 'thang') + '</p>' + bangDanhGia('thang') + bangLech('thang') : '')
    + (t.phong_td.length ? '<h4>Chênh áp từng phòng theo dõi theo tuần</h4><p class="mota">' + cauPhong(t, 5) + '</p>' + maTran('tuan') : '')
    + (t.phong_td.length && t.thang.length ? '<h4>Chênh áp từng phòng theo dõi theo tháng</h4>' + maTran('thang') : '')
    + '<p class="mota">' + GHI_CHU.map(function (x) { return '<b>' + x[0] + ':</b> ' + x[1]; }).join('<br>') + '</p>';
}

module.exports = {
  tongHop: tongHop, htmlBanIn: htmlBanIn, cauTongQuat: cauTongQuat, cauPhong: cauPhong,
  chuXuHuong: chuXuHuong, giaTri: giaTri, mucLech: mucLech, chuLech: chuLech, MAU_LECH: MAU_LECH,
  nhanDoan: nhanDoan, nhanCot: nhanCot, GHI_CHU: GHI_CHU
};

});
__dinh_nghia("rap-bao-cao.node", function (module, require) {
'use strict';
/* ===========================================================================
 * RÁP BÁO CÁO BẢN IN (scorecard A4 → PDF)
 *
 * Trình tự trình bày đi từ LỚN TỚI NHỎ:
 *   toàn nhà máy → so sánh các khu → trong mỗi khu so sánh các cụm xử lý
 *   không khí → trong mỗi cụm liệt kê từng phòng.
 *
 * Chênh áp là mục lớn nhất và đứng trước, vì đây là hàng rào ngăn nhiễm chéo.
 * Nhiệt độ và độ ẩm có mục riêng, chỉ tính trên các phòng thực sự có đo.
 *
 * Mọi từ ngữ, luật xếp hạng và biểu đồ lấy từ bao-cao-loi.js để bản in và
 * bản xem trên máy không nói hai giọng khác nhau.
 * ========================================================================= */

const L = require('./bao-cao-loi.js');
const PTD = require('./chenh-ap-phong-theo-doi.js');
const PH = require('./phan-hoi-bo-phan.js');
const BDP = require('./bien-dong-phong-theo-doi.js');
const XH = require('./xu-huong-ky.js');
const { esc, so, soVN, phanTram, ngayDai, ngayNgan, gioDoc, gioPhut, delta, dich, NGUONG_HANH_DONG, TOI_DA_CAP_A } = L;

/* ===== CSS ============================================================== */

const CSS = `
/* ── Thang cỡ chữ và khoảng cách ──────────────────────────────────────────
   Mỗi bậc cách nhau đủ để mắt nhận ra ngay thứ bậc, không cần đọc mới biết
   cái nào lớn hơn. Khoảng cách dùng bội số của 4 để mọi khối thẳng hàng.  */
:root{
  --muc:${L.MAU.muc}; --muc2:${L.MAU.muc2}; --mo:${L.MAU.mo}; --nhat:${L.MAU.nhat};
  --vien:${L.MAU.vien}; --vien2:${L.MAU.vien2}; --giay:${L.MAU.giay}; --nen:${L.MAU.nen};
  --nhan:${L.MAU.nhan}; --nhan-nhat:${L.MAU.nhanNhat};
  --cap1:${L.MAU.cap1}; --cap2:${L.MAU.cap2}; --cap3:${L.MAU.cap3};
  --c-duoi:${L.MAU.lechDuoi}; --c-tren:${L.MAU.lechTren};

  /* Thang cỡ chữ cho MÀN HÌNH. Chuẩn đọc trên màn hình hiện nay là 16px cho
     thân bài; 14px nhét được nhiều thông tin hơn nhưng đó là ưu tiên sai khi
     người đọc là quản lý. Bản in ra giấy vẫn giữ cỡ nhỏ hơn ở khối @media print
     vì giấy đọc gần hơn màn hình. */
  --co-1: 12px;  --co-2: 13px;  --co-3: 14px;  --co-4: 16px;
  --co-5: 18px;  --co-6: 22px;  --co-7: 28px;  --co-8: 58px;
  --k-1: 4px;  --k-2: 8px;  --k-3: 12px;  --k-4: 16px;
  --k-5: 24px; --k-6: 32px; --k-7: 44px;
  --le: 40px;
  /* Ba tầng bề mặt. Trang phẳng lì thì mắt không biết cái gì thuộc cái gì;
     nhưng đây là tài liệu chất lượng nên bóng phải rất nhẹ, đủ để tách tầng
     chứ không thành trang trí. Khi in thì bỏ hết bóng. */
  --nen-0:#F4F5F7;     /* nền ngoài cùng */
  --bong-1:0 1px 2px rgba(17,24,32,.04);
  --bong-2:0 2px 8px rgba(17,24,32,.06), 0 1px 2px rgba(17,24,32,.04);
  --bo-1: 4px;  --bo-2: 6px;  --bo-3: 8px;   /* ba bậc bo góc, không dùng giá trị lẻ */                       /* lề trái phải chung cho mọi mục */
  --mono: ui-monospace,'SF Mono','Cascadia Code',Consolas,monospace;
}
*{box-sizing:border-box}
body{margin:0;background:var(--nen-0);color:var(--muc);
  font:var(--co-4)/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Arial,sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.trang{max-width:1000px;margin:0 auto;background:var(--giay);
  box-shadow:0 0 0 1px rgba(17,24,32,.05), 0 8px 32px rgba(17,24,32,.06)}

/* ── Đầu trang ───────────────────────────────────────────────────────── */
.dau{display:flex;justify-content:space-between;align-items:flex-end;gap:var(--k-5);
  padding:var(--k-6) var(--le) var(--k-4);border-bottom:2px solid var(--muc)}
.dau h1{margin:0 0 var(--k-1);font-size:var(--co-7);line-height:1.25;letter-spacing:-.015em;font-weight:640}
.dau .phu{color:var(--mo);font-size:var(--co-3)}
.ma-tl{text-align:right;font-family:var(--mono);font-size:var(--co-1);color:var(--muc2);
  line-height:1.9;white-space:nowrap}
.ma-tl b{color:var(--muc)}

/* ── Mục lục ─────────────────────────────────────────────────────────── */
.muc-luc{padding:var(--k-5) var(--le);border-bottom:1px solid var(--vien);background:var(--nen)}
.ml-nhan{font-size:var(--co-1);color:var(--mo);letter-spacing:.09em;text-transform:uppercase;
  font-weight:600;margin-bottom:var(--k-3)}
.muc-luc ol{margin:0;padding:0;list-style:none;
  display:grid;grid-template-columns:repeat(3,1fr);gap:var(--k-2) var(--k-5)}
.muc-luc li{font-size:var(--co-3);color:var(--muc2);display:flex;gap:var(--k-2);align-items:baseline}
.ml-so{font-family:var(--mono);font-size:var(--co-1);color:var(--mo);min-width:14px}
.ml-phu{color:var(--mo);font-size:var(--co-2);margin-left:var(--k-1)}
.ml-cuoi{margin-top:var(--k-3);font-size:var(--co-2);color:var(--mo)}

/* ── Mục ─────────────────────────────────────────────────────────────── */
section{padding:var(--k-7) var(--le);border-bottom:1px solid var(--vien)}
h2{margin:0 0 var(--k-3);font-size:20px;font-weight:650;letter-spacing:-.015em;
  display:flex;align-items:baseline;gap:var(--k-3);line-height:1.3}
h2 .dem{color:var(--mo);font-weight:400;font-size:var(--co-3)}
.so-muc{font-family:var(--mono);font-size:var(--co-3);color:var(--nhan);font-weight:700;
  background:var(--nhan-nhat);border-radius:var(--bo-1);padding:2px 8px;flex:none;
  line-height:1.4;align-self:center}
/* Tầng con trong mục dài: có vạch mảnh phía trên để mắt biết đã sang phần mới,
   không phải cuộn mãi một khối chữ liền. */
h3{margin:var(--k-6) 0 var(--k-3);padding-top:var(--k-3);font-size:17px;font-weight:640;
  display:flex;align-items:baseline;gap:var(--k-2);border-top:1px solid var(--vien2)}
h3:first-of-type{border-top:none;padding-top:0;margin-top:var(--k-5)}
.so-muc-phu{font-family:var(--mono);font-size:var(--co-1);color:var(--mo);font-weight:600;flex:none}
.nhan-phu{margin:var(--k-4) 0 var(--k-1);font-size:var(--co-2);color:var(--mo);
  letter-spacing:.04em;text-transform:uppercase;font-weight:600}
.mota{margin:0 0 var(--k-4);color:var(--muc2);font-size:var(--co-3);max-width:76ch;line-height:1.65}
.mo{color:var(--mo)}
.chinh{border-top:3px solid var(--muc)}


/* ── Kết luận và số dẫn ──────────────────────────────────────────────── */
.ket-luan{display:flex;gap:var(--k-3);align-items:baseline;padding:var(--k-3) var(--k-4);
  border-radius:var(--bo-3);background:#FEF2F2;border:1px solid #FCA5A5;margin:0 0 var(--k-6)}
.ket-luan.dat{background:var(--nen);border-color:var(--vien)}
.ket-luan .nhan-tt{font-weight:650;white-space:nowrap;font-size:var(--co-3)}
.ket-luan p{margin:0;font-size:var(--co-4)}

.hero{display:grid;grid-template-columns:200px 1fr;gap:var(--k-6);align-items:center}
.hero .so-lon{font-size:var(--co-8);line-height:.95;font-weight:650;letter-spacing:-.035em;
  font-variant-numeric:tabular-nums}
.hero .don-vi{font-size:var(--co-6);color:var(--mo);font-weight:400;letter-spacing:0}
.hero .nhan-hero{font-size:var(--co-2);color:var(--mo);margin-top:var(--k-2);line-height:1.4;max-width:22ch}
.hero .delta{margin-top:var(--k-2);font-size:var(--co-3)}

.kpi-hang{display:grid;grid-template-columns:repeat(4,1fr);gap:0;
  border:1px solid var(--vien);border-radius:var(--bo-3);overflow:hidden;margin-top:var(--k-6);
  box-shadow:var(--bong-1)}
.kpi{background:var(--giay);padding:var(--k-3) var(--k-4);border-left:1px solid var(--vien)}
.kpi:first-child{border-left:none}
.kpi .ten{font-size:var(--co-1);color:var(--mo);letter-spacing:.03em}
.kpi .gt{font-size:var(--co-6);font-weight:640;font-variant-numeric:tabular-nums;
  margin-top:var(--k-1);line-height:1.15;letter-spacing:-.02em}
.kpi .ct{font-size:var(--co-2);color:var(--mo);margin-top:var(--k-1);line-height:1.45}
.tang{font-size:var(--co-3);font-variant-numeric:tabular-nums}
.tang-xau{color:var(--cap2);font-weight:600}
/* Số giờ đi kèm tỷ lệ: giờ thô không cho biết nặng nhẹ khi các phòng có
   số giờ đo khác nhau. */
.phu-ty-le{font-size:var(--co-1);color:var(--mo);font-weight:400}
.phu-th{font-weight:400;text-transform:none;letter-spacing:0;color:var(--nhat)}
.tang-tot{color:var(--muc2)}
.ls-tot{color:#15803D;font-weight:600}.ls-xau{color:var(--cap2);font-weight:600}
.dong-nhan td{background:#F3F6FA;font-weight:700}.ket-luan-nho{font-weight:700;margin-top:8px}

/* ── Bảng: bỏ viền dọc, dùng khoảng trắng và một đường ngang mảnh ────── */
table{width:100%;border-collapse:collapse;font-size:var(--co-3)}
/* Tiêu đề cột ĐƯỢC phép xuống dòng. Ép nowrap thì bảng mười cột tự giãn rộng ra
   quá khung và sinh thanh cuộn ngang dù nội dung vẫn vừa. Chỉ cột số mới cần
   giữ nguyên một dòng. */
th{text-align:left;font-size:var(--co-1);color:var(--mo);font-weight:600;letter-spacing:.03em;
  padding:var(--k-2);border-bottom:1px solid var(--muc2);vertical-align:bottom;line-height:1.35}
th.so{white-space:nowrap}
td{padding:var(--k-2);border-bottom:1px solid var(--vien2);vertical-align:top;line-height:1.5}
/* Hàng chẵn tô rất nhạt: bảng mười cột mà không có gì dẫn mắt thì rất dễ lạc dòng. */
tbody tr:nth-child(even){background:#FCFCFD}
tbody tr:hover{background:var(--nhan-nhat)}
tbody tr:last-child td{border-bottom:none}
/* Biểu đồ cột vẽ bằng ô bảng (bieu-do-thu.js, mục 9.1): bỏ đệm, viền, nền sọc của bảng số liệu */
.bd-o td{padding:0;border:0;line-height:1.35}.bd-o tr,.bd-o tbody tr:nth-child(even),.bd-o tbody tr:hover{background:none}
td.so,th.so{text-align:right;font-variant-numeric:tabular-nums}
.ma{font-family:var(--mono);font-size:var(--co-2)}

/* ── Việc phải xử lý ─────────────────────────────────────────────────── */
.viec{border-left:3px solid var(--cap2);background:#FEF8F8}
.viec td{padding:var(--k-3) var(--k-2)}
.viec .tieu{font-weight:640;font-size:var(--co-3)}
.viec .can-cu{color:var(--muc2);font-size:var(--co-2);margin-top:var(--k-1);line-height:1.55}
.viec .lam{color:var(--muc2);font-size:var(--co-2);margin-top:var(--k-2);padding-left:var(--k-3);
  border-left:2px solid var(--vien);line-height:1.55}
.the{display:inline-block;font-size:11px;padding:1px 6px;border-radius:99px;border:1px solid var(--vien);
  color:var(--muc2);background:var(--giay);vertical-align:middle;font-weight:600;white-space:nowrap}
.the-p1{border-color:var(--cap2);color:var(--cap2)}
.the-gt{font-weight:400;color:var(--mo)}
.the-loai{background:var(--nen)}
.stt-a{font-family:var(--mono);font-size:var(--co-2);color:var(--mo);font-weight:600}

.he-thong{border:1px solid var(--vien);border-left:3px solid var(--muc);border-radius:var(--bo-2);
  padding:var(--k-3) var(--k-4);margin:0 0 var(--k-4);background:var(--nen)}
.ht-nhan{font-size:var(--co-1);color:var(--mo);font-weight:600;letter-spacing:.04em;
  text-transform:uppercase;margin-bottom:var(--k-1)}
.he-thong p{margin:0;font-size:var(--co-3);line-height:1.6}
.ht-viec{color:var(--muc2);font-size:var(--co-2);margin-top:var(--k-2) !important;
  padding-left:var(--k-3);border-left:2px solid var(--vien)}

/* ── Hai phía ra ngoài giới hạn ──────────────────────────────────────────────────── */
.hai-huong{display:grid;grid-template-columns:1fr 1fr;gap:var(--k-3);margin:0 0 var(--k-5)}
.hh-o{border:1px solid var(--vien);border-radius:var(--bo-3);padding:var(--k-3) var(--k-4);border-left-width:3px}
.hh-duoi{border-left-color:var(--c-duoi);background:#FEF7F7}
.hh-tren{border-left-color:var(--c-tren);background:#FAF8FE}
.hh-ten{font-size:var(--co-2);color:var(--mo);font-weight:600}
.hh-gt{font-size:var(--co-6);font-weight:640;font-variant-numeric:tabular-nums;
  margin:var(--k-1) 0;letter-spacing:-.02em}
.hh-phu{font-size:var(--co-2);color:var(--muc2);line-height:1.5}
.svg-nhan-duoi{font-size:11.5px;fill:var(--c-duoi);font-weight:600}
.svg-nhan-tren{font-size:11.5px;fill:var(--c-tren);font-weight:600}
td.o-duoi,b.o-duoi{color:var(--c-duoi);font-weight:600}
td.o-tren,b.o-tren{color:var(--c-tren);font-weight:600}

/* ── Biểu đồ ─────────────────────────────────────────────────────────── */
/* Biểu đồ đặt trong khung riêng, có nền và khoảng thở — để nó là một đối tượng
   nhìn được, không lẫn vào dòng chữ phía trên. */
.bieu-do{width:100%;height:auto;display:block}
.khung-bd{background:var(--nen);border:1px solid var(--vien2);border-radius:var(--bo-3);
  padding:var(--k-3) var(--k-4);margin:var(--k-2) 0}
.spark{display:inline-block;vertical-align:middle}
.svg-truc{font-size:11px;fill:var(--mo)}
.svg-hang{font-size:12px;fill:var(--muc2)}
.svg-hang-nho{font-size:10.5px;fill:var(--muc2);font-family:var(--mono)}
.svg-nhan{font-size:12px;fill:var(--muc);font-weight:600}
.svg-nhan-nguong{font-size:11px;fill:var(--cap2)}
.svg-nhan-gh{font-size:10.5px;fill:var(--nhan)}
.svg-o{font-size:9.5px;fill:#7F1D1D}
.svg-o-dam{fill:#fff}
.chu-thich{font-size:var(--co-2);color:var(--mo);margin:var(--k-2) 0 0;line-height:1.55;max-width:76ch}
.cuon-ngang{overflow-x:auto}
.hop-luu-y{margin:14px 0 0;padding:12px 16px;background:#FFFBEB;border-left:4px solid #B45309;border-radius:0 6px 6px 0;font-size:var(--co-3);line-height:1.6;}
${L.CSS_BAN_DO}

.luoi-sm{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--k-3) var(--k-4);margin-top:var(--k-2)}
.o-sm{margin:0;padding:var(--k-2) var(--k-3);border:1px solid var(--vien);border-radius:var(--bo-2)}
.o-sm figcaption{display:flex;justify-content:space-between;align-items:baseline;
  font-size:var(--co-2);margin-bottom:var(--k-1)}
.sm-ten{color:var(--muc2)}
.sm-so{font-variant-numeric:tabular-nums;font-weight:640}
.sm-xau{color:var(--cap2)}

/* ── Ô phòng theo dõi đặc biệt ───────────────────────────────────────── */
.o-phong{border:1px solid var(--vien);border-radius:var(--bo-3);padding:var(--k-4);
  margin-bottom:var(--k-3);background:var(--giay);box-shadow:var(--bong-1)}
.o-phong.lech{border-color:#FCA5A5;background:#FEFBFB}
.o-phong-dau{display:flex;justify-content:space-between;align-items:flex-start;
  gap:var(--k-4);margin-bottom:var(--k-2)}
.o-phong-ten{font-weight:640;font-size:var(--co-4)}
.o-phong-phu{font-size:var(--co-2);color:var(--mo);margin-top:2px}
.o-phong-so{text-align:right;white-space:nowrap}
.o-phong-so .lon{font-size:var(--co-6);font-weight:640;font-variant-numeric:tabular-nums;
  line-height:1.1;letter-spacing:-.02em}
.o-phong-so .nho{font-size:var(--co-2);color:var(--mo)}
.dong-so{display:flex;gap:var(--k-5);flex-wrap:wrap;font-size:var(--co-2);color:var(--muc2);
  margin-top:var(--k-2);padding-top:var(--k-2);border-top:1px solid var(--vien2)}
.dong-so b{font-variant-numeric:tabular-nums;color:var(--muc)}

/* ── Cây khu → cụm → phòng ───────────────────────────────────────────── */
.khoi-khu{border:1px solid var(--vien);border-radius:var(--bo-3);margin-bottom:var(--k-5);
  overflow:hidden;box-shadow:var(--bong-1)}
.khu-dau{display:flex;justify-content:space-between;align-items:center;gap:var(--k-4);
  padding:var(--k-3) var(--k-4);background:var(--nen);border-bottom:1px solid var(--vien)}
.khu-ten{font-weight:650;font-size:var(--co-5)}
.khu-mo-ta{font-size:var(--co-2);color:var(--mo);margin-top:2px}
.khu-so{text-align:right;font-size:var(--co-3);color:var(--muc2)}
.khu-so b{font-variant-numeric:tabular-nums;color:var(--muc)}
.khu-so-phu{font-size:var(--co-2);color:var(--mo);margin-top:2px}
.khoi-cum{padding:var(--k-3) var(--k-4);border-bottom:1px solid var(--vien2)}
.khoi-cum:last-child{border-bottom:none}
.cum-dau{display:flex;justify-content:space-between;align-items:baseline;
  gap:var(--k-3);margin-bottom:var(--k-2)}
.cum-ten{font-weight:640;font-size:var(--co-3)}
.cum-so{font-size:var(--co-2);color:var(--muc2);font-variant-numeric:tabular-nums}
.bang-phong{width:100%;font-size:var(--co-2)}
.bang-phong td{padding:var(--k-1) var(--k-2);border-bottom:1px solid var(--vien2)}

/* ── Nhận định ───────────────────────────────────────────────────────── */
.phat-hien{border:1px solid var(--vien);border-radius:var(--bo-3);padding:var(--k-4);
  margin-bottom:var(--k-3);background:var(--giay);box-shadow:var(--bong-1)}
.phat-hien h4{margin:0 0 var(--k-3);font-size:var(--co-4);font-weight:640;
  display:flex;align-items:baseline;gap:var(--k-2);line-height:1.4}
.stt{display:inline-flex;width:20px;height:20px;border-radius:99px;background:var(--muc);color:#fff;
  font-size:var(--co-1);align-items:center;justify-content:center;flex:none;font-weight:600}
.phat-hien dl{margin:0;display:grid;grid-template-columns:124px 1fr;gap:var(--k-1) var(--k-4);
  font-size:var(--co-3)}
.phat-hien dt{color:var(--mo);font-size:var(--co-1);letter-spacing:.03em;text-transform:uppercase;
  padding-top:3px;font-weight:600}
.phat-hien dd{margin:0;line-height:1.6}
.canh-bao-nhe{background:#FFFBEB;border:1px solid #FDE68A;padding:var(--k-3);border-radius:var(--bo-2);
  font-size:var(--co-3);margin:var(--k-3) 0 0;line-height:1.6}

/* ── Phụ lục ─────────────────────────────────────────────────────────── */
.pl-dau{background:var(--muc);color:#fff;padding:var(--k-4) var(--le)}
.pl-dau h2{color:#fff;margin:0;font-size:var(--co-5)}
details{border-bottom:1px solid var(--vien)}
details summary{padding:var(--k-4) var(--le);cursor:pointer;font-weight:640;font-size:var(--co-4);
  list-style:none;display:flex;justify-content:space-between;align-items:center;gap:var(--k-4)}
details summary::-webkit-details-marker{display:none}
details summary::after{content:'+';color:var(--mo);font-size:var(--co-6);font-weight:400}
details[open] summary::after{content:'−'}
details .noi-dung{padding:0 var(--le) var(--k-5)}

/* ── Kiểm soát tài liệu ──────────────────────────────────────────────── */
.canh-bao-in{border:1px solid var(--muc2);border-left:3px solid var(--muc);border-radius:var(--bo-2);
  padding:var(--k-3) var(--k-4);margin-bottom:var(--k-4);background:var(--nen);
  font-size:var(--co-3);line-height:1.6}
.bang-ksts th{width:190px;text-align:left;vertical-align:top;color:var(--muc2);font-weight:640;
  font-size:var(--co-3);text-transform:none;letter-spacing:0;border-bottom:1px solid var(--vien2);
  padding:var(--k-3) var(--k-2) var(--k-3) 0}
.bang-ksts td{font-size:var(--co-3);padding:var(--k-3) 0 var(--k-3) var(--k-2)}
.bang-ksts .mo{font-size:var(--co-2);margin-top:3px;line-height:1.55}

/* ── Ký duyệt và chân trang ──────────────────────────────────────────── */
.ky{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--k-5);margin-top:var(--k-2)}
.o-ky{border:1px solid var(--vien);border-radius:var(--bo-2);padding:var(--k-3) var(--k-4);
  min-height:112px;display:flex;flex-direction:column}
.o-ky .vt{font-size:var(--co-1);color:var(--mo);letter-spacing:.04em;text-transform:uppercase;font-weight:600}
.o-ky .ten{font-weight:640;margin-top:var(--k-1);font-size:var(--co-4)}
.o-ky .y{font-size:var(--co-2);color:var(--mo);margin-top:auto}
/* Dòng dẫn sang mục sau */
.dan-tiep{display:flex;align-items:center;gap:var(--k-3);margin-top:var(--k-6);
  padding:var(--k-3) var(--k-4);border:1px solid var(--vien);border-radius:var(--bo-3);
  background:var(--nen);text-decoration:none;color:var(--muc2);transition:border-color .12s ease}
.dan-tiep:hover{border-color:var(--nhan);background:var(--nhan-nhat)}
.dan-nhan{font-size:var(--co-1);color:var(--mo);text-transform:uppercase;letter-spacing:.05em;
  font-weight:600;white-space:nowrap}
.dan-cau{font-size:var(--co-3);flex:1}
.dan-mui{color:var(--nhan);font-size:var(--co-5)}
@media print{.dan-tiep{display:none}}

.ve-muc-luc{display:block;margin-top:var(--k-5);font-size:var(--co-2);color:var(--mo);
  text-decoration:none}
.ve-muc-luc:hover{color:var(--nhan)}
@media print{.ve-muc-luc{display:none}}
.chan{padding:var(--k-4) var(--le) var(--k-6);font-size:var(--co-1);color:var(--mo);
  font-family:var(--mono);line-height:1.8}


/* ── Tiếp cận và phản hồi tương tác ───────────────────────────────────────
   Bản báo cáo cũng là một giao diện: người đọc dùng bàn phím, rê chuột, nhảy
   mục. Thiếu những thứ dưới đây thì tài liệu vẫn đúng nhưng khó dùng.        */
:focus-visible{outline:2px solid var(--nhan);outline-offset:2px;border-radius:var(--bo-1)}
:focus:not(:focus-visible){outline:none}
::selection{background:var(--nhan-nhat)}

/* Bỏ qua phần đầu, nhảy thẳng vào nội dung — người dùng bàn phím cần nó đầu tiên */
.bo-qua{position:absolute;left:-9999px;top:0;background:var(--muc);color:#fff;
  padding:var(--k-2) var(--k-4);border-radius:0 0 6px 0;z-index:99;font-size:var(--co-3)}
.bo-qua:focus{left:0}

/* Mục lục bấm được: nhảy tới mục, chừa chỗ cho đầu trang dính */
.muc-luc a{color:inherit;text-decoration:none;display:flex;gap:var(--k-2);align-items:baseline;
  padding:2px 4px;margin:-2px -4px;border-radius:var(--bo-1)}
.muc-luc a:hover{background:var(--nhan-nhat);color:var(--nhan)}
section[id]{scroll-margin-top:var(--k-5)}

/* Hàng bảng và khối sáng lên khi rê chuột — người đọc dò theo hàng ngang
   trên bảng rộng rất dễ lạc dòng */
tbody tr{transition:background .12s ease}
tbody tr:hover{background:var(--nen)}
.o-phong,.khoi-cum,.hh-o,.phat-hien,.o-sm{transition:border-color .12s ease}
.o-phong:hover,.o-sm:hover{border-color:var(--nhat)}
details summary:hover{background:var(--nen)}

/* Ai đặt hệ thống ở chế độ giảm chuyển động thì tắt mọi hiệu ứng */
@media (prefers-reduced-motion: reduce){
  *{transition:none !important;animation:none !important;scroll-behavior:auto !important}
}

/* ── Bản in A4 ───────────────────────────────────────────────────────── */
@page{size:A4;margin:14mm 12mm 16mm}
@media print{
  /* Giấy đọc gần hơn màn hình, và mỗi bậc cỡ chữ tăng thêm là thêm mấy trang
     giấy mỗi kỳ. Trả về thang nhỏ hơn một bậc so với bản xem trên màn hình. */
  :root{
    --co-1:10.5px; --co-2:11.5px; --co-3:12px; --co-4:13px;
    --co-5:15px; --co-6:18px; --co-7:23px; --co-8:48px;
  }
  body{background:#fff;font-size:12px}
  h2{font-size:16px}
  h3{font-size:14px}
  .trang,.o-phong,.khoi-khu,.phat-hien,.kpi-hang{box-shadow:none !important}
  .khung-bd{background:none;border:none;padding:0}
  tbody tr:nth-child(even){background:none}
  .trang{max-width:none}
  section{padding:var(--k-5) 0;page-break-inside:avoid}
  .dau,.muc-luc,.pl-dau,details summary,details .noi-dung,.chan{padding-left:0;padding-right:0}
  .chinh{page-break-before:always}          /* mỗi mục lớn bắt đầu trang mới */
  /* mục lục đi liền tóm tắt điều hành trên trang đầu — người quản lý mở ra
     là thấy ngay tài liệu có gì và kết luận ra sao, không phải lật trang */
  .phat-hien,.o-sm,.o-phong,.khoi-khu,.khoi-cum,tr,.viec,.hh-o{page-break-inside:avoid}
  h2,h3{page-break-after:avoid}
  details{page-break-inside:auto}
  details summary::after{content:''}
  details .noi-dung{display:block}
  .cuon-ngang{overflow:visible}
  a{text-decoration:none;color:inherit}
  .bo-qua{display:none}
  .muc-luc a:hover{background:none}
}
`;

/* ── So với bốn kỳ trước (cuối mục 1) ──────────────────────────────────── */
function khoiLichSuBanIn(d, khuBC) {
  const ds = L.chuanHoaLichSu(d);
  if (!ds) return '';
  const dsKhu = (khuBC ? [khuBC] : ['C1', 'C4', 'Q2']).filter(function (k) {
    return ds.some(function (x) { return x.khu && x.khu[k] != null; });
  });
  const coTong = !khuBC;
  if (!coTong && !dsKhu.length) return '';
  const xh = L.xuHuongLichSu(khuBC
    ? ds.map(function (x) { return Object.assign({}, x, { ty_le: x.khu && x.khu[khuBC] != null ? Number(x.khu[khuBC]) : null }); })
    : ds);
  const o = function (v, truoc, dam) {
    const lop = v == null ? 'mo' : (v >= NGUONG_HANH_DONG ? 'ls-tot' : 'ls-xau');
    const mt = (v != null && truoc != null && v !== truoc)
      ? ' <span class="' + (v > truoc ? 'ls-tot' : 'ls-xau') + '">' + (v > truoc ? '▲' : '▼') + '</span>' : '';
    return '<td class="so' + (dam ? ' dam' : '') + '"><span class="' + lop + '">' + (v == null ? '—' : phanTram(v)) + '</span>' + mt + '</td>';
  };
  return '<h3>So với bốn kỳ trước</h3>'
    + '<p class="mota">Tỷ lệ đạt của năm kỳ gần nhất, tính cùng một cách với con số dẫn đầu '
    + 'báo cáo; mức phải đạt ' + NGUONG_HANH_DONG + '%. Mũi tên so với kỳ liền trước. Kỳ ghi "—" là kỳ chưa có số liệu.</p>'
    + '<div class="cuon-ngang"><table><thead><tr><th>Kỳ</th>' + (coTong ? '<th class="so">Toàn nhà máy</th>' : '')
    + dsKhu.map(function (k) { return '<th class="so">Khu ' + k + '</th>'; }).join('')
    + '</tr></thead><tbody>'
    + ds.map(function (x, i) {
        const tr = i > 0 ? ds[i - 1] : null;
        return '<tr' + (x.la_ky_nay ? ' class="dong-nhan"' : '') + '><td>' + esc(x.nhan)
          + (x.la_ky_nay ? ' <span class="mo">(kỳ này)</span>' : '') + '</td>'
          + (coTong ? o(x.ty_le, tr ? tr.ty_le : null, true) : '')
          + dsKhu.map(function (k) {
              return o(x.khu[k] == null ? null : Number(x.khu[k]), tr && tr.khu[k] != null ? Number(tr.khu[k]) : null, !coTong);
            }).join('')
          + '</tr>';
      }).join('')
    + '</tbody></table></div>'
    + (xh ? '<p class="ket-luan-nho ' + (xh.huong === 'tot' ? 'ls-tot' : (xh.huong === 'xau' ? 'ls-xau' : 'mo')) + '">' + esc(xh.chu) + '</p>' : '');
}

/* ===== KHỐI NHẬN ĐỊNH — nhận JSON có cấu trúc ========================== */

// 09/11/2026: bản in chỉ nêu cảnh báo từ số liệu (người dùng yêu cầu) — không in liên hệ, giả thuyết
// nguyên nhân, việc cần xác minh, ai làm, hạn. Vì vậy chỉ bắt buộc phần quan sát.
const TRUONG_BAT_BUOC = ['quan_sat'];

function locPhatHien(ds) {
  const dat = [], loai = [];
  (ds || []).forEach((f) => {
    const thieu = TRUONG_BAT_BUOC.filter((k) => !f[k] || !String(f[k]).trim());
    if (thieu.length) loai.push({ f: f, thieu: thieu }); else dat.push(f);
  });
  return { dat: dat, loai: loai };
}

function renderNhanDinh(khoi) {
  const kq = locPhatHien(khoi && khoi.phat_hien);
  if (!kq.dat.length) {
    return '<p class="canh-bao-nhe">Kỳ này AI không nêu cảnh báo nào. '
         + 'Số liệu trong báo cáo không phụ thuộc phần này.</p>';
  }
  const dong = kq.dat.map((f, i) => ''
    + '<article class="phat-hien">'
    + '<h4><span class="stt">' + (i + 1) + '</span> '
    +   esc(L.vietLai(f.tieu_de || f.doi_tuong || 'Phát hiện')) + '</h4>'
    + '<dl>'
    + '<dt>Quan sát được</dt><dd>' + esc(L.vietLai(f.quan_sat)) + '</dd>'
    + '</dl></article>').join('');
  const ghi = kq.loai.length
    ? '<p class="canh-bao-nhe">Đã loại ' + kq.loai.length + ' phát hiện vì thiếu phần bắt buộc: '
      + esc(kq.loai.map((x) => x.thieu.join(', ')).join(' | ')) + '.</p>' : '';
  return dong + ghi;
}

/* ===== MỘT MỤC CHỈ TIÊU (chênh áp / nhiệt độ / độ ẩm) ================== */

function mucChiTieu(ct, laMucLon, soMuc, cauDan) {
  const capChiTieu = L.gomChiTieuTheoCap(ct);
  const hh = ct.hai_huong || {};
  // Có ≥ 2 khu (hoặc ≥ 2 cụm) là so được; ít phòng thì vẫn so nhưng ghi rõ mang tính tham khảo
  // (góp ý 04/09/2026: nhiệt độ, độ ẩm chỉ 12 phòng nhưng vẫn phải có mục này).
  const coNhieuKhu = capChiTieu.khu.length >= 2;
  const coNhieuCum = capChiTieu.cum.length >= 2;
  const soSanhDuocTheoCap = coNhieuKhu || coNhieuCum;
  const nhomNho = ct.so_phong_do < L.DU_PHONG_DE_SO_SANH;
  const khuDong = capChiTieu.khu.slice().sort(function (a, b) { return b.so_phong - a.so_phong; });
  if (!ct.so_phong_do) {
    return '<section><h2><span class="so-muc">' + soMuc + '</span>' + esc(ct.ten)
      + '</h2><p class="mo">Kỳ này không có phòng nào đo '
      + esc(String(ct.ten).toLowerCase()) + '.</p></section>';
  }

  // Mỗi phòng một biểu đồ dải giới hạn
  function oMotPhong(p, ctx) {
    const lech = p.ty_le_trong_nguong != null && p.ty_le_trong_nguong < NGUONG_HANH_DONG;
    return '<div class="o-phong' + (lech ? ' lech' : '') + '">'
      + '<div class="o-phong-dau"><div>'
      +   '<div class="o-phong-ten">' + esc(L.tenPhongGon(p.ma_phong, p.ten_phong)) + '</div>'
      +   '<div class="o-phong-phu">Khu ' + esc(p.khu) + ' · cụm ' + esc(p.ahu)
      +     ' · giới hạn cho phép ' + soVN(p.ghd, 1) + ' – ' + soVN(p.ght, 1) + ' ' + esc(p.don_vi) + '</div>'
      + '</div><div class="o-phong-so">'
      +   '<div class="lon">' + soVN(p.ty_le_trong_nguong, 1) + '%</div>'
      +   '<div class="nho">tỷ lệ đạt</div></div></div>'
      + L.svgDaiGioiHan(p)
      + '<div class="dong-so">'
      // In cả hai hướng: trước chỉ in hướng nguy hiểm nên C1.R20 hiện 143,8 giờ trong khi
      // vượt trên còn 440,2 giờ nữa (rà soát 04/09/2026)
      +   (ctx.hai_huong && ctx.hai_huong.nguoc
            ? '<span>Ngoài giới hạn: <b>' + L.gioTyLe(p.gio_lech_tong, p.gio_do) + '</b>'
              + ' — tụt dưới <b class="o-duoi">' + gioDoc(p.gio_duoi) + '</b> · vượt trên <b class="o-tren">'
              + gioDoc(p.gio_tren) + '</b></span>'
            : '<span>Giờ không đạt: <b>' + L.gioTyLe(p.gio_lech, p.gio_do) + '</b></span>')
      +   '<span>Số đợt ngoài giới hạn: <b>' + (p.so_dot == null ? '—' : p.so_dot) + '</b></span>'
      +   '<span>Đợt dài nhất: <b>' + (p.dot_dai_nhat == null ? '—' : gioDoc(p.dot_dai_nhat)) + '</b></span>'
      +   '<span>Giờ vượt giới hạn hành động: <b>' + L.gioTyLe(p.gio_nghiem_trong, p.gio_co_du_lieu || p.gio_do) + '</b></span>'
      +   (p.con_lech_cuoi_ky ? '<span class="tang-xau">Còn đang ở ngoài giới hạn khi hết kỳ</span>' : '')
      + '</div></div>';
  }
  const oPhong = ct.dac_biet.map((p) => oMotPhong(p, ct)).join('');

  const nghiLoi = ct.dac_biet.concat(ct.them_ve || [])
    .some((p) => (p.chuoi || []).some((c) => c.nghi_loi_do));
  const oPhongThem = (ct.them_ve || []).map((p) => oMotPhong(p, ct)).join('');

  // Xếp hạng phòng ra ngoài giới hạn nhiều nhất
  // Xếp theo TỔNG cả hai hướng, không chỉ hướng nguy hiểm — nếu không, phòng
  // vượt trên rất nặng nhưng không tụt dưới sẽ không bao giờ xuất hiện.
  const bangXep = ct.xep_hang.slice()
    .sort((a, b) => (b.gio_lech_tong || 0) - (a.gio_lech_tong || 0))
    .slice(0, laMucLon ? 12 : 8);
  const hangXep = bangXep.map((r) => ''
    + '<tr><td><span class="ma">' + esc(r.ma_phong) + '</span><br><span class="mo">' + esc(r.ten_phong) + '</span></td>'
    + '<td>' + esc(r.khu_vuc) + ' · ' + esc(r.ahu) + '</td>'
    + '<td>' + esc(dich(L.TEN_UU_TIEN_NGAN, r.muc_uu_tien)) + '</td>'
    // Chuỗi gioi_han của truy vấn dùng dấu chấm kiểu Anh; viết lại từ ghd/ght (rà soát 04/09/2026)
    + '<td class="so">' + (r.ghd != null && r.ght != null
        ? soVN(r.ghd, 1) + ' – ' + soVN(r.ght, 1) : L.vietLai(r.gioi_han)) + '</td>'
    + '<td class="so' + (r.ty_le_trong_nguong < NGUONG_HANH_DONG ? ' tang-xau' : '') + '">'
    +   soVN(r.ty_le_trong_nguong, 1) + '</td>'
    + (hh.nguoc
        ? '<td class="so o-duoi">' + soVN(r.gio_duoi, 1)
          + (r.gio_do ? '<br><span class="phu-ty-le">' + phanTram(100 * r.gio_duoi / r.gio_do) + '</span>' : '')
          + '</td><td class="so o-tren">' + soVN(r.gio_tren, 1)
          + (r.gio_do ? '<br><span class="phu-ty-le">' + phanTram(100 * r.gio_tren / r.gio_do) + '</span>' : '')
          + '</td>'
        : '<td class="so">' + soVN(r.gio_lech, 1)
          + (r.gio_do ? '<br><span class="phu-ty-le">' + phanTram(100 * r.gio_lech / r.gio_do) + '</span>' : '')
          + '</td>')
    + '<td class="so">' + (r.so_dot == null ? '—' : r.so_dot) + '</td>'
    + '<td class="so">' + (r.dot_dai_nhat == null ? '—' : r.dot_dai_nhat) + '</td>'
    + '<td>' + (r.con_lech_cuoi_ky ? '<span class="tang-xau">còn ngoài giới hạn</span>' : 'đã trở lại') + '</td></tr>').join('');

  // Đợt ngoài giới hạn kéo dài
  const dotDai = ct.su_kien.slice(0, laMucLon ? 10 : 6);
  const hangDot = dotDai.map((s) => ''
    + '<tr><td><span class="ma">' + esc(s.ma_phong) + '</span><br><span class="mo">' + esc(s.ten_phong) + '</span></td>'
    + '<td>' + esc(s.khu_vuc) + ' · ' + esc(s.ahu) + '</td>'
    + '<td>' + esc(dich(L.TEN_HUONG, s.huong)) + '</td>'
    + '<td class="so">' + gioDoc(s.so_gio) + '</td>'
    + '<td>' + ngayDai(s.bat_dau) + ' ' + gioPhut(s.bat_dau) + '<br><span class="mo">→ '
    +   ngayDai(s.ket_thuc) + ' ' + gioPhut(s.ket_thuc) + '</span></td>'
    + '<td class="so">' + soVN(s.huong === 'CAO' ? s.gia_tri_max : s.gia_tri_min, 1) + ' ' + esc(s.don_vi) + '</td>'
    + '<td>' + esc(dich(L.TEN_KET_THUC, s.ket_thuc_do)) + '</td></tr>').join('');

  return '<section' + (laMucLon ? ' class="chinh"' : '') + ' id="muc-' + soMuc + '">'
    + '<h2><span class="so-muc">' + soMuc + '</span>' + esc(ct.ten_day_du)
    + ' <span class="dem">— ' + ct.so_phong_do + ' phòng có đo'
    + (laMucLon ? ', chỉ tiêu trọng tâm của kỳ' : '') + '</span></h2>'
    + '<p class="mota">' + esc(ct.y_nghia) + ' Hướng nguy hiểm của chỉ tiêu này là <b>'
    + esc(ct.huong_nguy_hiem) + '</b>.' + (hh.nguoc ? ' Cả hai hướng đều được tính: bảng xếp hạng xếp theo TỔNG số giờ ngoài giới hạn của hai hướng và tách rõ từng hướng thành hai cột, để phòng ra ngoài giới hạn nhiều ở hướng nhẹ hơn vẫn hiện ra.' : ' Truy vấn đã gộp cả hai phía cho chỉ tiêu này nên chỉ có một con số giờ ngoài giới hạn.') + '</p>'

    /* Tầng 1 — toàn nhà máy */
    + '<h3><span class="so-muc-phu">' + soMuc + '.1</span>' + tenTongThe() + '</h3>'
    + '<p class="mota">Số giờ ở đây là <b>giờ cộng dồn của ' + ct.so_phong_do + ' phòng đo</b> (mỗi phòng một '
    + 'đồng hồ riêng), nên lớn hơn số giờ của kỳ; không quy đổi ra ngày. Phần trăm đi kèm là tỷ lệ trên tổng '
    + 'thời gian THỰC SỰ CÓ SỐ ĐO của chỉ tiêu này (' + soVN(ct.tong_gio_do, 0) + ' giờ cộng dồn), không phải '
    + 'trên thời gian kỳ vọng — lấy thời gian kỳ vọng thì kỳ nào mất dữ liệu sẽ bị làm nhẹ đi một cách giả tạo.</p>'
    + '<p class="mota">' + ct.so_phong_dat_trong_bang + '/' + ct.so_phong_do + ' phòng đạt ngưỡng hành động '
    + NGUONG_HANH_DONG + '% tỷ lệ đạt. Con số này tính <b>riêng</b> cho ' + esc(String(ct.ten).toLowerCase())
    + ', nên khác con số ở mục 1 và mục 6 — hai chỗ đó gộp cả ba chỉ tiêu của phòng lại.</p>'
    + (hh.nguoc
        ? '<div class="hai-huong">'
          + '<div class="hh-o hh-duoi"><div class="hh-ten">' + esc(hh.chinh.ngan === 'tụt dưới'
              ? hh.chinh.ten : hh.nguoc.ten) + '</div>'
          +   '<div class="hh-gt">' + L.gioTyLe(ct.tong_gio_duoi, ct.tong_gio_do) + '</div>'
          +   '<div class="hh-phu">' + ct.so_phong_lech_duoi + '/' + ct.so_phong_do + ' phòng · '
          +   esc(hh.chinh.ngan === 'tụt dưới' ? hh.chinh.he_qua : hh.nguoc.he_qua) + '</div></div>'
          + '<div class="hh-o hh-tren"><div class="hh-ten">' + esc(hh.chinh.ngan === 'vượt trên'
              ? hh.chinh.ten : hh.nguoc.ten) + '</div>'
          +   '<div class="hh-gt">' + L.gioTyLe(ct.tong_gio_tren, ct.tong_gio_do) + '</div>'
          +   '<div class="hh-phu">' + ct.so_phong_lech_tren + '/' + ct.so_phong_do + ' phòng · '
          +   esc(hh.chinh.ngan === 'vượt trên' ? hh.chinh.he_qua : hh.nguoc.he_qua) + '</div></div>'
          + '</div>'
        : '<p class="mota">Tổng thời gian không đạt trong cả kỳ: '
          + L.gioTyLe(ct.tong_gio_lech, ct.tong_gio_do)
          + ' thời gian có số đo, cộng dồn trên ' + ct.so_phong_do + ' phòng. Truy vấn gộp chung cả hai phía cho chỉ tiêu này.</p>')

    /* Hai tầng so sánh giữa các nhóm — chỉ có nghĩa khi đủ nhiều phòng */
    + (soSanhDuocTheoCap ? (''
    /* Tầng 2 — so sánh các khu (bỏ qua khi bản báo cáo chỉ có một khu) */
      + (coNhieuKhu
        ? '<h3><span class="so-muc-phu">' + soMuc + '.2</span>' + (khuDong.length === 3 ? 'Ba khu' : khuDong.length + ' khu') + ' so với nhau</h3>'
          + '<p class="mota">So bằng <b>tỷ lệ</b> thời gian ngoài giới hạn của từng nhóm, không bằng số giờ cộng dồn: '
          + 'khu ' + esc(khuDong[0].khu) + ' có ' + khuDong[0].so_phong + ' phòng còn khu ' + esc(khuDong[khuDong.length - 1].khu)
          + ' chỉ có ' + khuDong[khuDong.length - 1].so_phong + ' phòng, so số giờ thì nhóm đông phòng luôn thua dù chất '
          + 'lượng có khi còn tốt hơn. Mẫu số là thời gian có số đo của chính nhóm đó; số giờ cộng dồn xem '
          + 'khi rê chuột. Bên phải là số phòng đạt trên tổng số phòng của nhóm.'
          + (nhomNho ? ' Chỉ tiêu này chỉ có ' + ct.so_phong_do + ' phòng đo, mỗi khu vài phòng — so sánh mang tính tham khảo.' : '')
          + '</p>'
        : '<h3><span class="so-muc-phu">' + soMuc + '.2</span>So sánh giữa các khu</h3>'
          + '<p class="mota">Bản này chỉ gồm một khu nên không có gì để so giữa các khu; xem các cụm xử lý không khí trong khu so với nhau ở mục dưới.</p>')
    // Chỉ tiêu có hai hướng thì vẽ THẲNG biểu đồ hai chiều. Trước đây vẽ thêm một
    // biểu đồ một chiều ở trên, nhưng nó chỉ cộng hướng nguy hiểm mà nhãn lại ghi
    // "tổng số giờ ngoài giới hạn" — khu C1 hiện 8878 giờ trong khi tổng thật là 14430 giờ.
    + (!coNhieuKhu ? '' : hh.nguoc
        ? L.svgThanhHaiChieu(capChiTieu.khu.map((x) => Object.assign({ nhan: 'Khu ' + x.khu }, x)),
            'nhan', 'tong_gio_duoi', 'tong_gio_tren')
        : L.svgSoSanhCap(capChiTieu.khu.map((x) => Object.assign({ nhan: 'Khu ' + x.khu }, x)), 'nhan'))

      /* Tầng 3 — so sánh các cụm xử lý không khí */
      + (coNhieuCum
        ? '<h3><span class="so-muc-phu">' + soMuc + '.3</span>Các cụm xử lý không khí so với nhau</h3>'
          + '<p class="mota">Nhiều phòng cùng một cụm cùng ra ngoài giới hạn là dấu hiệu nên nghi cụm trước khi đi '
          + 'sửa từng phòng — dấu hiệu, chưa phải kết luận: các phòng cùng cụm còn có thể giống nhau ở '
          + 'chỗ khác, như cùng khu sản xuất hay cùng ca vận hành.'
          + (nhomNho ? ' Mỗi cụm chỉ vài phòng đo chỉ tiêu này — so sánh mang tính tham khảo.' : '') + '</p>'
          + (hh.nguoc
              ? L.svgThanhHaiChieu(capChiTieu.cum.slice(0, laMucLon ? 10 : 6), 'nhan', 'tong_gio_duoi', 'tong_gio_tren')
              : L.svgSoSanhCap(capChiTieu.cum.slice(0, laMucLon ? 10 : 6), 'nhan'))
        : '')

      ) : '<p class="mota">Các phòng đo chỉ tiêu này đều thuộc một khu và một cụm xử lý không khí nên không có gì '
        + 'để so giữa các nhóm. Xem thẳng từng phòng bên dưới.</p>')

    /* Tầng 4 — từng phòng */
    + (ct.dac_biet.length
        ? '<h3><span class="so-muc-phu">' + soMuc + '.4</span>Từng phòng theo dõi đặc biệt <span class="mo">— ' + ct.dac_biet.length
          + ' phòng, xếp từ kém nhất</span></h3>'
          + '<p class="mota">Vùng xanh nhạt là dải cho phép của chính phòng đó. Đường đậm là trung bình mỗi ngày, '
          + 'thanh dọc mờ là khoảng từ thấp nhất tới cao nhất trong ngày. Chấm đỏ là ngày có trung bình ra ngoài giới hạn.'
          + (nghiLoi ? ' Vòng tròn rỗng nét đứt là số đo thấp bất thường, nghi do lỗi phép đo — giữ lại để đối chiếu, '
                     + 'không tính vào khoảng dao động.' : '') + '</p>'
          + oPhong
        : '<p class="mo">Không có phòng theo dõi đặc biệt nào đo chỉ tiêu này.</p>')

    + (oPhongThem
        ? '<h4>Các phòng ra ngoài giới hạn nhiều nhất còn lại <span class="mo">— ' + ct.them_ve.length
          + ' phòng, không thuộc nhóm theo dõi đặc biệt nhưng ra ngoài giới hạn nhiều hơn</span></h4>'
          + oPhongThem
        : '')

    + '<h3><span class="so-muc-phu">' + soMuc + '.5</span>Xếp hạng phòng ra ngoài giới hạn nhiều nhất</h3>'
    + L.svgThanhXepHang(bangXep, hh.nguoc ? 'gio_lech_tong' : 'gio_lech', 'giờ', true)
    + '<p class="chu-thich">Độ dài thanh là tổng số giờ ngoài giới hạn của cả hai hướng. '
    + 'Thanh xám là phòng vẫn đạt ngưỡng hành động. Hai cột số trong bảng bên dưới tách riêng từng hướng.</p>'
    + '<div class="cuon-ngang"><table style="margin-top:12px"><thead><tr><th>Phòng</th><th>Khu · cụm</th>'
    + '<th>Ưu tiên</th><th class="so">Giới hạn (' + esc(ct.don_vi) + ')</th>'
    + '<th class="so">Tỷ lệ đạt %</th>'
    + (hh.nguoc
        ? '<th class="so">Giờ tụt dưới<br><span class="phu-th">và % thời gian đo</span></th>'
          + '<th class="so">Giờ vượt trên<br><span class="phu-th">và % thời gian đo</span></th>'
        : '<th class="so">Giờ không đạt<br><span class="phu-th">và % thời gian đo</span></th>')
    + '<th class="so">Số đợt ngoài giới hạn</th>'
    + '<th class="so">Đợt dài nhất (giờ)</th><th>Trạng thái cuối kỳ</th></tr></thead><tbody>'
    + hangXep + '</tbody></table></div>'

    + (hangDot
        ? '<h3><span class="so-muc-phu">' + soMuc + '.6</span>Các đợt ngoài giới hạn kéo dài <span class="mo">— từ ' + L.DOT_LECH_DANG_KE + ' giờ trở lên</span></h3>'
          + '<div class="cuon-ngang"><table><thead><tr><th>Phòng</th><th>Khu · cụm</th><th>Ra ngoài phía nào</th>'
          + '<th class="so">Thời gian kéo dài</th><th>Từ → đến</th><th class="so">Giá trị xa dải nhất</th><th>Đợt ngoài giới hạn kết thúc thế nào</th>'
          + '</tr></thead><tbody>' + hangDot + '</tbody></table></div>'
        : '')
    + (cauDan || '')
    + '</section>';
}

/* ===== MỤC PHÂN CẤP: nhà máy → khu → cụm → phòng ======================= */

function mucPhanCap(cay, dayDu, soMuc, cauDan) {
  const khoi = cay.map((k) => {
    const cum = k.cum.map((c) => {
      const phong = (dayDu ? c.phong : c.phong.slice(0, 5)).map((p) => ''
        + '<tr><td><span class="ma">' + esc(p.ma_phong) + '</span></td>'
        + '<td>' + esc(p.ten_phong) + (p.muc_uu_tien === 'P1' ? ' <span class="the the-p1">Mức 1</span>' : '') + '</td>'
        + '<td class="so' + (p.ty_le_tuan_thu < NGUONG_HANH_DONG ? ' tang-xau' : '') + '">'
        +   soVN(p.ty_le_tuan_thu, 1) + '%</td>'
        + '<td class="so">' + gioDoc(p.so_gio_critical) + '</td></tr>').join('');
      const con = !dayDu && c.phong.length > 5
        ? '<tr><td colspan="4" class="mo">… và ' + (c.phong.length - 5) + ' phòng nữa, xem phụ lục.</td></tr>' : '';
      return '<div class="khoi-cum">'
        + '<div class="cum-dau"><span class="cum-ten">Cụm ' + esc(c.ahu)
        + ' <span class="mo" style="font-weight:400">cấp khí cho ' + c.so_phong + ' phòng</span> '
        + L.svgSpark(c.chuoi, 92, 20) + '</span>'
        + '<span class="cum-so">tỷ lệ đạt ' + phanTram(c.ty_le_tb) + ' · '
        + c.so_phong_dat + '/' + c.so_phong + ' phòng đạt · '
        + L.gioTyLe(c.gio_nghiem_trong, c.gio_do) + ' số giờ vượt giới hạn hành động'
        + (c.so_phong_dac_biet ? ' · trong đó ' + c.so_phong_dac_biet
            + ' phòng thuộc nhóm theo dõi đặc biệt' : '') + '</span></div>'
        // Có tiêu đề cột: "912 giờ" đứng trơ không ai biết là giờ gì (rà soát 04/09/2026)
        + '<table class="bang-phong"><thead><tr><th colspan="2">Phòng</th>'
        + '<th class="so">Tỷ lệ đạt</th>'
        + '<th class="so">Giờ cảm biến vượt giới hạn hành động</th></tr></thead>'
        + '<tbody>' + phong + con + '</tbody></table></div>';
    }).join('');

    return '<div class="khoi-khu">'
      + '<div class="khu-dau"><div>'
      +   '<span class="khu-ten">Khu ' + esc(k.khu) + '</span>'
      +   '<div class="khu-mo-ta">' + k.so_phong + ' phòng, do ' + k.so_cum
      +     ' cụm xử lý không khí cấp khí</div></div>'
      + '<div class="khu-so">'
      +   '<div>Tỷ lệ đạt <b>' + phanTram(k.ty_le_tb) + '</b></div>'
      +   '<div class="khu-so-phu"><b>' + k.so_phong_dat + '/' + k.so_phong + '</b> phòng đạt ngưỡng '
      +     NGUONG_HANH_DONG + '% · <b>' + L.gioTyLe(k.gio_nghiem_trong, k.gio_do)
      +     '</b> ngoài giới hạn</div></div></div>'
      + cum + '</div>';
  }).join('');

  return '<section id="muc-' + soMuc + '"><h2><span class="so-muc">' + soMuc
    + '</span>' + tenMucCay() + '</h2>'
    + '<p class="mota">Xếp từ kém nhất lên. Mỗi khu hiện các cụm xử lý không khí thuộc khu đó, '
    + 'mỗi cụm hiện các phòng do cụm đó cấp khí — để thấy ngay vấn đề nằm ở một phòng riêng lẻ '
    + 'hay ở cả cụm.</p>'
    + '<h3>So sánh các khu</h3>'
    + '<div class="khung-bd">' + L.svgSmallMultiples(cay.map((k) => ({ ten: 'Khu ' + k.khu, ty_le: k.ty_le_tb, chuoi: k.chuoi })), 'ten', 'ty_le') + '</div>'
    + '<h3>Chi tiết từng khu</h3>'
    + khoi + (cauDan || '') + '</section>';
}

/* Thứ tự mục cố định — dùng cho cả mục lục lẫn số hiệu in cạnh tiêu đề, để
 * không bao giờ ngoài giới hạn nhau. Khi thêm mục mới thì sửa ở đây trước. */
const VE_ML = '<a class="ve-muc-luc" href="#muc-luc">↑ Về mục lục</a>';

/* Dòng dẫn cuối mỗi mục lớn. Báo cáo tháng dài gần bốn mươi trang; hết một mục
 * mà không có gì nối sang mục sau thì người đọc dễ dừng lại giữa chừng. Câu này
 * nói mục tiếp theo trả lời câu hỏi gì, để họ biết có đáng đọc tiếp không. */
function dan(soMuc, cau) {
  return '<a class="dan-tiep" href="#muc-' + soMuc + '">'
    + '<span class="dan-nhan">Tiếp theo · mục ' + soMuc + '</span>'
    + '<span class="dan-cau">' + cau + '</span><span class="dan-mui">→</span></a>';
}

// Tên ở đây phải TRÙNG tiêu đề thật của mục. Mục lục ghi một đằng, tiêu đề một
// nẻo thì người đọc bấm vào rồi phân vân không biết có đúng chỗ mình cần không.
const MUC_LUC = [
  { ten: 'Tóm tắt điều hành',              phu: 'kết luận và bốn chỉ số chính' },
  { ten: 'Việc phải xử lý trong kỳ này',   phu: 'do luật cố định chọn' },
  { ten: 'Chênh áp giữa các phòng',        phu: 'chỉ tiêu trọng tâm · xét cả hai phía' },
  { ten: 'Nhiệt độ trong phòng' },
  { ten: 'Độ ẩm tương đối trong phòng' },
  { ten: function () { return tenMucCay(); } },
  { ten: 'Theo dõi trước kỳ sau' },
  { ten: 'Cảnh báo (AI tổng hợp)' },
  { ten: 'Dự báo kỳ sau' }
];

/* ===== RÁP TOÀN BỘ ====================================================== */

// Bản riêng khu: đặt trước khi dựng để các hàm cấp mô-đun (mucChiTieu, MUC_LUC) cùng biết.
let KHU_BAO_CAO = null;
function tenTongThe() { return KHU_BAO_CAO ? 'Cả khu ' + KHU_BAO_CAO : 'Toàn nhà máy'; }
function tenMucCay() { return (KHU_BAO_CAO ? 'Khu ' + KHU_BAO_CAO : 'Toàn nhà máy') + ' → ' + (KHU_BAO_CAO ? '' : 'khu → ') + 'cụm xử lý không khí → phòng'; }

function rapBaoCao(d, duBao, cfg) {
  const c = cfg || {};
  KHU_BAO_CAO = c.khu ? String(c.khu).toUpperCase() : null;
  const k = d.kpi_ky_nay || {}, kt = d.kpi_ky_truoc || {};
  const cap = L.phanCap(d);
  const cay = L.dungCay(d);
  const chuoi = (d.chuoi_ngay && d.chuoi_ngay.total) || [];
  const ngays = chuoi.map((x) => x.ngay);
  const laThang = String(d.ky).toUpperCase() !== 'TUAN';

  const ctDP = L.tongHopChiTieu(d, 'DP');
  const ctT  = L.tongHopChiTieu(d, 'T');
  const ctRH = L.tongHopChiTieu(d, 'RH');
  const tdPhongTheoDoi = PTD.tongHop(d, KHU_BAO_CAO);
  const khoiPhongTheoDoi = PTD.htmlBanIn(tdPhongTheoDoi);
  // Cuối mục 3: phản hồi và kết quả khắc phục của các bộ phận (yêu cầu 31/10/2026)
  const khoiPhanHoi = PH.html(PH.tongHop(d));
  const khoiPhanHoiIn = khoiPhanHoi
    ? '<h3><span class="so-muc-phu">3.8</span>Phản hồi và kết quả khắc phục của các bộ phận</h3>' + khoiPhanHoi
    : '';
  // 09/11/2026: từng phòng theo dõi so với kỳ liền trước + cảnh báo và tác động (thư chỉ có phần đầu).
  const tdBienDong = BDP.tongHop(d, KHU_BAO_CAO);
  const khoiBienDongIn = tdBienDong
    ? '<h3><span class="so-muc-phu">3.9</span>Phòng theo dõi so với ' + esc(tdBienDong.ten_ky_truoc) + ' · cảnh báo và tác động</h3>' + BDP.htmlBanIn(tdBienDong)
    : '';
  // 09/11/2026: thư tháng / quý có xu hướng từng tuần, từng tháng (thư tuần không có, khối tự ẩn).
  const khoiXuHuongIn = XH.htmlBanIn(XH.tongHop(d, KHU_BAO_CAO));
  const khoiPhongTheoDoiIn = khoiPhongTheoDoi
    ? '<h3><span class="so-muc-phu">3.7</span>Phòng theo dõi trọng điểm · ba kỳ</h3>' + khoiPhongTheoDoi
    : '';

  const dTuanThu = delta(k.ty_le_tuan_thu, kt.ty_le_tuan_thu, ' điểm %', true);
  const dNghiem  = delta(k.so_gio_critical, kt.so_gio_critical, ' giờ', false);

  const dat = (k.ty_le_tuan_thu || 0) >= NGUONG_HANH_DONG && !cap.capA.length;
  const khoiLichSuIn = khoiLichSuBanIn(d, KHU_BAO_CAO);
  // Tách vé đang mở thành mở trong kỳ / mở sau ngày chốt kỳ (rà soát 04/09/2026)
  const sc = d.su_co || {};
  const soNgoaiKyMo = (cap.suCoNgoaiKy || []).length;
  const soMoTrongKy = Math.max(0, (sc.dang_mo || 0) - soNgoaiKyMo);
  // Câu kết luận phải nói thẳng ý nghĩa, không bắt người đọc tự trừ rồi tự suy
  // ra "vậy là phải làm gì". Dưới ngưỡng hành động nghĩa là PHẢI khắc phục,
  // không phải chỉ theo dõi tiếp — nói rõ điều đó ra.
  const thieu = NGUONG_HANH_DONG - (k.ty_le_tuan_thu || 0);
  const ketLuan = dat
    ? tenTongThe() + ' có tỷ lệ đạt ' + phanTram(k.ty_le_tuan_thu)
      + ', đạt ngưỡng hành động ' + NGUONG_HANH_DONG + '%. Kỳ này không có phòng nào '
      + 'phải xử lý ngay.'
    : tenTongThe() + ' chỉ có tỷ lệ đạt ' + phanTram(k.ty_le_tuan_thu)
      + ', trong khi ngưỡng hành động là ' + NGUONG_HANH_DONG + '% — còn thiếu '
      + soVN(thieu, 1) + ' điểm %. Dưới ngưỡng hành động nghĩa là phải khắc phục, '
      + 'không phải chỉ theo dõi tiếp. Có ' + cap.capA_tong + ' phòng cần xử lý'
      + (cap.capA_tong > TOI_DA_CAP_A
          ? ': mục 2 nêu ' + TOI_DA_CAP_A + ' phòng nặng nhất, đủ ' + cap.capA_tong
            + ' phòng ở phụ lục A.' : '.');

  const phongDuBanDo = (d.tat_ca_phong || [])
    .filter((p) => p.muc_uu_tien === 'P1' || p.muc_uu_tien === 'P2' || p.ty_le_tuan_thu < NGUONG_HANH_DONG)
    .sort((a, b) => a.ty_le_tuan_thu - b.ty_le_tuan_thu);
  const phongBanDo = phongDuBanDo.slice(0, 26);
  // Nói rõ khi bị cắt (rà soát 04/09/2026)
  const chuBanDo = phongDuBanDo.length > phongBanDo.length
    ? ' Hiện ' + phongBanDo.length + '/' + phongDuBanDo.length + ' phòng kém nhất trong số phòng theo dõi '
      + 'đặc biệt, mức 2 hoặc dưới ngưỡng.' : '';

  const hangCapA = cap.capA.map((v, i) => ''
    + '<tr class="viec"><td class="so stt-a">A' + (i + 1) + '</td>'
    + '<td>' + v.loai.map((x) => '<span class="the the-loai">' + esc(x) + '</span>').join(' ') + '</td>'
    + '<td><div class="tieu"><span class="ma">' + esc(v.ma_phong) + '</span> · ' + esc(v.ten)
    +   ' <span class="the ' + (v.uu_tien === 'P1' ? 'the-p1' : '') + '">'
    +   esc(dich(L.TEN_UU_TIEN_NGAN, v.uu_tien)) + '</span></div>'
    +   v.can_cu.map((x) => '<div class="can-cu">' + esc(x) + '</div>').join('')
    +   v.viec.map((x) => '<div class="lam">' + esc(x) + '</div>').join('') + '</td>'
    + '<td class="so">' + soVN(v.tuan_thu, 1) + '%</td>'
    + '<td class="so">' + esc(v.ahu) + '</td></tr>').join('');

  const ht = cap.heThong;
  const heThongHtml = ht
    ? '<div class="he-thong"><div class="ht-nhan">Mức độ tin cậy của số đo</div>'
      + '<p><b>' + esc(ht.ket_luan) + '.</b> '
      + (ht.do_phu_pct != null
          ? 'Hệ thống thu được ' + L.phanTram(ht.do_phu_pct) + ' số giờ so với kỳ vọng ('
            + soVN(ht.gio_co_du_lieu || 0, 0) + '/' + soVN(ht.gio_ky_vong || 0, 0) + ' giờ), còn ' + soVN(ht.gio_rong || 0, 0)
            + ' giờ không có số đo. '
          : 'Kỳ này không đọc được chỉ số độ phủ dữ liệu. ')
      + 'Trong kỳ có ' + soVN(ht.tong_ngoai_le, 0) + ' lượt trục trặc khi lấy dữ liệu: '
      + esc(ht.danh_sach.map((x) => x.ten + ' — ' + soVN(x.so_lan, 0) + ' lượt').join('; ')) + '. '
      + 'Kết luận của báo cáo chỉ áp dụng cho khoảng thời gian thực sự có số đo.</p>'
      + '<p class="ht-viec">' + esc(ht.viec) + '</p></div>'
    : '';

  const hangCapB = cap.capB.map((p) => ''
    + '<tr><td><span class="ma">' + esc(p.ma_phong) + '</span><br><span class="mo">' + esc(p.ten_phong) + '</span></td>'
    + '<td class="so">' + soVN(p.tuan_thu_ky_truoc, 1) + '%</td>'
    + '<td class="so">' + soVN(p.tuan_thu_ky_nay, 1) + '%</td>'
    + '<td class="so tang-xau">' + soVN(p.delta, 1) + '</td>'
    + '<td>' + esc(L.vietLai((p.ly_do || []).join(' · '))) + '</td></tr>').join('');

  const hangPhong = (d.tat_ca_phong || []).slice()
    .sort((a, b) => a.ty_le_tuan_thu - b.ty_le_tuan_thu).map((p) => ''
    + '<tr><td><span class="ma">' + esc(p.ma_phong) + '</span></td><td>' + esc(p.ten_phong) + '</td>'
    + '<td>' + esc(p.khu_vuc) + '</td><td>' + esc(p.ahu || '—') + '</td>'
    + '<td>' + esc(dich(L.TEN_UU_TIEN_NGAN, p.muc_uu_tien)) + '</td>'
    + '<td class="so' + (p.ty_le_tuan_thu < NGUONG_HANH_DONG ? ' tang-xau' : '') + '">' + soVN(p.ty_le_tuan_thu, 1) + '</td>'
    + '<td class="so">' + p.so_gio_critical + '</td><td class="so">' + soVN(p.dq_pct, 1) + '</td>'
    + '</tr>').join('');

  const hangGioiHan = (d.gioi_han_tham_chieu || []).map((g) => ''
    + '<tr><td>' + esc(dich(L.TEN_UU_TIEN_NGAN, g.muc_uu_tien)) + '</td>'
    + '<td>' + esc(dich(L.TEN_CHI_TIEU, g.chi_tieu)) + '</td>'
    + '<td class="so">' + soVN(g.ghd, 1) + '</td><td class="so">' + soVN(g.ght, 1) + '</td>'
    + '<td>' + esc(g.don_vi) + '</td><td class="so">' + g.so_phong + '</td></tr>').join('');

  const db = duBao || {};
  const cuoi = (db.du_bao || []).slice(-1)[0] || {};
  const duBaoHtml = db.du_bao_dang_tin
    ? '<p>Xu hướng <b>' + esc(db.huong === 'cai_thien' ? 'đang cải thiện'
        : db.huong === 'xau_di' ? 'đang xấu đi' : 'đi ngang') + '</b>, mỗi ngày thay đổi '
      + soVN(db.do_doc_ngay, 3) + ' điểm %. Mức độ tin cậy của phép ngoại suy: R² '
      + soVN(db.r2, 3) + ' trên cửa sổ ' + db.cua_so_ngay + ' ngày (đủ tin cậy để nêu số). '
      + 'Nếu giữ nguyên xu hướng, sau 7 ngày nữa tỷ lệ đạt vào khoảng <b>'
      + soVN(cuoi.gia_tri, 1) + '%</b> (dao động ' + soVN(cuoi.canh_duoi, 1) + '–' + soVN(cuoi.canh_tren, 1) + '%).</p>'
      + '<p class="mo">Đây là phép ngoại suy tuyến tính từ số liệu đã có, không phải cam kết. '
      + 'Nó chỉ đúng khi không có thay đổi nào về thiết bị hay cách vận hành.</p>'
    : '<p class="canh-bao-nhe">Số liệu dao động quá bất thường (R² ' + soVN(db.r2, 3)
      + ') nên chưa đủ tin cậy để nêu con số dự báo. Không trích số dự báo nào vào kết luận.</p>';

  const tenKy = dich(L.TEN_KY, String(d.ky).toUpperCase(), String(d.ky).toLowerCase());

  return '<!doctype html>\n<html lang="vi"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + esc(c.tieu_de || 'Báo cáo giám sát môi trường') + '</title>'
    + '<style>' + CSS + '</style></head><body>'
    + '<a class="bo-qua" href="#muc-1">Bỏ qua phần đầu, vào thẳng nội dung</a>'
    + '<div class="trang">'

    + '<header class="dau"><div>'
    + '<h1>' + esc(c.tieu_de || 'Báo cáo giám sát môi trường phòng sạch') + '</h1>'
    + '<div class="phu">' + esc(c.don_vi || 'Hệ quản lý toà nhà') + ' · báo cáo ' + esc(tenKy)
    + ' · từ ' + ngayDai(d.tu_ngay) + ' đến ' + ngayDai(d.den_ngay)
    + ' · ' + (k.so_ngay_co_du_lieu || 0) + ' ngày có số đo</div></div>'
    + '<div class="ma-tl">Mã tài liệu <b>' + esc(c.ma_tai_lieu || '—') + '</b><br>'
    + 'Phiên bản <b>' + esc(c.phien_ban || '1') + '</b><br>'
    + 'Ngày phát hành <b>' + esc(c.phat_hanh || L.gioVietNam(d.tao_luc, true)) + '</b></div></header>'   // giờ VN (rà soát 04/09/2026)

    /* Mục lục — báo cáo kỳ tháng dài, người đọc cần biết trong tay có gì */
    + '<nav class="muc-luc" id="muc-luc"><div class="ml-nhan">Nội dung</div><ol>'
    + MUC_LUC.map(function (m, i) {
        return '<li><a href="#muc-' + (i + 1) + '"><span class="ml-so">' + (i + 1) + '</span>'
          + '<span>' + esc(typeof m.ten === 'function' ? m.ten() : m.ten)
          + (m.phu ? '<span class="ml-phu">' + esc(m.phu) + '</span>' : '') + '</span></a></li>';
      }).join('')
    + '</ol><div class="ml-cuoi">Phụ lục · số liệu tra cứu &nbsp;·&nbsp; Ký duyệt</div></nav>'
    + '<main>'

    /* 1 · Tóm tắt điều hành */
    + '<section id="muc-1"><h2><span class="so-muc">1</span>Tóm tắt điều hành</h2>'
    + '<div class="ket-luan' + (dat ? ' dat' : '') + '">'
    + '<span class="nhan-tt">' + (dat ? 'Kết luận: trong kiểm soát' : 'Kết luận: cần hành động') + '</span>'
    + '<p>' + esc(ketLuan) + '</p></div>'
    + '<div class="hero"><div>'
    + '<div class="so-lon">' + soVN(k.ty_le_tuan_thu, 1) + '<span class="don-vi">%</span></div>'
    + '<div class="nhan-hero">tỷ lệ đạt: thời gian số đo nằm trong giới hạn cho phép</div>'
    + '<div class="delta tang tang-' + dTuanThu.huong + '">' + esc(dTuanThu.chu) + ' so với kỳ trước ('
    + soVN(kt.ty_le_tuan_thu, 1) + '%)</div></div>'
    + '<div class="khung-bd">' + L.svgDuongNgay(chuoi, 'Tỷ lệ đạt theo ngày')
    + '<p class="chu-thich">Tỷ lệ đạt, tính theo từng ngày. '
    + 'Vạch đỏ đứt là ngưỡng hành động; vùng hồng là phần còn thiếu so với ngưỡng đó.</p></div></div>'
    + '<div class="kpi-hang">'
    + '<div class="kpi"><div class="ten">Tỷ lệ không đạt</div><div class="gt">'
    +   (k.ty_le_tuan_thu == null ? '—' : soVN(Math.max(0, 100 - k.ty_le_tuan_thu), 1) + '<span class="don-vi">%</span>')
    +   '</div>'
    +   '<div class="ct">cộng với ' + soVN(k.ty_le_tuan_thu, 1) + '% đạt là đủ 100% — cùng tính theo phút. '
    // Giờ dán nhãn không phải tập con của số phút ngoài dải — không nói "trong đó" (rà soát 04/09/2026)
    +   'Tính riêng theo giờ: <b>' + soVN(k.so_gio_critical || 0, 0) + ' giờ</b> cảm biến có lúc vượt giới hạn hành động'
    +   (ht && ht.gio_co_du_lieu
          ? ' (' + phanTram(100 * (k.so_gio_critical || 0) / ht.gio_co_du_lieu) + ' của '
            + soVN(ht.gio_co_du_lieu, 0) + ' giờ có số đo)' : '')
    +   ((k.so_gio_warning || 0) > 0 ? ', ' + soVN(k.so_gio_warning, 0) + ' giờ ở mức cảnh báo' : '')
    +   (kt.so_gio_critical != null
          ? '; <span class="tang tang-' + dNghiem.huong + '">'
            + ((k.so_gio_critical || 0) <= kt.so_gio_critical ? 'ít hơn' : 'nhiều hơn') + ' kỳ trước '
            + soVN(Math.abs((k.so_gio_critical || 0) - kt.so_gio_critical), 0) + ' giờ</span>' : '')
    +   '.</div></div>'
    // Sự cố "đang mở" là đang mở LÚC LẬP BÁO CÁO, không phải cuối kỳ. Kỳ 08 chạy ngày 03/09 thì
    // cả bốn vé đều mở từ tháng 09 — in "còn mở 4" là gán việc kỳ sau cho kỳ này (rà soát 04/09/2026)
    + '<div class="kpi"><div class="ten">' + (soMoTrongKy ? 'Sự cố còn mở lúc lập báo cáo' : 'Sự cố phát sinh trong kỳ')
    +   '</div><div class="gt">' + (soMoTrongKy ? soMoTrongKy : (sc.mo_trong_ky || 0)) + '</div>'
    +   '<div class="ct">' + (soMoTrongKy ? 'phát sinh ' + (sc.mo_trong_ky || 0) + ' · ' : '')
    +   'đã đóng ' + (sc.dong_trong_ky || 0) + ' · trung bình khắc phục ' + soVN(sc.mttr_gio, 1) + ' giờ'
    +   (soNgoaiKyMo
          ? '. ' + soNgoaiKyMo + ' sự cố đang mở lúc lập báo cáo, đều mở sau ngày chốt kỳ — không thuộc kỳ này'
          : '') + '</div></div>'
    + '<div class="kpi"><div class="ten">Phòng phải xử lý</div><div class="gt">' + cap.capA_tong + '</div>'
    // Cấp A có thể chứa phòng vẫn đạt 80% (nhiều giờ dán nhãn), nên đếm thật thay vì
    // nói "trong tổng số phòng chưa đạt" (rà soát 04/09/2026)
    +   '<div class="ct">trong đó ' + cap.capA_tat_ca.filter((v) => v.tuan_thu != null && v.tuan_thu < NGUONG_HANH_DONG).length
    +   ' phòng chưa đạt ' + NGUONG_HANH_DONG + '%; toàn nhà máy ' + (k.so_phong_khong_dat || 0) + '/'
    +   (k.tong_phong_co_du_lieu || 0) + ' phòng chưa đạt</div></div>'
    + '<div class="kpi"><div class="ten">Thời gian thu được số đo</div><div class="gt">'
    +   soVN((ht && ht.do_phu_pct) != null ? ht.do_phu_pct : k.dq_pct, 1) + '%</div>'
    +   '<div class="ct">' + (ht ? soVN(ht.gio_rong || 0, 0) + ' giờ không có số đo' : 'đầy đủ') + '</div></div>'   // rà soát 04/09/2026
    + '</div>'
    + khoiLichSuIn
    + '</section>'

    /* 2 · Việc phải xử lý */
    + '<section class="chinh" id="muc-2"><h2><span class="so-muc">2</span>Việc phải xử lý trong kỳ này '
    + '<span class="dem">— ' + cap.capA_tong + ' phòng'
    + (cap.capA_tong > TOI_DA_CAP_A ? ', hiển thị ' + TOI_DA_CAP_A + ' phòng nặng nhất' : '') + '</span></h2>'
    + '<p class="mota">Danh sách này do luật cố định chọn ra, không do máy viết nhận định quyết định. '
    + 'Một phòng vào danh sách khi: có sự cố mức nghiêm trọng mở quá ' + L.GIO_SU_CO_CAP_A
    + ' giờ mà chưa xử lý; hoặc là phòng theo dõi đặc biệt mà tỷ lệ đạt dưới ' + NGUONG_HANH_DONG + '%; '
    + 'hoặc từ ' + L.TI_LE_GIO_VUOT_A + '% số giờ có số đo của phòng trở lên vượt giới hạn hành động. '   // luật theo tỷ lệ (rà soát 04/09/2026, đợt 2)
    + 'Thứ tự ưu tiên: mức ưu tiên của phòng, rồi tới có sự cố quá hạn hay không, '
    + 'rồi tới mức thiếu hụt so với ngưỡng, cuối cùng là số giờ vượt giới hạn hành động.</p>'
    + heThongHtml
    + (hangCapA
        ? '<div class="cuon-ngang"><table><thead><tr><th class="so" style="width:34px">#</th>'
          + '<th style="width:150px">Vì sao vào danh sách</th><th>Phòng · căn cứ · việc cần làm</th>'
          + '<th class="so" style="width:76px">Tỷ lệ đạt</th><th class="so" style="width:88px">Cụm</th>'
          + '</tr></thead><tbody>' + hangCapA + '</tbody></table></div>'
        : '<p class="mo">Kỳ này không có phòng nào phải xử lý ngay.</p>')
    /* Sự cố mở sau ngày chốt kỳ: truy vấn trả về sự cố đang mở TẠI LÚC CHẠY nên
       có cả sự việc của kỳ sau. Không đưa vào danh sách trên (sai phạm vi kỳ),
       nhưng vẫn phải báo vì đang còn treo. */
    + ((cap.suCoNgoaiKy || []).length
        ? '<div class="hop-luu-y"><b>Ngoài kỳ báo cáo.</b> ' + cap.suCoNgoaiKy.length
          + ' sự cố mở sau ngày chốt kỳ ' + L.ngayDai(d.den_ngay)
          + ' và tới lúc lập báo cáo vẫn chưa xử lý: '
          + cap.suCoNgoaiKy.map((x) => L.esc(x.phong) + ' (số ' + x.ma_su_co + ', mở '
              + L.gioVietNam(x.bat_dau, true) + ', đã ' + L.soVN(x.keo_dai_gio, 0) + ' giờ)').join('; ')   // ngày VN (rà soát 04/09/2026)
          + '. Không tính vào kết quả kỳ này — sẽ vào báo cáo kỳ sau.</div>'
        : '')
    + dan(3, 'Chênh áp — chỉ tiêu trọng tâm: hàng rào ngăn nhiễm chéo, và là nơi ra ngoài giới hạn nhiều nhất kỳ này.')
    + VE_ML + '</section>'

    /* 3 · Chênh áp — mục trọng tâm */
    // Cuối mục 3: chênh áp tại các phòng theo dõi trọng điểm, ba kỳ, đủ bảng từng phòng (yêu cầu 21/10/2026)
    + mucChiTieu(ctDP, true, 3, khoiPhongTheoDoiIn + khoiPhanHoiIn + khoiBienDongIn + dan(4,'Nhiệt độ: ' + ctT.so_phong_do + ' phòng có đo, đây là điều kiện thao tác và độ ổn định của sản phẩm.'))   // số thật, không hardcode (rà soát 04/09/2026)

    /* 4 · Nhiệt độ và độ ẩm */
    + mucChiTieu(ctT, false, 4, dan(5, 'Độ ẩm: hướng nguy hiểm là vượt trên — nguy cơ phát triển vi sinh vật.'))
    + mucChiTieu(ctRH, false, 5, dan(6, tenMucCay() + ': xem vấn đề nằm ở một phòng lẻ hay cả cụm.'))

    /* 5 · Phân cấp nhà máy → khu → cụm → phòng */
    + mucPhanCap(cay, laThang, 6, dan(7, 'Theo dõi trước kỳ sau: phòng nào tụt rõ so với kỳ trước, chưa tới mức phải xử lý ngay.'))

    /* 6 · Theo dõi trước kỳ sau */
    + '<section id="muc-7"><h2><span class="so-muc">7</span>Theo dõi trước kỳ sau</h2>'
    + '<p class="mota">Phòng tụt từ ' + L.SUT_GIAM_CAP_B + ' điểm % trở lên so với kỳ trước. '
    + 'Vòng tròn rỗng là kỳ trước, chấm đặc là kỳ này.</p>'
    + '<div class="khung-bd">' + L.svgDumbbell(cap.capB) + '</div>'
    + (hangCapB
        ? '<div class="cuon-ngang"><table style="margin-top:16px"><thead><tr><th>Phòng</th>'
          + '<th class="so">Kỳ trước</th><th class="so">Kỳ này</th><th class="so">Chênh lệch (điểm %)</th>'
          + '<th>Vì sao phát hiện</th></tr></thead><tbody>' + hangCapB + '</tbody></table></div>'
        : '')
    + '</section>'

    /* 7 · Nhận định */
    + '<section id="muc-8"><h2><span class="so-muc">8</span>Cảnh báo (AI tổng hợp)</h2>'
    + '<p class="mota">AI chỉ nêu điều thấy được trong số liệu, chưa kiểm chứng. Không đoán nguyên nhân, '
    + 'không giao việc: việc của từng bộ phận nằm ở mục 2 theo luật cố định.</p>'
    + renderNhanDinh(c.nhan_dinh)
    + dan(9, 'Xu hướng dài và dự báo kỳ sau: kỳ này nằm ở đâu trong mạch ba mươi ngày gần nhất.')
    + VE_ML + '</section>'

    /* 8 · Dự báo */
    + '<section id="muc-9"><h2><span class="so-muc">9</span>Xu hướng dài và dự báo kỳ sau</h2>'
    + '<p class="mota">Biểu đồ gộp ' + ((duBao || {}).chuoi || []).length + ' ngày đã đo gần nhất '
    + 'với phần ngoại suy 7 ngày tới, để thấy kỳ này nằm ở đâu trong mạch dài chứ không chỉ so với '
    + 'một kỳ liền trước.</p>'
    + (khoiXuHuongIn ? '<h3><span class="so-muc-phu">9.1</span>Xu hướng tuần và tháng trong kỳ</h3>' + khoiXuHuongIn
        + '<h3><span class="so-muc-phu">9.2</span>Xu hướng dài và ngoại suy</h3>' : '')
    + '<div class="khung-bd">' + L.svgXuHuongDai((duBao || {}).chuoi, (duBao || {}).du_bao) + '</div>'
    + duBaoHtml + '</section>'

    /* Phụ lục */
    + '<div class="pl-dau"><h2>Phụ lục · số liệu tra cứu</h2></div>'

    + (cap.capA_tong > TOI_DA_CAP_A
        ? '<details><summary>Phụ lục A · Toàn bộ ' + cap.capA_tong + ' phòng phải xử lý</summary>'
          + '<div class="noi-dung"><div class="cuon-ngang"><table><thead><tr><th class="so">#</th><th>Phòng</th>'
          + '<th>Khu · cụm</th><th>Ưu tiên</th><th class="so">Tỷ lệ đạt %</th>'
          + '<th class="so">Giờ vượt giới hạn hành động</th><th class="so">Sự cố đã mở (giờ)</th><th>Vì sao vào danh sách</th></tr></thead><tbody>'
          + cap.capA_tat_ca.map((v, i) => '<tr><td class="so stt-a">A' + (i + 1) + '</td>'
              + '<td><span class="ma">' + esc(v.ma_phong) + '</span><br><span class="mo">' + esc(v.ten) + '</span></td>'
              + '<td>' + esc(v.khu) + ' · ' + esc(v.ahu) + '</td>'
              + '<td>' + esc(dich(L.TEN_UU_TIEN_NGAN, v.uu_tien)) + '</td>'
              + '<td class="so' + (v.tuan_thu != null && v.tuan_thu < NGUONG_HANH_DONG ? ' tang-xau' : '')
              + '">' + soVN(v.tuan_thu, 1) + '</td>'   // chỉ đỏ khi thật sự dưới ngưỡng (rà soát 04/09/2026)
              + '<td class="so">' + soVN(v.gio_nghiem_trong, 0) + '</td>'
              + '<td class="so">' + (v.su_co_qua_han ? soVN(v.su_co_qua_han, 1) : '—') + '</td>'
              + '<td>' + esc(v.loai.join(' · ')) + '</td></tr>').join('')
          + '</tbody></table></div></div></details>'
        : '')

    + '<details><summary>Phụ lục B · Bản đồ tỷ lệ đạt theo phòng và ngày</summary>'
    + '<div class="noi-dung"><p class="mota">Ô trắng là ngày đạt ngưỡng ' + NGUONG_HANH_DONG
    + '%. Chỉ ngày dưới ngưỡng mới tô màu, càng đậm càng nặng. Dấu ◆ sau mã phòng là phòng theo dõi đặc biệt.'
    + chuBanDo + '</p>'
    + L.svgBanDo(phongBanDo, ngays) + '</div></details>'

    + (laThang ? ''   // kỳ tháng: phần cây ở trên đã liệt kê đủ từng phòng theo cụm
        : '<details><summary>Phụ lục C · Toàn bộ ' + ((d.tat_ca_phong || []).length) + ' phòng có số đo</summary>'
    + '<div class="noi-dung"><div class="cuon-ngang"><table><thead><tr><th>Mã phòng</th><th>Tên phòng</th><th>Khu</th>'
    + '<th>Cụm</th><th>Ưu tiên</th><th class="so">Tỷ lệ đạt %</th><th class="so">Giờ vượt giới hạn hành động</th>'
    + '<th class="so">Thời gian có số đo %</th></tr></thead><tbody>' + hangPhong
    + '</tbody></table></div></div></details>')

    + '<details><summary>Phụ lục D · Giới hạn áp dụng trong kỳ</summary>'
    + '<div class="noi-dung"><div class="cuon-ngang"><table><thead><tr><th>Mức ưu tiên</th>'
    + '<th>Chỉ tiêu</th><th class="so">Giới hạn dưới</th><th class="so">Giới hạn trên</th>'
    + '<th>Đơn vị</th><th class="so">Số phòng</th></tr></thead><tbody>' + hangGioiHan
    + '</tbody></table></div></div></details>'

    /* Kiểm soát tài liệu — phần bên bảo đảm chất lượng soi đầu tiên khi thanh tra.
       Nguyên tắc toàn vẹn dữ liệu đòi hỏi trả lời được: ai lập, lập lúc nào, số
       liệu lấy từ đâu, ngưỡng lấy từ đâu, bản gốc lưu ở đâu, bản in này có được
       kiểm soát không. */
    + '<section id="muc-ksts"><h2>Kiểm soát tài liệu</h2>'
    + '<div class="canh-bao-in"><b>Bản in trên giấy là bản không kiểm soát.</b> '
    + 'Bản có hiệu lực là tệp gốc lưu tại nơi ghi bên dưới. Trước khi dùng bản in để ra quyết định, '
    + 'phải đối chiếu mã lần chạy với bản gốc.</div>'
    + '<div class="cuon-ngang"><table class="bang-ksts"><tbody>'
    + '<tr><th>Người lập</th><td>' + esc(c.he_thong_lap || 'Hệ thống báo cáo tự động — không có thao tác thủ công')
    +   '<div class="mo">Báo cáo do máy dựng từ số liệu đo. Người lập, người soát xét và người phê duyệt '
    +   'ký ở mục dưới; chữ ký đó mới là căn cứ phát hành.</div></td></tr>'
    // tao_luc là UTC (+00:00): in thô rồi ghi "giờ Việt Nam" là sai 7 giờ (rà soát 04/09/2026)
    + '<tr><th>Thời điểm lập</th><td>' + esc(L.gioVietNam(d.tao_luc)) + ' giờ Việt Nam</td></tr>'
    + '<tr><th>Nguồn số liệu</th><td><span class="ma">' + esc(d.nguon || 'rpc_bao_cao_tong_hop')
    +   ' (' + esc(d.ky) + ', ' + ngayDai(d.tu_ngay) + ' – ' + ngayDai(d.den_ngay) + ')</span>'
    +   '<div class="mo">Số liệu đọc trực tiếp từ kho dữ liệu đo, không qua bước nhập tay nào.</div></td></tr>'
    + '<tr><th>Nguồn ngưỡng giới hạn</th><td>' + esc(c.nguon_gioi_han || 'Bảng cấu hình giới hạn theo phòng '
    +   'trong hệ quản lý toà nhà') + '<div class="mo">Giới hạn dưới và giới hạn trên áp dụng trong kỳ được '
    +   'liệt kê đầy đủ ở phụ lục D. Bộ ráp báo cáo không tự đặt ngưỡng nào.</div></td></tr>'
    + '<tr><th>Mã lần chạy</th><td><span class="ma">' + esc(c.ma_lan_chay || '—') + '</span>'
    +   '<div class="mo">Dùng mã này để tìm lại đúng lần chạy đã sinh ra bản báo cáo.</div></td></tr>'
    + '<tr><th>Nơi lưu bản gốc</th><td>' + esc(c.noi_luu || 'Thư mục báo cáo trên Google Drive của bộ phận')
    +   (c.link_drive ? ' · <span class="ma">' + esc(c.link_drive) + '</span>' : '') + '</td></tr>'
    + '<tr><th>Quy trình áp dụng</th><td>' + esc(c.quy_trinh || 'Chưa khai báo — cần điền mã quy trình giám sát '
    +   'môi trường đang có hiệu lực') + '</td></tr>'
    + '<tr><th>Cách phân loại mức xử lý</th><td>Do luật cố định trong bộ ráp báo cáo quyết định, '
    +   'không do máy viết nhận định. Tiêu chí ghi ngay đầu mục 2.</td></tr>'
    + '</tbody></table></div>'
    + (c.lich_su && c.lich_su.length
        ? '<h3>Lịch sử sửa đổi tài liệu</h3><div class="cuon-ngang"><table><thead><tr>'
          + '<th>Phiên bản</th><th>Ngày</th><th>Nội dung thay đổi</th><th>Người sửa</th></tr></thead><tbody>'
          + c.lich_su.map(function (x) {
              return '<tr><td>' + esc(x.phien_ban) + '</td><td>' + esc(x.ngay) + '</td><td>'
                + esc(x.thay_doi) + '</td><td>' + esc(x.nguoi || '—') + '</td></tr>';
            }).join('')
          + '</tbody></table></div>'
        : '')
    + '</section>'

    + '<section id="muc-ky"><h2>Ký duyệt</h2><div class="ky">'
    + '<div class="o-ky"><div class="vt">Người lập</div><div class="ten">' + esc(c.lap_ten || '—')
    +   '</div><div class="y">' + esc(c.lap_chuc || 'Bộ phận quản lý hệ thống toà nhà') + '</div></div>'
    + '<div class="o-ky"><div class="vt">Người soát xét</div><div class="ten">' + esc(c.soat_ten || '—')
    +   '</div><div class="y">' + esc(c.soat_chuc || 'Bộ phận giám sát trong quá trình · Bộ phận cơ điện') + '</div></div>'
    + '<div class="o-ky"><div class="vt">Người phê duyệt</div><div class="ten">' + esc(c.duyet_ten || '—')
    +   '</div><div class="y">' + esc(c.duyet_chuc || 'Bộ phận bảo đảm chất lượng') + '</div></div>'
    + '</div></section>'

    + '</main><footer class="chan">Nguồn số liệu: ' + esc(d.nguon || 'rpc_bao_cao_tong_hop') + ' (' + esc(d.ky) + ', '
    + ngayDai(d.tu_ngay) + ' – ' + ngayDai(d.den_ngay) + ') · lập lúc '
    + esc(L.gioVietNam(d.tao_luc)) + ' giờ Việt Nam · mã lần chạy ' + esc(c.ma_lan_chay || '—')   // rà soát 04/09/2026
    + '<br>Số liệu do hệ thống tính. Việc phân loại mức ưu tiên xử lý do luật cố định trong bộ ráp báo cáo, '
    + 'không do máy viết nhận định quyết định.</footer>'

    + '</div></body></html>';
}

module.exports = { rapBaoCao: rapBaoCao, locPhatHien: locPhatHien, CSS: CSS };

});
__dinh_nghia("dashboard.node", function (module, require) {
'use strict';
/* ===========================================================================
 * BẢNG THEO DÕI TƯƠNG TÁC — công cụ tra cứu, không phải bản in chia thẻ
 *
 * Bản in trả lời câu hỏi CỐ ĐỊNH: kỳ này thế nào, phải xử lý gì.
 * Bảng theo dõi phải trả lời câu hỏi người dùng TỰ ĐẶT RA lúc đang xem:
 *   "cho tôi xem riêng phòng mức 1 của cụm AHU C1-3 đang chưa đạt, xếp theo
 *    số giờ ngoài giới hạn, rồi mở phòng nặng nhất ra xem chênh áp ngày nào
 *    tụt và tụt sâu tới đâu"
 * Bản in không làm được vì nó cố định. Đó là lý do bảng này tồn tại.
 *
 * VÌ THẾ KIẾN TRÚC KHÁC HẲN BẢN IN: nhúng DỮ LIỆU rồi dựng giao diện trong
 * trình duyệt, chứ không dựng sẵn HTML. Không nhúng dữ liệu thì không thể tra
 * tới từng ngày của từng phòng.
 *
 * Đổi lại tệp nặng hơn nên để trên Drive và gửi đường dẫn, đừng đính kèm thư.
 *
 * Phần chạy trong trình duyệt giữ ở mức đọc hiểu được: một nguồn trạng thái
 * duy nhất là biến `loc`, mọi thay đổi đều chạy qua `veLai()`.
 * ========================================================================= */

const L = require('./bao-cao-loi.js');
const { esc, so, soVN, phanTram, ngayDai, ngayNgan, gioPhut, gioDoc, delta, dich,
        NGUONG_HANH_DONG } = L;

/* ===== 1. RÚT GỌN DỮ LIỆU ĐỂ NHÚNG =====================================
 * Chỉ giữ trường thực sự dùng, và làm tròn số: chuỗi ngày của 57 phòng × 3
 * chỉ tiêu là hơn năm nghìn điểm, giữ 13 chữ số thập phân thì phình vô ích.
 * ===================================================================== */

const lam = (v, n) => (v == null || !isFinite(v)) ? null : Number(Number(v).toFixed(n == null ? 1 : n));

function duLieuNhung(d) {
  const chuoiCB = L.bocChuoiCamBien(d);
  const ngays = ((d.chuoi_ngay || {}).total || []).map((x) => x.ngay);

  const gioDoPhong = {};
  Object.keys(d.chuoi_cam_bien || {}).forEach(function (kh) {
    const ma = kh.split('|')[0];
    (d.chuoi_cam_bien[kh].chuoi || []).forEach(function (x) {
      gioDoPhong[ma] = (gioDoPhong[ma] || 0) + (x.gio_co_dl || 0);
    });
  });

  const chiSo = {};
  ['DP', 'T', 'RH'].forEach(function (loai) {
    const tp = ((d.chi_so_cam_bien || {})[loai] || {}).top_phong || [];
    tp.forEach(function (r) {
      chiSo[r.ma_phong + '|' + loai] = {
        tt: lam(r.ty_le_trong_nguong), gl: lam(r.gio_lech), gn: lam(r.gio_lech_nguoc),
        sd: r.so_dot, dd: r.dot_dai_nhat, cl: !!r.con_lech_cuoi_ky
      };
    });
  });

  const phong = (d.tat_ca_phong || []).map(function (p) {
    return {
      ma: p.ma_phong, ten: p.ten_phong, khu: p.khu_vuc, ahu: p.ahu || '—',
      ut: p.muc_uu_tien || 'P3',
      tt: lam(p.ty_le_tuan_thu), gn: p.so_gio_critical || 0, dq: lam(p.dq_pct),
      gd: gioDoPhong[p.ma_phong] || 0,
      ch: (p.chuoi || []).map(function (c) { return lam(c.ty_le); })
    };
  });

  // Chuỗi ngày theo từng cảm biến — nguồn cho biểu đồ chi tiết từng phòng.
  // Dùng mảng thay đối tượng: [ngày, trung bình, thấp nhất, cao nhất, giờ ngoài giới hạn, giờ cảnh báo]
  const cb = {};
  ['DP', 'T', 'RH'].forEach(function (loai) {
    Object.keys(chuoiCB[loai] || {}).forEach(function (ma) {
      const v = chuoiCB[loai][ma];
      cb[ma + '|' + loai] = {
        ghd: lam(v.ghd), ght: lam(v.ght),
        ch: (v.chuoi || []).map(function (x) {
          return [x.ngay, lam(x.tb), lam(x.min), lam(x.max), x.ngh || 0, x.cb || 0];
        })
      };
    });
  });

  const suKien = ((d.su_kien_vuot_nguong || {}).danh_sach || []).map(function (s) {
    return { p: s.ma_phong, l: s.loai_cam_bien, h: s.huong, g: lam(s.so_gio),
             bd: s.bat_dau, kt: s.ket_thuc, kd: s.ket_thuc_do,
             gt: lam(s.huong === 'CAO' ? s.gia_tri_max : s.gia_tri_min), dv: s.don_vi };
  });

  const chotKy = d.den_ngay ? String(d.den_ngay).slice(0, 10) : null;
  const suCo = ((d.su_co || {}).danh_sach_dang_mo || []).map(function (s) {
    // bat_dau là UTC: đổi sang ngày Việt Nam trước khi in và khi so với ngày chốt kỳ (rà soát 04/09/2026)
    return { p: s.phong, ma: s.ma_su_co, mc: s.muc_canh_bao, bd: L.gioVietNam(s.bat_dau, true),
             kd: lam(s.keo_dai_gio), tt: s.trang_thai,
             nk: !!(chotKy && s.bat_dau && L.ngayVietNamISO(s.bat_dau) > chotKy) };
  });

  return {
    ky: d.ky, tu: d.tu_ngay, den: d.den_ngay, ngay: ngays, nguong: NGUONG_HANH_DONG,
    // Con số dẫn đầu khi không lọc phải trùng thư và bản in (rà soát 04/09/2026, đợt 2)
    kpiTT: lam((d.kpi_ky_nay || {}).ty_le_tuan_thu),
    tiLeVuotA: L.TI_LE_GIO_VUOT_A,
    phong: phong, cb: cb, chiSo: chiSo, suKien: suKien, suCo: suCo,
    capA: L.phanCap(d).capA_tat_ca.map(function (v) {
      return { ma: v.ma_phong, cc: v.can_cu, viec: v.viec };
    })
  };
}

/* ===== 2. GIAO DIỆN ===================================================== */

const CSS = `
:root{
  --muc:${L.MAU.muc}; --muc2:${L.MAU.muc2}; --mo:${L.MAU.mo}; --nhat:${L.MAU.nhat};
  --vien:${L.MAU.vien}; --vien2:${L.MAU.vien2}; --giay:${L.MAU.giay}; --nen:${L.MAU.nen};
  --nhan:${L.MAU.nhan}; --nhan-nhat:${L.MAU.nhanNhat};
  --cap1:${L.MAU.cap1}; --cap2:${L.MAU.cap2}; --cap3:${L.MAU.cap3};
  --c-duoi:${L.MAU.lechDuoi}; --c-tren:${L.MAU.lechTren};
  /* Cùng thang với bản xem trên màn hình của bản in: thân bài 16px. */
  --co-1:12px; --co-2:13px; --co-3:14px; --co-4:16px; --co-5:18px; --co-6:22px; --co-7:26px;
  --k-1:4px; --k-2:8px; --k-3:12px; --k-4:16px; --k-5:24px; --k-6:32px;
  --bo-1:4px; --bo-2:6px; --bo-3:8px;
  --nen-0:#F4F5F7;
  --bong-1:0 1px 2px rgba(17,24,32,.04);
  --bong-2:0 2px 8px rgba(17,24,32,.06), 0 1px 2px rgba(17,24,32,.04);
  --mono: ui-monospace,'SF Mono','Cascadia Code',Consolas,monospace;
}
*{box-sizing:border-box}
body{margin:0;background:var(--nen-0);color:var(--muc);
  font:var(--co-4)/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Arial,sans-serif}
.khung{max-width:1180px;margin:0 auto;padding:0 var(--k-5) 60px}

.dinh{position:sticky;top:0;z-index:30;background:var(--giay);
  border-bottom:1px solid var(--vien);margin:0 calc(var(--k-5) * -1);padding:0 var(--k-5);
  box-shadow:var(--bong-1)}
.dinh-tren{display:flex;justify-content:space-between;align-items:flex-end;gap:var(--k-5);
  padding:var(--k-4) 0 var(--k-3)}
.dinh h1{margin:0;font-size:var(--co-7);font-weight:640;letter-spacing:-.015em}
.dinh .phu{color:var(--mo);font-size:var(--co-2);margin-top:2px}
.chi-so-nhanh{display:flex;gap:var(--k-5);align-items:flex-end}
.csn{text-align:right}
.csn .gt{font-size:var(--co-5);font-weight:640;font-variant-numeric:tabular-nums;
  line-height:1.1;color:var(--muc2);letter-spacing:-.02em}
.csn .ten{font-size:var(--co-1);color:var(--mo)}
.csn-chinh{padding-right:var(--k-5);border-right:1px solid var(--vien)}
.csn-chinh .gt{font-size:var(--co-7);font-weight:650;color:var(--muc)}
.csn-chinh .ten{color:var(--muc2)}
.csn .xau{color:var(--cap2)}
.thanh-the{display:flex;gap:2px;overflow-x:auto}
.the-nut{appearance:none;border:none;background:none;padding:var(--k-3) var(--k-4);
  font-size:var(--co-3);color:var(--muc2);cursor:pointer;border-bottom:2px solid transparent;
  white-space:nowrap;font-family:inherit}
.the-nut:hover{color:var(--muc)}
.the-nut[aria-selected="true"]{color:var(--nhan);border-bottom-color:var(--nhan);font-weight:600}

.loc{display:flex;flex-wrap:wrap;align-items:center;gap:var(--k-2) var(--k-3);
  padding:var(--k-3) 0;font-size:var(--co-3);border-bottom:1px solid var(--vien2)}
.loc-nhom{display:flex;align-items:center;gap:var(--k-1);flex-wrap:wrap}
.loc-nhan{font-size:var(--co-1);color:var(--mo);text-transform:uppercase;letter-spacing:.04em;
  font-weight:600;margin-right:2px}
.loc-nut{appearance:none;border:1px solid var(--vien);background:var(--giay);border-radius:99px;
  padding:3px 11px;font-size:var(--co-2);cursor:pointer;color:var(--muc2);font-family:inherit}
.loc-nut:hover{border-color:var(--nhat)}
.loc-nut[aria-pressed="true"]{border-color:var(--nhan);color:var(--nhan);
  background:var(--nhan-nhat);font-weight:600}
.o-tim{border:1px solid var(--vien);border-radius:var(--bo-2);padding:4px 10px;
  font-size:var(--co-3);font-family:inherit;width:200px;color:var(--muc);background:var(--giay)}
.o-tim:focus{border-color:var(--nhan);outline:none}
select.o-tim{width:auto;cursor:pointer}
.dem-loc{margin-left:auto;font-size:var(--co-2);color:var(--mo);font-variant-numeric:tabular-nums}
.dem-loc b{color:var(--muc)}
.nut-phu{appearance:none;border:1px solid var(--vien);background:var(--giay);
  border-radius:var(--bo-2);padding:4px 11px;font-size:var(--co-2);cursor:pointer;
  color:var(--muc2);font-family:inherit}
.nut-phu:hover{border-color:var(--nhan);color:var(--nhan)}

.the-noi-dung{display:none}
.the-noi-dung.hien{display:block}
.o{background:var(--giay);border:1px solid var(--vien);border-radius:10px;
  padding:var(--k-5);margin-bottom:var(--k-4);box-shadow:var(--bong-1)}
.o h2{margin:0 0 var(--k-3);font-size:20px;font-weight:650;letter-spacing:-.015em;line-height:1.3}
.o .mota{margin:0 0 var(--k-4);color:var(--muc2);font-size:var(--co-3);max-width:76ch;line-height:1.65}
h3{margin:var(--k-6) 0 var(--k-3);padding-top:var(--k-3);font-size:17px;font-weight:640;
  border-top:1px solid var(--vien2)}
h3:first-of-type{border-top:none;padding-top:0}
.khung-bd{background:var(--nen);border:1px solid var(--vien2);border-radius:var(--bo-3);
  padding:var(--k-3) var(--k-4);margin:var(--k-2) 0}
.mo{color:var(--mo)}

table{width:100%;border-collapse:collapse;font-size:var(--co-3)}
th{text-align:left;font-size:var(--co-1);color:var(--mo);font-weight:600;letter-spacing:.03em;
  padding:var(--k-2);border-bottom:1px solid var(--muc2);vertical-align:bottom;line-height:1.35}
th.so{white-space:nowrap}
th.xep{cursor:pointer;user-select:none}
th.xep:hover{color:var(--nhan)}
th.xep[data-chieu="len"]::after{content:'▲';font-size:9px;color:var(--nhan);margin-left:4px}
th.xep[data-chieu="xuong"]::after{content:'▼';font-size:9px;color:var(--nhan);margin-left:4px}
td{padding:var(--k-2);border-bottom:1px solid var(--vien2);vertical-align:top;line-height:1.5}
td.so,th.so{text-align:right;font-variant-numeric:tabular-nums}
tbody tr{transition:background .12s ease}
tbody tr:nth-child(even){background:#FCFCFD}
tbody tr:hover{background:var(--nhan-nhat)}
tr.bam{cursor:pointer}
tr.bam:hover{background:var(--nhan-nhat)}
.ma{font-family:var(--mono);font-size:var(--co-2)}
.tang-xau{color:var(--cap2);font-weight:600}.the-ngoai-ky{display:inline-block;padding:1px 7px;border-radius:99px;background:#FFFBEB;color:#B45309;font-size:11px;font-weight:700;}
/* Số giờ đi kèm tỉ lệ: giờ thô không cho biết nặng nhẹ khi các phòng có
   số giờ đo khác nhau. */
.phu-ty-le{font-size:var(--co-1);color:var(--mo);font-weight:400}
.phu-th{font-weight:400;text-transform:none;letter-spacing:0;color:var(--nhat)}
.the-nho{display:inline-block;font-size:11.5px;padding:1px 6px;border-radius:99px;
  border:1px solid var(--vien);color:var(--muc2);background:var(--giay);font-weight:600;white-space:nowrap}
.the-p1{border-color:var(--cap2);color:var(--cap2)}

.ngan{position:fixed;top:0;right:0;bottom:0;width:min(780px,94vw);background:var(--giay);
  border-left:1px solid var(--vien);box-shadow:-8px 0 28px rgba(17,24,32,.10);
  z-index:60;overflow-y:auto;transform:translateX(100%);transition:transform .18s ease}
.ngan.mo{transform:translateX(0)}
.ngan-dau{position:sticky;top:0;background:var(--giay);border-bottom:1px solid var(--vien);
  padding:var(--k-4) var(--k-5);display:flex;justify-content:space-between;
  align-items:flex-start;gap:var(--k-4);z-index:1}
.ngan-ten{font-size:var(--co-5);font-weight:650}
.ngan-phu{font-size:var(--co-2);color:var(--mo);margin-top:2px;line-height:1.5}
.ngan-than{padding:var(--k-4) var(--k-5) var(--k-6)}
.dong{position:fixed;inset:0;background:rgba(17,24,32,.28);z-index:50;opacity:0;
  pointer-events:none;transition:opacity .18s ease}
.dong.mo{opacity:1;pointer-events:auto}
.nut-dong{appearance:none;border:1px solid var(--vien);background:var(--giay);border-radius:99px;
  width:30px;height:30px;cursor:pointer;font-size:16px;line-height:1;color:var(--muc2);flex:none}
.nut-dong:hover{border-color:var(--cap2);color:var(--cap2)}
.khoi-ct{border:1px solid var(--vien);border-radius:var(--bo-3);padding:var(--k-3) var(--k-4);
  margin-bottom:var(--k-3)}
.khoi-ct-dau{display:flex;justify-content:space-between;align-items:baseline;
  margin-bottom:var(--k-2);gap:var(--k-3)}
.khoi-ct-ten{font-weight:640;font-size:var(--co-4)}
.khoi-ct-so{font-variant-numeric:tabular-nums;font-size:var(--co-5);font-weight:640}
.canh-bao-a{border:1px solid #FCA5A5;border-left:3px solid var(--cap2);background:#FEF8F8;
  border-radius:var(--bo-3);padding:var(--k-3) var(--k-4);margin-bottom:var(--k-3)}
.canh-bao-a .tieu{font-weight:640;font-size:var(--co-3)}
.can-cu{color:var(--muc2);font-size:var(--co-2);margin-top:3px;line-height:1.55}
.lam{color:var(--muc2);font-size:var(--co-2);margin-top:5px;padding-left:var(--k-3);
  border-left:2px solid var(--vien);line-height:1.55}
.dong-so{display:flex;gap:var(--k-4);flex-wrap:wrap;font-size:var(--co-2);color:var(--muc2);
  margin-top:var(--k-2);padding-top:var(--k-2);border-top:1px solid var(--vien2)}
.dong-so b{font-variant-numeric:tabular-nums;color:var(--muc)}

.bieu-do{width:100%;height:auto;display:block}
.spark{display:inline-block;vertical-align:middle}
.svg-truc{font-size:11px;fill:var(--mo)}
.svg-hang{font-size:12px;fill:var(--muc2)}
.svg-hang-nho{font-size:10.5px;fill:var(--muc2);font-family:var(--mono)}
.svg-nhan{font-size:12px;fill:var(--muc);font-weight:600}
.svg-nhan-nguong{font-size:11px;fill:var(--cap2)}
.svg-nhan-gh{font-size:10.5px;fill:var(--nhan)}
.svg-nhan-duoi{font-size:11.5px;fill:var(--c-duoi);font-weight:600}
.svg-nhan-tren{font-size:11.5px;fill:var(--c-tren);font-weight:600}
.svg-o{font-size:9.5px;fill:#7F1D1D}
.svg-o-dam{fill:#fff}
.chu-thich{font-size:var(--co-2);color:var(--mo);margin:var(--k-2) 0 0;line-height:1.55;max-width:76ch}
.cuon-ngang{overflow-x:auto}
${L.CSS_BAN_DO}
.o-bd rect.bam-duoc{cursor:pointer}
.o-bd rect.bam-duoc:hover{stroke:${L.MAU.nhan};stroke-width:1.6}

.luoi-sm{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--k-3) var(--k-4)}
.o-sm{margin:0;padding:var(--k-2) var(--k-3);border:1px solid var(--vien);border-radius:var(--bo-2)}
.o-sm figcaption{display:flex;justify-content:space-between;align-items:baseline;
  font-size:var(--co-2);margin-bottom:var(--k-1)}
.sm-ten{color:var(--muc2)} .sm-so{font-variant-numeric:tabular-nums;font-weight:640}
.sm-xau{color:var(--cap2)}

.hai-huong{display:grid;grid-template-columns:1fr 1fr;gap:var(--k-3);margin:0 0 var(--k-5)}
.hh-o{border:1px solid var(--vien);border-radius:var(--bo-3);padding:var(--k-3) var(--k-4);
  border-left-width:3px}
.hh-duoi{border-left-color:var(--c-duoi);background:#FEF7F7}
.hh-tren{border-left-color:var(--c-tren);background:#FAF8FE}
.hh-ten{font-size:var(--co-2);color:var(--mo);font-weight:600}
.hh-gt{font-size:var(--co-6);font-weight:640;font-variant-numeric:tabular-nums;
  margin:var(--k-1) 0;letter-spacing:-.02em}
.hh-phu{font-size:var(--co-2);color:var(--muc2);line-height:1.5}

.he-thong{border:1px solid var(--vien);border-left:3px solid var(--muc);border-radius:var(--bo-2);
  padding:var(--k-3) var(--k-4);background:var(--nen);font-size:var(--co-3)}
.ht-nhan{font-size:var(--co-1);color:var(--mo);font-weight:600;margin-bottom:var(--k-1);
  text-transform:uppercase;letter-spacing:.04em}
.he-thong p{margin:0;line-height:1.6}
.trong{padding:var(--k-5);text-align:center;color:var(--mo);font-size:var(--co-3)}
.chan{color:var(--mo);font-size:var(--co-2);font-family:var(--mono);padding:var(--k-4) 0;line-height:1.7}
.ve-dau{position:fixed;right:var(--k-5);bottom:var(--k-5);background:var(--giay);
  border:1px solid var(--vien);border-radius:99px;padding:var(--k-2) var(--k-4);
  font-size:var(--co-2);color:var(--muc2);text-decoration:none;
  box-shadow:0 2px 8px rgba(17,24,32,.08);z-index:40}
.ve-dau:hover{border-color:var(--nhan);color:var(--nhan)}

:focus-visible{outline:2px solid var(--nhan);outline-offset:2px;border-radius:var(--bo-1)}
:focus:not(:focus-visible){outline:none}
::selection{background:var(--nhan-nhat)}
.bo-qua{position:absolute;left:-9999px;top:0;background:var(--muc);color:#fff;
  padding:var(--k-2) var(--k-4);border-radius:0 0 var(--bo-2) 0;z-index:99;font-size:var(--co-3)}
.bo-qua:focus{left:0}
@media (prefers-reduced-motion: reduce){
  *{transition:none !important;animation:none !important;scroll-behavior:auto !important}
}
`;

/* ===== 3. PHẦN CHẠY TRONG TRÌNH DUYỆT ==================================
 * Một nguồn trạng thái duy nhất là biến `loc`. Mọi thay đổi gọi `veLai()`.
 * Không để trạng thái nào nằm rải rác trong trang.
 * ===================================================================== */

const JS = String.raw`
(function () {
  var D = DU_LIEU, NG = D.nguong;

  function soVN(v, n) {
    if (v == null || !isFinite(v)) return '—';
    n = n == null ? 1 : n;
    var am = Number(v) < 0, x = Math.abs(Number(v)).toFixed(n).split('.');
    return (am ? '-' : '') + x[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (x[1] ? ',' + x[1] : '');
  }
  function pt(v, n) { return (v == null || !isFinite(v)) ? '—' : soVN(v, n == null ? 1 : n) + '%'; }
  // Cùng cách viết với gioDoc của lõi: KHÔNG quy đổi ra ngày — giờ ở đây là giờ cảm biến cộng
  // dồn (một phòng ba cảm biến có thể "912 giờ" trong kỳ 31 ngày) (rà soát 04/09/2026)
  function gio(g) {
    if (g == null || !isFinite(g)) return '—';
    return soVN(g, g % 1 ? 1 : 0) + ' giờ';
  }
  function nn(s) { return String(s || '').slice(8, 10) + '/' + String(s || '').slice(5, 7); }
  function nd(s) { return String(s || '').slice(0, 10).split('-').reverse().join('/'); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var TEN_CT = { DP: 'Chênh áp', T: 'Nhiệt độ', RH: 'Độ ẩm' };
  var TEN_UT = { P1: 'Mức 1', P2: 'Mức 2', P3: 'Mức 3' };
  var TEN_HUONG = { CAO: 'vượt giới hạn trên', THAP: 'tụt dưới giới hạn dưới' };
  var TEN_KT = { HET_KY: 'còn ngoài giới hạn khi hết kỳ', TRO_LAI: 'đã trở lại trong ngưỡng',
                 MAT_DU_LIEU: 'mất dữ liệu nên không xác định được' };
  var TEN_TT = { CHUA_XU_LY: 'Chưa xử lý', DANG_XU_LY: 'Đang xử lý',
                 DA_KHAC_PHUC: 'Đã khắc phục', DONG_TU_DONG: 'Hệ thống tự đóng' };

  var loc = { khu: 'TAT_CA', ahu: 'TAT_CA', ut: 'TAT_CA', chuaDat: false, tim: '',
              xep: 'tt', chieu: 'len' };

  function locPhong() {
    var t = loc.tim.trim().toLowerCase();
    return D.phong.filter(function (p) {
      if (loc.khu !== 'TAT_CA' && p.khu !== loc.khu) return false;
      if (loc.ahu !== 'TAT_CA' && p.ahu !== loc.ahu) return false;
      if (loc.ut !== 'TAT_CA' && p.ut !== loc.ut) return false;
      if (loc.chuaDat && !(p.tt < NG)) return false;
      if (t && (p.ma + ' ' + p.ten).toLowerCase().indexOf(t) === -1) return false;
      return true;
    }).sort(function (a, b) {
      var k = loc.xep, va = a[k], vb = b[k];
      if (typeof va === 'string') {
        var r = String(va).localeCompare(String(vb), 'vi');
        return loc.chieu === 'len' ? r : -r;
      }
      va = va == null ? -1 : va; vb = vb == null ? -1 : vb;
      return loc.chieu === 'len' ? va - vb : vb - va;
    });
  }

  function dat(id, v) { var e = document.getElementById(id); if (e) e.textContent = v; }

  // Chỉ số trên đầu tính lại theo ĐÚNG bộ lọc đang bật. Không lọc thì lấy đúng con số của
  // kỳ (kpi_ky_nay) để trùng thư và bản in; đang lọc thì lấy trung bình CÂN THEO GIỜ ĐO của
  // các phòng trong nhóm — cùng cách tính với số của kỳ. Trung vị chỉ còn là dòng phụ
  // (rà soát 04/09/2026, đợt 2).
  function veChiSo(ds) {
    var gn = 0, datN = 0, tong = ds.length, maSet = {};
    ds.forEach(function (p) { gn += p.gn; if (p.tt >= NG) datN++; maSet[p.ma] = 1; });
    var soA = D.capA.filter(function (v) { return maSet[v.ma]; }).length;
    var tt = ds.map(function (p) { return p.tt; }).filter(function (v) { return v != null; })
               .sort(function (a, b) { return a - b; });
    var tv = tt.length ? (tt.length % 2 ? tt[(tt.length - 1) / 2]
              : (tt[tt.length / 2 - 1] + tt[tt.length / 2]) / 2) : null;
    var toanBo = loc.khu === 'TAT_CA' && loc.ahu === 'TAT_CA' && loc.ut === 'TAT_CA'
                 && !loc.chuaDat && !loc.tim;
    var ws = 0, wg = 0, nCan = 0;
    ds.forEach(function (p) { if (p.tt != null && p.gd) { ws += p.tt * p.gd; wg += p.gd; nCan++; } });
    var can = wg ? ws / wg : null;
    var chinh = toanBo && D.kpiTT != null ? D.kpiTT : can;
    dat('cs-tt', pt(chinh));
    dat('cs-nhan', toanBo && D.kpiTT != null ? 'thời gian trong ngưỡng, toàn nhà máy'
      : 'trung bình cân theo giờ đo của ' + nCan + ' phòng đang lọc');
    dat('cs-tv', tv == null ? '' : 'trung vị các phòng: ' + pt(tv));
    dat('cs-gn', soVN(gn, 0));
    dat('cs-a', String(soA));
    dat('cs-dat', datN + '/' + tong);
    var e = document.getElementById('cs-tt');
    if (e) e.classList.toggle('xau', chinh != null && chinh < NG);
  }

  var COT = [
    { k: 'ma',  t: 'Mã phòng' }, { k: 'ten', t: 'Tên phòng' },
    { k: 'khu', t: 'Khu' }, { k: 'ahu', t: 'Cụm' }, { k: 'ut', t: 'Ưu tiên' },
    { k: 'tt',  t: 'Thời gian trong ngưỡng %', so: 1 },
    { k: 'gn',  t: 'Giờ vượt giới hạn hành động', so: 1 },
    // (rà soát 04/09/2026, mục 12) bỏ cột dq_pct: đó là chất lượng điểm đo trong giờ có số đo, không phải độ phủ.
  ];

  function spark(ch, w, h) {
    w = w || 92; h = h || 22;
    var pts = (ch || []).filter(function (v) { return v != null; });
    if (pts.length < 2) return '<span class="mo">—</span>';
    var x = function (i) { return (i / (pts.length - 1)) * (w - 2) + 1; };
    var y = function (v) { return h - 2 - (Math.max(0, Math.min(100, v)) / 100) * (h - 4); };
    var d = pts.map(function (v, i) {
      return (i ? 'L' : 'M') + Math.round(x(i)) + ' ' + Math.round(y(v)); }).join(' ');
    var c = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">'
      + '<line x1="1" x2="' + (w - 1) + '" y1="' + Math.round(y(NG)) + '" y2="' + Math.round(y(NG))
      + '" stroke="#9AA6B2" stroke-width="1" stroke-dasharray="2 2"/>'
      + '<path d="' + d + '" fill="none" stroke="#1D4ED8" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<circle cx="' + Math.round(x(pts.length - 1)) + '" cy="' + Math.round(y(c))
      + '" r="2.2" fill="' + (c < NG ? '#DC2626' : '#1D4ED8') + '"/></svg>';
  }

  function veBang(ds) {
    var th = COT.map(function (c) {
      return '<th class="xep' + (c.so ? ' so' : '') + '" data-cot="' + c.k + '"'
        + (loc.xep === c.k ? ' data-chieu="' + loc.chieu + '"' : '')
        + ' tabindex="0" role="button" title="Bấm để xếp theo cột này">' + c.t + '</th>';
    }).join('') + '<th>Diễn biến</th>';
    var tr = ds.map(function (p) {
      return '<tr class="bam" data-ma="' + esc(p.ma) + '" tabindex="0" '
        + 'title="Bấm để mở chi tiết phòng này">'
        + '<td><span class="ma">' + esc(p.ma) + '</span></td>'
        + '<td>' + esc(p.ten) + (p.ut === 'P1' ? ' <span class="the-nho the-p1">Mức 1</span>' : '') + '</td>'
        + '<td>' + esc(p.khu) + '</td><td>' + esc(p.ahu) + '</td>'
        + '<td>' + (TEN_UT[p.ut] || p.ut) + '</td>'
        + '<td class="so' + (p.tt < NG ? ' tang-xau' : '') + '">' + soVN(p.tt) + '</td>'
        + '<td class="so">' + soVN(p.gn, 0) + '</td>'

        + '<td>' + spark(p.ch) + '</td></tr>';
    }).join('');
    return '<div class="cuon-ngang"><table><thead><tr>' + th + '</tr></thead><tbody>'
      + (tr || '<tr><td colspan="9" class="trong">Không phòng nào khớp bộ lọc đang bật.</td></tr>')
      + '</tbody></table></div>';
  }

  // Biểu đồ dải giới hạn, vẽ khi mở chi tiết một phòng
  function veDai(o) {
    var pts = (o.ch || []).filter(function (c) { return c[1] != null; });
    if (pts.length < 2) return '<p class="mo">Không đủ điểm để vẽ.</p>';
    var W = 700, H = 170, Lx = 46, R = 62, T = 12, B = 24;
    var iw = W - Lx - R, ih = H - T - B, lo = Infinity, hi = -Infinity;
    pts.forEach(function (c) {
      [c[1], c[2], c[3]].forEach(function (v) {
        if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      });
    });
    if (o.ghd != null) lo = Math.min(lo, o.ghd);
    if (o.ght != null) hi = Math.max(hi, o.ght);
    var dem = (hi - lo) * 0.12 || 1; lo -= dem; hi += dem;
    var x = function (i) { return Lx + (i / (pts.length - 1)) * iw; };
    var y = function (v) { return T + ih - ((v - lo) / (hi - lo)) * ih; };
    var s = '';
    if (o.ghd != null && o.ght != null) {
      s += '<rect x="' + Lx + '" y="' + y(o.ght).toFixed(1) + '" width="' + iw + '" height="'
        + Math.max(0, y(o.ghd) - y(o.ght)).toFixed(1) + '" fill="#DBEAFE" fill-opacity="0.55"/>'
        + '<text x="' + (W - R + 6) + '" y="' + (y(o.ght) + 4).toFixed(1)
        + '" class="svg-nhan-gh">trên ' + soVN(o.ght) + '</text>'
        + '<text x="' + (W - R + 6) + '" y="' + (y(o.ghd) + 4).toFixed(1)
        + '" class="svg-nhan-gh">dưới ' + soVN(o.ghd) + '</text>';
    }
    var dDai = '';
    pts.forEach(function (c, i) {
      if (c[2] == null || c[3] == null) return;
      dDai += 'M' + x(i).toFixed(1) + ' ' + y(c[3]).toFixed(1) + 'V' + y(c[2]).toFixed(1);
    });
    s += '<path d="' + dDai + '" stroke="#9AA6B2" stroke-width="' + (pts.length > 20 ? 2 : 4)
      + '" stroke-linecap="round" opacity="0.5" fill="none"/>';
    s += '<path d="' + pts.map(function (c, i) {
        return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(c[1]).toFixed(1); }).join(' ')
      + '" fill="none" stroke="#1D4ED8" stroke-width="1.8" stroke-linejoin="round"/>';
    var buoc = Math.max(1, Math.ceil(pts.length / 12));
    pts.forEach(function (c, i) {
      var ngoai = (o.ghd != null && c[1] < o.ghd) || (o.ght != null && c[1] > o.ght);
      s += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(c[1]).toFixed(1) + '" r="'
        + (pts.length > 20 ? 2.4 : 3.6) + '" fill="' + (ngoai ? '#DC2626' : '#1D4ED8')
        + '" stroke="#fff" stroke-width="1.2"><title>' + nn(c[0]) + ': ' + soVN(c[1])
        + ' (' + soVN(c[2]) + '–' + soVN(c[3]) + ')'
        + (c[4] ? ', ' + c[4] + ' giờ vượt giới hạn hành động' : '') + '</title></circle>';
      if (i % buoc === 0 || i === pts.length - 1) {
        s += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 7)
          + '" text-anchor="middle" class="svg-truc">' + nn(c[0]) + '</text>';
      }
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bieu-do">' + s + '</svg>';
  }

  function moPhong(ma, ngayChon) {
    var p = null;
    D.phong.forEach(function (x) { if (x.ma === ma) p = x; });
    if (!p) return;
    var h = '';

    var ca = D.capA.filter(function (v) { return v.ma === ma; })[0];
    if (ca) {
      h += '<div class="canh-bao-a"><div class="tieu">Phòng này nằm trong danh sách phải xử lý</div>'
        + ca.cc.map(function (x) { return '<div class="can-cu">' + esc(x) + '</div>'; }).join('')
        + ca.viec.map(function (x) { return '<div class="lam">' + esc(x) + '</div>'; }).join('')
        + '</div>';
    }

    if (ngayChon) {
      var dong = '';
      ['DP', 'T', 'RH'].forEach(function (loai) {
        var cb = D.cb[ma + '|' + loai];
        if (!cb) return;
        cb.ch.forEach(function (c) {
          if (c[0] !== ngayChon) return;
          dong += '<tr><td>' + TEN_CT[loai] + '</td><td class="so">' + soVN(c[1]) + '</td>'
            + '<td class="so">' + soVN(c[2]) + '</td><td class="so">' + soVN(c[3]) + '</td>'
            + '<td class="so">' + c[4] + '</td><td class="so">' + c[5] + '</td>'
            + '<td class="so">' + soVN(cb.ghd) + ' – ' + soVN(cb.ght) + '</td></tr>';
        });
      });
      if (dong) {
        h += '<div class="khoi-ct"><div class="khoi-ct-ten">Số đo ngày ' + nd(ngayChon) + '</div>'
          + '<div class="cuon-ngang"><table style="margin-top:8px"><thead><tr><th>Chỉ tiêu</th>'
          + '<th class="so">Trung bình</th><th class="so">Thấp nhất</th><th class="so">Cao nhất</th>'
          + '<th class="so">Giờ vượt giới hạn hành động</th><th class="so">Giờ cảnh báo</th>'
          + '<th class="so">Dải cho phép</th></tr></thead><tbody>' + dong + '</tbody></table></div></div>';
      }
    }

    ['DP', 'T', 'RH'].forEach(function (loai) {
      var cb = D.cb[ma + '|' + loai];
      if (!cb) return;
      var cs = D.chiSo[ma + '|' + loai] || {};
      h += '<div class="khoi-ct"><div class="khoi-ct-dau">'
        + '<div><span class="khoi-ct-ten">' + TEN_CT[loai] + '</span>'
        + '<span class="mo" style="font-size:12px"> · dải cho phép ' + soVN(cb.ghd) + ' – '
        + soVN(cb.ght) + '</span></div>'
        + '<span class="khoi-ct-so' + (cs.tt != null && cs.tt < NG ? ' tang-xau' : '') + '">'
        + pt(cs.tt) + '</span></div>'
        + veDai(cb)
        + '<div class="dong-so">'
        + '<span>Giờ ngoài giới hạn: <b>' + gio(cs.gl) + '</b></span>'
        + (cs.gn ? '<span>Giờ ngoài giới hạn hướng ngược: <b>' + gio(cs.gn) + '</b></span>' : '')
        + '<span>Số đợt ngoài giới hạn: <b>' + (cs.sd == null ? '—' : cs.sd) + '</b></span>'
        + '<span>Đợt dài nhất: <b>' + (cs.dd == null ? '—' : gio(cs.dd)) + '</b></span>'
        + (cs.cl ? '<span class="tang-xau">Còn ngoài giới hạn khi hết kỳ</span>' : '')
        + '</div></div>';
    });

    var sk = D.suKien.filter(function (s) { return s.p === ma; });
    if (sk.length) {
      h += '<h3>Các đợt ngoài giới hạn trong kỳ (' + sk.length + ')</h3><div class="cuon-ngang"><table><thead><tr>'
        + '<th>Chỉ tiêu</th><th>Ra ngoài phía nào</th><th class="so">Thời gian kéo dài</th><th>Từ → đến</th>'
        + '<th class="so">Giá trị xa dải nhất</th><th>Đợt ngoài giới hạn kết thúc thế nào</th></tr></thead><tbody>'
        + sk.map(function (s) {
            return '<tr><td>' + TEN_CT[s.l] + '</td><td>' + (TEN_HUONG[s.h] || s.h) + '</td>'
              + '<td class="so">' + gio(s.g) + '</td>'
              + '<td>' + nd(s.bd) + ' ' + String(s.bd).slice(11, 16) + '<br><span class="mo">→ '
              + nd(s.kt) + ' ' + String(s.kt).slice(11, 16) + '</span></td>'
              + '<td class="so">' + soVN(s.gt) + ' ' + esc(s.dv) + '</td>'
              + '<td>' + (TEN_KT[s.kd] || s.kd) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
    }

    var sc = D.suCo.filter(function (s) { return s.p === ma; });
    if (sc.length) {
      h += '<h3>Sự cố còn mở (' + sc.length + ')</h3><div class="cuon-ngang"><table><thead><tr>'
        + '<th>Số sự cố</th><th>Mức</th><th>Mở từ</th><th class="so">Đã kéo dài</th>'
        + '<th>Trạng thái</th></tr></thead><tbody>'
        + sc.map(function (s) {
            return '<tr><td><span class="ma">' + esc(s.ma) + '</span></td>'
              + '<td>' + (s.mc === 'CRITICAL' ? 'nghiêm trọng' : 'cảnh báo') + '</td>'
              + '<td>' + esc(s.bd)   // đã là dd/mm/yyyy giờ VN từ lúc nhúng (rà soát 04/09/2026)
              + (s.nk ? ' <span class="the-ngoai-ky">ngoài kỳ</span>' : '') + '</td>'
              + '<td class="so">' + gio(s.kd) + '</td>'
              + '<td>' + (TEN_TT[s.tt] || s.tt) + '</td></tr>';
          }).join('') + '</tbody></table></div>'
        + (sc.some(function (s) { return s.nk; })
            ? '<p class="chu-thich">Sự cố đánh dấu <b>ngoài kỳ</b> mở sau ngày chốt kỳ nên '
              + 'không tính vào kết quả kỳ này; số giờ kéo dài đo tới lúc lấy dữ liệu.</p>' : '');
    }

    dat('ngan-ten', p.ma === p.ten || !p.ten ? p.ma : p.ma + ' · ' + p.ten);
    dat('ngan-phu', 'Khu ' + p.khu + ' · cụm ' + p.ahu + ' · ' + (TEN_UT[p.ut] || p.ut)
      + ' · thời gian trong ngưỡng ' + pt(p.tt) + ' · ' + gio(p.gn) + ' ngoài giới hạn');
    document.getElementById('ngan-than').innerHTML = h || '<p class="mo">Không có số liệu chi tiết.</p>';
    document.getElementById('ngan').classList.add('mo');
    document.getElementById('dong').classList.add('mo');
    document.getElementById('nut-dong').focus();
  }
  function dongNgan() {
    document.getElementById('ngan').classList.remove('mo');
    document.getElementById('dong').classList.remove('mo');
  }

  // Xuất đúng phạm vi đang lọc. Dấu chấm phẩy vì máy dùng dấu phẩy làm dấu
  // thập phân; thêm dấu nhận dạng đầu tệp để bảng tính đọc đúng tiếng Việt.
  function xuatCSV(ds) {
    var dau = ['Mã phòng', 'Tên phòng', 'Khu', 'Cụm', 'Mức ưu tiên',
               'Thời gian trong ngưỡng %', 'Giờ vượt giới hạn hành động'];
    var dong = ds.map(function (p) {
      return [p.ma, p.ten, p.khu, p.ahu, TEN_UT[p.ut] || p.ut, p.tt, p.gn];
    });
    var csv = [dau].concat(dong).map(function (h) {
      return h.map(function (o) {
        var s = String(o == null ? '' : o);
        return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(';');
    }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'phong-' + D.ky + '-' + D.den + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function veLai() {
    var ds = locPhong();
    veChiSo(ds);
    var b = document.getElementById('bang-phong');
    if (b) b.innerHTML = veBang(ds);
    var e = document.getElementById('dem-loc');
    if (e) e.innerHTML = 'đang xem <b>' + ds.length + '</b>/' + D.phong.length + ' phòng';
    [].slice.call(document.querySelectorAll('[data-loc]')).forEach(function (n) {
      n.setAttribute('aria-pressed', String(loc[n.dataset.loc] === n.dataset.gt));
    });
    var cd = document.getElementById('nut-chua-dat');
    if (cd) cd.setAttribute('aria-pressed', String(loc.chuaDat));
  }

  document.addEventListener('click', function (e) {
    var n = e.target.closest('[data-loc]');
    if (n) { loc[n.dataset.loc] = n.dataset.gt; veLai(); return; }
    if (e.target.closest('#nut-chua-dat')) { loc.chuaDat = !loc.chuaDat; veLai(); return; }
    if (e.target.closest('#nut-xoa-loc')) {
      loc.khu = 'TAT_CA'; loc.ahu = 'TAT_CA'; loc.ut = 'TAT_CA';
      loc.chuaDat = false; loc.tim = '';
      document.getElementById('o-tim').value = '';
      document.getElementById('chon-ahu').value = 'TAT_CA';
      veLai(); return;
    }
    if (e.target.closest('#nut-csv')) { xuatCSV(locPhong()); return; }
    var th = e.target.closest('th.xep');
    if (th) {
      if (loc.xep === th.dataset.cot) loc.chieu = loc.chieu === 'len' ? 'xuong' : 'len';
      else { loc.xep = th.dataset.cot; loc.chieu = 'len'; }
      veLai(); return;
    }
    var tr = e.target.closest('tr.bam');
    if (tr) { moPhong(tr.dataset.ma); return; }
    var o = e.target.closest('rect.bam-duoc');
    if (o) { moPhong(o.getAttribute('data-ma'), o.getAttribute('data-ngay')); return; }
    if (e.target.closest('#nut-dong') || e.target.id === 'dong') { dongNgan(); return; }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { dongNgan(); return; }
    if (e.key === 'Enter' || e.key === ' ') {
      var n = e.target.closest && (e.target.closest('th.xep') || e.target.closest('tr.bam'));
      if (n) { e.preventDefault(); n.click(); }
    }
  });

  var oTim = document.getElementById('o-tim');
  if (oTim) oTim.addEventListener('input', function () { loc.tim = this.value; veLai(); });
  var cAhu = document.getElementById('chon-ahu');
  if (cAhu) cAhu.addEventListener('change', function () { loc.ahu = this.value; veLai(); });

  var nutThe = [].slice.call(document.querySelectorAll('.the-nut'));
  var noiDung = [].slice.call(document.querySelectorAll('.the-noi-dung'));
  function chonThe(nut, dayFocus) {
    nutThe.forEach(function (n) {
      var la = n === nut;
      n.setAttribute('aria-selected', String(la)); n.tabIndex = la ? 0 : -1;
    });
    noiDung.forEach(function (o) { o.classList.toggle('hien', o.id === nut.dataset.the); });
    if (dayFocus) nut.focus();
    var giam = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: giam ? 'auto' : 'smooth' });
  }
  nutThe.forEach(function (nut, i) {
    nut.tabIndex = i === 0 ? 0 : -1;
    nut.addEventListener('click', function () { chonThe(nut, false); });
    nut.addEventListener('keydown', function (e) {
      var b = { ArrowRight: 1, ArrowLeft: -1, Home: 'dau', End: 'cuoi' }[e.key];
      if (b === undefined) return;
      e.preventDefault();
      var j = b === 'dau' ? 0 : b === 'cuoi' ? nutThe.length - 1
            : (i + b + nutThe.length) % nutThe.length;
      chonThe(nutThe[j], true);
    });
  });

  veLai();
})();
`;

/* ===== 4. RÁP TRANG ===================================================== */

function rapDashboard(d, duBao, cfg) {
  const c = cfg || {};
  const k = d.kpi_ky_nay || {};
  const cap = L.phanCap(d);
  const cay = L.dungCay(d);
  const chuoi = (d.chuoi_ngay && d.chuoi_ngay.total) || [];
  const ngays = chuoi.map((x) => x.ngay);
  const ctDP = L.tongHopChiTieu(d, 'DP');
  const ctT = L.tongHopChiTieu(d, 'T');
  const ctRH = L.tongHopChiTieu(d, 'RH');
  const ht = cap.heThong;
  const tenKy = dich(L.TEN_KY, String(d.ky).toUpperCase(), String(d.ky).toLowerCase());
  const nhung = duLieuNhung(d);

  const khus = cay.map((x) => x.khu);
  const ahus = [];
  cay.forEach((x) => x.cum.forEach((cc) => { if (ahus.indexOf(cc.ahu) === -1) ahus.push(cc.ahu); }));

  function mucChiTieu(ct) {
    if (!ct.so_phong_do) {
      return '<div class="o"><h2>' + esc(ct.ten_day_du) + '</h2><p class="mo">Kỳ này không có phòng nào đo '
        + esc(String(ct.ten).toLowerCase()) + '.</p></div>';
    }
    const capCT = L.gomChiTieuTheoCap(ct);
    const hh = ct.hai_huong || {};
    const xep = ct.xep_hang.slice()
      .sort((a, b) => (b.gio_lech_tong || 0) - (a.gio_lech_tong || 0)).slice(0, 15);
    return '<div class="o"><h2>' + esc(ct.ten_day_du) + '</h2>'
      + '<p class="mota">' + esc(ct.y_nghia) + '</p>'
      + (hh.nguoc
          ? '<div class="hai-huong">'
            + '<div class="hh-o hh-duoi"><div class="hh-ten">'
            +   esc(hh.chinh.ngan === 'tụt dưới' ? hh.chinh.ten : hh.nguoc.ten) + '</div>'
            +   '<div class="hh-gt">' + L.gioTyLe(ct.tong_gio_duoi, ct.tong_gio_do) + '</div>'
            +   '<div class="hh-phu">' + ct.so_phong_lech_duoi + '/' + ct.so_phong_do + ' phòng · '
            +   esc(hh.chinh.ngan === 'tụt dưới' ? hh.chinh.he_qua : hh.nguoc.he_qua) + '</div></div>'
            + '<div class="hh-o hh-tren"><div class="hh-ten">'
            +   esc(hh.chinh.ngan === 'vượt trên' ? hh.chinh.ten : hh.nguoc.ten) + '</div>'
            +   '<div class="hh-gt">' + L.gioTyLe(ct.tong_gio_tren, ct.tong_gio_do) + '</div>'
            +   '<div class="hh-phu">' + ct.so_phong_lech_tren + '/' + ct.so_phong_do + ' phòng · '
            +   esc(hh.chinh.ngan === 'vượt trên' ? hh.chinh.he_qua : hh.nguoc.he_qua) + '</div></div>'
            + '</div>'
          : '')
      + '<h3>So sánh các khu</h3>'
      + '<p class="mota">So bằng <b>tỉ lệ</b> thời gian ngoài giới hạn của từng nhóm, không bằng số giờ cộng dồn: '
      + 'nhóm đông phòng luôn nhiều giờ hơn dù chất lượng có khi còn tốt hơn. Mẫu số là thời gian có '
      + 'số đo của chính nhóm đó; số giờ cộng dồn xem khi rê chuột.</p>'
      + (hh.nguoc
          ? L.svgThanhHaiChieu(capCT.khu.map((x) => Object.assign({ nhan: 'Khu ' + x.khu }, x)),
              'nhan', 'tong_gio_duoi', 'tong_gio_tren')
          : L.svgSoSanhCap(capCT.khu.map((x) => Object.assign({ nhan: 'Khu ' + x.khu }, x)), 'nhan'))
      + '<h3>So sánh các cụm xử lý không khí</h3>'
      + (hh.nguoc
          ? L.svgThanhHaiChieu(capCT.cum.slice(0, 10), 'nhan', 'tong_gio_duoi', 'tong_gio_tren')
          : L.svgSoSanhCap(capCT.cum.slice(0, 10), 'nhan'))
      + '<h3>Xếp hạng phòng ra ngoài giới hạn nhiều nhất</h3>'
      + L.svgThanhXepHang(xep, hh.nguoc ? 'gio_lech_tong' : 'gio_lech', 'giờ', true)
      + '<p class="chu-thich">Muốn xem chuỗi ngày và các đợt ngoài giới hạn của riêng một phòng thì sang thẻ '
      + '“Tra cứu phòng” rồi bấm vào phòng đó.</p></div>';
  }

  // Bản đồ phòng × ngày: mỗi ô bấm được để mở đúng ngày đó của đúng phòng đó
  function banDoBamDuoc(phongs, ds) {
    if (!phongs.length || !ds.length) return '';
    const oW = ds.length > 15 ? 17 : 30, oH = 15, Lx = 122, T = 20;
    const W = Lx + ds.length * oW + 8, H = T + phongs.length * oH + 6;
    const buoc = Math.max(1, Math.ceil(ds.length / 16));
    let s = '';
    ds.forEach((n, j) => {
      if (j % buoc === 0 || j === ds.length - 1) {
        s += '<text x="' + (Lx + j * oW + oW / 2) + '" y="' + (T - 7)
          + '" text-anchor="middle" class="svg-truc">' + ngayNgan(n) + '</text>';
      }
    });
    phongs.forEach((p, i) => {
      const y = T + i * oH;
      s += '<text x="' + (Lx - 6) + '" y="' + (y + oH - 4) + '" text-anchor="end" class="svg-hang-nho">'
        + esc(p.ma_phong) + (p.muc_uu_tien === 'P1' ? ' ◆' : '') + '</text>';
      const map = {};
      (p.chuoi || []).forEach((cc) => { map[cc.ngay] = cc.ty_le; });
      ds.forEach((n, j) => {
        const v = map[n];
        const lop = v == null ? 'k0' : v >= NGUONG_HANH_DONG ? 'k1'
                  : v >= 50 ? 'k2' : v >= 20 ? 'k3' : 'k4';
        s += '<rect x="' + (Lx + j * oW) + '" y="' + y + '" width="' + (oW - 2) + '" height="' + (oH - 2)
          + '" class="' + lop + ' bam-duoc" data-ma="' + esc(p.ma_phong) + '" data-ngay="' + esc(n) + '">'
          + '<title>' + esc(p.ma_phong) + ' ' + ngayNgan(n) + ': '
          + (v == null ? 'không có số đo' : phanTram(v, 0))
          + ' — bấm để xem số đo ngày này</title></rect>';
      });
    });
    return '<div class="cuon-ngang o-bd"><svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W
      + '" height="' + H + '" class="bieu-do">' + s + '</svg></div>';
  }

  const phongDuBanDo = (d.tat_ca_phong || [])
    .filter((p) => p.muc_uu_tien === 'P1' || p.muc_uu_tien === 'P2' || p.ty_le_tuan_thu < NGUONG_HANH_DONG)
    .sort((a, b) => a.ty_le_tuan_thu - b.ty_le_tuan_thu);
  const phongBanDo = phongDuBanDo.slice(0, 30);
  // Nói rõ khi bị cắt (rà soát 04/09/2026)
  const chuBanDo = phongDuBanDo.length > phongBanDo.length
    ? 'Hiện ' + phongBanDo.length + '/' + phongDuBanDo.length + ' phòng kém nhất trong số phòng theo dõi đặc biệt, '
      + 'mức 2 hoặc dưới ngưỡng; các phòng còn lại xem ở thẻ “Tra cứu phòng”. ' : '';

  const THE = [
    { id: 'the-tong-quan', ten: 'Tổng quan' },
    { id: 'the-tra-cuu',   ten: 'Tra cứu phòng' },
    { id: 'the-chenh-ap',  ten: 'Chênh áp' },
    { id: 'the-nhiet',     ten: 'Nhiệt độ' },
    { id: 'the-am',        ten: 'Độ ẩm' },
    { id: 'the-dot-lech',  ten: 'Đợt ngoài giới hạn' },
    { id: 'the-cay',       ten: 'Khu · cụm · phòng' }
  ];

  const hangDotLech = ['DP', 'T', 'RH'].map((loai) => {
    const ct = L.tongHopChiTieu(d, loai);
    return ct.su_kien.map((s) => ''
      + '<tr class="bam" data-ma="' + esc(s.ma_phong) + '" tabindex="0">'
      + '<td><span class="ma">' + esc(s.ma_phong) + '</span><br><span class="mo">'
      +   esc(s.ten_phong) + '</span></td>'
      + '<td>' + esc(dich(L.TEN_CHI_TIEU, s.loai_cam_bien)) + '</td>'
      + '<td>' + esc(s.khu_vuc) + ' · ' + esc(s.ahu) + '</td>'
      + '<td>' + esc(dich(L.TEN_HUONG, s.huong)) + '</td>'
      + '<td class="so">' + gioDoc(s.so_gio) + '</td>'
      + '<td>' + ngayDai(s.bat_dau) + ' ' + gioPhut(s.bat_dau) + '<br><span class="mo">→ '
      +   ngayDai(s.ket_thuc) + ' ' + gioPhut(s.ket_thuc) + '</span></td>'
      + '<td class="so">' + soVN(s.huong === 'CAO' ? s.gia_tri_max : s.gia_tri_min, 1)
      +   ' ' + esc(s.don_vi) + '</td>'
      + '<td>' + esc(dich(L.TEN_KET_THUC, s.ket_thuc_do)) + '</td></tr>');
  }).reduce((a, b) => a.concat(b), []).join('');

  return '<!doctype html>\n<html lang="vi"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + esc(c.tieu_de || 'Bảng theo dõi môi trường phòng sạch') + '</title>'
    + '<style>' + CSS + '</style></head><body>'
    + '<a class="bo-qua" href="#the-tong-quan">Bỏ qua phần đầu, vào thẳng nội dung</a>'
    + '<div class="khung">'

    + '<div class="dinh"><div class="dinh-tren"><div>'
    + '<h1>' + esc(c.tieu_de || 'Bảng theo dõi môi trường phòng sạch') + '</h1>'
    + '<div class="phu">' + esc(c.don_vi || 'Hệ quản lý toà nhà') + ' · báo cáo ' + esc(tenKy)
    + ' · ' + ngayDai(d.tu_ngay) + ' → ' + ngayDai(d.den_ngay) + ' · ' + (k.so_ngay_co_du_lieu || 0)
    + ' ngày có số đo</div></div>'
    + '<div class="chi-so-nhanh">'
    + '<div class="csn csn-chinh"><div class="gt" id="cs-tt">—</div>'
    +   '<div class="ten" id="cs-nhan">thời gian trong ngưỡng, toàn nhà máy</div>'
    +   '<div class="ten" id="cs-tv"></div></div>'
    + '<div class="csn"><div class="gt" id="cs-gn">—</div>'
    +   '<div class="ten">giờ cảm biến vượt giới hạn hành động</div></div>'
    + '<div class="csn"><div class="gt" id="cs-a">—</div>'
    +   '<div class="ten">phòng phải xử lý</div></div>'
    + '<div class="csn"><div class="gt" id="cs-dat">—</div>'
    +   '<div class="ten">phòng đạt ngưỡng</div></div>'
    + '</div></div>'
    + '<div class="thanh-the" role="tablist">'
    + THE.map((t, i) => '<button class="the-nut" role="tab" data-the="' + t.id + '" aria-selected="'
        + (i === 0 ? 'true' : 'false') + '">' + esc(t.ten) + '</button>').join('')
    + '</div></div>'

    + '<div class="loc">'
    + '<span class="loc-nhom"><span class="loc-nhan">Khu</span>'
    +   '<button class="loc-nut" data-loc="khu" data-gt="TAT_CA" aria-pressed="true">Tất cả</button>'
    +   khus.map((x) => '<button class="loc-nut" data-loc="khu" data-gt="' + esc(x)
          + '" aria-pressed="false">' + esc(x) + '</button>').join('') + '</span>'
    + '<span class="loc-nhom"><span class="loc-nhan">Ưu tiên</span>'
    +   '<button class="loc-nut" data-loc="ut" data-gt="TAT_CA" aria-pressed="true">Tất cả</button>'
    +   ['P1', 'P2', 'P3'].map((x) => '<button class="loc-nut" data-loc="ut" data-gt="' + x
          + '" aria-pressed="false">' + dich(L.TEN_UU_TIEN_NGAN, x) + '</button>').join('') + '</span>'
    + '<select class="o-tim" id="chon-ahu" aria-label="Lọc theo cụm xử lý không khí">'
    +   '<option value="TAT_CA">Tất cả cụm</option>'
    +   ahus.map((x) => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('') + '</select>'
    + '<button class="loc-nut" id="nut-chua-dat" aria-pressed="false">Chỉ phòng chưa đạt</button>'
    + '<input class="o-tim" id="o-tim" type="search" placeholder="Tìm mã hoặc tên phòng…" '
    +   'aria-label="Tìm phòng theo mã hoặc tên">'
    + '<button class="nut-phu" id="nut-xoa-loc">Bỏ lọc</button>'
    + '<button class="nut-phu" id="nut-csv">Tải bảng (.csv)</button>'
    + '<span class="dem-loc" id="dem-loc"></span>'
    + '</div>'

    + '<main>'

    + '<div class="the-noi-dung hien" id="the-tong-quan" role="tabpanel" tabindex="0">'
    + '<div class="o"><h2>Thời gian trong ngưỡng theo ngày · toàn nhà máy</h2>'
    + '<p class="mota">Đường đậm là tỉ lệ thời gian số đo nằm trong ngưỡng mỗi ngày. Vạch đỏ đứt là '
    + 'ngưỡng hành động ' + NGUONG_HANH_DONG + '%; vùng hồng là phần còn thiếu so với ngưỡng đó.</p>'
    + '<div class="khung-bd">' + L.svgDuongNgay(chuoi, 'Thời gian trong ngưỡng theo ngày') + '</div></div>'
    + ((duBao || {}).chuoi && duBao.chuoi.length >= 3
        ? '<div class="o"><h2>Xu hướng dài</h2>'
          + '<p class="mota">' + duBao.chuoi.length + ' ngày đã đo nối tiếp phần ngoại suy 7 ngày. '
          + 'Đường liền là số đã đo, đường đứt là phần ngoại suy.</p>'
          + '<div class="khung-bd">' + L.svgXuHuongDai(duBao.chuoi, duBao.du_bao) + '</div></div>'
        : '')
    + (ht ? '<div class="o"><div class="he-thong"><div class="ht-nhan">Mức độ tin cậy của số đo</div>'
        + '<p><b>' + esc(ht.ket_luan) + '.</b> '
        + (ht.do_phu_pct != null ? 'Thu được ' + phanTram(ht.do_phu_pct) + ' số giờ so với kỳ vọng, còn '
            + soVN(ht.gio_rong || 0, 0) + ' giờ không có số đo. ' : '')
        + soVN(ht.tong_ngoai_le, 0) + ' lượt trục trặc khi lấy dữ liệu.</p></div></div>' : '')
    + '<div class="o"><h2>Bản đồ thời gian trong ngưỡng theo phòng và ngày</h2>'
    + '<p class="mota">Ô trắng là ngày đạt ngưỡng. Chỉ ngày dưới ngưỡng mới tô màu, càng đậm càng nặng. '
    + chuBanDo
    + '<b>Bấm vào một ô để xem số đo của đúng phòng đó trong đúng ngày đó.</b></p>'
    + banDoBamDuoc(phongBanDo, ngays) + '</div>'
    + '<div class="o"><h2>So sánh các khu</h2>'
    + L.svgSmallMultiples(cay.map((x) => ({ ten: 'Khu ' + x.khu, ty_le: x.ty_le_tb, chuoi: x.chuoi })),
        'ten', 'ty_le') + '</div>'
    + '</div>'

    + '<div class="the-noi-dung" id="the-tra-cuu" role="tabpanel" tabindex="0">'
    + '<div class="o"><h2>Tra cứu phòng</h2>'
    + '<p class="mota">Dùng thanh lọc phía trên để thu hẹp phạm vi — bốn bộ lọc chồng nhau được. '
    + 'Bấm tiêu đề cột để đổi cách xếp. Bấm một dòng để mở chi tiết phòng đó: chuỗi ngày của cả ba '
    + 'chỉ tiêu kèm dải cho phép, danh sách đợt ngoài giới hạn và sự cố còn mở. Bốn chỉ số trên đầu trang tính '
    + 'lại theo đúng phạm vi đang lọc. Nút “Tải bảng” xuất đúng phạm vi đó ra tệp mở được bằng bảng tính.</p>'
    + '<div id="bang-phong"></div></div></div>'

    + '<div class="the-noi-dung" id="the-chenh-ap" role="tabpanel" tabindex="0">' + mucChiTieu(ctDP) + '</div>'
    + '<div class="the-noi-dung" id="the-nhiet" role="tabpanel" tabindex="0">' + mucChiTieu(ctT) + '</div>'
    + '<div class="the-noi-dung" id="the-am" role="tabpanel" tabindex="0">' + mucChiTieu(ctRH) + '</div>'

    + '<div class="the-noi-dung" id="the-dot-lech" role="tabpanel" tabindex="0"><div class="o">'
    + '<h2>Các đợt ngoài giới hạn kéo dài trong kỳ</h2>'
    + '<p class="mota">Mỗi dòng là một đợt số đo ra ngoài dải cho phép liên tục từ '
    + L.DOT_LECH_DANG_KE + ' giờ trở lên. Bấm một dòng để mở chi tiết phòng.</p>'
    + '<div class="cuon-ngang"><table><thead><tr><th>Phòng</th><th>Chỉ tiêu</th><th>Khu · cụm</th>'
    + '<th>Ra ngoài phía nào</th><th class="so">Thời gian kéo dài</th><th>Từ → đến</th>'
    + '<th class="so">Giá trị xa dải nhất</th><th>Đợt ngoài giới hạn kết thúc thế nào</th></tr></thead><tbody>'
    + (hangDotLech || '<tr><td colspan="8" class="trong">Kỳ này không có đợt ngoài giới hạn nào đủ dài.</td></tr>')
    + '</tbody></table></div></div></div>'

    + '<div class="the-noi-dung" id="the-cay" role="tabpanel" tabindex="0">'
    + '<div class="o"><h2>' + (c.khu ? 'Khu ' + esc(String(c.khu).toUpperCase()) + ' → cụm xử lý không khí → phòng' : 'Toàn nhà máy → khu → cụm xử lý không khí → phòng') + '</h2>'
    + '<p class="mota">Xếp từ kém nhất lên, để thấy vấn đề nằm ở một phòng riêng lẻ hay ở cả cụm.</p></div>'
    + cay.map((k2) => '<div class="o">'
        + '<h2>Khu ' + esc(k2.khu) + ' <span class="mo" style="font-weight:400;font-size:13px">— '
        + phanTram(k2.ty_le_tb) + ' trong ngưỡng · ' + k2.so_phong_dat + '/' + k2.so_phong
        + ' phòng đạt · ' + L.gioTyLe(k2.gio_nghiem_trong, k2.gio_do) + ' số giờ vượt giới hạn hành động</span></h2>'
        + '<div class="cuon-ngang"><table><thead><tr><th>Cụm</th>'
        + '<th class="so">Thời gian trong ngưỡng</th><th class="so">Phòng đạt</th>'
        + '<th class="so">Giờ vượt giới hạn hành động</th><th>Diễn biến</th></tr></thead><tbody>'
        + k2.cum.map((cc) => '<tr><td>' + esc(cc.ahu) + '</td>'
            + '<td class="so' + (cc.ty_le_tb < NGUONG_HANH_DONG ? ' tang-xau' : '') + '">'
            +   phanTram(cc.ty_le_tb) + '</td>'
            + '<td class="so">' + cc.so_phong_dat + '/' + cc.so_phong + '</td>'
            + '<td class="so">' + L.gioTyLe(cc.gio_nghiem_trong, cc.gio_do) + '</td>'
            + '<td>' + L.svgSpark(cc.chuoi, 92, 20) + '</td></tr>').join('')
        + '</tbody></table></div></div>').join('')
    + '</div>'

    + '</main>'

    + '<div class="dong" id="dong"></div>'
    + '<aside class="ngan" id="ngan" role="dialog" aria-modal="true" aria-labelledby="ngan-ten">'
    + '<div class="ngan-dau"><div><div class="ngan-ten" id="ngan-ten"></div>'
    + '<div class="ngan-phu" id="ngan-phu"></div></div>'
    + '<button class="nut-dong" id="nut-dong" aria-label="Đóng chi tiết phòng">×</button></div>'
    + '<div class="ngan-than" id="ngan-than"></div></aside>'

    + '<a class="ve-dau" href="#the-tong-quan">↑ Về đầu</a>'
    + '<footer class="chan">Nguồn số liệu: ' + esc(d.nguon || 'rpc_bao_cao_tong_hop') + ' (' + esc(d.ky)
    + ', ' + ngayDai(d.tu_ngay) + ' – ' + ngayDai(d.den_ngay) + ') · lập lúc '
    + esc(L.gioVietNam(d.tao_luc)) + ' giờ Việt Nam'   // tao_luc là UTC (rà soát 04/09/2026)
    + '<br>Dùng chung số liệu, từ ngữ và luật xếp hạng với bản in. Số liệu nhúng sẵn trong tệp nên '
    + 'mở được không cần mạng; vì thế tệp nặng, nên để trên Drive và gửi đường dẫn thay vì đính kèm thư.'
    + '</footer>'

    + '</div>'
    + '<script>var DU_LIEU = ' + JSON.stringify(nhung) + ';</script>'
    + '<script>' + JS + '</script></body></html>';
}

module.exports = { rapDashboard: rapDashboard, duLieuNhung: duLieuNhung };

});
__dinh_nghia("email.node", function (module, require) {
'use strict';
/* ===========================================================================
 * THÂN EMAIL BÁO CÁO
 *
 * Các khối theo câu hỏi của người xử lý hệ thống (09/11/2026): kết luận · phòng theo dõi
 * so với kỳ trước (tăng/giảm, khu nào) · cảnh báo và tác động · ai làm gì · bộ phận có
 * phản hồi không · xem thêm. Số mục đánh tự động, khối thiếu dữ liệu thì bỏ. Mỗi con số chỉ nêu một lần; phân tích
 * đầy đủ nằm trong bản in đính kèm.
 *
 * RÀNG BUỘC CỦA HÒM THƯ (khác hẳn trang web):
 *   · Kiểu dáng viết THẲNG vào thẻ. Hòm thư loại bỏ tệp kiểu dáng ngoài, quy
 *     tắc nhập tệp, phông chữ nhúng, và mọi thuộc tính định vị.
 *   · Dựng bằng <table>. Hộp co giãn bị cắt phần lớn thuộc tính con nên không
 *     dùng được; lưới thì không hỗ trợ.
 *   · Không ảnh, không đồ hoạ vector — hòm thư chặn ảnh mặc định. Biểu đồ vẽ bằng ô bảng (bieu-do-thu.js).
 *   · Khối <style> chỉ dùng cho câu truy vấn phương tiện (màn hình hẹp). Mọi
 *     thứ quyết định hình thức vẫn phải nằm trong thuộc tính style.
 *
 * Từ ngữ, cách viết số và luật xếp hạng lấy từ bao-cao-loi.js — ba đầu ra của
 * cùng một kỳ mà nói hai giọng thì tệ hơn là chưa sửa gì.
 * ========================================================================= */

const L = require('./bao-cao-loi.js');
const PTD = require('./chenh-ap-phong-theo-doi.js');
const PH = require('./phan-hoi-bo-phan.js');
const BDP = require('./bien-dong-phong-theo-doi.js');
const XH = require('./xu-huong-ky.js');
const BDT = require('./bieu-do-thu.js');
const { esc, soVN, phanTram, ngayDai, dich, NGUONG_HANH_DONG } = L;

/* ===== Bảng màu: một màu chính, đỏ và lục cho kết quả, còn lại là mực và nền =====
 * Viết thẳng giá trị vì biến CSS không dùng được trong hòm thư.
 * ===================================================================== */
const M = {
  muc:   '#0F172A',
  muc2:  '#3E4A5B',
  mo:    '#6B7686',
  vien:  '#E3E8EF',
  giay:  '#FFFFFF',
  nen:   '#F7F9FB',
  ngoai: '#EDF0F4',
  dam:   '#17324D',   // màu chính duy nhất: dải đầu thư, tiêu đề mục
  doChu: '#B91C1C',   // đỏ chỉ dành cho số chưa đạt và mũi tên giảm
  luc:   '#15803D'
};

const F = "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";

/* Thang tỷ lệ vàng (mỗi bậc gấp khoảng 1,618 lần bậc trước).
 *   · Khoảng cách theo dãy Fibonacci: 3, 5, 8, 13, 21, 34.
 *   · Chữ: 13 (bảng, ghi chú), 21 (tiêu đề mục), 34 (số chính); 16 là bậc trung gian cho câu kết luận.
 *   · Bố cục hai cột 62/38, xuống một cột trên điện thoại.
 * Quy tắc mép: hàng ngoài cùng đệm LE_NGANG hai bên; bảng không viền, ô đầu bỏ đệm trái,
 * ô cuối bỏ đệm phải, để chữ trong bảng thẳng đường dọc đó. */
const K = { 1: 3, 2: 5, 3: 8, 4: 13, 5: 21, 6: 34 };
const CO = { nho: 13, than: 16, muc: 21, lon: 34 };
const LE_NGANG = K[6];
const LE_DOC = K[5];
const BANG = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">';

/* ===== Mảnh dựng sẵn ==================================================== */

function hang(noiDung, nen) {
  return '<tr><td class="pad" style="background:' + (nen || M.giay) + ';border-left:1px solid '
    + M.vien + ';border-right:1px solid ' + M.vien + ';padding:' + LE_DOC + 'px ' + LE_NGANG
    + 'px;">' + noiDung + '</td></tr>';
}

function tieuDeMuc(chu) {
  return '<div style="font-size:' + CO.muc + 'px;font-weight:700;color:' + M.dam + ';line-height:1.3;margin:0 0 ' + K[4] + 'px;">' + esc(chu) + '</div>';
}

function tieuDeNho(chu) {
  return '<div style="font-size:' + CO.nho + 'px;font-weight:700;color:' + M.dam + ';line-height:1.4;margin:0 0 ' + K[2] + 'px;">' + chu + '</div>';
}

function ghiChu(html) {
  return '<div style="font-size:' + CO.nho + 'px;color:' + M.muc2 + ';line-height:1.6;margin:' + K[3] + 'px 0 0;">' + html + '</div>';
}

/* Hai cột 62/38. Thiếu một bên thì bên còn lại chiếm cả hàng. */
function haiCot(trai, phai) {
  if (!trai || !phai) return trai || phai || '';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
    + '<td class="cot" width="62%" style="width:62%;vertical-align:top;padding:0 ' + K[5] + 'px 0 0;">' + trai + '</td>'
    + '<td class="cot" width="38%" style="width:38%;vertical-align:top;padding:0;">' + phai + '</td></tr></table>';
}

function chiSo(nhan, gt, phu, mau) {
  return '<div style="padding:' + K[3] + 'px 0;border-bottom:1px solid ' + M.vien + ';">'
    + '<div style="font-size:' + CO.nho + 'px;color:' + M.muc2 + ';font-weight:600;line-height:1.4;">' + esc(nhan) + '</div>'
    + '<div style="font-size:' + CO.muc + 'px;font-weight:700;color:' + (mau || M.muc) + ';line-height:1.3;">' + gt + '</div>'
    + '<div style="font-size:' + CO.nho + 'px;color:' + M.mo + ';line-height:1.5;">' + phu + '</div></div>';
}

/* Máy viết nhận định có lúc ghi "51,23%": đưa về một chữ số lẻ như mọi số khác trong thư. */
function chuAI(s) {
  return L.vietLai(s)
    .replace(/(\d+),(\d{2,})(?=\s*%)/g, function (m, a, b) {
      const v = Number(a + '.' + b);
      // 99,99% không được làm tròn thành 100,0%: đọc vậy là cả kỳ, trong khi vẫn còn điểm đo khác.
      return soVN(v < 100 && Math.round(v * 10) / 10 >= 100 ? 99.9 : v, 1);
    });
}

/* ===== Ráp thân email =================================================== */

function rapEmail(d, duBao, cfg) {
  const c = cfg || {};
  // Bản riêng khu (fan-out theo người nhận): dữ liệu d đã là của khu đó, nên dòng tổng gọi là "Cả khu X".
  const khuBC = c.khu ? String(c.khu).toUpperCase() : null;
  const tenTong = khuBC ? 'Cả khu ' + khuBC : 'Toàn nhà máy';
  const k = d.kpi_ky_nay || {}, kt = d.kpi_ky_truoc || {};
  const cap = L.phanCap(d);
  const ht = cap.heThong;
  const maKy = String(d.ky).toUpperCase();
  const nhanKy = (maKy === 'TUAN' || maKy === 'THANG' || maKy === 'QUY') && d.tu_ngay
    ? PTD.nhanKy({ loai: maKy, tu: d.tu_ngay, den: d.den_ngay }).ten
    : dich(L.TEN_KY, maKy, String(d.ky).toLowerCase());
  const gioDoDuoc = (d.do_tin_cay_du_lieu && d.do_tin_cay_du_lieu.gio_co_du_lieu)
    || (ht && ht.gio_co_du_lieu) || 0;
  // Tỷ lệ giờ vượt giới hạn hành động trên tổng số giờ thực sự đo được.
  const pNghiem = gioDoDuoc ? 100 * (k.so_gio_critical || 0) / gioDoDuoc : null;
  const dat = (k.ty_le_tuan_thu || 0) >= NGUONG_HANH_DONG && !cap.capA_tong;
  const tdTD = PTD.tongHop(d, khuBC);
  const tdBD = BDP.tongHop(d, khuBC);   // phòng theo dõi so với kỳ liền trước (09/11/2026)
  const hoaDau = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const ttTD = PTD.tomTat(tdTD);

  function oB(n, canPhai, dam, mau, dau, cuoi) {
    return '<td class="d' + (dau ? ' dl' : '') + (cuoi ? ' dr' : '') + (canPhai ? ' dp' : '')
      + '" style="' + (dam ? 'font-weight:700;' : '') + 'color:' + (mau || M.muc) + ';">' + n + '</td>';
  }
  function thB(n, canPhai, dau, cuoi) {
    return '<th class="h' + (dau ? ' dl' : '') + (cuoi ? ' dr' : '') + (canPhai ? ' dp' : '') + '">' + n + '</th>';
  }
  const mauTyLe = function (v) { return v != null && v < NGUONG_HANH_DONG ? M.doChu : M.muc; };
  const nhoMo = function (chu) { return '<div style="font-size:' + CO.nho + 'px;font-weight:400;color:' + M.mo + ';line-height:1.4;">' + chu + '</div>'; };


  /* ===== 1. Kết luận: mọi câu rút thẳng từ số liệu, không do mô hình ngôn ngữ sinh ra ===== */
  const soSanhKyTruoc = kt.ty_le_tuan_thu != null
    ? (k.ty_le_tuan_thu > kt.ty_le_tuan_thu ? ', tăng so với ' : k.ty_le_tuan_thu < kt.ty_le_tuan_thu ? ', giảm so với ' : ', bằng ')
      + 'kỳ trước (' + phanTram(kt.ty_le_tuan_thu) + ')'
    : '';
  const chuoiNgay = ((d.chuoi_ngay || {}).total || []).filter(function (x) { return x.ty_le != null; });
  const cauTheoNgay = function (ds) {
    const soDat = ds.filter(function (x) { return Number(x.ty_le) >= NGUONG_HANH_DONG; }).length;
    const thap = ds.reduce(function (a, x) { return Number(x.ty_le) < Number(a.ty_le) ? x : a; });
    const cao = ds.reduce(function (a, x) { return Number(x.ty_le) > Number(a.ty_le) ? x : a; });
    return '<b>' + soDat + '/' + ds.length + ' ngày đạt mức yêu cầu.</b> Thấp nhất ' + ngayDai(thap.ngay).slice(0, 5) + ' (' + phanTram(thap.ty_le)
      + '), cao nhất ' + ngayDai(cao.ngay).slice(0, 5) + ' (' + phanTram(cao.ty_le) + ').';
  };
  const tcE = d.do_tin_cay_du_lieu || ht || {};
  const db = duBao || {};
  const cuoiDB = (db.du_bao || []).slice(-1)[0] || {};
  const khoiKetLuan = haiCot(
    '<div style="font-size:' + CO.than + 'px;font-weight:700;color:' + (dat ? M.luc : M.doChu) + ';">' + (dat ? 'Đạt' : 'Chưa đạt') + '</div>'
    + '<div style="font-size:' + CO.lon + 'px;font-weight:700;line-height:1.3;color:' + mauTyLe(k.ty_le_tuan_thu) + ';">' + phanTram(k.ty_le_tuan_thu) + '</div>'
    + '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';">Tỷ lệ đạt toàn bộ chỉ tiêu (chênh áp, nhiệt độ, độ ẩm) của '
    + (khuBC ? 'khu ' + esc(khuBC) : 'toàn nhà máy') + ', mức yêu cầu ' + NGUONG_HANH_DONG + '%' + soSanhKyTruoc + '.</div>'
    + (chuoiNgay.length >= 2 ? ghiChu(cauTheoNgay(chuoiNgay)) : '')
    + (tcE.do_phu_pct != null ? ghiChu('Số đo có đủ ' + phanTram(tcE.do_phu_pct) + ' số giờ dự kiến'
        + ((tcE.gio_rong || 0) > 0 ? ', thiếu ' + soVN(tcE.gio_rong, 0) + ' giờ.' : '.')) : '')
    + (db.du_bao_dang_tin ? ghiChu('Ngoại suy 7 ngày tới: khoảng ' + phanTram(cuoiDB.gia_tri) + ' (từ ' + phanTram(cuoiDB.canh_duoi) + ' đến ' + phanTram(cuoiDB.canh_tren) + '), không phải cam kết.') : ''),
    (ttTD ? chiSo('Chênh áp tại ' + ttTD.so_phong + ' phòng theo dõi', phanTram(ttTD.ty_le),
        (tdBD && tdBD.tat_ca.v_truoc != null ? hoaDau(tdBD.ten_ky_truoc) + ' ' + phanTram(tdBD.tat_ca.v_truoc) + ' (' + BDP.chuChenh(tdBD.tat_ca.chenh) + ') · ' : '')
        + ttTD.phong_dat + '/' + ttTD.so_phong + ' phòng đạt · ' + ttTD.so_uu_tien + ' phòng dưới ' + ttTD.nguong_uu_tien + '%',
        ttTD.ty_le < ttTD.nguong_dat ? M.doChu : null) : '')
    + chiSo('Phòng phải xử lý', soVN(cap.capA_tong, 0) + '/' + soVN(k.tong_phong_co_du_lieu || 0, 0),
        'Có ' + (k.so_phong_khong_dat || 0) + ' phòng chưa đạt', cap.capA_tong ? M.doChu : null)
    // 09/11/2026: chỉ ghi %, không ghi số giờ (người dùng yêu cầu). Không so kỳ trước vì kỳ trước
    // không có tổng số giờ có số đo để tính cùng mẫu số; suy từ oos_rate_pct ra mẫu số khác hẳn.
    + chiSo('Giờ vượt giới hạn hành động', pNghiem != null ? phanTram(pNghiem) : '—',
        'trên tổng số giờ có số đo')
  );

  /* ===== 2. Phòng theo dõi so với kỳ liền trước (yêu cầu 09/11/2026) =====
   * Người xử lý hệ thống cần biết: ở đâu tốt / tăng, ở đâu kém / giảm (phòng nào, khu nào).
   * Mục "Ở đâu kém" cũ (toàn bộ chỉ tiêu theo khu, cụm xử lý không khí, thời gian ra ngoài
   * giới hạn) chuyển hẳn sang bản in theo duyệt của người dùng, để thư ngắn. */
  const mauChenh = function (x) { return x.xu_huong === 'tang' ? M.luc : x.xu_huong === 'giam' ? M.doChu : M.muc2; };
  const tenPhong = function (p, coKhu) {
    return '<b>' + esc(p.ma) + '</b>' + (p.ten ? '&nbsp;<span style="color:' + M.muc2 + ';">' + esc(p.ten) + '</span>' : '')
      + (coKhu && !khuBC ? nhoMo('Khu ' + esc(p.khu)) : '');
  };
  const chenhGon = function (c) { return '<span style="white-space:nowrap;">' + BDP.chuChenh(c) + '</span>'; };
  const dsTen = function (ds) {
    return ds.map(function (p) { return esc(p.ma) + ' ' + phanTram(p.v); }).join(' · ');
  };
  let khoiBienDong = '';
  if (tdBD) {
    const kn = hoaDau(tdBD.ten_ky_nay), kt2 = hoaDau(tdBD.ten_ky_truoc);
    const bangKhu = khuBC ? '' : tieuDeNho('Theo khu') + BANG + '<thead><tr>' + thB('Khu', false, true) + thB(kn, true)
      + thB(kt2, true) + thB('Thay đổi', true, false, true) + '</tr></thead><tbody>'
      + tdBD.khu.concat([Object.assign({ khu: null }, tdBD.tat_ca)]).map(function (x) {
          const tong = x.khu == null;
          return '<tr' + (tong ? ' style="background:' + M.nen + ';"' : '') + '>'
            + oB((tong ? 'Tất cả' : 'Khu ' + esc(x.khu)) + nhoMo(x.so_phong + '&nbsp;phòng · ' + x.so_tang + ' tăng, ' + x.so_giam + ' giảm'), false, true, null, true)
            + oB(phanTram(x.v), true, true, mauTyLe(x.v)) + oB(x.v_truoc == null ? '—' : phanTram(x.v_truoc), true, false, M.muc2)
            + oB(chenhGon(x.chenh), true, true, mauChenh(x), false, true) + '</tr>';
        }).join('') + '</tbody></table>';
    const bangTang = tieuDeNho('Tốt lên nhiều nhất')
      + (tdBD.tang.length
        ? BANG + '<thead><tr>' + thB('Phòng', false, true) + thB(kn, true) + thB('Thay đổi', true, false, true) + '</tr></thead><tbody>'
          + tdBD.tang.slice(0, 3).map(function (p) {
              return '<tr>' + oB(tenPhong(p, true), false, false, null, true) + oB(phanTram(p.v), true, true, mauTyLe(p.v))
                + oB(chenhGon(p.chenh), true, true, M.luc, false, true) + '</tr>';
            }).join('') + '</tbody></table>'
        : ghiChu('Không phòng nào tăng từ ' + tdBD.nguong + ' điểm trở lên.'))
      + ghiChu('<b>Cao nhất ' + tdBD.ten_ky_nay + ':</b> ' + dsTen(tdBD.cao_nhat) + '.');
    const SO_GIAM = 5;
    const bangGiam = tieuDeNho('Kém đi nhiều nhất')
      + (tdBD.giam.length
        ? BANG + '<thead><tr>' + thB('Phòng · cảnh báo ' + tdBD.ten_ky_nay, false, true) + thB(kn, true) + thB(kt2, true) + thB('Thay đổi', true, false, true)
          + '</tr></thead><tbody>'
          + tdBD.giam.slice(0, SO_GIAM).map(function (p) {
              const khongTD = !!(p.canh_bao && !p.canh_bao.co_tac_dong);
              // Cảnh báo nằm ngay dưới tên phòng: bảng bốn cột vẫn đọc được trên điện thoại.
              const dongCB = tdBD.co_canh_bao
                ? '<div style="margin-top:' + K[1] + 'px;font-size:' + CO.nho + 'px;line-height:1.4;color:' + (khongTD ? M.doChu : M.muc2) + ';' + (khongTD ? 'font-weight:700;' : '') + '">'
                  + esc(BDP.chuCanhBao(p.canh_bao)) + '</div>' : '';
              return '<tr>' + oB(tenPhong(p, true) + dongCB, false, false, null, true) + oB(phanTram(p.v), true, true, mauTyLe(p.v))
                + oB(phanTram(p.v_truoc), true, false, M.muc2) + oB(chenhGon(p.chenh), true, true, M.doChu, false, true) + '</tr>';
            }).join('') + '</tbody></table>'
          + (tdBD.giam.length > SO_GIAM ? ghiChu('Còn ' + (tdBD.giam.length - SO_GIAM) + ' phòng giảm khác trong bản in.') : '')
        : ghiChu('Không phòng nào giảm từ ' + tdBD.nguong + ' điểm trở lên.'))
      + ghiChu('<b>Thấp nhất ' + tdBD.ten_ky_nay + ':</b> ' + dsTen(tdBD.thap_nhat) + '.')
      + (tdBD.giam_khong_tac_dong.length
        ? ghiChu('<b style="color:' + M.doChu + ';">' + tdBD.giam_khong_tac_dong.length + ' phòng giảm có cảnh báo nhưng không bộ phận nào thao tác:</b> '
          + tdBD.giam_khong_tac_dong.map(function (p) { return esc(p.ma); }).join(', ') + '.')
        : '');
    khoiBienDong = '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';margin-bottom:' + K[4] + 'px;">' + BDP.cauDan(tdBD) + '</div>'
      + haiCot(bangKhu, bangTang) + '<div style="margin-top:' + K[5] + 'px;">' + bangGiam + '</div>'
      + ghiChu('<span style="color:' + M.mo + ';">Tỷ lệ điểm đo chênh áp đạt của các phòng theo dõi. Thay đổi tính bằng điểm phần trăm; chênh dưới '
        + tdBD.nguong + ' điểm ghi "không đổi". Theo khu, cụm xử lý không khí và từng chỉ tiêu xem trong bản in.</span>');
  }

  /* ===== Xu hướng tuần / xu hướng tháng — chỉ thư THÁNG, QUÝ (yêu cầu 09/11/2026) =====
   * Lần 2 (người dùng: bảng dọc khó nhìn tổng quát, chưa đánh giá khách quan tương quan giữa
   * các tuần/tháng): tổng quát trước, chi tiết sau.
   *   1. Câu tổng quát + biểu đồ cột của chỉ tiêu dẫn đầu: thấy hình dạng cả kỳ.
   *   2. Bảng đánh giá: trung bình, thấp – cao, xu hướng bằng độ dốc hồi quy (xu-huong-ky.js).
   *   3. Bảng từng tuần: ô tô theo độ lệch so với trung bình kỳ của chính chỉ tiêu, có ghi số lệch.
   * Từng phòng × từng tuần nằm trong bản in. */
  const tdXH = XH.tongHop(d, khuBC);
  const bangDanhGiaXH = function (loai) {
    const dsDG = loai === 'thang' ? tdXH.danh_gia_thang : tdXH.danh_gia_tuan;
    const donVi = loai === 'thang' ? 'tháng' : 'tuần';
    return BANG + '<thead><tr>' + thB('Chỉ tiêu', false, true) + thB('TB các ' + donVi, true) + thB('Thấp – cao', true)
      + thB('Xu hướng cả kỳ', false, false, true) + '</tr></thead><tbody>'
      + dsDG.map(function (g) {
          const mau = g.huong === 'giam' ? M.doChu : g.huong === 'tang' ? M.luc : M.muc;
          return '<tr>' + oB('<b>' + esc(g.ten) + '</b>', false, false, null, true)
            + oB(phanTram(g.tb), true, true)
            + oB('<span style="white-space:nowrap;">' + phanTram(g.thap.v).replace('%', '') + '–' + phanTram(g.cao.v) + '</span>', true, false, M.muc2)
            + oB(XH.chuXuHuong(g, donVi).split(' · ')[0]
                + (g.doc != null && g.huong !== 'ngang' ? nhoMo((g.doc > 0 ? '+' : '−') + soVN(Math.abs(g.doc), 1) + '&nbsp;điểm/' + donVi) : ''),
                false, g.huong === 'giam' || g.huong === 'tang', mau, false, true) + '</tr>';
        }).join('') + '</tbody></table>';
  };
  const bangLechXH = function (loai) {
    const ds = loai === 'thang' ? tdXH.thang : tdXH.tuan;
    const dsDG = loai === 'thang' ? tdXH.danh_gia_thang : tdXH.danh_gia_tuan;
    const ten = function (g) { return (tdXH.chi_tieu.find(function (c) { return c.ma === g.ma; }) || {}).ten_ngan || g.ten; };
    const oLech = function (v, l, cuoi) {
      const m = XH.mucLech(l);
      // Khe trắng 2px giữa các ô màu để mỗi ô đọc riêng.
      return '<td class="d dp" style="border:2px solid #ffffff;color:' + XH.MAU_LECH.chu + ';' + (m ? 'background:' + XH.MAU_LECH[m] + ';' : '') + '">'
        + '<span style="white-space:nowrap;">' + phanTram(v) + '</span>'
        + (m ? '<div style="font-size:11px;line-height:1.3;color:' + XH.MAU_LECH.phu + ';white-space:nowrap;">' + XH.chuLech(l) + '</div>' : '') + '</td>';
    };
    return BANG + '<thead><tr>' + thB(loai === 'thang' ? 'Tháng' : 'Tuần', false, true)
      + dsDG.map(function (g, i) { return thB(esc(ten(g)), true, false, i === dsDG.length - 1); }).join('') + '</tr></thead><tbody>'
      + ds.map(function (x) {
          const ngan = loai === 'tuan' && x.so_ngay_ky < 7 ? nhoMo(x.so_ngay_ky + '&nbsp;ngày') : '';
          return '<tr>' + oB('<span style="white-space:nowrap;">' + esc(x.nhan) + '</span>' + ngan, false, false, null, true)
            + dsDG.map(function (g, i) { return oLech(XH.giaTri(x, g.ma), x.lech[g.ma], i === dsDG.length - 1); }).join('') + '</tr>';
        }).join('')
      + '<tr style="background:' + M.nen + ';">' + oB('TB các ' + (loai === 'thang' ? 'tháng' : 'tuần'), false, true, null, true)
      + dsDG.map(function (g, i) { return oB(phanTram(g.tb), true, true, null, false, i === dsDG.length - 1); }).join('') + '</tr>'
      + '</tbody></table>';
  };
  const chuThichLech = function () {
    const o = function (m, chu) {
      return '<span style="white-space:nowrap;"><span style="display:inline-block;width:12px;height:12px;vertical-align:-1px;background:'
        + XH.MAU_LECH[m] + ';border:1px solid ' + M.vien + ';"></span>&nbsp;' + chu + '</span>';
    };
    return '<div style="font-size:' + CO.nho + 'px;color:' + M.muc2 + ';line-height:1.6;margin:' + K[4] + 'px 0 ' + K[2] + 'px;">'
      + '<b>Từng ' + '%DON_VI%' + ' so với TB các %DON_VI%:</b> ' + o('tren', 'cao hơn') + ' &nbsp; ' + o('giua', 'quanh trung bình (±'
      + tdXH.nguong_chenh + ' điểm)') + ' &nbsp; ' + o('duoi', 'thấp hơn') + '</div>';
  };
  const khoiXH = function (loai) {
    const ds = loai === 'thang' ? tdXH.thang : tdXH.tuan;
    const donVi = loai === 'thang' ? 'tháng' : 'tuần';
    return '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';margin-bottom:' + K[4] + 'px;">' + XH.cauTongQuat(tdXH, loai) + '</div>'
      + tieuDeNho(esc(tdXH.ten_tong) + ' theo ' + donVi)
      // Nhãn biểu đồ chỉ là ngày đầu đoạn (14 cột của thư quý vẫn không đè chữ); nhãn đủ nằm ở bảng dưới.
      + BDT.cot(ds.map(function (x) { return { nhan: XH.nhanCot(loai, x), v: x.tl }; }), tdXH.nguong_tl, { cao: 110 })
      + '<div style="margin-top:' + K[5] + 'px;">' + tieuDeNho('Đánh giá cả kỳ') + bangDanhGiaXH(loai) + '</div>'
      + chuThichLech().split('%DON_VI%').join(donVi) + bangLechXH(loai);
  };
  const khoiXHTuan = tdXH && tdXH.tuan.length
    ? khoiXH('tuan')
      + (tdXH.phong_td.length ? '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';margin-top:' + K[4] + 'px;">' + XH.cauPhong(tdXH, 3) + '</div>' : '')
      + ghiChu('<span style="color:' + M.mo + ';">Xu hướng: độ dốc đường thẳng khớp nhất qua mọi tuần (hồi quy tuyến tính); thay đổi cả kỳ dưới '
        + tdXH.nguong_chenh + ' điểm là đi ngang. TB các tuần: mỗi tuần nặng như nhau nên có thể khác số dẫn đầu thư (trung bình theo ngày). Tuần thứ Hai – Chủ nhật, tuần đầu và cuối cắt theo ngày của kỳ. Chênh áp: tỷ lệ điểm đo đạt của '
        + tdXH.phong_td.length + ' phòng theo dõi; từng phòng theo từng tuần xem trong bản in.</span>')
    : '';
  const khoiXHThang = tdXH && tdXH.thang.length
    ? khoiXH('thang')
      + ghiChu('<span style="color:' + M.mo + ';">' + (maKy === 'QUY' ? 'Ba tháng của quý.' : 'Tháng này và hai tháng liền trước.')
        + ' Xu hướng tính như ở mục xu hướng tuần, đơn vị điểm/tháng.</span>')
    : '';

  /* ===== 3. Cảnh báo và tác động tại phòng theo dõi ===================== */
  const SO_CANH_BAO = 8;
  const khoiCanhBao = tdBD && tdBD.co_canh_bao
    ? '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';margin-bottom:' + K[3] + 'px;">' + BDP.cauCanhBao(tdBD) + '</div>'
      + (tdBD.canh_bao.length
        ? BANG + '<thead><tr>' + thB('Phòng', false, true) + thB('Cảnh báo', true) + thB('Thao tác · kết quả')
          + thB('Tỷ lệ đạt', true, false, true) + '</tr></thead><tbody>'
          + tdBD.canh_bao.slice(0, SO_CANH_BAO).map(function (p) {
              const cb = p.canh_bao, khongTD = !cb.co_tac_dong;
              const bp = cb.bo_phan.map(function (r) { return ({ IPC: 'IPC', MEP: 'Cơ điện', QA: 'QA' })[r] || r; }).join(', ');
              return '<tr>' + oB(tenPhong(p, true), false, false, null, true) + oB(soVN(cb.so_su_co, 0), true, true)
                + oB((khongTD ? 'Không bộ phận nào' : esc(bp || 'Có') + ' ' + cb.co_tac_dong + '/' + cb.so_su_co) + nhoMo(esc(BDP.chuKetQua(cb))),
                    false, khongTD, khongTD ? M.doChu : M.muc)
                + oB(phanTram(p.v) + nhoMo(BDP.chuChenh(p.chenh)), true, true, mauTyLe(p.v), false, true) + '</tr>';
            }).join('') + '</tbody></table>'
          + (tdBD.canh_bao.length > SO_CANH_BAO ? ghiChu('Còn ' + (tdBD.canh_bao.length - SO_CANH_BAO) + ' phòng có cảnh báo khác trong bản in.') : '')
        : '')
      + ghiChu('<span style="color:' + M.mo + ';">Cảnh báo: sự cố của phòng được gửi thư trong giờ làm việc. Thao tác: IPC, Cơ điện hoặc QA bấm xử lý sau thư đầu; Trực hồ sơ lô chỉ điều phối nên không tính. "Tự về đạt" không có nghĩa bộ phận đã xử lý.</span>')
    : '';

  /* ===== Ai làm gì: mỗi bộ phận một dòng (yêu cầu 09/11/2026: ngắn gọn, đúng vai) =====
   * Phân vai người dùng chốt: IPC kiểm tra, xác minh tình trạng thực tế của phòng (cửa đóng mở);
   * Cơ điện điều chỉnh chênh áp phòng; Trực hồ sơ lô điều phối chung. Thư chỉ nêu ai làm gì
   * ở phòng nào; câu việc đầy đủ từng phòng (luật phân cấp) nằm trong bản in.
   * Phòng lấy từ: các phòng phải xử lý ưu tiên nhất + phòng theo dõi có chênh áp dưới ngưỡng. */
  const SO_DONG_THU = 5;
  const dsA = cap.capA_tat_ca.slice(0, SO_DONG_THU);
  const conLai = cap.capA_tong - dsA.length;
  const dsUuTien = (tdTD ? tdTD.uu_tien : []).filter(function (p) {
    return !dsA.some(function (v) { return v.ma_phong === p.ma; });
  });
  const dsPhongGoc = d.tat_ca_phong || [];
  const dongViec = dsA.concat(dsUuTien.map(function (p) {
    const v = cap.capA_tat_ca.find(function (x) { return x.ma_phong === p.ma; });
    if (v) return v;
    const g = dsPhongGoc.find(function (x) { return x.ma_phong === p.ma; }) || {};
    return { ma_phong: p.ma, ahu: g.ahu, su_co_qua_han: 0 };
  }));
  const maPhong = function (ma, nhan) {
    return '<span style="white-space:nowrap;"><b>' + esc(ma) + '</b>' + (nhan ? '&nbsp;<span style="color:' + M.doChu + ';">(' + nhan + ')</span>' : '') + '</span>';
  };
  // Cơ điện: gom phòng theo cụm xử lý không khí, vì điều chỉnh chênh áp thường làm ở cụm.
  const theoCum = {}, thuTuCum = [];
  dongViec.forEach(function (v) {
    const cum = v.ahu && v.ahu !== '—' ? v.ahu : 'Chưa rõ cụm';
    if (!theoCum[cum]) { theoCum[cum] = []; thuTuCum.push(cum); }
    theoCum[cum].push(v.ma_phong);
  });
  thuTuCum.sort(function (x, y) { return theoCum[y].length - theoCum[x].length || x.localeCompare(y, 'vi', { numeric: true }); });
  const quaHan = dongViec.filter(function (v) { return v.su_co_qua_han > 0; });
  const BP = function (ten) { return '<b style="color:' + M.dam + ';">' + ten + '</b>'; };
  const hangViec = [
    [BP('IPC') + nhoMo('Xác minh tình trạng thực tế của phòng: cửa đóng mở, thao tác trong khung giờ ngoài giới hạn.'),
      dongViec.map(function (v) { return maPhong(v.ma_phong); }).join(', ')],
    [BP('Cơ điện') + nhoMo('Điều chỉnh chênh áp phòng; kiểm cụm xử lý không khí: lọc, van gió, cài đặt chênh áp.'),
      thuTuCum.map(function (c) {
        return '<span style="white-space:nowrap;color:' + M.muc2 + ';">' + esc(c) + ':</span>&nbsp;' + theoCum[c].map(function (m) { return maPhong(m); }).join(', ');
      }).join('<br>')],
    [BP('Trực hồ sơ lô') + nhoMo(quaHan.length
        ? 'Điều phối chung; đôn đốc đóng sự cố đang mở.'
        : 'Điều phối chung các việc trên.'),
      quaHan.length ? quaHan.map(function (v) { return maPhong(v.ma_phong, soVN(v.su_co_qua_han, 0) + '&nbsp;giờ mở'); }).join(', ') : '—']
  ];
  const khoiViec = dongViec.length
    ? BANG + '<thead><tr>' + thB('Bộ phận · việc', false, true) + thB('Phòng', false, false, true) + '</tr></thead><tbody>'
      + hangViec.map(function (h) {
          return '<tr>' + oB(h[0], false, false, M.muc, true).replace('class="d', 'width="45%" class="d') + oB(h[1], false, false, M.muc, false, true) + '</tr>';
        }).join('') + '</tbody></table>'
    : '';
  const dsNgoaiKy = cap.suCoNgoaiKy || [];
  const khoiNgoaiKy = dsNgoaiKy.length
    ? ghiChu('<b>' + dsNgoaiKy.length + ' sự cố mở sau ngày chốt kỳ, tính vào kỳ sau:</b> '
      + dsNgoaiKy.map(function (x) { return esc(x.phong) + ' (' + soVN(x.keo_dai_gio, 0) + '&nbsp;giờ)'; }).join(', ') + '.')
    : '';
  const pht = ((c.nhan_dinh || {}).phat_hien || []).filter(function (f) {
    return f && f.quan_sat
      // Nhận định chỉ nhắc lại tỷ lệ chung thì đã có ở Kết luận, bỏ để khỏi lặp.
      && String(chuAI(f.quan_sat)).indexOf(phanTram(k.ty_le_tuan_thu)) < 0;
  }).slice(0, 2);
  // 09/11/2026: chỉ nêu cảnh báo (tiêu đề + quan sát từ số liệu). Không in phần "Xác minh"
  // (can_xac_minh, ai_lam, hạn) vì AI tự đoán nguyên nhân và giao việc — người dùng yêu cầu bỏ.
  const khoiNhanDinh = pht.length
    ? '<div style="margin-top:' + K[5] + 'px;">' + tieuDeNho('Cảnh báo thêm (AI tổng hợp từ số liệu, chưa kiểm chứng)')
      + pht.map(function (f) {
          return '<div style="font-size:' + CO.nho + 'px;color:' + M.muc2 + ';line-height:1.6;margin-top:' + K[2] + 'px;"><b style="color:' + M.muc + ';">' + esc(chuAI(f.tieu_de || 'Cảnh báo')) + '.</b> '
            + esc(chuAI(f.quan_sat)).replace(/\.$/, '') + '.</div>';
        }).join('') + '</div>'
    : '';

  /* ===== 4. Bộ phận có phản hồi không ================================== */
  const sc = d.su_co || {};
  // dang_mo là sự cố đang mở LÚC LẬP BÁO CÁO: tách sự cố mở trong kỳ khỏi sự cố mở sau ngày chốt kỳ.
  const soMoTrongKy = Math.max(0, (sc.dang_mo || 0) - dsNgoaiKy.length);
  // Chia cho số ngày của kỳ (sự cố vẫn phát sinh ngày mất dữ liệu), không chia cho số ngày có số đo.
  const soNgayKy = (d.tu_ngay && d.den_ngay)
    ? Math.max(1, Math.round((Date.parse(String(d.den_ngay).slice(0, 10)) - Date.parse(String(d.tu_ngay).slice(0, 10))) / 86400000) + 1)
    : Math.max(1, k.so_ngay_co_du_lieu || 1);
  const khoiPhanHoi = PH.htmlThu(PH.tongHop(d));
  const khoiSuCo = sc.mo_trong_ky != null
    ? tieuDeNho('Sự cố trong kỳ') + BANG + '<tbody>'
      + [['Phát sinh', soVN(sc.mo_trong_ky, 0) + nhoMo(soVN(sc.mo_trong_ky / soNgayKy, 1) + ' sự cố mỗi ngày')],
         ['Đã đóng', soVN(sc.dong_trong_ky, 0)],
         ['Còn mở', soVN(soMoTrongKy, 0)],
         ['Khắc phục trung bình', soVN(sc.mttr_gio, 1) + '&nbsp;giờ']
      ].map(function (x) { return '<tr>' + oB(x[0], false, false, M.muc2, true) + oB(x[1], true, true, null, false, true) + '</tr>'; }).join('')
      + '</tbody></table>'
    : '';

  /* ===== 5. Xem thêm: định nghĩa đầy đủ nằm trong bản in =============== */
  const cachDoc = [
    ['Tỷ lệ đạt toàn bộ chỉ tiêu', 'phần thời gian số đo nằm trong giới hạn, gộp chênh áp, nhiệt độ và độ ẩm của mọi phòng.'],
    ['Tỷ lệ đạt chênh áp', 'tổng điểm đo đạt chia tổng điểm đo của cả nhóm, tính cả hai phía giới hạn; khác phạm vi nên không so trực tiếp với tỷ lệ trên.'],
    ['Phòng phải xử lý', 'phòng trúng quy tắc phân cấp cố định, không do AI quyết định; phòng chưa đạt chưa chắc phải xử lý. Quy tắc đầy đủ xem trong bản in.']
  ];
  const lienKet = function (url, chu) {
    return '<a href="' + esc(url) + '" style="color:' + M.dam + ';font-weight:700;">' + chu + '</a>';
  };
  let soMuc = 0;
  const muc = function (ten) { soMuc += 1; return tieuDeMuc(soMuc + '. ' + ten); };
  const dsLienKet = ['<b>' + (c.co_pdf ? 'Bản in PDF' : 'Bản in') + ' đính kèm thư</b>: đủ phân tích từng chỉ tiêu, từng phòng và ô ký duyệt']
    .concat(c.link_dashboard ? [lienKet(c.link_dashboard, 'Bảng tra cứu') + ': lọc theo khu, cụm, xem từng ngày'] : [])
    .concat(c.link_drive ? [lienKet(c.link_drive, 'Thư mục lưu báo cáo')] : []);

  return nen('<!doctype html>\n<html lang="vi"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<meta name="color-scheme" content="light only">'
    + '<title>' + esc(c.tieu_de_email || ('Báo cáo ' + nhanKy)) + '</title>'
    /* Khối kiểu dáng CHỈ dùng cho ô bảng và màn hình hẹp; mọi thứ khác viết thẳng vào thẻ.
     * Lớp gốc khai TRƯỚC, lớp phụ khai SAU, nếu không .dp sẽ mất căn phải ở tiêu đề cột. */
    + '<style>'
    + '.d{padding:' + K[3] + 'px;border-bottom:1px solid ' + M.vien + ';font-size:' + CO.nho + 'px;vertical-align:top;line-height:1.45;}'
    + '.h{padding:' + K[2] + 'px ' + K[3] + 'px;color:' + M.muc2 + ';font-size:' + CO.nho + 'px;font-weight:600;text-align:left;vertical-align:bottom;border-bottom:1px solid ' + M.muc2 + ';}'
    + '.dl{padding-left:0;}.dr{padding-right:0;}.dp{text-align:right;}'
    + '@media only screen and (max-width:660px){'
    + '.cot{display:block !important;width:auto !important;padding:0 0 ' + K[5] + 'px !important;}'
    + '.pad{padding:' + K[5] + 'px ' + K[4] + 'px !important;}'
    + '.d,.h{padding-left:' + K[2] + 'px !important;padding-right:' + K[2] + 'px !important;}'
    + '.dl{padding-left:0 !important;}.dr{padding-right:0 !important;}}</style>'
    + '</head><body style="margin:0;padding:0;background:' + M.ngoai + ';">'

    + '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">'
    + (dat ? 'Đạt' : 'Chưa đạt') + ' · tỷ lệ đạt toàn bộ chỉ tiêu ' + phanTram(k.ty_le_tuan_thu) + ' · '
    + cap.capA_tong + ' phòng phải xử lý</div>'

    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:'
    + M.ngoai + ';"><tr><td align="center" class="ngoai" style="padding:' + K[5] + 'px ' + K[3] + 'px;">'
    /* Khung tối đa 987px (số Fibonacci, gần mức 1000px đã góp ý 04/09/2026 vì cột chữ bị bó trên máy tính). */
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"'
    + ' style="width:100%;max-width:987px;font-family:' + F + ';color:' + M.muc + ';">'

    + '<tr><td class="pad" style="background:' + M.dam + ';padding:' + LE_DOC + 'px ' + LE_NGANG + 'px;">'
    + '<div style="font-size:' + CO.muc + 'px;line-height:1.3;color:#ffffff;font-weight:700;">Báo cáo môi trường phòng sạch</div>'
    + '<div style="font-size:' + CO.nho + 'px;color:#DCE4EE;margin-top:' + K[2] + 'px;line-height:1.5;">' + esc(nhanKy) + ' · '
    + ngayDai(d.tu_ngay) + ' – ' + ngayDai(d.den_ngay) + ' · ' + esc(khuBC ? 'Khu ' + khuBC : 'Toàn nhà máy') + '</div></td></tr>'

    + hang(muc('Kết luận') + khoiKetLuan)

    + (khoiXHTuan ? hang(muc('Xu hướng tuần') + khoiXHTuan) : '')

    + (khoiXHThang ? hang(muc('Xu hướng tháng') + khoiXHThang) : '')

    + (khoiBienDong ? hang(muc('Phòng theo dõi so với ' + tdBD.ten_ky_truoc) + khoiBienDong) : '')

    + (khoiCanhBao ? hang(muc('Cảnh báo và tác động tại phòng theo dõi') + khoiCanhBao) : '')

    + hang(muc('Ai làm gì')
        + (dongViec.length
            ? '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';margin-bottom:' + K[3] + 'px;"><b>' + cap.capA_tong + ' phòng phải xử lý.</b> Việc cho '
              + dsA.length + ' phòng ưu tiên nhất' + (dsUuTien.length ? ' và ' + dsUuTien.length + ' phòng theo dõi dưới ' + ttTD.nguong_uu_tien + '%' : '')
              + (conLai > 0 ? '; còn lại trong bản in.' : '.') + '</div>' + khoiViec
            : '<div style="font-size:' + CO.than + 'px;line-height:1.6;color:' + M.muc + ';">Kỳ này không có phòng nào phải xử lý ngay.</div>')
        + khoiNgoaiKy + khoiNhanDinh)

    + ((khoiPhanHoi || khoiSuCo) ? hang(muc('Bộ phận có phản hồi không') + haiCot(khoiPhanHoi, khoiSuCo)) : '')

    + '<tr><td class="pad" style="background:' + M.nen + ';border:1px solid ' + M.vien + ';padding:' + LE_DOC + 'px ' + LE_NGANG + 'px;">'
    + muc('Xem thêm')
    + dsLienKet.map(function (x) { return '<div style="font-size:' + CO.nho + 'px;color:' + M.muc2 + ';line-height:1.6;">' + x + '</div>'; }).join('')
    + cachDoc.map(function (x) { return ghiChu('<b>' + x[0] + ':</b> ' + x[1]); }).join('')
    + '<div style="font-size:' + CO.nho + 'px;color:' + M.mo + ';line-height:1.6;margin-top:' + K[4] + 'px;">Lập ngày ' + esc(c.tao_luc || ngayDai(d.tao_luc))
    + ' · ' + (k.so_ngay_co_du_lieu || 0) + ' ngày có số đo · mã lần chạy ' + esc(c.ma_lan_chay || '—')
    + '. Thư tự động, vui lòng không trả lời.</div></td></tr>'

    + '</table></td></tr></table></body></html>');
}

function rapEmailGoc(d, duBao, cfg) { return rapEmail(d, duBao, cfg); }

/* Gmail cắt thư vượt quá cỡ rồi hiện dòng "Message clipped" kèm liên kết xem
 * tiếp — người đọc mất hẳn phần cuối. Ngưỡng trên máy tính khoảng 102 KB, trên
 * ứng dụng di động thấp hơn nhiều và không nhất quán. Thư này viết kiểu dáng
 * thẳng vào từng thẻ nên phình rất nhanh, vì vậy nén lại trước khi trả về:
 * bỏ khoảng trắng giữa các thẻ và trong thuộc tính kiểu dáng. Không đụng tới
 * chữ mà người đọc nhìn thấy. */
function nen(h) {
  return h
    .replace(/>\s+</g, '><')                    // khoảng trắng giữa hai thẻ
    .replace(/style="([^"]*)"/g, function (m, v) {
      return 'style="' + v.replace(/\s*;\s*/g, ';').replace(/:\s+/g, ':').trim() + '"';
    })
    .replace(/\s{2,}/g, ' ');                    // khoảng trắng lặp còn sót
}

module.exports = { rapEmail: rapEmail };

});
__dinh_nghia("thu-thang-quy", function (module, require) {
'use strict';
/* THƯ BÁO CÁO THÁNG / QUÝ — trọng tâm chênh áp phòng theo dõi (người dùng duyệt mẫu 26/12/2026).
 * Mọi câu nhận định đều tính từ số liệu của kỳ, không viết cứng tên phòng hay ngày.
 * Vào: d = bao_cao của WF5, cần thêm d.chi_tiet_chenh_ap (node "Supabase — chi tiết chênh áp tháng/quý")
 * và d.xu_huong_chi_tiet. Ra: chuỗi HTML của thư. Thiếu dữ liệu bắt buộc thì báo lỗi, bên gọi xử lý. */

const YEU_CAU = 80;            // tỷ lệ đạt tối thiểu (%)
const KHONG_DOI = 2;           // thay đổi dưới 2 điểm phần trăm ghi "không đổi"
const RAT_KEM = 20;            // dưới mức này coi là gần như không giữ được chênh áp
const GIO_AM = 72;             // số giờ âm liên tục tới cuối kỳ để coi là mất chênh áp
const DOT_NGAY = 3;            // từ ngần này ngày liền dưới RAT_KEM thì thành một đợt phải nêu, kể cả khi phòng đã khá lại
const DOT_GAN = 30;            // chỉ nêu đợt kết thúc trong ngần này ngày cuối kỳ
const NGAY_CUOI = 5;           // số ngày cuối kỳ dùng để nói phòng hiện ra sao
const DAM = '#17324D', MUC = '#0F172A', PHU = '#4B5868', VIEN = '#DDE4EB', DO = '#B42318', LUC = '#166534', NEN = '#F5F8FB';
const FF = 'font-family:Arial,Helvetica,sans-serif;';
// Lần mở rộng phạm vi cảnh báo: cơ sở dữ liệu không lưu lịch sử này nên ghi tại đây. Chỉ hiện khi
// ngày mốc nằm trong kỳ và còn ít nhất 14 ngày mỗi phía để so sánh.
const MO_RONG = [{ ngay: '2026-10-29',
  moi: ['C4.R1', 'C4.R2', 'C4.R5', 'C4.R6', 'C4.R7', 'Q2.CorD1', 'Q2.R1', 'Q2.R2', 'Q2.R3', 'Q2.R5', 'Q2.R6', 'Q2.R10'],
  bo: ['C1.R30'] }];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const vn = (v, n = 1) => Number(v).toFixed(n).replace('.', ',').replace('-', '−');
const pc = (v) => (v == null ? '—' : vn(v) + '%');
const dau = (v) => (v > 0 ? '+' : '') + vn(v);
const nghin = (v) => String(v).replace(/\B(?=(\d{3})+$)/g, '.');
const pa = (v) => (Number(v) === Math.trunc(v) ? vn(v, 0) : vn(v));
const mau = (v) => (v < YEU_CAU ? DO : LUC);
const nenO = (v) => (v < YEU_CAU ? '#FCEFED' : '#EAF5EE');
const nm = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
const tong = (a, f) => a.reduce((t, x) => t + Number(f(x) || 0), 0);
const noi = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]);
const chuSo = (n) => (['không', 'một', 'hai', 'ba', 'bốn', 'năm'][n] || String(n));
const hoa = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const congNgay = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Mốc 00:00 giờ Việt Nam của một ngày, tính bằng mili giây.
const moc = (iso) => Date.parse(iso + 'T00:00:00+07:00');
const gioVN = (t) => { const s = new Date(Date.parse(t) + 7 * 36e5).toISOString(); return { gio: s.slice(11, 16), ngay: s.slice(0, 10) }; };

const T = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">';
const B = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">';
const kd = (h, bg) => `<div style="height:${h}px;line-height:1px;font-size:1px;${bg ? 'background:' + bg + ';' : ''}">&nbsp;</div>`;
const duoi = (x) => `<div style="font-size:13px;color:${PHU};line-height:1.5;margin-top:8px;">${x}</div>`;
const nho = (x, m = PHU) => `<div class="n"${m === PHU ? '' : ` style=color:${m}`}>${x}</div>`;
const td = (x, phai, dam, m = MUC, them = '') => {
  const k = (m === MUC ? '' : `color:${m};`) + (dam ? 'font-weight:700;' : '') + them;
  return `<td class="o d"${phai ? ' align=right' : ''}${k ? ` style="${k}"` : ''}>${x}</td>`;
};
const th = (x, phai) => `<th class="o h" align="${phai ? 'right' : 'left'}">${x}</th>`;
const muc = (nhan, cau, phu) => `<div style="font-size:13px;font-weight:700;color:#2F6690;line-height:1.4;">${nhan}</div><div style="font-size:21px;font-weight:700;color:${DAM};line-height:1.35;margin:2px 0 ${phu ? '5px' : '13px'};">${cau}</div>`
  + (phu ? `<div style="font-size:14px;color:${PHU};line-height:1.55;margin:0 0 13px;">${phu}</div>` : '');
const hang = (x, nen = '#ffffff') => `<tr><td class="le" style="background:${nen};padding:26px 34px;border-bottom:1px solid ${VIEN};">${x}</td></tr>`;
const phan = (a, b) => `<tr><td class="le" style="background:#E9F0F6;padding:13px 34px;border-bottom:1px solid ${VIEN};"><span style="font-size:16px;font-weight:700;color:${DAM};">${a}</span> <span style="font-size:13px;color:${PHU};">${b}</span></td></tr>`;
const dong = (ds) => ds.map((z) => `<div style="margin:0 0 8px;">${z}</div>`).join('');
const thayDoi = (x) => (x == null ? nho('chưa có kỳ trước') : nho(Math.abs(x) < KHONG_DOI ? 'không&nbsp;đổi' : dau(x), Math.abs(x) < KHONG_DOI ? PHU : x < 0 ? DO : LUC));

// Bốn bậc đậm nhạt: đọc được cả khi không phân biệt được đỏ và lục.
const BAC = [[80, '#DCEBE2', 'từ 80%'], [50, '#F6C9A8', '50 đến dưới 80%'], [20, '#DE7350', '20 đến dưới 50%'], [-1, '#8E1B14', 'dưới 20%']];
const bac = (v) => BAC.find((b) => v >= b[0])[1];

function bieuDoCot(ds) {
  // 20px cho 80–100 và 80px cho 0–80: mọi cột cao bằng nhau nên vạch 80% luôn thẳng hàng.
  const nhieu = ds.length > 6, w = (100 / ds.length).toFixed(2) + '%';
  const hangO = (f) => '<tr>' + ds.map((x, i) => `<td align="center">${f(x[0], x[1], i)}</td>`).join('') + '</tr>';
  const cot = ds.map(([, v]) => {
    const a = Math.round(Math.max(0, v - 80)), b = Math.round(Math.min(v, 80)), m = v < YEU_CAU ? '#C0392B' : '#2E7D4F';
    const g = (x) => `<div style="padding:0 16%;">${x}</div>`;
    return `<td width="${w}" style="vertical-align:bottom;">` + (a < 20 ? kd(20 - a) : '') + (a ? g(kd(a, m)) : '') + kd(2, MUC) + (b < 80 ? kd(80 - b) : '') + (b ? g(kd(b, m)) : '') + '</td>';
  }).join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;">'
    + hangO((n, v) => `<span style="font-size:${nhieu ? 12 : 16}px;font-weight:700;color:${mau(v)};">${vn(v, nhieu ? 0 : 1)}</span>`) + `<tr>${cot}</tr>`
    + hangO((n, v, i) => `<span style="font-size:${nhieu ? 11 : 13}px;color:${PHU};">${!nhieu || i % 2 === 0 ? n : '&nbsp;'}</span>`) + '</table>';
}

/** Tên kỳ dùng trong tiêu đề: "tháng 12/2026", "quý IV/2026". */
function tenKy(ky, tu) {
  const thang = Number(tu.slice(5, 7)), nam = tu.slice(0, 4);
  return String(ky).toUpperCase() === 'QUY' ? `quý ${['I', 'II', 'III', 'IV'][Math.floor((thang - 1) / 3)]}/${nam}` : `tháng ${tu.slice(5, 7)}/${nam}`;
}

/** Tính mọi con số của thư. Tách khỏi phần vẽ để kiểm thử được. */
function tinh(d, cfg) {
  const ct = d.chi_tiet_chenh_ap, x = d.xu_huong_chi_tiet;
  const ky = String((cfg && cfg.ky) || d.ky || '').toUpperCase();
  if (ct && ct.loi) throw new Error('THU_THANG_QUY không lấy được số liệu chi tiết: ' + ct.loi);
  const thieu = [['chi_tiet_chenh_ap', ct], ['xu_huong_chi_tiet', x], ['phan_hoi_khac_phuc.ky', d.phan_hoi_khac_phuc && d.phan_hoi_khac_phuc.ky],
    ['dp_ky_truoc.diem', d.dp_ky_truoc && d.dp_ky_truoc.diem], ['chuoi_cam_bien', d.chuoi_cam_bien], ['tat_ca_phong', d.tat_ca_phong]].filter((z) => !z[1]).map((z) => z[0]);
  if (thieu.length) throw new Error('THU_THANG_QUY thiếu dữ liệu: ' + thieu.join(', '));
  if (!['THANG', 'QUY'].includes(ky)) throw new Error('THU_THANG_QUY chỉ dùng cho kỳ THANG/QUY, nhận: ' + ky);
  if (!ct.ngay.length) throw new Error('THU_THANG_QUY: không có số đo chênh áp phòng theo dõi trong kỳ');
  const thang = ky === 'THANG', tu = d.tu_ngay, den = d.den_ngay, truoc = d.dp_ky_truoc.diem, gh = d.chuoi_cam_bien;
  const khuP = {}, ahu = {}, ten = {};
  d.tat_ca_phong.forEach((p) => { khuP[p.ma_phong] = p.khu_vuc; ahu[p.ma_phong] = p.ahu; ten[p.ma_phong] = p.ten_phong; });

  // ---- Từng phòng theo dõi
  const cong = {};
  ct.ngay.forEach(([m, , ghi, k, cao, tg]) => { const a = cong[m] = cong[m] || [0, 0, 0, 0]; [ghi, k, cao, tg].forEach((v, i) => { a[i] += Number(v); }); });
  const ph = ct.phong.filter((p) => cong[p.m]).map((p) => {
    const [ghi, k, cao, tg] = cong[p.m], q = truoc[p.m];
    return { m: p.m, ten: p.ten, khu: p.khu, ahu: ahu[p.m], ghi, k, tb: tg / ghi, v: 100 - 100 * k / ghi, cao: 100 * cao / ghi,
      vt: q && Number(q[0]) ? 100 * q[1] / q[0] : null, q, ghd: (gh[p.m + '|DP'] || {}).ghd };
  });
  const G = tong(ph, (p) => p.ghi), K = tong(ph, (p) => p.k), coT = ph.filter((p) => p.vt != null), G0 = tong(coT, (p) => p.q[0]);
  const dp = 100 - 100 * K / G, dpT = G0 ? 100 * tong(coT, (p) => p.q[1]) / G0 : null;
  ph.forEach((p) => { p.gop = p.vt == null || !G0 ? null : -100 * (p.k / G - (p.q[0] - p.q[1]) / G0); });
  ph.sort((a, b) => a.v - b.v || (a.m < b.m ? -1 : 1));
  const ma = {}; ph.forEach((p) => { ma[p.m] = p; });

  // ---- Theo tuần / tháng
  const tile = (diem, khu) => { const q = Object.keys(diem).filter((m) => ma[m] && (!khu || ma[m].khu === khu)).map((m) => diem[m]); const g = tong(q, (z) => z[0]); return g ? 100 * tong(q, (z) => z[1]) / g : null; };
  const tuan = (x.tuan || []).filter((t) => tile(t.diem) != null).map((t) => Object.assign({ v: tile(t.diem), so_ngay: (Date.parse(t.den) - Date.parse(t.tu)) / 864e5 + 1 }, t));
  const thangCon = (x.thang || []).filter((t) => t.tu >= tu && t.tu <= den && tile(t.diem) != null);
  // Tuần cụt dưới 3 ngày quá ít số đo để kết luận chiều hướng.
  const tuanDu = tuan.filter((t) => t.so_ngay >= 3);

  // ---- Cảnh báo
  const SC = ct.su_co.map(([id, m, mo, dg, thu, luot, coDien]) => ({ id: String(id), m, mo: Date.parse(mo), moGoc: mo, dong: dg ? Date.parse(dg) : null, thu: thu ? Date.parse(thu) : null, luot: Number(luot), coDien }));
  const t0 = moc(tu), t1 = moc(congNgay(den, 1));
  const lapLai = (ds) => { const q = ds.filter((z) => z.dong); return [q.filter((z) => SC.some((k) => k.m === z.m && k.mo > z.dong && k.mo <= z.dong + 864e5)).length, q.length]; };
  const cb = SC.filter((z) => z.thu && z.thu >= t0 && z.thu < t1);
  const dangMo = SC.filter((z) => z.thu && z.thu < t1 && z.mo < t1 && (!z.dong || z.dong >= t1)).sort((a, b) => a.mo - b.mo);
  const kyPH = d.phan_hoi_khac_phuc.ky, vai = (k) => { const o = {}; ((k && k.rows) || []).forEach((r) => { o[r.role] = r; }); return o; };
  const rong = { responded: 0, denominator: 0, rate_pct: null };
  const R = Object.assign({ IPC: rong, MEP: rong, LOT: rong, QA: rong }, vai(kyPH[0])), R0 = Object.assign({ IPC: rong, MEP: rong, LOT: rong, QA: rong }, vai(kyPH[1]));
  const ipc = (kyPH[0].chi_tiet || []).filter((c) => c.role === 'IPC');
  const bt = ipc.filter((c) => c.hanh_dong === 'ipc_binh_thuong'), idBt = new Set(bt.map((c) => String(c.ma_su_co)));
  const TP = {}; (kyPH[0].theo_phong || []).forEach((z) => { TP[z.ma_phong] = z; });
  const LP = {}; ph.forEach((p) => { LP[p.m] = lapLai(cb.filter((z) => z.m === p.m)); });

  // ---- Bốn nhóm việc: mỗi nhóm một quy tắc, phòng đã vào nhóm trên không lặp ở nhóm dưới.
  const am = {}; (ct.am_lien_tuc || []).forEach(([m, luc, n]) => { if (Number(n) >= GIO_AM) am[m] = { luc, n: Number(n) }; });
  const mat = ph.filter((p) => p.v < RAT_KEM || am[p.m]), daVao = new Set(mat.map((p) => p.m));
  const rt = (m, i) => { const t = tuanDu[tuanDu.length + i], q = t && t.diem[m]; return q && Number(q[0]) ? 100 * q[1] / q[0] : null; };
  let kem = ph.filter((p) => !daVao.has(p.m)).map((p) => ({ p, r: [-4, -3, -2, -1].map((i) => rt(p.m, i)) }))
    .filter((z) => z.r.every((v) => v != null) && z.r[0] > z.r[1] && z.r[1] > z.r[2] && z.r[2] > z.r[3] && z.r[0] - z.r[3] >= 15 && z.r[3] < YEU_CAU)
    .sort((a, b) => (b.r[0] - b.r[3]) - (a.r[0] - a.r[3])).slice(0, 3);
  kem.sort((a, b) => (a.p.m < b.p.m ? -1 : 1)); kem.forEach((z) => daVao.add(z.p.m));
  // Đợt nhiều ngày liền dưới RAT_KEM. Có đợt rồi khá lại thì tỷ lệ cả kỳ không lộ ra, nên xét theo ngày.
  const theoNgay = (m) => ct.ngay.filter((z) => z[0] === m && Number(z[2]) > 0).map((z) => ({ ngay: z[1], ghi: Number(z[2]), k: Number(z[3]) })).sort((a, b) => (a.ngay < b.ngay ? -1 : 1));
  const gopNgay = (q) => (q.length ? 100 - 100 * tong(q, (z) => z.k) / tong(q, (z) => z.ghi) : null);
  const cuoiKy = (m) => gopNgay(theoNgay(m).filter((z) => z.ngay > congNgay(den, -NGAY_CUOI)));
  const dotDai = (m) => {
    const ds = []; let q = [];
    theoNgay(m).forEach((z) => {
      if (q.length && z.ngay !== congNgay(q[q.length - 1].ngay, 1)) q = [];
      if (gopNgay([z]) >= RAT_KEM) { q = []; return; }
      q.push(z); if (q.length === DOT_NGAY) ds.push(q);
    });
    return ds.filter((z) => z[z.length - 1].ngay > congNgay(den, -DOT_GAN)).sort((a, b) => b.length - a.length)[0];
  };
  const dot = ph.filter((p) => !daVao.has(p.m)).map((p) => ({ p, q: dotDai(p.m) })).filter((z) => z.q)
    .map((z) => { const a = z.q[0].ngay, b = z.q[z.q.length - 1].ngay;
      return { p: z.p, tu: a, den: b, so: z.q.length, v: gopNgay(z.q), sc: SC.filter((y) => y.m === z.p.m && y.mo < moc(congNgay(b, 1)) && (!y.dong || y.dong > moc(a))) }; })
    .sort((a, b) => b.so - a.so).slice(0, 3);
  dot.forEach((z) => daVao.add(z.p.m));
  const imAll = ph.filter((p) => !daVao.has(p.m) && p.v < YEU_CAU && TP[p.m] && TP[p.m].so_su_co >= (thang ? 5 : 10) && TP[p.m].co_tac_dong <= 0.1 * TP[p.m].so_su_co)
    .sort((a, b) => TP[b.m].so_su_co - TP[a.m].so_su_co);
  const im = imAll.filter((p) => p.khu === imAll[0].khu).slice(0, 2).sort((a, b) => a.v - b.v);

  // ---- Nhiệt độ, độ ẩm
  const TA = ct.nhiet_am.map(([m, khu, l, ngay, ghi, oos, thap, cao, tb]) => ({ m, khu, l, ngay, ghi: Number(ghi), oos: Number(oos), thap: Number(thap), cao: Number(cao), tb: Number(tb) }));
  const kTr = [d.dp_ky_truoc.tu, d.dp_ky_truoc.den], kN = [tu, den];
  const ta = (l, k, m, khu, c = 'dat') => {
    const q = TA.filter((y) => y.l === l && y.ngay >= k[0] && y.ngay <= k[1] && (!m || y.m === m) && (!khu || y.khu === khu)), g = tong(q, (y) => y.ghi);
    if (!g) return null;
    return c === 'tb' ? tong(q, (y) => y.tb * y.ghi) / g : c === 'dat' ? 100 - 100 * tong(q, (y) => y.oos) / g : 100 * tong(q, (y) => y[c]) / g;
  };
  return { d, ky, thang, tu, den, ph, ma, dp, dpT, tile, tuan, tuanDu, thangCon, SC, cb, dangMo, lapLai, kyPH, R, R0, ipc, bt, idBt, TP, LP, am, mat, kem, dot, im, cuoiKy,
    TA, ta, kTr, kN, khuP, ahu, ten, gh, truoc, khu: (cfg && cfg.khu) || null, ct, sc: kyPH[0].su_co };
}

/** Cụm phòng hoặc khu kéo tỷ lệ lên/xuống: chỉ gọi tên khu khi CẢ khu (tính mọi phòng, cả tăng lẫn giảm) cùng chiều
 *  và bằng từ một nửa phần thay đổi; không thì gọi hai phòng lớn nhất. */
function nguonThayDoi(ds, nhieuKhu, ph) {
  const t = tong(ds, (p) => p.gop), khu = {};
  ph.forEach((p) => { if (p.gop != null) khu[p.khu] = (khu[p.khu] || 0) + p.gop; });
  const k = Object.keys(khu).find((z) => khu[z] / t >= 0.5);
  return nhieuKhu && k && ds.filter((p) => p.khu === k).length > 2 ? 'khu ' + k : noi(ds.slice(0, 2).map((p) => p.m));
}

function rapThu(d, cfg) {
  cfg = cfg || {};
  const t = tinh(d, cfg), { thang, ph, ma, dp, dpT, tuan, R, R0, TP, LP, ta, kN, kTr, sc, khu } = t, n = ph.length;
  const ktr = thang ? 'tháng trước' : 'quý trước', tr = hoa(ktr), nay = thang ? 'Tháng này' : 'Quý này', ten = tenKy(t.ky, t.tu) + (khu ? ' — Khu ' + esc(khu) : '');
  const cacKhu = [...new Set(ph.map((p) => p.khu))].sort(), doi = dpT == null ? null : dp - dpT, dat = dp >= YEU_CAU;
  const tenKhuIPC = (z) => 'Khu ' + z + (z === 'Q2' ? ' (Vi sinh)' : '');
  const pct = (a, b) => (b ? vn(100 * a / b, 0) + '%' : '—');

  // ---- Mở đầu
  const gs = ph.filter((p) => p.gop != null).sort((a, b) => a.gop - b.gop), xuong = gs.filter((p) => p.gop < -0.005), len = gs.filter((p) => p.gop > 0.005).reverse();
  const chinh = doi == null || Math.abs(doi) < KHONG_DOI ? null : (doi < 0 ? xuong : len)[0];
  const troi = chinh && chinh.gop / doi >= 0.4 ? chinh : null;
  const td0 = t.tuanDu.length ? t.tuanDu : tuan, cuoi = td0[td0.length - 1], cao = td0.reduce((a, b) => (b.v > a.v ? b : a)), thap = td0.reduce((a, b) => (b.v < a.v ? b : a));
  const tuDinh = td0.length > 2 && cao !== cuoi && cao.v - cuoi.v >= 5, tuDay = !tuDinh && td0.length > 2 && thap !== cuoi && cuoi.v - thap.v >= 5;
  let ctx = doi == null ? `${n} phòng theo dõi, chưa có số liệu ${ktr} để so sánh` : Math.abs(doi) < KHONG_DOI ? `${n} phòng theo dõi gần như không đổi so với ${pc(dpT)} của ${ktr}` : `${n} phòng theo dõi ${doi > 0 ? 'tăng' : 'giảm'} từ ${pc(dpT)} của ${ktr}`;
  if (thang && troi) ctx += `, riêng <b>${troi.m}</b> làm ${doi > 0 ? 'tăng' : 'giảm'} ${vn(Math.abs(troi.gop))} trong ${vn(Math.abs(doi))} điểm`;
  else if (tuDinh) ctx += `, đạt đỉnh ${pc(cao.v)} ở tuần từ ${nm(cao.tu)} rồi giảm còn ${pc(cuoi.v)} ở tuần cuối`;
  else if (tuDay) ctx += `, thấp nhất ${pc(thap.v)} ở tuần từ ${nm(thap.tu)} rồi tăng lên ${pc(cuoi.v)} ở tuần cuối`;
  const cauCB = !sc.tong ? 'Kỳ này không có cảnh báo nào được gửi.' : `Có ${sc.tong} cảnh báo được gửi, <b>${sc.khac_phuc ? sc.khac_phuc + ' cảnh báo được ghi nhận đã khắc phục' : 'chưa cảnh báo nào được ghi nhận đã khắc phục'}</b>.`;
  // Sổ thư ghi được dưới 90% số cảnh báo (kỳ cũ, trước khi có sổ) thì không tính các số dựa trên sổ thư.
  const duSo = t.cb.length >= 0.9 * sc.tong, [ll, lm] = duSo ? t.lapLai(t.cb) : [0, 0], duoi80 = ph.filter((p) => p.v < YEU_CAU).length;
  const oKpi = (a, g, c, m) => `<td class="kpi" width="25%" style="padding:13px;border:1px solid ${VIEN};background:${NEN};vertical-align:top;"><div style="font-size:21px;font-weight:700;color:${m};line-height:1.3;">${g}</div><div style="font-size:13px;color:${MUC};line-height:1.4;">${a}</div><div style="font-size:13px;color:${PHU};line-height:1.4;">${c}</div></td>`;
  const tT = ta('T', kN), tH = ta('RH', kN), tT0 = ta('T', kTr), tH0 = ta('RH', kTr), mDau = dat ? LUC : DO;
  const mo = T + `<tr><td class="cot" width="38%" style="vertical-align:top;padding:0 21px 0 0;"><div style="font-size:13px;font-weight:700;color:${mDau};">CHÊNH ÁP ${dat ? 'ĐẠT' : 'CHƯA ĐẠT'}</div><div style="font-size:44px;font-weight:700;color:${mDau};line-height:1.15;">${pc(dp)}</div><div style="font-size:13px;color:${PHU};line-height:1.5;">Tỷ lệ điểm đo đạt, mức yêu cầu ${YEU_CAU}%</div></td><td class="cot" width="62%" style="vertical-align:top;font-size:16px;line-height:1.6;color:${MUC};">${ctx}. ${cauCB}</td></tr></table>`
    + kd(21) + T + '<tr>'
    + oKpi('Phòng theo dõi dưới 80%', `${duoi80}/${n}`, `${tr}: ${ph.filter((p) => p.vt != null && p.vt < YEU_CAU).length}/${ph.filter((p) => p.vt != null).length}`, duoi80 ? DO : LUC)
    + oKpi('Cảnh báo được IPC phản hồi', pc(R.IPC.rate_pct), `${tr}: ${pc(R0.IPC.rate_pct)}`, R.IPC.rate_pct == null ? PHU : mau(R.IPC.rate_pct))
    + oKpi('Cảnh báo lặp lại trong 24 giờ', duSo ? pct(ll, lm) : '—', duSo ? 'Phòng báo lại sau khi sự cố đóng' : 'Sổ thư kỳ này chưa ghi đủ', duSo ? (ll ? DO : LUC) : PHU)
    + oKpi(`Sự cố đang mở khi hết ngày ${nm(t.den)}`, duSo ? String(t.dangMo.length) : '—', !duSo ? 'Sổ thư kỳ này chưa ghi đủ' : t.dangMo.length ? `Lâu nhất: ${t.dangMo[0].m}, từ ${nm(gioVN(t.dangMo[0].moGoc).ngay)}` : 'Không còn sự cố mở', !duSo ? PHU : t.dangMo.length ? DO : LUC) + '</tr></table>'
    + (tT == null && tH == null ? '' : `<div style="font-size:14px;line-height:1.6;color:${MUC};margin-top:13px;"><b>Nhiệt độ</b> đạt ${pc(tT)} (${ktr} ${pc(tT0)}). <b>Độ ẩm</b> đạt ${pc(tH)} (${ktr} ${pc(tH0)}).</div>`);

  // ---- Hiệu quả cảnh báo
  const bcd = t.ipc.filter((c) => c.hanh_dong === 'ipc_bao_co_dien').length, [bl] = t.lapLai(t.SC.filter((z) => t.idBt.has(z.id)));
  const buoc = [['Cảnh báo đã gửi thư', sc.tong, '#17324D'], ['IPC phản hồi', R.IPC.responded, '#2F6690'], ['IPC báo Cơ điện', bcd, '#5B8DB5'], ['Cơ điện phản hồi', R.MEP.responded, R.MEP.responded ? '#2F6690' : DO], ['Ghi nhận đã khắc phục', sc.khac_phuc, sc.khac_phuc ? LUC : DO]];
  const pheu = T + buoc.map(([a, v, m]) => `<tr><td class="o" width="34%" style="font-size:14px;line-height:1.4;color:${MUC};padding:5px 8px 5px 0;">${a}</td><td style="padding:5px 0;">`
    + (v ? `<table role="presentation" width="${Math.max(1, Math.round(100 * v / sc.tong))}%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="height:22px;line-height:22px;font-size:1px;background:${m};">&nbsp;</td></tr></table>` : kd(22))
    + `</td><td width="92" align="right" style="font-size:16px;font-weight:700;color:${m};white-space:nowrap;">${v}<span style="font-size:13px;font-weight:400;color:${PHU};"> · ${pct(v, sc.tong)}</span></td></tr>`).join('') + '</table>';
  const y2 = [`<b>${R.IPC.rate_pct != null && R.IPC.rate_pct < 50 ? 'Thư nhiều, xử lý ít.' : 'Thư và phản hồi.'}</b> ${duSo ? nghin(t.ct.luot_thu) + ' lượt thư cảnh báo và nhắc việc đã gửi, ' : ''}${R.IPC.responded} cảnh báo được IPC phản hồi.`];
  if (ll) y2.push(`<b>Đóng rồi lại báo.</b> ${ll}/${lm} cảnh báo đã đóng (${pct(ll, lm)}) có chính phòng đó báo lại trong 24 giờ.`);
  if (bl) y2.push(`<b>“Bình thường” chưa chắc đã ổn.</b> IPC chọn “bình thường” ${t.bt.length} lần, ${bl} lần phòng báo lại trong 24 giờ.`);
  if (R.MEP.denominator < 0.5 * sc.tong || !R.MEP.responded) y2.push(`<b>${R.MEP.responded ? 'Khâu Cơ điện.' : 'Đứt ở khâu Cơ điện.'}</b> ${R.MEP.denominator ? (R.MEP.denominator < 0.5 * sc.tong ? 'Chỉ' : 'Có') : 'Không cảnh báo nào trong'} ${R.MEP.denominator ? R.MEP.denominator + '/' : ''}${sc.tong} cảnh báo có thư tới Cơ điện${R.MEP.denominator ? (R.MEP.responded ? `, Cơ điện phản hồi ${R.MEP.responded}` : ', và Cơ điện chưa phản hồi cảnh báo nào') : ''}.`);
  MO_RONG.forEach((g) => {
    const truocMoc = congNgay(g.ngay, -1), so = (Date.parse(g.ngay) - Date.parse(t.tu)) / 864e5, sau = (Date.parse(t.den) - Date.parse(g.ngay)) / 864e5 + 1;
    const moi = ph.filter((p) => g.moi.includes(p.m)).map((p) => p.m), cu = ph.filter((p) => !g.moi.includes(p.m) && !g.bo.includes(p.m)).map((p) => p.m);
    if (so < 14 || sau < 14 || !moi.length || !cu.length) return;
    const tb = (ds, a, b) => { const q = t.ct.ngay.filter((z) => ds.includes(z[0]) && z[1] >= a && z[1] <= b); return 100 - 100 * tong(q, (z) => z[3]) / tong(q, (z) => z[2]); };
    const m1 = tb(moi, t.tu, truocMoc), m2 = tb(moi, g.ngay, t.den), c1 = tb(cu, t.tu, truocMoc), c2 = tb(cu, g.ngay, t.den);
    y2.push(`<b>${m2 - m1 >= KHONG_DOI ? 'Có dấu hiệu tích cực.' : 'Trước và sau khi mở rộng cảnh báo.'}</b> ${moi.length} phòng bắt đầu nhận cảnh báo từ ${nm(g.ngay)} đi từ ${pc(m1)} đến ${pc(m2)}. ${cu.length} phòng đã có cảnh báo từ trước đi từ ${pc(c1)} đến ${pc(c2)}. Chưa đủ căn cứ để nói cảnh báo là nguyên nhân.`);
  });
  const chuaThanh = !sc.khac_phuc && (R.IPC.rate_pct == null || R.IPC.rate_pct < 50);
  const khoiCB = !sc.tong ? muc('Hiệu quả cảnh báo', 'Kỳ này không có cảnh báo nào được gửi')
    : muc('Hiệu quả cảnh báo', chuaThanh ? 'Cảnh báo đã gửi nhưng chưa thành hành động' : `IPC phản hồi ${pc(R.IPC.rate_pct)} cảnh báo, ${sc.khac_phuc} cảnh báo ghi nhận đã khắc phục`, `Từ lúc gửi thư đến lúc khắc phục tại ${n} phòng theo dõi.`) + pheu + `<div style="font-size:14px;line-height:1.6;color:${MUC};margin-top:16px;">${dong(y2)}</div>`;

  // ---- Việc cần quyết định (vai đã chốt: IPC xác minh, Cơ điện điều chỉnh, Trực hồ sơ lô điều phối; không đoán nguyên nhân)
  const viec = [], cum = (ds) => { const a = [...new Set(ds.map((p) => p.ahu).filter(Boolean))]; return a.length ? ', kiểm cụm ' + esc(noi(a)) : ''; };
  if (t.mat.length) {
    const ds = t.mat.slice(0, 3), id = ds.map((p) => p.m), moCua = t.dangMo.filter((z) => id.includes(z.m)), ghd = [...new Set(ds.map((p) => p.ghd).filter((v) => v != null))];
    const cau = [];
    ds.forEach((p) => {
      if (p.k === p.ghi) cau.push(`${p.m} không có điểm đo nào đạt trong cả kỳ.`);
      else if (p.v < 1) cau.push(`${p.m} gần như không có điểm đo nào đạt trong cả kỳ (${vn(p.v, 2)}%).`);
      else if (t.am[p.m]) { const g = gioVN(t.am[p.m].luc); cau.push(`Từ ${g.gio} ngày ${nm(g.ngay)} đến hết kỳ, chênh áp trung bình giờ của ${p.m} luôn âm.`); }
      else cau.push(`${p.m} chỉ đạt ${pc(p.v)}.`);
    });
    if (ghd.length === 1) cau.push(`Yêu cầu chênh áp từ ${pa(ghd[0])} Pa trở lên.`);
    const luot = ds.map((p) => [p.m, tong(moCua.filter((z) => z.m === p.m), (z) => z.luot)]).filter((z) => z[1]);
    if (luot.length) cau.push(`Trong kỳ đã có ${noi(luot.map(([m, v]) => `${nghin(v)} lượt thư về ${m}`))}.`);
    if (moCua.length && moCua.every((z) => !z.coDien)) cau.push(`<b>Cơ điện chưa nhận thư nào về ${moCua.length > 1 ? chuSo(moCua.length) + ' sự cố' : 'sự cố'} này.</b>`);
    viec.push([`${noi(id)}: không giữ được chênh áp`, cau.join(' '), [['IPC', 'xác minh tình trạng thực tế và số đo tại phòng'], ['Cơ điện', 'điều chỉnh chênh áp' + cum(ds)]].concat(moCua.length ? [['Trực hồ sơ lô', `đôn đốc đóng ${chuSo(moCua.length)} sự cố`]] : []), DO]);
  }
  if (t.kem.length) {
    const ds = t.kem.map((z) => z.p), a = [...new Set(ds.map((p) => p.ahu))];
    viec.push([`${noi(ds.map((p) => p.m))}: kém dần bốn tuần liền`, t.kem.map((z) => `${z.p.m} từ ${pc(z.r[0])} xuống ${pc(z.r[3])}`).join(', ') + '.' + (ds.length > 1 && a.length === 1 && a[0] ? ` ${hoa(chuSo(ds.length))} phòng này cùng cụm ${esc(a[0])}.` : ''),
      [['IPC', 'xác minh cửa và thao tác trong khung giờ không đạt'], ['Cơ điện', 'điều chỉnh chênh áp' + cum(ds)]], DO]);
  }
  if (t.dot.length) {
    const ds = t.dot.map((z) => z.p), cau = t.dot.map((z) => {
      const cuoi = t.cuoiKy(z.p.m), luot = tong(z.sc, (y) => y.luot), baoCD = t.ipc.some((c) => c.hanh_dong === 'ipc_bao_co_dien' && z.sc.some((y) => y.id === String(c.ma_su_co)));
      return `${z.p.m} chỉ đạt ${pc(z.v)} trong ${z.so} ngày liền, ${nm(z.tu)} đến ${nm(z.den)}${luot ? `, đã có ${nghin(luot)} lượt thư` : ''}.`
        + (baoCD ? ` IPC đã báo Cơ điện${R.MEP.responded ? '' : ', Cơ điện chưa phản hồi'}.` : '')
        + (z.den === t.den ? ' Đến hết kỳ vẫn chưa khá lại.' : cuoi == null ? '' : ` ${hoa(chuSo(NGAY_CUOI))} ngày cuối kỳ đạt ${pc(cuoi)}.`);
    });
    viec.push([`${noi(ds.map((p) => p.m))}: chênh áp thấp hơn mức tối thiểu nhiều ngày liền`, cau.join(' '),
      [['IPC', 'xác minh phòng có hoạt động trong những ngày đó không'], ['Cơ điện', 'cho biết đã xử lý gì' + cum(ds)]], DO]);
  }
  if (t.im.length) {
    const cuoi = t.im.map((p) => t.cuoiKy(p.m)), khaLai = cuoi.every((v) => v != null && v >= YEU_CAU);
    const ds = t.im, c = tong(ds, (p) => TP[p.m].so_su_co), h = tong(ds, (p) => TP[p.m].co_tac_dong);
    viec.push([`${noi(ds.map((p) => p.m))}: ${c} cảnh báo, ${h || 'chưa có'} phản hồi`, `Đây là ${ds.length > 1 ? 'các phòng' : 'phòng'} khu ${esc(ds[0].khu)} báo nhiều mà gần như không ai phản hồi. ` + ds.map((p, i) => `${p.m} đạt ${pc(p.v)}${p.vt == null ? '' : `, ${ktr} ${pc(p.vt)}`}${cuoi[i] == null ? '' : `, ${chuSo(NGAY_CUOI)} ngày cuối kỳ ${pc(cuoi[i])}`}.`).join(' '),
      [['IPC ' + tenKhuIPC(ds[0].khu).replace('Khu', 'khu'), 'xác minh tình trạng phòng và phản hồi cảnh báo'], ['Cơ điện', khaLai ? 'theo dõi tiếp, điều chỉnh nếu lại dưới ' + YEU_CAU + '%' : 'điều chỉnh chênh áp ' + (ds.length > 1 ? chuSo(ds.length) + ' phòng' : 'phòng này')]], DAM]);
  }
  if (sc.tong && (chuaThanh || (R.MEP.denominator && !R.MEP.responded))) viec.push(['Khép kín quy trình phản hồi cảnh báo', `IPC phản hồi ${R.IPC.responded}/${R.IPC.denominator} cảnh báo, ${R.MEP.denominator ? `Cơ điện ${R.MEP.responded}/${R.MEP.denominator}` : 'Cơ điện chưa nhận thư nào'}.${sc.khac_phuc ? '' : ' Chưa ai ghi nhận kết quả khắc phục nên không biết việc nào đã làm xong.'}`,
    [['Quản lý', 'chốt thời hạn phản hồi, và có báo thẳng Cơ điện khi IPC không phản hồi hay không'], ['Trực hồ sơ lô', 'điều phối và nhắc hằng ngày']], DAM]);
  const khoiViec = !viec.length ? '' : muc('Việc cần quyết định', `${hoa(chuSo(viec.length))} việc cần quản lý xem trước`) + T + viec.map(([h, c, v, m], i) => `<tr><td width="5" style="background:${m};font-size:1px;">&nbsp;</td><td style="padding:13px 0 13px 16px;font-size:14px;line-height:1.6;color:${MUC};"><div style="font-size:16px;font-weight:700;line-height:1.4;">${i + 1}. ${h}</div>${c}<div style="margin-top:5px;">` + v.map(([a, b]) => `<b style="color:${DAM};">${a}</b>: ${b}`).join('<br>') + `</div></td></tr><tr><td colspan="2">${kd(8)}</td></tr>`).join('') + '</table>';

  // ---- Thay đổi đến từ đâu
  let khoiDoi = '';
  if (doi != null && gs.length) {
    const [nx, nl] = thang ? [5, 3] : [4, 5], gopDong = (ds, k, chu) => ds.slice(0, k).map((p) => [p.m, p.ten, p.gop]).concat(ds.length > k ? [[`${ds.length - k} phòng ${chu} khác`, '', tong(ds.slice(k), (p) => p.gop)]] : []);
    const dX = gopDong(xuong, nx, 'giảm'), dL = gopDong(len, nl, 'tăng'), ds = doi < 0 ? dX.concat(dL) : dL.concat(dX), lon = Math.max(...ds.map((z) => Math.abs(z[2])));
    const hg = ([a, b, g]) => {
      const f = (q) => `<table role="presentation" width="${Math.max(2, Math.round(Math.abs(g) / lon * 100))}%" cellpadding="0" cellspacing="0" align="${q}" style="border-collapse:collapse;"><tr><td style="height:14px;line-height:14px;font-size:1px;background:${g < 0 ? '#C0392B' : '#2E7D4F'};">&nbsp;</td></tr></table>`;
      return `<tr><td class="o" style="font-size:14px;line-height:1.4;color:${MUC};padding:6px 8px 6px 0;"><b>${a}</b>${b ? `<span class=an style=color:${PHU};font-size:13px;> ${esc(b)}</span>` : ''}</td><td width="21%" style="padding:6px 0;border-right:1px solid ${PHU};">${g < 0 ? f('right') : ''}</td><td width="21%" style="padding:6px 0;">${g > 0 ? f('left') : ''}</td><td width="58" align="right" style="font-size:14px;font-weight:700;color:${g < 0 ? DO : LUC};">${dau(g)}</td></tr>`;
    };
    const mocD = (a, v) => `<tr><td class="o" colspan="3" style="font-size:14px;font-weight:700;color:${DAM};padding:8px;background:${NEN};">${a}</td><td align="right" style="font-size:16px;font-weight:700;color:${DAM};padding:8px 0;background:${NEN};">${pc(v)}</td></tr>`;
    const nk = cacKhu.length > 1, tieu = thang && troi ? `${troi.m} góp ${vn(Math.abs(troi.gop))} trong ${vn(Math.abs(doi))} điểm ${doi > 0 ? 'tăng' : 'giảm'} chênh áp`
      : hoa([len.length ? nguonThayDoi(len, nk, ph) + ' kéo chênh áp lên' : '', xuong.length ? nguonThayDoi(xuong, nk, ph) + ' kéo xuống' : ''].filter(Boolean).join(', ') || 'Không phòng nào thay đổi đáng kể');
    const loai = t.mat.slice(0, 3), con = ph.filter((p) => !loai.includes(p));
    khoiDoi = muc('Thay đổi đến từ đâu', tieu, `Mỗi phòng làm tỷ lệ chung của ${n} phòng theo dõi tăng hay giảm bao nhiêu điểm so với ${ktr}.`) + T + mocD(tr, dpT) + ds.map(hg).join('') + mocD(nay, dp) + '</table>'
      + (loai.length && con.length ? `<div style="font-size:14px;line-height:1.55;color:${MUC};margin-top:13px;">Nếu không tính ${noi(loai.map((p) => p.m))}, ${con.length} phòng còn lại đạt <b>${pc(100 - 100 * tong(con, (p) => p.k) / tong(con, (p) => p.ghi))}</b>.</div>` : '');
  }

  // ---- Diễn biến
  const nhan = (z) => (z.tu === z.den ? nm(z.tu) : z.tu.slice(5, 7) === z.den.slice(5, 7) ? z.tu.slice(8, 10) + '–' + nm(z.den) : nm(z.tu) + '–' + nm(z.den));
  const cot = thang ? tuan : t.thangCon, dauCot = thang ? cot.map(nhan) : cot.map((z) => 'Tháng ' + Number(z.tu.slice(5, 7)));
  let iR = td0.length; while (iR > 0 && td0[iR - 1].v < YEU_CAU) iR -= 1;
  const cDB = !thang && tuDinh ? `Chênh áp tốt nhất ở tuần từ ${nm(cao.tu)}, rồi giảm còn ${pc(cuoi.v)}`
    : iR === 0 ? 'Cả kỳ chưa tuần nào đạt mức yêu cầu 80%' : iR < td0.length ? `Chênh áp rơi xuống dưới 80% từ tuần ${nm(td0[iR].tu)}`
      : td0.every((z) => z.v >= YEU_CAU) ? 'Mọi tuần đều đạt mức yêu cầu 80%' : 'Chênh áp đạt lại mức yêu cầu 80% ở cuối kỳ';
  const oTL = (v) => (v == null ? td('—', 1) : td(vn(v), 1, 0, mau(v), `background:${nenO(v)};`));
  const nhom = [[`Cả ${n} phòng`, null]].concat(cacKhu.length > 1 ? cacKhu.map((z) => ['Khu ' + z, z]) : []);
  const le = thang ? tuan.filter((z) => z.so_ngay < 7) : [];
  const khoiDB = muc('Diễn biến trong kỳ', cDB, `Chênh áp ${n} phòng theo dõi theo tuần (%)${thang ? '' : ', ghi ngày đầu tuần'}. Vạch ngang là mức yêu cầu 80%.`) + bieuDoCot(tuan.map((z) => [thang ? nhan(z) : nm(z.tu), z.v])) + kd(21)
    + B + '<tr>' + th('Phòng theo dõi (%)') + dauCot.map((h) => th(`<span style="white-space:nowrap;">${h}</span>`, 1)).join('') + '</tr>' + nhom.map(([a, z]) => '<tr>' + td(a, 0, 1) + cot.map((c) => oTL(t.tile(c.diem, z))).join('') + '</tr>').join('') + '</table>'
    + duoi((le.length ? 'Không đủ 7 ngày: ' + le.map((z) => `${nhan(z)} (${z.so_ngay} ngày)`).join(', ') + '. ' : '') + 'Nền đỏ: dưới 80%. Nền xanh: từ 80%.');

  // ---- Bản đồ và bảng từng phòng
  const kemP = ph.filter((p) => p.v < YEU_CAU), W = {}, cacCot = thang ? [...new Set(t.ct.ngay.map((z) => z[1]))].sort() : tuan.map((z) => z.tu);
  t.ct.ngay.forEach(([m, ngay, ghi, k]) => {
    const w = thang ? null : tuan.find((z) => z.tu <= ngay && ngay <= z.den), c = thang ? ngay : w && w.tu;
    if (!c) return; const a = W[m + c] = W[m + c] || [0, 0]; a[0] += Number(ghi); a[1] += Number(k);
  });
  let banDo = '';
  if (kemP.length) {
    const b = thang ? 7 : 4; let dauB = '<tr><td></td>';
    for (let i = 0; i < cacCot.length; i += b) dauB += `<td colspan="${Math.min(b, cacCot.length - i)}" style="font-size:11px;color:${PHU};">${nm(cacCot[i])}</td>`;
    banDo = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;"><colgroup><col width="72">' + '<col>'.repeat(cacCot.length) + '</colgroup>' + dauB + '</tr>'
      + kemP.map((p) => `<tr><td width="72" style="font-size:13px;font-weight:700;color:${MUC};white-space:nowrap;">${p.m}</td>` + cacCot.map((c) => { const a = W[p.m + c]; return `<td class="c" style="background:${a ? bac(100 - 100 * a[1] / a[0]) : '#ffffff'};">&nbsp;</td>`; }).join('') + '</tr>').join('') + '</table>'
      + `<div style="font-size:13px;color:${PHU};line-height:1.9;margin:8px 0 21px;">` + BAC.map(([, m, a]) => `<span style="white-space:nowrap;"><span style="background:${m};">&nbsp;&nbsp;&nbsp;&nbsp;</span> ${a}</span>&nbsp;&nbsp;`).join(' ') + '</div>';
  }
  const dongP = (p) => {
    const z = TP[p.m] || { so_su_co: 0, co_tac_dong: 0 }, l = LP[p.m], c = z.so_su_co, h = z.co_tac_dong;
    return '<tr>' + td(`<b>${p.m}</b><span class="an" style="color:${PHU};font-size:13px;"> ${esc(p.ten)}</span>${nho(vn(p.tb) + (p.ghd == null ? '' : ' / ' + pa(p.ghd)) + '&nbsp;Pa')}`)
      + td(`<div style="font-weight:700;color:${mau(p.v)};">${pc(p.v)}</div>${thayDoi(p.vt == null ? null : p.v - p.vt)}`, 1) + td(String(c), 1, 1) + td(c ? `${h}/${c}` : '', 1, 0, c && !h ? DO : MUC) + td(!duSo ? (c ? '—' : '') : l[1] ? `${l[0]}/${l[1]}` : '', 1) + '</tr>';
  };
  const caoP = ph.filter((p) => p.cao >= 40).sort((a, b) => b.cao - a.cao), khongPH = ph.filter((p) => TP[p.m] && TP[p.m].so_su_co && !TP[p.m].co_tac_dong).length, chiThap = String(t.ct.huong_dp || '').toUpperCase() === 'DUOI';
  const khoiPhong = muc('Từng phòng theo dõi', khongPH ? `${khongPH} phòng có cảnh báo nhưng không ai phản hồi` : kemP.length ? `${kemP.length} trong ${n} phòng dưới mức yêu cầu 80%` : `Cả ${n} phòng đều đạt mức yêu cầu 80%`, kemP.length ? `Bản đồ gồm ${kemP.length} phòng dưới 80%. Mỗi ô là một ${thang ? 'ngày' : 'tuần'}, màu càng đậm thì tỷ lệ đạt chênh áp càng thấp.` : '')
    + banDo + B + '<tr>' + th('Phòng') + th('Tỷ lệ đạt', 1) + th('Cảnh báo', 1) + th('Có phản hồi', 1) + th('Báo lại 24 giờ', 1) + '</tr>' + ph.map(dongP).join('') + '</table>'
    + duoi(`Dưới tên phòng: chênh áp trung bình / mức tối thiểu phải đạt. Dưới tỷ lệ đạt: số điểm thay đổi so với ${ktr}, dưới ${KHONG_DOI} điểm ghi “không đổi”. Phản hồi tính IPC, Cơ điện, QA. Báo lại tính trên số cảnh báo đã đóng.`)
    + (chiThap && caoP.length ? `<div style="font-size:14px;line-height:1.6;color:${MUC};margin-top:13px;padding:13px;background:${NEN};border:1px solid ${VIEN};"><b>Khoảng trống của cảnh báo:</b> hệ thống chỉ cảnh báo khi chênh áp thấp. Phòng có nhiều số đo vượt mức tối đa: ${caoP.map((p) => `${p.m} (${pc(p.cao)})`).join(', ')}. Những lần này không tạo cảnh báo và không nằm trong tỷ lệ của bảng.</div>` : '');

  // ---- Theo khu
  const dm = ((d.dp_phong_theo_doi || {}).ky || [{}])[0].diem || {};
  const nh = (dd, z, theoDoi) => { const q = Object.keys(dd).filter((m) => (!z || t.khuP[m] === z) && (!theoDoi || ma[m])).map((m) => dd[m]), g = tong(q, (v) => v[0]); return g ? 100 * tong(q, (v) => v[1]) / g : null; };
  const om = (v, w) => (v == null ? td('—', 1) : td(`<b>${vn(v)}</b>${nho(`${ktr} ${w == null ? '—' : vn(w)}`)}`, 1, 0, mau(v), `background:${nenO(v)};`));
  const xepKhu = cacKhu.map((z) => [z, nh(dm, z, 1)]).filter((z) => z[1] != null).sort((a, b) => a[1] - b[1]);
  const khoiKhu = xepKhu.length < 2 ? '' : muc('Theo khu', `Khu ${xepKhu[0][0]} yếu nhất, khu ${xepKhu[xepKhu.length - 1][0]} ổn nhất`, 'Tỷ lệ điểm đo chênh áp đạt (%), phòng theo dõi so với mọi phòng trong khu.') + B + '<tr>' + th('Khu') + th('Phòng theo dõi', 1) + th('Toàn khu vực', 1) + '</tr>'
    + cacKhu.map((z) => ['Khu&nbsp;' + z, z]).concat([['Tất cả', null]]).map(([a, z]) => '<tr>' + td(a, 0, 1) + om(nh(dm, z, 1), nh(t.truoc, z, 1)) + om(nh(dm, z, 0), nh(t.truoc, z, 0)) + '</tr>').join('') + '</table>';

  // ---- Phản hồi theo bộ phận
  const I = t.kyPH[0].ipc_theo_khu || [], I0 = {}; (((t.kyPH[1] || {}).ipc_theo_khu) || []).forEach((z) => { I0[z.khu] = z; });
  const hr = (a, z, z0, con) => '<tr>' + td((con ? '&nbsp;&nbsp;&nbsp;' : '') + a, 0, !con, con ? PHU : MUC) + td(`${z.responded}/${z.denominator}`, 1) + td(pc(z.rate_pct), 1, 1) + td(z0 ? pc(z0.rate_pct) : '', 1, 0, PHU) + '</tr>';
  const bp = I.map((z) => ['IPC khu ' + z.khu, z]).concat([['Cơ điện', R.MEP], ['Trực hồ sơ lô', R.LOT], ['QA', R.QA]]).filter((z) => z[1].denominator), tot = bp.filter((z) => z[1].rate_pct >= 25);
  const khoiPH = !sc.tong ? '' : muc('Phản hồi theo bộ phận', !tot.length ? 'Chưa bộ phận nào phản hồi được một phần tư số cảnh báo' : tot.length === bp.length ? 'Mọi bộ phận đều phản hồi từ một phần tư số cảnh báo' : `Chỉ ${noi(tot.map((z) => z[0]))} phản hồi đáng kể`,
    `${sc.tong} cảnh báo đã gửi thư: ${sc.tu_ve_dat} tự về đạt, ${sc.dong_khac} đóng cách khác, ${sc.khac_phuc ? sc.khac_phuc + ' ghi nhận khắc phục, ' : ''}${sc.con_mo} còn mở. “Tự về đạt” không có nghĩa là bộ phận đã xử lý.`)
    + B + '<tr>' + th('Bộ phận') + th('Đã phản hồi', 1) + th('Tỷ lệ', 1) + th(tr, 1) + '</tr>' + hr('IPC', R.IPC, R0.IPC) + (I.length > 1 ? I.map((z) => hr(tenKhuIPC(z.khu), z, I0[z.khu], 1)).join('') : '') + hr('Cơ điện', R.MEP, R0.MEP) + hr('Trực hồ sơ lô', R.LOT, R0.LOT) + hr('QA', R.QA, R0.QA) + '</table>';

  // ---- Phần 2: nhiệt độ và độ ẩm
  let khoiTH = '';
  const pm = [...new Set(t.TA.filter((y) => y.ngay >= t.tu).map((y) => y.m))].sort();
  if (pm.length && tT != null && tH != null) {
    const V = {}, V0 = {}; ['T', 'RH'].forEach((l) => pm.forEach((m) => { V[l + m] = ta(l, kN, m); V0[l + m] = ta(l, kTr, m); }));
    const cotTH = thang ? tuan.map((z) => [nhan(z), [z.tu, z.den]]) : t.thangCon.map((z) => ['Tháng ' + Number(z.tu.slice(5, 7)), [z.tu, z.den]]);
    const gioiHan = (l) => { const s = [...new Set(pm.map((m) => t.gh[m + '|' + l]).filter(Boolean).map((z) => (z.ghd != null && z.ght != null ? `${pa(z.ghd)}–${pa(z.ght)}` : '')).filter(Boolean))]; return s.length === 1 ? s[0] + (l === 'T' ? ' °C' : '%') : ''; };
    const gT = gioiHan('T'), gH = gioiHan('RH');
    const xep = (l, nguong) => pm.filter((m) => V[l + m] != null && V[l + m] < nguong).sort((a, b) => V[l + a] - V[l + b]);
    const chieu = (l, ds, c1, c2) => { const c = ds.map((m) => ta(l, kN, m, null, 'cao') > ta(l, kN, m, null, 'thap')); return c.every(Boolean) ? c1 : c.every((z) => !z) ? c2 : ''; };
    const tx = xep('T', 90), hx = xep('RH', 50);
    const cT = tx.length ? `Yếu nhất: ${tx.slice(0, 3).map((m) => `${m} (${pc(V['T' + m])})`).join(', ')}${chieu('T', tx.slice(0, 3), ', chủ yếu do nóng hơn giới hạn', ', chủ yếu do lạnh hơn giới hạn')}.` : 'Mọi phòng đều đạt từ 90%.';
    const cH = hx.length ? `${hx.length} phòng dưới 50%: ${hx.join(', ')}${chieu('RH', hx, ', chủ yếu do ẩm hơn giới hạn', ', chủ yếu do khô hơn giới hạn')}.` : 'Không phòng nào dưới 50%.';
    const the = (a, v, v0, c) => `<td class="cot" width="50%" style="padding:0;border:1px solid ${VIEN};background:${NEN};vertical-align:top;"><div style="padding:16px;"><div style="font-size:13px;color:${PHU};">${a}</div><div style="font-size:26px;font-weight:700;line-height:1.3;color:${mau(v)};">${pc(v)}</div><div class="n">${v0 == null ? 'Chưa có ' + ktr : `${tr} ${pc(v0)} (${dau(v - v0)} điểm)`}</div><div style="font-size:14px;line-height:1.5;color:${MUC};margin-top:5px;">${c}</div></div></td>`;
    // Phòng đổi mạnh nhất giữa hai tháng gần nhất.
    const h2 = thang ? [kTr, kN] : t.thangCon.slice(-2).map((z) => [z.tu, z.den]), bd = [];
    if (h2.length === 2) ['T', 'RH'].forEach((l) => pm.forEach((m) => { const a = ta(l, h2[0], m), b = ta(l, h2[1], m); if (a != null && b != null) bd.push({ l, m, a, b, k: b - a }); }));
    bd.sort((a, b) => a.k - b.k);
    const lt = { T: 'nhiệt độ', RH: 'độ ẩm' }, sT = h2.map((z) => 'tháng ' + Number(z[0].slice(5, 7))), y3 = [];
    const g = bd[0], l1 = bd[bd.length - 1];
    if (g && g.k <= -10) y3.push(`<b>${g.m} kém đi rõ về ${lt[g.l]}.</b> Tỷ lệ đạt từ ${pc(g.a)} trong ${sT[0]} xuống ${pc(g.b)} trong ${sT[1]}, trung bình ${vn(ta(g.l, h2[1], g.m, null, 'tb'), g.l === 'T' ? 1 : 0)}${g.l === 'T' ? ' °C' : '%'}.`);
    if (l1 && l1.k >= 10) y3.push(`<b>${l1.m} khá lên rõ về ${lt[l1.l]}.</b> Từ ${pc(l1.a)} trong ${sT[0]} lên ${pc(l1.b)} trong ${sT[1]}.`);
    const nhieu = pm.map((m) => [m, [['chênh áp', ma[m] && ma[m].v], ['nhiệt độ', V['T' + m]], ['độ ẩm', V['RH' + m]]].filter((z) => z[1] != null && z[1] < YEU_CAU)]).filter((z) => z[1].length > 1);
    if (nhieu.length) y3.push('<b>Phòng yếu từ hai chỉ tiêu trở lên:</b> ' + nhieu.map(([m, z]) => `${m} (${z.map(([a, v]) => `${a} ${pc(v)}`).join(', ')})`).join('; ') + '.');
    const lcb = String(t.ct.loai_canh_bao || '').toUpperCase().split(/[,;\s]+/);
    if (lcb.includes('DP') && !lcb.includes('T') && !lcb.includes('RH')) y3.push('<b>Chưa có cảnh báo cho hai chỉ tiêu này.</b> Hệ thống hiện chỉ gửi cảnh báo chênh áp, nên nhiệt độ và độ ẩm chỉ được xem qua báo cáo.');
    const kH = [...new Set(t.TA.filter((y) => y.ngay >= t.tu && y.l === 'RH').map((y) => y.khu))].sort(), yH = kH.map((z) => [z, ta('RH', kN, null, z)]).sort((a, b) => a[1] - b[1])[0];
    const tieuH = tH >= YEU_CAU ? 'độ ẩm đạt mức yêu cầu' : yH[1] < 50 ? `độ ẩm khu ${yH[0]} còn xa yêu cầu` : 'độ ẩm chưa đạt mức yêu cầu';
    const bangT = B + '<tr>' + th('Tỷ lệ đạt (%)') + th(tr, 1) + cotTH.map(([h]) => th(`<span style="white-space:nowrap;">${h}</span>`, 1)).join('') + '</tr>'
      + [['T', 'Nhiệt độ'], ['RH', 'Độ ẩm']].map(([l, a]) => kH.map((z) => { const v0 = ta(l, kTr, null, z); return '<tr>' + td(`${a}, khu&nbsp;${z}`, 0, 1) + td(v0 == null ? '—' : vn(v0), 1, 0, PHU) + cotTH.map(([, q]) => oTL(ta(l, q, null, z))).join('') + '</tr>'; }).join('')).join('') + '</table>';
    const oo = (l, m) => {
      const v = V[l + m]; if (v == null) return td('—', 1) + td('', 1);
      const hg = v >= YEU_CAU ? '' : ta(l, kN, m, null, 'cao') > ta(l, kN, m, null, 'thap') ? 'cao' : 'thấp';
      return td(`<b>${pc(v)}</b>${thayDoi(V0[l + m] == null ? null : v - V0[l + m])}`, 1, 0, mau(v)) + td(`<span style="white-space:nowrap;">${vn(ta(l, kN, m, null, 'tb'))}${l === 'T' ? ' °C' : '%'}</span>${hg ? nho(hg) : ''}`, 1);
    };
    const nn = (m) => Math.min(V['T' + m] == null ? 999 : V['T' + m], V['RH' + m] == null ? 999 : V['RH' + m]), demKhu = {}; hx.forEach((m) => { demKhu[t.khuP[m]] = (demKhu[t.khuP[m]] || 0) + 1; });
    const kNhieu = Object.keys(demKhu).sort((a, b) => demKhu[b] - demKhu[a])[0], tieuP = !hx.length ? 'Nhiệt độ và độ ẩm của từng phòng' : hx.length === 1 ? `${hx[0]} có độ ẩm đạt thấp nhất` : cacKhu.length < 2 ? `${hx.length} phòng có độ ẩm đạt dưới 50%` : demKhu[kNhieu] === hx.length ? `Cả ${hx.length} phòng có độ ẩm đạt dưới 50% đều ở khu ${kNhieu}` : `${demKhu[kNhieu]} trong ${hx.length} phòng có độ ẩm đạt dưới 50% thuộc khu ${kNhieu}`;
    const k = d.kpi_ky_nay || {}, ls = (d.lich_su_ky || []).find((z) => z.thu_tu === 1), chungT = khu ? (ls && ls.khu && ls.khu[khu]) : (ls && ls.tong && ls.tong.ty_le);
    khoiTH = phan('Phần 2. Nhiệt độ và độ ẩm', 'xem nhanh')
      + hang(muc('Sơ bộ', `Nhiệt độ ${tT >= 90 ? 'cơ bản đạt' : tT >= YEU_CAU ? 'đạt mức yêu cầu' : 'chưa đạt mức yêu cầu'}, ${tieuH}`, `${pm.length} phòng có đo hai chỉ tiêu này.${gT && gH ? ` Giới hạn: ${gT} và độ ẩm ${gH}.` : ''}`) + T + '<tr>' + the('Nhiệt độ đạt', tT, tT0, cT) + the('Độ ẩm đạt', tH, tH0, cH) + '</tr></table>' + `<div style="font-size:14px;line-height:1.6;color:${MUC};margin:16px 0 21px;">${dong(y3)}</div>` + bangT)
      + hang(muc('Từng phòng', tieuP) + B + '<tr>' + th('Phòng') + th('Nhiệt độ đạt', 1) + th('Trung bình', 1) + th('Độ ẩm đạt', 1) + th('Trung bình', 1) + '</tr>' + pm.sort((a, b) => nn(a) - nn(b)).map((m) => '<tr>' + td(`<b>${m}</b>` + (t.ten[m] && t.ten[m] !== m ? nho(esc(t.ten[m])) : '')) + oo('T', m) + oo('RH', m) + '</tr>').join('') + '</table>'
        + duoi(`Dưới tỷ lệ đạt: số điểm thay đổi so với ${ktr}. Dưới trung bình: “cao” hoặc “thấp” là phía ra ngoài giới hạn nhiều hơn, chỉ ghi khi dưới 80%.`)
        + (k.ty_le_tuan_thu == null ? '' : `<div style="font-size:14px;line-height:1.6;color:${MUC};margin-top:13px;"><b>Gộp cả ba chỉ tiêu:</b> ${khu ? 'cả khu ' + esc(khu) : 'toàn nhà máy'} đạt ${pc(k.ty_le_tuan_thu)}${chungT == null ? '' : `, ${ktr} ${pc(chungT)}`}.</div>`));
  }

  // ---- Cuối thư
  const phu = (d.do_tin_cay_du_lieu || {}).do_phu_pct, link = cfg.link_dashboard;
  const ghi = `<div style="font-size:13px;line-height:1.65;color:${PHU};"><b style="color:${DAM};">Cách đọc số liệu.</b> Tỷ lệ đạt chênh áp bằng số điểm đo ${chiThap ? 'từ mức tối thiểu trở lên' : 'trong giới hạn'} chia tổng số điểm đo. Nhiệt độ, độ ẩm và tỷ lệ gộp ba chỉ tiêu tính cả hai phía giới hạn; tỷ lệ gộp tính trên ${(d.kpi_ky_nay || {}).tong_phong_co_du_lieu || d.tat_ca_phong.length} phòng, nên không so trực tiếp được. “Điểm” là điểm phần trăm, tính từ số chưa làm tròn.${phu == null ? '' : ` Số đo có đủ ${pc(phu)} số giờ dự kiến.`}`
    + `<br><br><b style="color:${DAM};">Xem thêm.</b> Bản in chi tiết đính kèm thư này${link ? `; <a href="${esc(link)}" style="color:#2F6690;">bảng tra cứu từng phòng</a>` : ''}. Tỷ lệ đạt ở đầu bản in tính chung nhiệt độ, độ ẩm và chênh áp hai phía của tất cả các phòng, nên khác tỷ lệ chênh áp trong thư này. Thư do hệ thống BMS tự động lập${cfg.phat_hanh ? ' lúc ' + esc(cfg.phat_hanh) : ''}.</div>`;
  const cuoiKy = congNgay(t.den, 1).slice(8) === '01' ? '' : ' · Số liệu tạm tính';
  const than = `<tr><td class="le" style="background:${DAM};padding:26px 34px;color:#ffffff;"><div style="font-size:13px;color:#BFD3E6;line-height:1.5;">Hệ thống giám sát môi trường BMS</div><div style="font-size:26px;font-weight:700;line-height:1.3;">Báo cáo phòng sạch ${ten}</div><div style="font-size:14px;line-height:1.5;color:#DCE6F0;">Chênh áp, nhiệt độ, độ ẩm · ${nm(t.tu)} đến ${nm(t.den)}/${t.den.slice(0, 4)}${cuoiKy}</div></td></tr>`
    + hang(mo) + phan('Phần 1. Chênh áp phòng theo dõi', 'trọng tâm') + [khoiCB, khoiViec, khoiDoi, khoiDB, khoiPhong, khoiKhu, khoiPH].filter(Boolean).map((z) => hang(z)).join('') + khoiTH + hang(ghi, NEN);
  const css = `.d{font-size:14px;line-height:1.45;color:${MUC};padding:9px 8px;border-bottom:1px solid ${VIEN};vertical-align:top;}.h{font-size:13px;line-height:1.35;color:${PHU};padding:6px 8px;border-bottom:2px solid ${DAM};vertical-align:bottom;}.n{font-size:13px;font-weight:400;color:${PHU};line-height:1.45;}.c{height:22px;font-size:1px;line-height:1px;border:1px solid #ffffff;}@media only screen and (max-width:600px){.le{padding:21px 13px !important;}.cot{display:block !important;width:auto !important;padding:0 0 13px !important;}.kpi{display:inline-block !important;width:50% !important;box-sizing:border-box !important;min-height:128px;}.o{padding-left:3px !important;padding-right:3px !important;}.an{display:none !important;}}`;
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><title>Báo cáo phòng sạch ${ten}</title><style>${css}</style></head><body style="margin:0;padding:0;background:#E6ECF2;${FF}"><div style="display:none;max-height:0;overflow:hidden;">Chênh áp ${pc(dp)}, ${dat ? 'đạt' : 'chưa đạt'}. ${sc.tong} cảnh báo, IPC phản hồi ${pc(R.IPC.rate_pct)}.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${FF}"><tr><td align="center" style="padding:21px 0;"><!--[if mso]><table width="720"><tr><td><![endif]--><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:720px;background:#ffffff;${FF}text-align:left;">${than}</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}

module.exports = { nguonThayDoi, rapThu, tinh, tenKy };

});
__dinh_nghia("tieu-de-ty-le", function (module, require) {
'use strict';

function tenBaoCao(ky) {
  const ten = { TUAN: 'tuần', THANG: 'tháng', QUY: 'quý' }[String(ky).toUpperCase()];
  if (!ten) throw new Error('INVALID_REPORT_PERIOD');
  return 'Báo cáo BMS-Báo cáo ' + ten;
}

function tyLe(ct) {
  const rows = ct.xep_hang || [];
  const hopLe = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  if (!hopLe(ct.tong_gio_do) || ct.tong_gio_do === 0 || !rows.length
      || rows.length !== ct.so_phong_do
      || new Set(rows.map(r => r.ma_phong)).size !== rows.length
      || rows.some(r => !r.ma_phong || !hopLe(r.gio_do))
      || Math.abs(rows.reduce((s, r) => s + r.gio_do, 0) - ct.tong_gio_do) > 0.001) return null;
  let ngoai = ct.tong_gio_lech;
  if (ct.hai_huong && ct.hai_huong.nguoc) {
    if (!hopLe(ct.tong_gio_duoi) || !hopLe(ct.tong_gio_tren)) return null;
    ngoai = ct.tong_gio_duoi + ct.tong_gio_tren;
  }
  if (!hopLe(ngoai) || ngoai > ct.tong_gio_do) return null;
  const phanMuoi = Math.round(1000 * ngoai / ct.tong_gio_do);
  return { trong: (1000 - phanMuoi) / 10, ngoai: phanMuoi / 10 };
}

function tyLeDuLieu(d, loai, L) {
  const rows = ((d.chi_so_cam_bien || {})[loai] || {}).top_phong || [];
  const chuoi = L.bocChuoiCamBien(d)[loai] || {};
  const ok = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  if (!rows.length || rows.length !== Object.keys(chuoi).length
      || rows.some(r => !chuoi[r.ma_phong] || !ok(r.gio_lech)
        || (loai !== 'T' && !ok(r.gio_lech_nguoc)))) return null;
  return tyLe(L.tongHopChiTieu(d, loai));
}

function tyLeTheoKhu(d, loai, khu, L) {
  const raw = ((d.chi_so_cam_bien || {})[loai] || {}).top_phong || [];
  const khuPhong = {};
  raw.forEach(r => { if (r.khu_vuc) khuPhong[r.ma_phong] = r.khu_vuc; });
  (d.tat_ca_phong || []).forEach(p => { if (p.khu_vuc) khuPhong[p.ma_phong] = p.khu_vuc; });
  const cungKhu = ma => khuPhong[ma] === khu;
  const chuoi = {};
  Object.entries(d.chuoi_cam_bien || {}).forEach(([key, value]) => {
    const [ma, type] = key.split('|');
    if (type === loai && cungKhu(ma)) chuoi[key] = value;
  });
  const scoped = Object.assign({}, d, {
    tat_ca_phong: (d.tat_ca_phong || []).filter(p => cungKhu(p.ma_phong)),
    chuoi_cam_bien: chuoi,
    chi_so_cam_bien: { [loai]: Object.assign({}, (d.chi_so_cam_bien || {})[loai], {
      top_phong: raw.filter(r => cungKhu(r.ma_phong))
    }) }
  });
  return tyLeDuLieu(scoped, loai, L);
}

function chuTyLe(p) {
  const fmt = x => x.toFixed(1).replace('.', ',') + '%';
  return p ? 'Trong ' + fmt(p.trong) + ' · Ngoài ' + fmt(p.ngoai) : 'Trong — · Ngoài —';
}

function svgKhu(rows, L, hai) {
  if (!rows.length) return '';
  const W = 780, step = 44, top = 24, H = top + rows.length * step + 4;
  const left = 200, mid = 390, half = 128;
  const pct = (r, key) => r.tong_gio_do > 0 ? 100 * (r[key] || 0) / r.tong_gio_do : 0;
  const values = r => hai ? [pct(r,'tong_gio_duoi'),pct(r,'tong_gio_tren')] : [0,pct(r,'tong_gio_lech')];
  const max = Math.max(1,...rows.filter(r=>r.bms_ty_le).flatMap(values));
  const fmt = v => v.toFixed(1).replace('.', ',') + '%';
  let s = hai
    ? '<text x="382" y="12" text-anchor="end" class="svg-nhan-duoi">← tụt dưới giới hạn dưới</text><text x="398" y="12" class="svg-nhan-tren">vượt trên giới hạn trên →</text>'
    : '<text x="398" y="12" class="svg-nhan">Ngoài khoảng (gộp hai phía)</text>';
  s += '<line x1="390" x2="390" y1="20" y2="'+(H-4)+'" stroke="#94a3b8"/>';
  rows.forEach((r,i) => {
    const [duoi,tren] = values(r), y=top+i*step;
    const nhan='Khu '+r.khu, p=r.bms_ty_le;
    s += '<g data-bms-compact="1" data-bms-khu="'+L.esc(r.khu)+'" data-bms-loai="'+L.esc(r.bms_loai)+'">'
      + '<title>'+L.esc(nhan)+' — '+L.esc(chuTyLe(p).replace('Trong ', 'Trong khoảng ').replace('Ngoài ', 'Ngoài khoảng '))
      + (p ? '; '+L.soVN(r.tong_gio_do,0)+' giờ có số đo; dưới '+L.soVN(r.tong_gio_duoi||0,1)+' giờ, trên '+L.soVN(r.tong_gio_tren||0,1)+' giờ' : '; Chưa đủ dữ liệu')+'</title>'
      + '<text x="0" y="'+(y+14)+'" class="svg-hang">'+L.esc(nhan)+'</text>'
      + '<text x="0" y="'+(y+30)+'" style="font:11px Arial,sans-serif;fill:#475569">'+L.esc(chuTyLe(p))+'</text>';
    if (!p) {
      s += '<text x="530" y="'+(y+14)+'" class="svg-nhan">Chưa đủ dữ liệu</text></g>';
      return;
    }
    if(hai) s += '<text x="'+(left+48)+'" y="'+(y+14)+'" text-anchor="end" class="svg-nhan">'+fmt(duoi)+'</text>'
      + '<rect x="'+(mid-duoi/max*half)+'" y="'+(y+3)+'" width="'+(duoi/max*half)+'" height="13" rx="2" fill="'+L.MAU.lechDuoi+'"/>';
    s += '<rect x="390" y="'+(y+3)+'" width="'+(tren/max*half)+'" height="13" rx="2" fill="'+L.MAU.lechTren+'"/>'
      + '<text x="530" y="'+(y+14)+'" class="svg-nhan">'+fmt(tren)+'</text>'
      + '<text x="780" y="'+(y+14)+'" text-anchor="end" class="svg-hang">'+r.so_phong_dat+'/'+r.so_phong+' đạt'
      + (r.so_con_lech?' · '+r.so_con_lech+' ngoài giới hạn':'')+'</text></g>';
  });
  return '<svg viewBox="0 0 '+W+' '+H+'" class="bieu-do" role="img" aria-label="Tỷ lệ trong và ngoài khoảng theo khu; chi tiết hai phía">'+s+'</svg>';
}

function apDung(B) {
  if (B.tieuDeTyLeVersion === 3) return B;
  if (B.tieuDeTyLeVersion) throw new Error('REPORT_EXTENSION_VERSION_MISMATCH');
  const rap = B.rapTatCa;
  B.rapTatCa = function (d, duBao, cfg) {
    const ten = tenBaoCao(d.ky);
    const c = Object.assign({}, cfg, { tieu_de: ten, tieu_de_email: ten, nhan_ky: ten.replace('Báo cáo BMS-Báo cáo ', '') });
    const L=B.L, gom=L.gomChiTieuTheoCap, hai=L.svgThanhHaiChieu, mot=L.svgSoSanhCap;
    const khuRieng=c.khu?String(c.khu).toUpperCase():null;
    const cache={};
    const lay=(loai,khu)=>{
      const key=loai+'|'+khu;
      if(!Object.prototype.hasOwnProperty.call(cache,key))cache[key]=tyLeTheoKhu(d,loai,khu,L);
      return cache[key];
    };
    L.gomChiTieuTheoCap=function(ct){
      const result=gom(ct);
      result.khu=result.khu.map(r=>Object.assign({},r,{bms_loai:ct.loai,bms_ty_le:lay(ct.loai,r.khu)}));
      return result;
    };
    const isKhu=rows=>rows&&rows.length&&rows.every(r=>r.bms_loai);
    const scope=rows=>rows.filter(r=>!khuRieng||r.khu===khuRieng);
    L.svgThanhHaiChieu=function(rows,...args){return isKhu(rows)?svgKhu(scope(rows),L,true):hai(rows,...args);};
    L.svgSoSanhCap=function(rows,...args){return isKhu(rows)?svgKhu(scope(rows),L,false):mot(rows,...args);};
    let kq;
    try { kq=rap(d,duBao,c); }
    finally { L.gomChiTieuTheoCap=gom;L.svgThanhHaiChieu=hai;L.svgSoSanhCap=mot; }
    const tenLoai={'chênh áp':'DP','nhiệt độ':'T','độ ẩm':'RH'};
    const pattern=/(Khu (C1|C4|Q2)<\/div>)(<div style="[^"]*">)([0-9]+\/[0-9]+ phòng đạt (chênh áp|nhiệt độ|độ ẩm))(<\/div>)/g;
    kq.email_html=kq.email_html.replace('>Báo cáo '+c.nhan_ky+'</div>', '>'+L.esc(ten)+'</div>');
    kq.email_html=kq.email_html.replace(pattern,(full,title,khu,open,count,loai,close)=>{
      if(khuRieng&&khu!==khuRieng)return full;
      const p=lay(tenLoai[loai],khu);
      return title+'<div data-bms-compact="1" data-bms-khu="'+khu+'" data-bms-loai="'+tenLoai[loai]
        +'" title="Trong khoảng / Ngoài khoảng; tính trên thời gian có số đo" style="font-size:12px;color:#475569;line-height:1.4;margin-top:3px;">'
        +L.esc(chuTyLe(p))+'</div>'+open+count+close;
    });
    if(khuRieng) {
      for(const [loai,so] of [['DP',3],['T',4],['RH',5]]){
        const re=new RegExp('(<section[^>]*id="muc-'+so+'"[^>]*><h2>[\\s\\S]*?<\\/h2>)');
        kq.bao_cao_html=kq.bao_cao_html.replace(re,'$1<p data-bms-compact="1" data-bms-khu="'+L.esc(khuRieng)+'" data-bms-loai="'+loai+'" class="mota">Khu '+L.esc(khuRieng)+' · '+L.esc(chuTyLe(lay(loai,khuRieng)))+'</p>');
      }
    }
    return kq;
  };
  B.tieuDeTyLeVersion = 3;
  return B;
}

module.exports = { tenBaoCao, tyLe, tyLeDuLieu, tyLeTheoKhu, chuTyLe, svgKhu, apDung };

});

  var L = __require('bao-cao-loi');
  var R = __require('rap-bao-cao.node');
  var D = __require('dashboard.node');
  var E = __require('email.node');
  var TQ = __require('thu-thang-quy');

  /* Một cửa duy nhất cho node n8n: nhận dữ liệu kỳ + dự báo + cấu hình,
   * trả cả ba đầu ra cùng phần tóm tắt cho tiêu đề thư. */
  function rapTatCa(d, duBao, cfg) {
    cfg = cfg || {};
    var nhanDinh = cfg.nhan_dinh || null;
    var cauHinh = Object.assign({}, cfg, { nhan_dinh: nhanDinh });
    var cap = L.phanCap(d);
    var k = d.kpi_ky_nay || {};
    // Thư tháng/quý (26/12/2026): node n8n đưa d.chi_tiet_chenh_ap thì dùng mẫu mới. Mẫu mới lỗi thì
    // vẫn gửi mẫu cũ để không mất báo cáo, kèm một dòng báo lỗi ở đầu thư và loi_thu_moi trong tóm tắt.
    var thu = null, loiThuMoi = null;
    if (d.chi_tiet_chenh_ap) {
      try { thu = TQ.rapThu(d, cauHinh); }
      catch (e) { loiThuMoi = String((e && e.message) || e); console.error('THU_THANG_QUY', e); }
    }
    if (!thu) thu = E.rapEmail(d, duBao, cauHinh);
    if (loiThuMoi) thu = thu.replace(/(<body[^>]*>)/, function (m) {
      return m + '<div style="font-family:Arial,sans-serif;font-size:14px;padding:13px;background:#FCEFED;color:#B42318;">'
        + 'Mẫu thư mới bị lỗi nên thư này dùng mẫu cũ. Lỗi: ' + L.esc(loiThuMoi) + '</div>';
    });
    return {
      bao_cao_html: R.rapBaoCao(d, duBao, cauHinh),
      dashboard_html: D.rapDashboard(d, duBao, cauHinh),
      email_html: thu,
      tom_tat: {
        ty_le_tuan_thu: k.ty_le_tuan_thu,
        so_phong_xu_ly: cap.capA_tong,
        loi_thu_moi: loiThuMoi,
        so_gio_nghiem_trong: k.so_gio_critical,
        su_co_ngoai_ky: (cap.suCoNgoaiKy || []).length
      }
    };
  }

  return __require('tieu-de-ty-le').apDung({ rapTatCa: rapTatCa, locPhatHien: R.locPhatHien,
           L: L, rapBaoCao: R.rapBaoCao, rapDashboard: D.rapDashboard, rapEmail: E.rapEmail, tenKyThu: TQ.tenKy });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = BO_RAP;
