'use strict';
/* Đóng gói bốn tệp thành MỘT tệp tự chứa để dán vào node Code của n8n.
 * Node Code không require() được tệp ngoài, nên mỗi tệp được bọc trong một
 * hàm nhận (module, require) — một CommonJS thu nhỏ. Chạy: node dong-goi.js */
const fs = require('fs');

function boc(ten, duongDan) {
  const code = fs.readFileSync(duongDan, 'utf8');
  return '__dinh_nghia(' + JSON.stringify(ten) + ', function (module, require) {\n'
    + code + '\n});\n';
}

const dau = `'use strict';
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
    ten = ten.replace(/^\\.\\//, '').replace(/\\.js$/, '');
    if (__san[ten]) return __san[ten].exports;
    var m = { exports: {} };
    __san[ten] = m;
    __kho[ten](m, __require);
    return m.exports;
  }
`;

const duoi = `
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
`;

const ra = dau
  + boc('bao-cao-loi', 'bao-cao-loi.js')
  + boc('bieu-do-thu', 'bieu-do-thu.js')
  + boc('chenh-ap-phong-theo-doi', 'chenh-ap-phong-theo-doi.js')
  + boc('phan-hoi-bo-phan', 'phan-hoi-bo-phan.js')
  + boc('bien-dong-phong-theo-doi', 'bien-dong-phong-theo-doi.js')
  + boc('xu-huong-ky', 'xu-huong-ky.js')
  + boc('rap-bao-cao.node', 'rap-bao-cao.node.js')
  + boc('dashboard.node', 'dashboard.node.js')
  + boc('email.node', 'email.node.js')
  + boc('thu-thang-quy', 'thu-thang-quy.js')
  + boc('tieu-de-ty-le', 'tieu-de-ty-le.js')
  + duoi;
fs.writeFileSync('bo-rap-v3.bundle.js', ra, 'utf8');
console.log('bo-rap-v3.bundle.js: ' + Math.round(ra.length / 1024) + ' KB');
