// Cùng luật với trong_pham_vi_canh_bao(text,text,text): cổng DP, khu,
// rồi mức ưu tiên hoặc phòng đặc cách. Không phụ thuộc trạng thái số đo.
export function phongTrongPhamViMail(room, config) {
  const value = (key, fallback) => String(config[key] || fallback).replace(/ /g, '');
  const sensors = value('canh_bao_loai_cam_bien', 'ALL');
  const areas = value('canh_bao_khu_vuc', 'ALL');
  const priorities = value('canh_bao_muc_uu_tien', 'P1,P2').split(',');
  return room.kich_hoat === true
    && (sensors === 'ALL' || sensors === '' || sensors.toUpperCase().split(',').includes('DP'))
    && (areas === 'ALL' || areas === '' || areas.split(',').includes(room.khu_vuc))
    && (priorities.includes(room.muc_uu_tien) || room.canh_bao_bat_buoc === true);
}

export function locPhongChenhAp(rows, { phamVi = 'ALL', phongTheoDoi = null, khu = 'ALL', ahu = 'ALL', khuChoPhep = null } = {}) {
  const watched = new Set(phongTheoDoi || []);
  return (rows || []).filter(r => (khuChoPhep === null || khuChoPhep.includes(r.khuVuc))
    && (phamVi === 'ALL' || watched.has(r.maPhong))
    && (khu === 'ALL' || r.khuVuc === khu)
    && (ahu === 'ALL' || r.ahu === ahu));
}
