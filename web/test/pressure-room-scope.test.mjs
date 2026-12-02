import test from 'node:test';
import assert from 'node:assert/strict';
import { phongTrongPhamViMail, locPhongChenhAp } from '../src/features/pressure/pressureRoomScope.js';

const config = { canh_bao_khu_vuc: 'C1,Q2', canh_bao_muc_uu_tien: 'P1,P2', canh_bao_loai_cam_bien: 'DP' };
test('mail scope includes priority and exceptional P3 rooms, but area gate applies to both', () => {
  for (const [room, want] of [
    [{ khu_vuc: 'C1', muc_uu_tien: 'P1', kich_hoat: true }, true],
    [{ khu_vuc: 'Q2', muc_uu_tien: 'P3', kich_hoat: true, canh_bao_bat_buoc: true }, true],
    [{ khu_vuc: 'C1', muc_uu_tien: 'P3', kich_hoat: true }, false],
    [{ khu_vuc: 'C4', muc_uu_tien: 'P1', kich_hoat: true, canh_bao_bat_buoc: true }, false],
    [{ khu_vuc: 'Q2', muc_uu_tien: 'P1', kich_hoat: false }, false],
  ]) assert.equal(phongTrongPhamViMail(room, config), want);
});
test('DP sensor gate and SQL defaults are respected', () => {
  const room = { khu_vuc: 'C4', muc_uu_tien: 'P2', kich_hoat: true };
  assert.equal(phongTrongPhamViMail(room, {}), true);
  assert.equal(phongTrongPhamViMail(room, { canh_bao_loai_cam_bien: 'RH,T' }), false);
  assert.equal(phongTrongPhamViMail(room, { canh_bao_loai_cam_bien: ' dp, RH ', canh_bao_khu_vuc: '' }), true);
  assert.equal(phongTrongPhamViMail(room, { canh_bao_loai_cam_bien: 'ALL,RH' }), false);
  assert.equal(phongTrongPhamViMail(room, { canh_bao_khu_vuc: 'ALL,C1' }), false);
});
const rows = [
  { maPhong: 'C1.A', khuVuc: 'C1', ahu: 'A', dat: true },
  { maPhong: 'C1.B', khuVuc: 'C1', ahu: 'B', coDuLieu: false },
  { maPhong: 'Q2.A', khuVuc: 'Q2', ahu: 'A', dat: false },
];
test('followed rooms include passing and missing-data rooms; intersect area, AHU and account access', () => {
  const opts = { phamVi: 'THEO_DOI', phongTheoDoi: ['C1.A', 'C1.B', 'Q2.A'], khuChoPhep: ['C1'] };
  assert.deepEqual(locPhongChenhAp(rows, opts).map(r => r.maPhong), ['C1.A', 'C1.B']);
  assert.deepEqual(locPhongChenhAp(rows, { ...opts, ahu: 'B' }).map(r => r.maPhong), ['C1.B']);
  assert.deepEqual(locPhongChenhAp(rows, { ...opts, khu: 'Q2' }), []);
  assert.deepEqual(locPhongChenhAp(rows, { phamVi: 'THEO_DOI', phongTheoDoi: null }), []);
  assert.deepEqual(locPhongChenhAp(rows, { khuChoPhep: [] }), []);
  assert.equal(locPhongChenhAp(rows).length, 3);
});
