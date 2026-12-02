import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixtureId = resolve(root, '__bms-header-pressure.jsx');
const fixture = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import AppHeader from '/src/components/layout/AppHeader.jsx';
import Pressure from '/src/features/pressure/ChenhApTheoAhu.jsx';
import SystemHealthStrip from '/src/components/status/SystemHealthStrip.jsx';
import DesktopSidebar from '/src/components/navigation/DesktopSidebar.jsx';
import TimKiemChung from '/src/components/navigation/TimKiemChung.jsx';
import '/src/index.css';
import '/src/theme/product.css';
window.calls = { theme: 0, password: 0, logout: 0, back: 0, print: 0, search: 0 };
const user = { name: 'Nguyễn Văn Kiểm Soát Chất Lượng Phòng Sạch', role: 'QA' };
createRoot(document.getElementById('root')).render(<div className="bms-app lg:flex"><DesktopSidebar tab="recent" role="QA" setTab={()=>{}} /><div className="bms-workspace relative flex-1 min-w-0 mx-auto">
  <AppHeader title="Chênh áp" context="Giám sát" user={user} roleLabel="Quản lý chất lượng" theme="light"
    onBack={() => window.calls.back++}
    tools={<><TimKiemChung trang={[{k:'recent',label:'Chênh áp'}]} phong={[]} suCo={[]} onChon={() => window.calls.search++} /><button type="button" className="bms-icon-button" aria-label="In trang đang xem" onClick={() => window.calls.print++}>In</button></>}
    onToggleTheme={() => window.calls.theme++} onPassword={() => window.calls.password++} onLogout={() => window.calls.logout++}
    status={<SystemHealthStrip inline isLive matNguon capNhatLuc={new Date().toISOString()} sucKhoe={{maTrangThai:'BMS_SOURCE_EMPTY'}} />}
    health={<div className="rounded-xl px-3 py-2 bg-surface text-danger">Mất nguồn · 25 phút</div>} />
  <main className="mt-5"><Pressure isLive /></main>
</div></div>);
`;
const api = `
const sequence = Array.from({length:8},(_,i)=>({t:'10:'+String(i*5).padStart(2,'0'),v:15}));
const rows = [
 {maPhong:'C1.IN_MAIL',tenPhong:'Phòng được cảnh báo mail',khuVuc:'C1',ahu:'AHU1',uuTien:'P1',giaTri:15,ghDuoi:10,ghTren:30,donVi:'Pa',dat:true,coDuLieu:true,chuoi:sequence},
 {maPhong:'C1.OTHER',tenPhong:'Phòng ngoài danh sách mail',khuVuc:'C1',ahu:'AHU1',uuTien:'P3',giaTri:15,ghDuoi:10,ghTren:30,donVi:'Pa',dat:true,coDuLieu:true,chuoi:sequence},
 {maPhong:'Q2.SPECIAL',tenPhong:'Phòng đặc cách',khuVuc:'Q2',ahu:'AHU2',uuTien:'P3',giaTri:null,ghDuoi:10,ghTren:30,donVi:'Pa',dat:null,coDuLieu:false,chuoi:[]}
];
export const layChenhApTheoAhu = async () => ({rows,error:null});
export const layPhongTheoDoiChenhAp = async () => ({phong:['C1.IN_MAIL','Q2.SPECIAL'],error:null});
export const layCamBienDungHinh = async () => ({rows:[],error:null});
export const capNhatPhut8h = async () => ({ok:true});
export const chamNguoiXemChenhAp = async () => ({ok:true});
export const dungXemChenhAp = async () => ({ok:true});
export const dangKyRealtimeChenhAp = () => () => {};
`;

test('header stays aligned with long identity/status and pressure filters change the displayed rooms', async t => {
  // Các test browser chạy song song với fixture khác có cùng root; không dùng
  // chung cache tối ưu dependency hoặc cổng mặc định của Vite.
  const cacheDir = await mkdtemp(join(tmpdir(),'bms-header-pressure-'));
  t.after(() => rm(cacheDir,{recursive:true,force:true}));
  const server = await createServer({ root, cacheDir, server:{host:'127.0.0.1',port:0}, logLevel:'error', appType:'custom', plugins:[{
    name:'header-pressure-fixture', enforce:'pre',
    resolveId(id) { if (id === '/__bms-header-pressure.jsx') return fixtureId; },
    load(id) {
      if (id === fixtureId) return fixture;
      if (id.endsWith('/src/lib/supabaseData.js')) return api;
    },
    configureServer(s) {
      s.middlewares.use(async (req,res,next) => {
        if (req.url !== '/__layout') return next();
        res.setHeader('Content-Type','text/html');
        res.end(await s.transformIndexHtml('/__layout', '<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__bms-header-pressure.jsx"></script></body></html>'));
      });
    },
  }] });
  let browser;
  t.after(async () => { await browser?.close(); await server.close(); });
  await server.listen();
  browser = await puppeteer.launch({ headless:true, args:['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const networkErrors = [];
  page.on('requestfailed', req => networkErrors.push(`${new URL(req.url()).pathname}: ${req.failure()?.errorText}`));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__layout`);
  await page.waitForSelector('header h1', {timeout:15000}).catch(e => { throw new Error(`${e.message}; runtime: ${errors.join('; ')}; requests: ${networkErrors.join('; ')}`); });
  await page.waitForFunction(() => document.body.innerText.includes('C1.OTHER'));
  const artifacts = resolve(root, '../output/playwright');
  mkdirSync(artifacts, {recursive:true});
  for (const theme of ['light','dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme=theme, theme);
    await page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})));
    });
    for (const width of [1440,1280,1024,768,640,390,320]) {
      await page.setViewport({width,height:960});
      const layout = await page.evaluate(() => {
        const rect = el => { const r=el.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height}; };
        const header=document.querySelector('header');
        const title=header.querySelector('h1');
        const controls=[...header.querySelectorAll('.bms-header-actions button')].map(rect);
        const status=header.querySelector('[aria-label="Trạng thái dữ liệu"]');
        return {width:document.documentElement.scrollWidth, title:rect(title),controls,status:status ? rect(status) : null};
      });
      assert.ok(layout.width<=width, `${theme} ${width}px: tràn ngang ${layout.width}px`);
      assert.ok(layout.status, 'trạng thái phải có vùng riêng, không tranh chỗ với tiêu đề');
      assert.ok(layout.status.top>=Math.max(layout.title.bottom,...layout.controls.map(r=>r.bottom)), `${width}px: trạng thái chen vào hàng chính`);
      assert.ok(layout.controls.every(r=>r.height>=44), 'nút đầu trang phải bấm được trên điện thoại');
      assert.ok(Math.max(...layout.controls.map(r=>r.top))-Math.min(...layout.controls.map(r=>r.top))<=1, `${width}px: nút tài khoản lệch hàng`);
      if (width<=639) {
        const tops=await page.$$eval('[aria-label="Lọc theo khu vực"] button', nodes=>nodes.map(n=>n.getBoundingClientRect().top));
        assert.ok(Math.max(...tops)-Math.min(...tops)<=1, `${width}px: bộ chọn khu xuống dòng không đều`);
      }
      if ([1440,390].includes(width)) await page.screenshot({path:resolve(artifacts,`header-pressure-${theme}-${width}.png`),fullPage:true});
    }
  }
  await page.setViewport({width:1440,height:960});
  const clickText = text => page.evaluate(text => [...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(text)).click(), text);
  await clickText('Phòng theo dõi');
  await page.waitForFunction(()=>!document.body.innerText.includes('C1.OTHER'));
  assert.ok(await page.evaluate(()=>document.body.innerText.includes('C1.IN_MAIL') && document.body.innerText.includes('Q2.SPECIAL')));
  await page.select('select[aria-label="Lọc theo AHU"]','Q2|AHU2');
  await page.waitForFunction(()=>!document.body.innerText.includes('C1.IN_MAIL'));
  assert.ok(await page.evaluate(()=>document.body.innerText.includes('Q2.SPECIAL')));
  assert.equal(await page.evaluate(()=>document.body.innerText.includes('Không có phòng nào dưới giới hạn')),false,'không có chuỗi số đo thì không được kết luận diễn biến đạt');
  await clickText('Tất cả khu');
  await clickText('Toàn bộ phòng');
  await page.waitForFunction(()=>document.body.innerText.includes('C1.OTHER'));
  for (const label of ['Chuyển sang giao diện tối','Đổi mật khẩu','Đăng xuất','Quay lại trang trước','In trang đang xem']) await page.click('header button[aria-label="'+label+'"]');
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
  await page.type('header input[role="combobox"]','Chênh áp');
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>window.calls), {theme:1,password:1,logout:1,back:1,print:1,search:1});
  assert.deepEqual(errors,[]);
});
