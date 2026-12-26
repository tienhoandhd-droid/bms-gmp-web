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
