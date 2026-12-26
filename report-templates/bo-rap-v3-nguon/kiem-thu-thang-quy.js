'use strict';
/* Kiểm thư tháng/quý bằng số liệu GIẢ (không có số thật). Chạy: node dong-goi.js && node kiem-thu-thang-quy.js */
const assert = require('assert');
const { rapThu, tenKy } = require('./thu-thang-quy.js');
const B = require('./bo-rap-v3.bundle.js');
const chu = (h) => h.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const ngayThu = (i) => new Date(Date.UTC(2027, 1, 1 + i)).toISOString().slice(0, 10); // tháng 02/2027, 28 ngày
// tile(phong, tuan) → số điểm KHÔNG đạt trên 100
function gia(kd, sua) {
  const P = [['X1.A', 'C1'], ['X1.B', 'C1'], ['X4.A', 'C4']], ngay = [], tuan = [];
  for (let i = 0; i < 28; i++) P.forEach(([m]) => ngay.push([m, ngayThu(i), 100, kd(m, Math.floor(i / 7)), 0, 1200]));
  for (let w = 0; w < 4; w++) { const diem = {}; P.forEach(([m]) => { diem[m] = [700, 700 - 7 * kd(m, w)]; }); tuan.push({ tu: ngayThu(7 * w), den: ngayThu(7 * w + 6), diem }); }
  const diem = {}, tr = {}, gh = {}; P.forEach(([m]) => { diem[m] = [2800, 2800 - 7 * [0, 1, 2, 3].reduce((t, w) => t + kd(m, w), 0)]; tr[m] = [3100, 2790]; gh[m + '|DP'] = { ghd: 10 }; });
  const r0 = (role) => ({ role, responded: 0, denominator: 0, rate_pct: null }), rows = ['IPC', 'MEP', 'LOT', 'QA'].map(r0);
  const d = { ky: 'THANG', tu_ngay: '2027-02-01', den_ngay: '2027-02-28', kpi_ky_nay: { ty_le_tuan_thu: 90 }, chuoi_cam_bien: gh,
    tat_ca_phong: P.map(([m, k]) => ({ ma_phong: m, ten_phong: 'Phòng <' + m + '>', khu_vuc: k, ahu: 'AHU-' + k })),
    dp_ky_truoc: { tu: '2027-01-01', den: '2027-01-31', diem: tr }, dp_phong_theo_doi: { ky: [{ diem }] },
    xu_huong_chi_tiet: { tuan, thang: [] },
    phan_hoi_khac_phuc: { ky: [{ rows, chi_tiet: [], theo_phong: [], ipc_theo_khu: [], su_co: { tong: 0, khac_phuc: 0, tu_ve_dat: 0, dong_khac: 0, con_mo: 0 } }, { rows }] },
    chi_tiet_chenh_ap: { huong_dp: 'DUOI', loai_canh_bao: 'DP', phong: P.map(([m, khu]) => ({ m, ten: 'Phòng <' + m + '>', khu })), ngay, am_lien_tuc: [], nhiet_am: [], su_co: [], luot_thu: 0 } };
  if (sua) sua(d); return d;
}
const ca = {
  'mọi phòng đạt, không cảnh báo: không bịa việc': () => {
    const s = chu(rapThu(gia(() => 5), {}));
    assert(s.includes('CHÊNH ÁP ĐẠT 95,0%') && s.includes('Kỳ này không có cảnh báo nào được gửi') && s.includes('Cả 3 phòng đều đạt'));
    assert(s.includes('nên khác tỷ lệ chênh áp trong thư này'));
    assert(!s.includes('Việc cần quyết định') && !s.includes('Phần 2.') && !/NaN|undefined|null|Infinity/.test(s));
  },
  'phòng mất chênh áp được gọi đúng tên': () => {
    const s = chu(rapThu(gia((m) => (m === 'X4.A' ? 100 : 5)), {}));
    assert(s.includes('1. X4.A: không giữ được chênh áp') && s.includes('X4.A không có điểm đo nào đạt trong cả kỳ') && s.includes('Khu C4 yếu nhất') && s.includes('Yêu cầu chênh áp từ 10 Pa trở lên.') && !/giới hạn dưới/i.test(s));
  },
  'kém dần bốn tuần, và không báo khi chỉ dao động': () => {
    assert(chu(rapThu(gia((m, w) => (m === 'X1.A' ? [5, 20, 40, 70][w] : 5)), {})).includes('X1.A: kém dần bốn tuần liền'));
    assert(!chu(rapThu(gia((m, w) => (m === 'X1.A' ? [5, 40, 20, 70][w] : 5)), {})).includes('kém dần'));
  },
  'không có kỳ trước': () => {
    const s = chu(rapThu(gia(() => 5, (d) => { d.dp_ky_truoc.diem = {}; }), {}));
    assert(s.includes('chưa có số liệu tháng trước') && !s.includes('Thay đổi đến từ đâu') && !/NaN|undefined/.test(s));
  },
  'tên phòng được thoát ký tự HTML': () => { const h = rapThu(gia(() => 30), {}); assert(!h.includes('Phòng <X') && h.includes('Phòng &lt;X1.A&gt;')); },
  'thiếu dữ liệu thì báo lỗi rõ': () => assert.throws(() => rapThu(gia(() => 5, (d) => { d.xu_huong_chi_tiet = null; }), {}), /thiếu dữ liệu: xu_huong_chi_tiet/),
  'phòng mất chênh áp nhiều ngày rồi khá lại vẫn được nêu': () => {
    const h = (n, w) => gia(() => 5, (d) => { d.chi_tiet_chenh_ap.ngay.filter((z) => z[0] === 'X1.B' && z[1] >= '2027-02-10').slice(0, n).forEach((z) => { z[3] = 97; }); if (w) w(d); });
    const s = chu(rapThu(h(6), {}));
    assert(s.includes('X1.B: chênh áp thấp hơn mức tối thiểu nhiều ngày liền') && s.includes('X1.B chỉ đạt 3,0% trong 6 ngày liền, 10/02 đến 15/02. Năm ngày cuối kỳ đạt 95,0%.'));
    assert(!chu(rapThu(h(2), {})).includes('nhiều ngày liền'), 'hai ngày thì chưa nêu');
    assert(chu(rapThu(h(99), {})).includes('Đến hết kỳ vẫn chưa khá lại'));
    assert(!chu(rapThu(h(6, (d) => { d.chi_tiet_chenh_ap.ngay = d.chi_tiet_chenh_ap.ngay.filter((z) => z[0] !== 'X1.B' || !['2027-02-12', '2027-02-15'].includes(z[1])); }), {})).includes('nhiều ngày liền'), 'ngày không có số đo thì đứt đợt');
  },
  'chỉ gọi tên khu khi cả khu cùng chiều': () => {
    const { nguonThayDoi } = require('./thu-thang-quy.js'), p = (m, khu, gop) => ({ m, khu, gop }), giam = [p('A', 'Q2', -2), p('B', 'Q2', -1), p('C', 'Q2', -0.5)];
    assert.strictEqual(nguonThayDoi(giam, true, giam.concat(p('D', 'Q2', 4))), 'A và B');
    assert.strictEqual(nguonThayDoi(giam, true, giam.concat(p('E', 'C1', 4))), 'khu Q2');
  },
  'tên kỳ': () => { assert.strictEqual(tenKy('QUY', '2026-10-01'), 'quý IV/2026'); assert.strictEqual(tenKy('THANG', '2026-12-01'), 'tháng 12/2026'); assert.strictEqual(B.tenKyThu('QUY', '2027-01-01'), 'quý I/2027'); },
};
let hong = 0;
Object.keys(ca).forEach((k) => { try { ca[k](); console.log('ĐẠT   ' + k); } catch (e) { hong += 1; console.log('HỎNG  ' + k + '\n' + e.stack); } });
console.log(`${Object.keys(ca).length - hong}/${Object.keys(ca).length} đạt`); process.exit(hong ? 1 : 0);
