/* ===== 有機肥業務客戶管理 — 本機儲存，資料不外傳 ===== */
'use strict';

// ---------- 儲存 ----------
const LS = {
  get(k, d){ try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch(e){ return d; } },
  set(k, v){ localStorage.setItem(k, JSON.stringify(v)); }
};
// 名單庫種子（來自 prospects.js，唯讀），使用者狀態存在 overlay
const SEED = window.SEED_DATA || [];
let overlay = LS.get('crm_overlay', {});      // { prospectId: {freq,last,next,note,inter:[],hidden} }
let customers = LS.get('crm_customers', []);   // 我的客戶（含敏感欄位）
let competitors = LS.get('crm_competitors', []); // 競品報價（本機）
let _extraRec = LS.get('crm_extra_records', {}); // 額外行程拜訪紀錄（本機）{ exId:{date,content,tons,photos:[]} }
const saveExtraRec = () => { LS.set('crm_extra_records', _extraRec); markDirty(); };
let _crmDirty = false;               // 自上次雲端備份後資料是否有變更（供離開App時自動備份判斷）
function markDirty(){ _crmDirty = true; }
const saveOverlay = () => { LS.set('crm_overlay', overlay); markDirty(); };
const saveCust = () => { LS.set('crm_customers', customers); markDirty(); };
const saveComp = () => { LS.set('crm_competitors', competitors); markDirty(); };
// 臨時目標客戶（使用者手動新增，只存本機）：併入 SEED，讓名單/地圖/排路線各處自動納入
let customProspects = LS.get('crm_prospects', []);
customProspects.forEach(p=>{ if(p&&p.id&&!SEED.some(s=>s.id===p.id)) SEED.push(p); });
const saveProspects = () => { LS.set('crm_prospects', customProspects); markDirty(); };

// 負責銷售區域（縣市，可複選）— 只存本機，連動戰情地圖
let soldier = LS.get('crm_soldier', {region:[]});
if(!Array.isArray(soldier.region)) soldier.region = [];
const saveSoldier = () => { LS.set('crm_soldier', soldier); markDirty(); };
function getRegions(){ if(!Array.isArray(soldier.region)) soldier.region=[]; return soldier.region; }
function toggleRegion(n){ const a=getRegions(), i=a.indexOf(n); if(i>=0)a.splice(i,1); else a.push(n); saveSoldier(); }
function clearRegions(){ soldier.region=[]; saveSoldier(); }
// 縣市清單（北到南），供地圖與設定共用
function countyNames(){ return window.TW_MAP ? Object.keys(window.TW_MAP.counties).sort((a,b)=>REGION_ORDER.findIndex(x=>normR(a).includes(x))-REGION_ORDER.findIndex(x=>normR(b).includes(x))) : []; }

const CATS = ['農會','合作社','肥料行','有機農戶','競爭對手','驗證機構','友善團體','有機促進區'];
const CUST_TYPES = ['農會','合作社','經銷商','直接農民','其他'];

// 產品報價用：9 項正式品名、性狀、重量、含運、票期
const PRODUCTS = ['碩成508','碩成1號+','碩成2號','碩成2號+','碩成生技1號','碩成果美肥','碩成基肥1號','碩成基肥2號','碩成基肥2號+'];
const FORMS = ['粒狀','粉狀','散粉'];          // 性狀
const WEIGHTS = ['1','20','25','500','1000']; // 規格公斤（粒狀固定20，粉狀/散粉多規格，含小包1kg）
const FREIGHTS = ['含運','不含運'];
const CHECK_PERIODS = ['現金','月結5天','月結15天','月結30天','月結45天','月結60天'];
// 種植 / 用肥（非經銷商通路）
const COMMON_CROPS = ['水稻','蔬菜','果樹','茶','花卉','雜糧','根莖類','菇類','檳榔','其他'];
const AREA_UNITS = ['公頃','甲','分','坪'];
const LOC_TYPES = ['住家','下貨位置','倉庫','田區','其他'];

// 區域（依台灣由北到南排序）
const REGION_ORDER = '基隆 臺北 新北 桃園 新竹 苗栗 臺中 彰化 南投 雲林 嘉義 臺南 高雄 屏東 宜蘭 花蓮 臺東 澎湖 金門 連江'.split(' ');
const normR = s => (s||'').replace(/台/g,'臺');
// 戰情地圖主要戰區（莊政遠主跑：宜蘭、花蓮、嘉義、臺南）— 未設負責區時預設聚焦這四區
const MAP_FOCUS = ['宜蘭縣','花蓮縣','嘉義縣','台南市'];
function regionsSorted(){
  // 只保留有效的台灣縣市（過濾掉名單裡誤填的數字、「全國」等雜訊）
  const set=[...new Set(SEED.map(p=>p.region).filter(Boolean))].filter(r=>countyCore(r));
  return set.sort((a,b)=>{
    const ia=REGION_ORDER.findIndex(x=>normR(a).includes(x));
    const ib=REGION_ORDER.findIndex(x=>normR(b).includes(x));
    return (ia<0?99:ia)-(ib<0?99:ib) || a.localeCompare(b);
  });
}
// 多選區域晶片（不選＝全部）：toggleFn 收到 regionsSorted() 的索引
function regionMultiHTML(selected, toggleFn){
  const regs=regionsSorted();
  if(!regs.length) return `<div class="hint">尚無區域資料</div>`;
  return `<div class="wdays">${regs.map((r,i)=>`<button type="button" class="chip ${selected.includes(r)?'on':''}" onclick="${toggleFn}(${i})">${esc(r)}</button>`).join('')}</div>`;
}
function toggleInArr(arr, r){ if(!r)return; const i=arr.indexOf(r); if(i<0)arr.push(r); else arr.splice(i,1); }
function toggleSmartRegion(i){ syncSmart(); toggleInArr(smartCfg.f.regions, regionsSorted()[i]); renderRoute(); }
function toggleWeekRegion(i){ syncWeek(); toggleInArr(weekCfg.regions, regionsSorted()[i]); renderRoute(); }
function toggleRouteRegion(i){ syncRoute(); toggleInArr(routeCfg.regions, regionsSorted()[i]); renderRoute(); }
function district(addr){
  if(!addr) return '';
  let s=String(addr).replace(/^[0-9０-９]+\s*/,'');
  // 先去掉縣市前綴，避免「縣/市」字混進鄉鎮名（例：新竹縣竹北市→竹北市）
  const ci=s.indexOf('縣');
  if(ci>=0){ s=s.slice(ci+1); }
  else { const mi=s.indexOf('市'); if(mi>=0) s=s.slice(mi+1); }
  // 取開頭的鄉鎮市區（最多3字＋區/鄉/鎮/市）
  const m=s.match(/^[一-龥]{1,3}?[區鄉鎮市]/);
  if(m) return m[0];
  // 後備：全字串掃描，優先取以區/鄉/鎮結尾者
  const all=s.match(/[一-龥]{1,3}[區鄉鎮市]/g);
  if(all) return all.find(x=>/[區鄉鎮]$/.test(x))||all[0];
  return '';
}
// 既有客戶 / 陌生目標客戶：名單中已轉成「我的客戶」者視為既有
const TYPE2CHAN = {'經銷商':'肥料行','直接農民':'有機農戶','農會':'農會','合作社':'合作社','其他':'其他'};
function existingProspectIds(){ const s=new Set(); customers.forEach(c=>{ if(c.fromProspect) s.add(c.fromProspect); }); return s; }

// 客戶分級：A~D 對應拜訪頻率（每週 / 每月 / 每季 / 每年）
const GRADES = ['A','B','C','D'];
const GRADE_FREQ = {A:7, B:30, C:90, D:365};
const GRADE_LABEL = {A:'每週', B:'每月', C:'每季', D:'每年'};
const gradeText = g => g ? `${g}級・${GRADE_LABEL[g]}` : '';

// ---------- 工具 ----------
const $ = s => document.querySelector(s);
const esc = s => (s==null?'':String(s)).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const jsq = s => String(s==null?'':s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/[\r\n]/g,' ');
const ymdLocal = d => { const x=new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const todayStr = () => ymdLocal(new Date());
function addDays(dstr, n){ const d=new Date(dstr); d.setDate(d.getDate()+n); return ymdLocal(d); }
function daysBetween(a, b){ return Math.round((new Date(b)-new Date(a))/86400000); }
function colorFor(name){ const c=['#43a047','#1e88e5','#8e24aa','#00897b','#fb8c00','#5e35b1','#d81b60','#3949ab']; let h=0; for(const ch of (name||'')) h=(h*31+ch.charCodeAt(0))>>>0; return c[h%c.length]; }
let toastT;
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),1900); }

// ---------- 互動音效（Web Audio 即時合成，無檔案、離線可用、可關閉） ----------
let _sfxOn = LS.get('crm_sfx', true);
let _ac = null;
function _audioCtx(){ if(_ac) return _ac; try{ _ac = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ _ac=null; } return _ac; }
function sfx(type){
  if(!_sfxOn) return;
  const ac=_audioCtx(); if(!ac) return;
  if(ac.state==='suspended'){ try{ ac.resume(); }catch(e){} }
  const now=ac.currentTime;
  const tone=(freq,start,dur,vol,wave)=>{
    const o=ac.createOscillator(), g=ac.createGain();
    o.type=wave||'sine'; o.frequency.value=freq;
    g.gain.setValueAtTime(0, now+start);
    g.gain.linearRampToValueAtTime(vol||0.05, now+start+0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now+start+dur);
    o.connect(g); g.connect(ac.destination);
    o.start(now+start); o.stop(now+start+dur+0.02);
  };
  switch(type){
    case 'tap':    tone(660,0,0.055,0.045,'triangle'); break;
    case 'toggle': tone(880,0,0.05,0.05,'square'); break;
    case 'nav':    tone(523,0,0.05,0.045); tone(784,0.045,0.07,0.045); break;
    case 'success':tone(660,0,0.08,0.055); tone(988,0.085,0.13,0.055); break;
    case 'error':  tone(311,0,0.16,0.06,'sawtooth'); break;
    default:       tone(660,0,0.05,0.045,'triangle');
  }
}
function setSfx(on){ _sfxOn=!!on; LS.set('crm_sfx', _sfxOn); if(_sfxOn) sfx('toggle'); }
// 全站互動音效：任何按鈕/晶片/分頁/下拉/連結點擊都發出簡短提示音
document.addEventListener('click', e=>{
  const t=e.target.closest('button,.chip,.tab,.nav button,.dd-bar,.dd-opt,.more,a.btn,.item[onclick],.fab');
  if(!t) return;
  if(t.closest('.nav')) sfx('nav');
  else sfx('tap');
}, true);
function telLink(p){ const n=(p||'').split('/')[0].replace(/[^\d+]/g,''); return n.length>=6?`<a href="tel:${n}">${esc(p)}</a>`:esc(p)||'—'; }
function mapLink(a){ return a?`<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}" target="_blank">${esc(a)} 🗺️</a>`:'—'; }

// ---------- 拜訪狀態計算 ----------
function dueInfo(o){
  if(!o || !o.next) return null;
  const d = daysBetween(todayStr(), o.next); // 距下次拜訪天數
  if(d < 0) return {cls:'pill-over', txt:`逾期${-d}天`, sort:d};
  if(d === 0) return {cls:'pill-due', txt:'今天', sort:0};
  if(d <= 7) return {cls:'pill-due', txt:`${d}天後`, sort:d};
  return {cls:'pill-ok', txt:`${d}天後`, sort:d};
}

// ---------- 導覽 ----------
let tab = 'map';
let pFilter = {status:'', cat:'', region:'', town:'', q:'', area:'', organic:''};      // 名單篩選
function inOrganic(p,v){ if(!v) return true; return v==='org' ? p.category==='有機農戶' : p.category!=='有機農戶'; }
// 經營面積級距（公頃）— 多為有機農戶；選了級距會排除無面積資料者
const AREA_BANDS = [
  {k:'lt1', label:'未滿1公頃', test:n=>n<1},
  {k:'1-3', label:'1–3公頃', test:n=>n>=1&&n<3},
  {k:'3-5', label:'3–5公頃', test:n=>n>=3&&n<5},
  {k:'5-10', label:'5–10公頃', test:n=>n>=5&&n<10},
  {k:'10+', label:'10公頃以上', test:n=>n>=10},
];
function areaVal(p){ const n=parseFloat(p&&p.area); return isNaN(n)?null:n; }
function inAreaBand(p,k){ if(!k) return true; const n=areaVal(p); if(n==null) return false; const b=AREA_BANDS.find(x=>x.k===k); return b?b.test(n):true; }
let pLimit = 60;
function go(t){
  tab = t; pLimit = 60;
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('on', b.dataset.tab===t));
  $('#title').textContent = {home:'戰情總覽',map:'戰情地圖',prospects:'目標名單',route:'智慧拜訪規劃',customers:'我的客戶',compete:'即時競品價格',report:'拜訪週報',settings:'設定 / 備份'}[t];
  $('#fab').style.display = (t==='customers') ? 'block' : 'none';
  window.scrollTo(0,0);
  render();
}
function onFab(){ if(tab==='customers') editCustomer(null); }

// ---------- 渲染分派 ----------
function render(){ ({home:renderHome,map:renderMap,prospects:renderProspects,route:renderRoute,customers:renderCustomers,compete:renderCompetitors,report:renderReport,settings:renderSettings}[tab])(); }

// ========== 掌握度統計（以名單為母體：開發=成交既有、接觸=拜訪過） ==========
function isContacted(id){ const o=overlay[id]; return !!(o && (o.last || (o.inter&&o.inter.length))); }
function isTracking(id){ const o=overlay[id]; return !!(o && o.tracking); }
function isDropped(id){ const o=overlay[id]; return !!(o && o.dropped); }
function computeCoverage(){
  const exIds=existingProspectIds();
  const region={}; let total=0, dev=0, con=0;
  SEED.forEach(p=>{
    const r=p.region||'其他';
    const e=exIds.has(p.id);
    const c=e||isContacted(p.id);
    const rr=region[r]=region[r]||{total:0,dev:0,con:0};
    rr.total++; total++;
    if(e){ rr.dev++; dev++; }
    if(c){ rr.con++; con++; }
  });
  return {region,total,dev,con};
}
// 掌握度進度條（開發率：開發數/名單數）
function covBarRow(name,total,dev,onclickFn){
  const r=total?dev/total:0, col=penColor(total,dev);
  return `<div class="mrow" onclick="${onclickFn()}">
    <div class="mname">${esc(name)}</div>
    <div class="mbar"><i style="width:${Math.round(r*100)}%;background:${col}"></i></div>
    <div class="mnum">開發${dev}/${total}・${Math.round(r*100)}%</div></div>`;
}
// 名單多但還沒開發的鄉鎮（gap=名單−客戶 最大者優先）
function weakestTowns(st, limit){
  if(!window.TW_MAP) return [];
  const arr=[];
  window.TW_MAP.towns.forEach((t,i)=>{ const k=townKey(t), lead=st.lead[k]||0, cust=st.cust[k]||0; if(lead>0) arr.push({i,c:t.c,t:t.t,lead,cust,gap:lead-cust}); });
  arr.sort((a,b)=>b.gap-a.gap || b.lead-a.lead);
  return arr.slice(0,limit);
}
// 從儀表板跳到地圖並聚焦
function gotoMapCounty(region){
  if(window.TW_MAP){
    const core=countyCore(region);
    const key=Object.keys(window.TW_MAP.counties).find(k=>countyCore(k)===core);
    soldier.region=key?[key]:[]; saveSoldier(); mapState.town=-1;
  }
  go('map');
}
function gotoMapTown(i){ go('map'); mapTapTown(i); }

// ========== 首頁（戰情儀表板） ==========
// ---------- 軍事圖標（白色剪影 SVG）----------
const MIL_ICON = {
  map: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5 4 8v19l8-3 8 3 8-3V5l-8 3z"/><path d="M12 5v19M20 8v19"/></svg>`,
  target: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.3"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="4.6"/><circle cx="16" cy="16" r="1.4" fill="#fff" stroke="none"/><path d="M16 2v6M16 24v6M2 16h6M24 16h6" stroke-linecap="round"/></svg>`,
  people: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12.5" cy="11" r="4"/><path d="M5 25c0-4.1 3.4-7 7.5-7s7.5 2.9 7.5 7"/><path d="M21 8.2a4 4 0 0 1 0 7.6"/><path d="M22.6 18.3c2.7.8 4.7 3.2 4.7 6.7"/></svg>`,
  tag: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h10.5L28 17.5 17.5 28 5 15.5z"/><circle cx="10.6" cy="10.6" r="2"/></svg>`,
  route: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"><circle cx="16" cy="16" r="11"/><path d="M20.8 11.2 14.4 14.4 11.2 20.8 17.6 17.6z" fill="#fff" stroke="none"/><circle cx="16" cy="16" r="1.3" fill="#fff" stroke="none"/></svg>`,
  doc: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h9l6 6v18H9z"/><path d="M17.5 4v6.5H24"/><path d="M12.5 16h9M12.5 20h9M12.5 24h6"/></svg>`,
  gear: `<svg viewBox="0 0 32 32" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"><path d="M14.5 3h3l.55 3.1a9 9 0 0 1 2.05.85l2.6-1.7 2.1 2.1-1.7 2.6c.36.64.64 1.32.85 2.05L29 13.5v3l-3.1.55c-.21.73-.49 1.41-.85 2.05l1.7 2.6-2.1 2.1-2.6-1.7c-.64.36-1.32.64-2.05.85L17.5 29h-3l-.55-3.1a9 9 0 0 1-2.05-.85l-2.6 1.7-2.1-2.1 1.7-2.6a9 9 0 0 1-.85-2.05L3 16.5v-3l3.1-.55c.21-.73.49-1.41.85-2.05l-1.7-2.6 2.1-2.1 2.6 1.7c.64-.36 1.32-.64 2.05-.85L14.5 3z"/><circle cx="16" cy="15" r="3.8"/></svg>`
};
function milIcon(k){ return MIL_ICON[k]||''; }

// ---------- 各頁「作戰單位」抬頭卡（全站統一）----------
const PAGE_META = {
  map:       {icon:'map',    code:'RECON',  title:'戰情地圖', desc:'戰區雷達 ・ 鄉鎮滲透'},
  prospects: {icon:'target', code:'TARGET', title:'目標名單', desc:'狙擊目標 ・ 名單篩選'},
  customers: {icon:'people', code:'ALLY',   title:'現有客戶', desc:'友軍部隊 ・ 拜訪跟進'},
  compete:   {icon:'tag',    code:'BOGEY',  title:'競品價格', desc:'敵機偵蒐 ・ 市場比價'},
  route:     {icon:'route',  code:'ARMOR',  title:'智慧拜訪規劃', desc:'裝甲行軍 ・ 智慧排程'},
  report:    {icon:'doc',    code:'SITREP', title:'拜訪週報', desc:'航艦戰報 ・ 紀要生成'},
  settings:  {icon:'gear',    code:'LOGI',   title:'設定備份', desc:'軍械補給 ・ 資料備份'}
};
function pageHeader(k){ const m=PAGE_META[k]; if(!m) return '';
  return `<div class="unit-hd"><span class="uh-ic">${milIcon(m.icon)}</span><div class="uh-t"><div class="uh-code">${m.code}</div><div class="uh-title">${esc(m.title)}</div><div class="uh-desc">${esc(m.desc)}</div></div></div>`; }
// 統一寫入 #view：非首頁自動加上單位抬頭卡，直接重繪也保留
function viewHTML(html){ $('#view').innerHTML = (tab!=='home' ? pageHeader(tab) : '') + html; }

function renderHome(){
  // 待拜訪：合併我的客戶 + 名單 overlay
  const tasks = [];
  customers.forEach(c=>{ const di=dueInfo(c); if(di&&di.sort<=7) tasks.push({kind:'cust',ref:c,di,name:c.name,sub:c.type}); });
  Object.entries(overlay).forEach(([id,o])=>{ const di=dueInfo(o); if(di&&di.sort<=7){ const p=SEED.find(x=>x.id===id); if(p) tasks.push({kind:'prosp',ref:p,o,di,name:p.name,sub:p.category+(p.region?' · '+p.region:'')}); } });
  tasks.sort((a,b)=>a.di.sort-b.di.sort);
  const overdue = tasks.filter(t=>t.di.sort<0).length;
  const todayN = tasks.filter(t=>t.di.sort===0).length;

  const cov=computeCoverage();
  const pct=(a,b)=>b?Math.round(a/b*100):0;

  // ── 戰區掌握度 KPI ──（功能總覽改由 LINE 選單導覽，首頁只留戰情看板）
  let h = `<div class="sec-title"><span class="bar"></span>戰區掌握度</div>`;
  h += `<div class="stat-grid">
    <div class="stat cust"><div class="n">${pct(cov.dev,cov.total)}%</div><div class="l">佔領率（成交）<br>${cov.dev} / ${cov.total} 家</div></div>
    <div class="stat prosp"><div class="n">${pct(cov.con,cov.total)}%</div><div class="l">接觸率（偵蒐）<br>${cov.con} / ${cov.total} 家</div></div>
    <div class="stat over"><div class="n">${overdue}</div><div class="l">逾期未出擊</div></div>
    <div class="stat due"><div class="n">${todayN}</div><div class="l">今日任務</div></div>
  </div>`;

  // ── 作戰快報：精簡卡片，點一張只看那一張的內容 ──
  const fups=getFollowUps();
  const regs=Object.entries(cov.region).filter(([,v])=>v.total>0)
    .sort((a,b)=>(b[1].total-b[1].dev)-(a[1].total-a[1].dev));
  const weakCounty=regs.length?regs[0][0]:'';
  let weakN=0;
  if(window.TW_MAP){ weakN=weakestTowns(computeTownStats(),8).length; }

  h += `<div class="sec-title"><span class="bar"></span>作戰快報 ・ 點卡片看內容</div><div class="card">`;
  const trackN = getTrackingList().length;
  h += homeTile('people', '本週出擊任務', tasks.length?`${tasks.length} 個任務${overdue?`・逾期 ${overdue}`:''}`:'目前沒有排定的拜訪', 'openHomeTasks()');
  h += homeTile('target','待辦戰術跟進', fups.length?`${fups.length} 項待辦`:'沒有待辦的跟進事項', 'openHomeFollow()');
  h += homeTile('tag', '🎯 追蹤中目標客戶', trackN?`${trackN} 家追蹤中`:'尚無追蹤中的目標客戶', 'openHomeTracking()');
  if(regs.length) h += homeTile('map', '各縣市戰況', `共 ${regs.length} 縣市・最待開發：${esc(weakCounty)}`, 'openHomeCounty()');
  if(weakN)       h += homeTile('route',  '優先攻佔鄉鎮', `名單多未開發 TOP ${weakN}`, 'openHomeTown()');
  h += `</div>`;
  $('#view').innerHTML = h;
}
function homeTile(icon,title,sum,onclick){
  return `<div class="item" onclick="${onclick}">
    <div class="avatar" style="background:#64748b;font-size:18px">${milIcon(icon)}</div>
    <div class="body"><div class="nm">${esc(title)}</div><div class="sub">${esc(sum||'')}</div></div>
    <div class="meta" style="color:var(--muted);font-size:20px">›</div></div>`;
}
// ── 首頁快報的資料來源（重算，供卡片彈窗用）──
function getDueTasks(){
  const tasks=[];
  customers.forEach(c=>{ const di=dueInfo(c); if(di&&di.sort<=7) tasks.push({kind:'cust',ref:c,di,name:c.name,sub:c.type}); });
  Object.entries(overlay).forEach(([id,o])=>{ const di=dueInfo(o); if(di&&di.sort<=7){ const p=SEED.find(x=>x.id===id); if(p) tasks.push({kind:'prosp',ref:p,o,di,name:p.name,sub:p.category+(p.region?' · '+p.region:'')}); } });
  tasks.sort((a,b)=>a.di.sort-b.di.sort);
  return tasks;
}
function getFollowUps(){
  const fups=[];
  customers.forEach(c=>(c.follow||[]).forEach(f=>{ if(!f.done) fups.push({name:c.name,sub:c.type,kind:'cust',id:c.id,f}); }));
  Object.entries(overlay).forEach(([id,o])=>{ (o.follow||[]).forEach(f=>{ if(!f.done){ const p=SEED.find(x=>x.id===id); if(p) fups.push({name:p.name,sub:p.category,kind:'prosp',id,f}); } }); });
  fups.sort((a,b)=>((a.f.due||'9999').localeCompare(b.f.due||'9999')));
  return fups;
}
function openHomeTasks(){
  const tasks=getDueTasks();
  let h = tasks.length
    ? `<div class="card">`+tasks.map(t=>itemRow({ name:t.name, sub:t.sub, cat:(t.kind==='cust'?t.ref.type:t.ref.category),
        pill:`<span class="badge ${t.di.cls}">${t.di.txt}</span>`,
        onclick: t.kind==='cust'?`viewCustomer('${t.ref.id}')`:`viewProspect('${t.ref.id}')` })).join('')+`</div>`
    : `<div class="card empty"><div class="big">📭</div>目前沒有排定的拜訪。<br>到「名單」或「我的客戶」設定拜訪頻率即可自動排程。</div>`;
  openModal('本週出擊任務', h);
}
function getTrackingList(){
  const exIds=existingProspectIds(); const out=[];
  Object.entries(overlay).forEach(([id,o])=>{ if(o&&o.tracking&&!o.dropped&&!exIds.has(id)){ const p=SEED.find(x=>x.id===id); if(p) out.push({p,o}); } });
  out.sort((a,b)=>(b.o.trackedAt||'').localeCompare(a.o.trackedAt||''));
  return out;
}
function openHomeTracking(){
  const list=getTrackingList();
  let h = list.length
    ? `<div class="card">`+list.map(({p,o})=>{ const di=dueInfo(o);
        const pill=di?`<span class="badge ${di.cls}">${di.txt}</span>`:`<span class="badge b-${p.category}">${esc(p.category)}</span>`;
        return itemRow({ name:p.name, sub:[p.region,p.address].filter(Boolean).join(' · '), cat:p.category,
          pill:`${pill}${o.trackedAt?` <span class="badge">📌 ${esc(o.trackedAt.slice(5))} 起追蹤</span>`:''}`,
          onclick:`viewProspect('${p.id}')` }); }).join('')+`</div>`
    : `<div class="card empty"><div class="big">🎯</div>尚無追蹤中的目標客戶。<br>到「目標名單」開啟客戶頁，按最下面「🎯 存入追蹤管理」即可。</div>`;
  openModal('追蹤中目標客戶', h);
}
function openHomeFollow(){
  const fups=getFollowUps();
  let h = fups.length
    ? `<div class="card">`+fups.map(u=>{ const od=u.f.due&&u.f.due<todayStr();
        const pill=u.f.due?`<span class="badge ${od?'pill-over':'pill-ok'}">${od?'逾期 ':''}${esc(u.f.due)}</span>`:'';
        return itemRow({ name:u.f.text, sub:`${u.name}・${u.sub}`, pill,
          onclick: u.kind==='cust'?`viewCustomer('${u.id}')`:`viewProspect('${u.id}')` }); }).join('')+`</div>`
    : `<div class="card empty"><div class="big">✅</div>沒有待辦的跟進事項。<br>拜訪後在客戶頁記下「後續跟進」就會出現在這裡。</div>`;
  openModal('待辦戰術跟進', h);
}
function openHomeCounty(){
  const cov=computeCoverage();
  const regs=Object.entries(cov.region).filter(([,v])=>v.total>0).sort((a,b)=>(b[1].total-b[1].dev)-(a[1].total-a[1].dev));
  let h=`<div class="tagline" style="margin:0 2px 8px">未攻佔多者在前。點一下看地圖。</div><div class="card">`;
  h+=regs.slice(0,16).map(([name,v])=>covBarRow(name,v.total,v.dev,()=>`closeModal();gotoMapCounty('${esc(name)}')`)).join('');
  h+=`</div>`;
  openModal('各縣市戰況', h);
}
function openHomeTown(){
  if(!window.TW_MAP){ openModal('優先攻佔鄉鎮','<div class="card empty"><div class="big">🗺️</div>地圖資料尚未載入。</div>'); return; }
  const weak=weakestTowns(computeTownStats(),12);
  let h=`<div class="tagline" style="margin:0 2px 8px">名單多但還沒開發的，優先攻。點一下看地圖。</div><div class="card">`;
  h+=weak.map(w=>mapBarRow(`${w.c} ${w.t}`,w.lead,w.cust,()=>`closeModal();gotoMapTown(${w.i})`)).join('');
  h+=`</div>`;
  openModal('優先攻佔鄉鎮', h);
}

function itemRow({name,sub,cat,pill,onclick}){
  const ini=(name||'?').trim().charAt(0);
  return `<div class="item" onclick="${onclick}">
    <div class="avatar" style="background:${colorFor(name)}">${esc(ini)}</div>
    <div class="body"><div class="nm">${esc(name)}</div><div class="sub">${esc(sub||'')}</div></div>
    <div class="meta">${pill||(cat?`<span class="badge b-${cat}">${cat}</span>`:'')}</div>
  </div>`;
}

// ========== 戰情地圖 ==========
let mapState = {town:-1, mode:'cust'};   // town: 選取鄉鎮 index；mode: 'cust'=既有客戶分布 / 'ops'=經營狀況（經銷商 vs 直營）
function countyCore(s){ s=normR(s); return REGION_ORDER.find(x=>s.includes(x))||''; }
// 以官方鄉鎮名清單做權威比對（避免「平鎮區→平鎮」「台西/臺西」等誤判）
function townsByCore(){
  if(window._tbc) return window._tbc;
  const m={};
  window.TW_MAP.towns.forEach(t=>{ const core=countyCore(t.c); (m[core]=m[core]||[]).push({raw:t.t, n:normR(t.t)}); });
  Object.values(m).forEach(arr=>arr.sort((a,b)=>b.n.length-a.n.length)); // 長名優先
  window._tbc=m; return m;
}
function matchTown(addr, core){
  if(!addr||!core) return '';
  const list=townsByCore()[core]; if(!list) return '';
  const a=normR(addr);
  for(const t of list){ if(a.includes(t.n)) return t.raw; }
  return '';
}
// 目標名單某筆的鄉鎮名（先用 region，再退回 address）
function prospTown(p, core){ core=core||countyCore(p.region)||countyCore(p.address); return matchTown(p.address,core)||matchTown(p.region,core); }
// 計算各鄉鎮的「名單數 / 客戶數」（key = 縣市核心|官方鄉鎮名）
function computeTownStats(){
  const lead={}, cust={}, dist={}, distNames={};
  SEED.forEach(p=>{ const core=countyCore(p.region)||countyCore(p.address); const tn=matchTown(p.address,core)||matchTown(p.region,core); if(core&&tn){ const k=core+'|'+tn; lead[k]=(lead[k]||0)+1; } });
  customers.forEach(c=>{ const core=countyCore(c.address); const tn=matchTown(c.address,core); if(core&&tn){ const k=core+'|'+tn; cust[k]=(cust[k]||0)+1; } });
  // 經銷商「經銷區域」覆蓋：縣市層級＝整個縣市所有鄉鎮；有鄉鎮＝該鄉鎮
  customers.forEach(c=>{
    if(c.inactive || c.type!=='經銷商') return;
    (c.salesRegions||[]).forEach(r=>{
      if(!r || r==='線上通路') return;
      const core=countyCore(r); if(!core) return;
      const tn=matchTown(r,core);
      const keys = tn ? [core+'|'+tn] : (townsByCore()[core]||[]).map(t=>core+'|'+t.raw);
      keys.forEach(k=>{ dist[k]=(dist[k]||0)+1; (distNames[k]=distNames[k]||new Set()).add(c.name); });
    });
  });
  return {lead,cust,dist,distNames};
}
function townKey(t){ return countyCore(t.c)+'|'+t.t; }
// 既有客戶分布色（不再分滲透％）：灰=無名單、橘=有名單未開發、綠=已有既有客戶
const COL_NODATA='#eceff1', COL_LEAD='#ffd9a8', COL_CUST='#2e7d32';
function custColor(lead,cust){
  if(cust>0) return COL_CUST;
  if(lead>0) return COL_LEAD;
  return COL_NODATA;
}
// ---- 經營狀況：每家經銷商一個顏色，其餘有經營的鄉鎮＝直營 ----
const COL_DIRECT='#1b4d8f';   // 直營區域（企業藍）
const COL_MULTI='#7e57c2';    // 多家經銷重疊（紫）
// 經銷商配色盤（避開藍/綠/灰，以免和直營／無資料混淆）
const DIST_PALETTE=['#e57373','#ffb74d','#ba68c8','#f06292','#a1887f','#ff8a65','#9575cd','#4db6ac','#c0ca33','#ec407a','#8d6e63','#26c6da','#d4e157','#ff7043'];
// 目前作用中的經銷商（有實際經銷區域者）→ 穩定的名稱→顏色對照
function distColorMap(){
  const names=new Set();
  customers.forEach(c=>{ if(!c.inactive && c.type==='經銷商' && (c.salesRegions||[]).some(r=>r&&r!=='線上通路')) names.add(c.name); });
  const sorted=[...names].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
  const map={}; sorted.forEach((n,i)=>{ map[n]=DIST_PALETTE[i%DIST_PALETTE.length]; });
  return {sorted, map};
}
// 某鄉鎮的經營狀況色：依覆蓋的經銷商；無經銷商但有名單/客戶＝直營；皆無＝無資料
function opsColor(distNamesSet, lead, cust, cmap){
  const ds = distNamesSet ? [...distNamesSet] : [];
  if(ds.length>=2) return COL_MULTI;
  if(ds.length===1) return cmap[ds[0]] || COL_DIRECT;
  if(lead>0 || cust>0) return COL_DIRECT;
  return COL_NODATA;
}
function renderMap(){
  if(!window.TW_MAP){ viewHTML('<div class="card empty"><div class="big">🗺️</div>地圖資料載入失敗。</div>'); return; }
  const M=window.TW_MAP, st=computeTownStats();
  const sel=getRegions().filter(n=>M.counties[n]);
  // viewBox：縮放到所選負責區域（聯集）；未選時預設聚焦主要戰區四縣
  const focus = sel.length ? sel : MAP_FOCUS.filter(n=>M.counties[n]);
  let vb=M.viewBox;
  if(focus.length){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    focus.forEach(n=>{ const b=M.counties[n]; minX=Math.min(minX,b[0]); minY=Math.min(minY,b[1]); maxX=Math.max(maxX,b[0]+b[2]); maxY=Math.max(maxY,b[1]+b[3]); });
    const w=maxX-minX, hh=maxY-minY, pad=Math.max(w,hh)*0.08;
    vb=`${minX-pad} ${minY-pad} ${w+pad*2} ${hh+pad*2}`;
  }
  // 縣市清單（由北到南）
  const cNames=Object.keys(M.counties).sort((a,b)=>REGION_ORDER.findIndex(x=>normR(a).includes(x))-REGION_ORDER.findIndex(x=>normR(b).includes(x)));
  // 負責銷售區域橫幅（地圖直接套用，不再重複選擇）
  let h=mapRegionBanner();
  const ops = mapState.mode==='ops';
  const {sorted:distList, map:cmap} = distColorMap();
  // 圖層切換選單
  h+=`<div class="rowsel"><span class="rowsel-l">圖層</span><select class="regsel" onchange="setMapMode(this.value)">
      <option value="cust" ${ops?'':'selected'}>既有客戶分布</option>
      <option value="ops" ${ops?'selected':''}>經營狀況（經銷商／直營）</option></select></div>`;
  // 選取鄉鎮資訊卡
  if(mapState.town>=0 && M.towns[mapState.town]){
    const t=M.towns[mapState.town], k=townKey(t), lead=st.lead[k]||0, cu=st.cust[k]||0;
    const dn = st.distNames[k] ? [...st.distNames[k]] : [];
    if(ops){
      const typ = dn.length ? `經銷：${dn.map(esc).join('、')}` : ((lead||cu)?'直營區域':'尚無經營');
      h+=`<div class="minfo"><div class="mt">${esc(t.c)} ${esc(t.t)}</div>
        <div style="font-size:14px"><b style="color:${dn.length?(dn.length>1?COL_MULTI:(cmap[dn[0]]||COL_DIRECT)):COL_DIRECT}">${typ}</b></div>
        <div class="mstat" style="margin-top:7px"><div>名單<br><b>${lead}</b></div><div>我的客戶<br><b style="color:var(--green)">${cu}</b></div></div></div>`;
    }else{
      h+=`<div class="minfo"><div class="mt">${esc(t.c)} ${esc(t.t)}</div>
        <div class="mstat"><div>名單<br><b>${lead}</b></div><div>我的客戶<br><b style="color:var(--green)">${cu}</b></div></div>`+
        (dn.length?`<div style="margin-top:9px;padding-top:9px;border-top:1px solid var(--line);font-size:13px">🛡️ 已有經銷商經營：<b>${dn.map(esc).join('、')}</b></div>`:'')+`</div>`;
    }
  }
  // SVG 地圖
  let paths='';
  M.towns.forEach((t,i)=>{
    const k=townKey(t), lead=st.lead[k]||0, cu=st.cust[k]||0;
    const covered=(st.dist[k]||0)>0;
    const col = ops ? opsColor(st.distNames[k], lead, cu, cmap) : custColor(lead, cu);
    const distCls = (!ops && covered) ? ' tw-dist' : '';
    paths+=`<path class="tw-town${i===mapState.town?' sel':''}${distCls}" d="${t.d}" fill="${col}" onclick="mapTapTown(${i})"></path>`;
  });
  // 經營狀況：右下角經銷商色票圖例（疊在地圖上）
  let opsOverlay='';
  if(ops){
    let items = distList.map(n=>`<span><i style="background:${cmap[n]}"></i>${esc(n)}</span>`).join('');
    items += `<span><i style="background:${COL_DIRECT}"></i>直營區域</span>`;
    if(M.towns.some(t=>{ const k=townKey(t); return st.distNames[k] && st.distNames[k].size>=2; })) items += `<span><i style="background:${COL_MULTI}"></i>多家經銷</span>`;
    opsOverlay=`<div class="ops-legend"><div class="ol-t">經銷商</div>${items||'<span style="color:var(--muted)">尚無經銷商經營區域</span>'}</div>`;
  }
  h+=`<div class="mapwrap"><svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${paths}</svg>${opsOverlay}</div>`;
  // 圖例（既有客戶模式）
  if(!ops){
    h+=`<div class="maplegend">
      <span><i style="background:${COL_CUST}"></i>有既有客戶</span>
      <span><i style="background:${COL_LEAD}"></i>有名單未開發</span>
      <span><i style="background:${COL_NODATA}"></i>無名單</span>
      <span><i style="background:#fff;border:2px solid #d4a017"></i>🛡️ 已有經銷商經營</span></div>`;
  }
  // 明細表：未選→各縣市滾算；已選→所選縣市各鄉鎮（聯集）
  if(ops){
    h+=renderOpsDetail(M,st,sel,cmap,distList);
  } else if(!sel.length){
    const roll={};
    M.towns.forEach(t=>{ const k=townKey(t); const r=roll[t.c]=roll[t.c]||{lead:0,cust:0,dist:0}; r.lead+=st.lead[k]||0; r.cust+=st.cust[k]||0; if(st.dist[k])r.dist++; });
    const rows=cNames.map(n=>({name:n,...roll[n]})).filter(r=>r.lead||r.cust||r.dist);
    h+=`<div class="sec-title"><span class="bar"></span>各縣市開發概況<span style="font-weight:400;font-size:11.5px;color:var(--muted)">（點縣市加入負責區）</span></div><div class="card">`+
      rows.sort((a,b)=>(b.lead-b.cust)-(a.lead-a.cust)).map(r=>mapBarRow(r.name,r.lead,r.cust,()=>`mapToggleCounty('${esc(r.name)}')`,r.dist>0)).join('')+`</div>`;
  } else {
    const towns=M.towns.map((t,i)=>({i,t})).filter(o=>sel.includes(o.t.c));
    const rows=towns.map(o=>{ const k=townKey(o.t); return {i:o.i,name:`${o.t.c} ${o.t.t}`,lead:st.lead[k]||0,cust:st.cust[k]||0,dist:st.dist[k]||0}; }).filter(r=>r.lead||r.cust||r.dist);
    h+=`<div class="sec-title"><span class="bar"></span>負責區域 各鄉鎮（依未開發排序）</div><div class="card">`+
      (rows.length?rows.sort((a,b)=>(b.lead-b.cust)-(a.lead-a.cust)).map(r=>mapBarRow(r.name,r.lead,r.cust,()=>`mapTapTown(${r.i})`,r.dist>0)).join(''):`<div class="tagline">此區尚無名單資料。</div>`)+`</div>`;
  }
  viewHTML(h);
}
// 經營狀況明細：各經銷商版圖統計（含直營）
function renderOpsDetail(M,st,sel,cmap,distList){
  // 統計每家經銷商覆蓋鄉鎮數、直營鄉鎮數、多家重疊數
  const distTowns={}; let direct=0, multi=0;
  M.towns.forEach(t=>{ if(sel.length && !sel.includes(t.c)) return; const k=townKey(t); const set=st.distNames[k]; const n=set?set.size:0; const lead=st.lead[k]||0, cu=st.cust[k]||0;
    if(n>=2){ multi++; set.forEach(nm=>distTowns[nm]=(distTowns[nm]||0)+1); }
    else if(n===1){ const nm=[...set][0]; distTowns[nm]=(distTowns[nm]||0)+1; }
    else if(lead||cu){ direct++; }
  });
  const scope = sel.length ? '負責區域' : '全台';
  let rows = distList.filter(n=>distTowns[n]).sort((a,b)=>distTowns[b]-distTowns[a]).map(n=>
    `<div class="mrow" style="cursor:default"><div class="mname" style="width:auto;flex:1;display:flex;align-items:center;gap:7px"><i style="width:13px;height:13px;border-radius:3px;background:${cmap[n]};flex:none"></i>${esc(n)}</div><div class="mnum">${distTowns[n]} 鄉鎮</div></div>`).join('');
  rows += `<div class="mrow" style="cursor:default"><div class="mname" style="width:auto;flex:1;display:flex;align-items:center;gap:7px"><i style="width:13px;height:13px;border-radius:3px;background:${COL_DIRECT};flex:none"></i>直營區域</div><div class="mnum">${direct} 鄉鎮</div></div>`;
  if(multi) rows += `<div class="mrow" style="cursor:default"><div class="mname" style="width:auto;flex:1;display:flex;align-items:center;gap:7px"><i style="width:13px;height:13px;border-radius:3px;background:${COL_MULTI};flex:none"></i>多家經銷重疊</div><div class="mnum">${multi} 鄉鎮</div></div>`;
  return `<div class="sec-title"><span class="bar"></span>經銷商經營版圖<span style="font-weight:400;font-size:11.5px;color:var(--muted)">（${scope}）</span></div><div class="card">${rows}</div>`;
}
function setMapMode(m){ mapState.mode=m; mapState.town=-1; renderMap(); window.scrollTo(0,0); }
function mapBarRow(name,lead,cust,onclickFn,covered){
  const developed = lead ? Math.min(1, cust/lead) : (cust?1:0);
  const col=custColor(lead,cust);
  return `<div class="mrow" onclick="${onclickFn()}">
    <div class="mname">${esc(name)}${covered?' <span title="已有經銷商經營">🛡️</span>':''}</div>
    <div class="mbar"><i style="width:${Math.round(developed*100)}%;background:${col}"></i></div>
    <div class="mnum">客${cust}/名單${lead}</div></div>`;
}
function mapToggleCounty(n){ toggleRegion(n); mapState.town=-1; renderMap(); window.scrollTo(0,0); }
function mapClearCounties(){ clearRegions(); mapState.town=-1; renderMap(); window.scrollTo(0,0); }
function mapTapTown(i){ mapState.town=i; renderMap(); window.scrollTo(0,0); }

// ---------- 負責銷售區域橫幅（戰情地圖頁）----------
function mapRegionBanner(){
  const regs=getRegions();
  const regTxt=regs.join('、');
  // 是否正好聚焦在主要四區（用來標示按鈕作用中）
  const focusKeys=MAP_FOCUS.filter(n=>!window.TW_MAP||window.TW_MAP.counties[n]);
  const onFocus = regs.length===focusKeys.length && focusKeys.every(n=>regs.includes(n));
  return `<div class="card region-banner">
    <div class="rb-row">
      <div class="rb-ic">🗺️</div>
      <div class="rb-main">
        <div class="rb-label">負責銷售區域</div>
        <div class="rb-val">${regTxt?esc(regTxt):'全台灣（預設聚焦：宜蘭、花蓮、嘉義、臺南）'}</div>
      </div>
      <button class="btn btn-out rb-btn" onclick="event.stopPropagation();go('settings')">⚙️ 設定</button>
    </div>
    <div class="btn-row" style="margin:8px 0 0;gap:8px"><button class="btn ${onFocus?'btn-pri':'btn-out'}" style="padding:6px 12px" onclick="event.stopPropagation();focusMainRegions()">🎯 聚焦主要四區（宜蘭・花蓮・嘉義・臺南）</button></div>
    <div class="rb-hint">點下方縣市可加入／移除負責區，地圖會自動縮放顯示。未設定時預設聚焦你主跑的四區。</div>
  </div>`;
}
// 一鍵把負責區設為主要戰區四縣，地圖聚焦於此
function focusMainRegions(){
  soldier.region = MAP_FOCUS.filter(n=>!window.TW_MAP||window.TW_MAP.counties[n]);
  saveSoldier();
  mapState.town=-1;
  sfx('success');
  renderMap();
  window.scrollTo(0,0);
}
function setSoldierCounty(n){ toggleRegion(n); renderSettings(); }
function clearSoldierCounties(){ clearRegions(); renderSettings(); }

// ========== 名單 ==========
function renderProspects(){
  const exIds = existingProspectIds();
  const statusOf = p => exIds.has(p.id) ? 'existing' : 'cold';
  const nDropped = SEED.reduce((a,p)=>a+(isDropped(p.id)?1:0),0);
  const nEx = SEED.reduce((a,p)=>a+(statusOf(p)==='existing'?1:0),0);
  const nVisited = SEED.reduce((a,p)=>a+((!isDropped(p.id)&&isContacted(p.id))?1:0),0);
  const nTracking = SEED.reduce((a,p)=>a+((!isDropped(p.id)&&isTracking(p.id))?1:0),0);
  const nCold = SEED.reduce((a,p)=>a+((statusOf(p)==='cold'&&!isDropped(p.id))?1:0),0);
  const inStatus = p => {
    if(pFilter.status==='dropped') return isDropped(p.id);
    if(isDropped(p.id)) return false;   // 放棄名單預設不出現在其他清單
    if(!pFilter.status) return true;
    if(pFilter.status==='visited') return isContacted(p.id);
    if(pFilter.status==='tracking') return isTracking(p.id);
    return statusOf(p)===pFilter.status;
  };
  // 有機屬性筆數（依目前狀態動態）
  const nOrg = SEED.reduce((a,p)=>a+(inStatus(p)&&p.category==='有機農戶'?1:0),0);
  const nNon = SEED.reduce((a,p)=>a+(inStatus(p)&&p.category!=='有機農戶'?1:0),0);
  // 通路筆數依目前「客戶狀態」動態計算（通路選項一律完整顯示，不受有機/非有機影響）
  const counts = {}; let total=0;
  SEED.forEach(p=>{ if(inStatus(p)){ counts[p.category]=(counts[p.category]||0)+1; total++; } });

  let h = `<div class="search"><input id="psearch" placeholder="🔍 搜尋名稱 / 地址 / 電話" value="${esc(pFilter.q)}" oninput="onPSearch(this.value)"></div>`;
  h += `<div class="btn-row" style="margin:2px 0 8px;gap:6px"><button class="btn btn-pri" onclick="addCustomProspect()">＋ 新增臨時目標客戶</button><button class="btn btn-ghost" onclick="smartProspectSearch()">🔎 智慧目標客戶搜尋</button></div>`;
  h += `<div class="rowsel"><span class="rowsel-l">狀態</span><select class="regsel" onchange="setPStatus(this.value)">
        <option value="" ${pFilter.status===''?'selected':''}>全部 ${SEED.length-nDropped}</option>
        <option value="cold" ${pFilter.status==='cold'?'selected':''}>陌生目標客戶 ${nCold}</option>
        <option value="tracking" ${pFilter.status==='tracking'?'selected':''}>🎯 追蹤中 ${nTracking}</option>
        <option value="visited" ${pFilter.status==='visited'?'selected':''}>✅ 已拜訪目標客戶 ${nVisited}</option>
        <option value="existing" ${pFilter.status==='existing'?'selected':''}>既有客戶 ${nEx}</option>
        <option value="dropped" ${pFilter.status==='dropped'?'selected':''}>🚫 放棄名單 ${nDropped}</option></select></div>`;
  h += `<div class="rowsel"><span class="rowsel-l">屬性</span><select class="regsel" onchange="setPOrganic(this.value)">
        <option value="" ${pFilter.organic===''?'selected':''}>全部 ${SEED.length}</option>
        <option value="org" ${pFilter.organic==='org'?'selected':''}>🌱 有機農戶 ${nOrg}</option>
        <option value="non" ${pFilter.organic==='non'?'selected':''}>非有機 ${nNon}</option></select></div>`;
  h += `<div class="rowsel"><span class="rowsel-l">通路</span><select class="regsel" onchange="setPCat(this.value)">
        <option value="" ${pFilter.cat===''?'selected':''}>全部 ${total}</option>
        ${CATS.filter(c=>counts[c]).map(c=>`<option value="${esc(c)}" ${pFilter.cat===c?'selected':''}>${esc(c)} ${counts[c]}</option>`).join('')}</select></div>`;
  h += `<div class="rowsel"><span class="rowsel-l">區域</span><select class="regsel" onchange="setPRegion(this.value)">
        <option value="">全部區域</option>
        ${regionsSorted().map(r=>`<option value="${esc(r)}" ${pFilter.region===r?'selected':''}>${esc(r)}</option>`).join('')}
        </select></div>`;

  // 鄉鎮篩選：選了區域才出現，依目前狀態／屬性／通路／區域動態列出有資料的鄉鎮
  if(pFilter.region){
    const core=countyCore(pFilter.region);
    const townCounts={};
    SEED.forEach(p=>{ if(!inStatus(p)||!inOrganic(p,pFilter.organic)||(pFilter.cat&&p.category!==pFilter.cat)||p.region!==pFilter.region) return;
      const tn=prospTown(p,core); if(tn) townCounts[tn]=(townCounts[tn]||0)+1; });
    const townList=Object.keys(townCounts).sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    if(!townList.includes(pFilter.town)) pFilter.town='';   // 換區域後清掉不適用的鄉鎮
    const effTown = pFilter.town;
    if(townList.length){
      h += `<div class="rowsel"><span class="rowsel-l">鄉鎮</span><select class="regsel" onchange="setPTown(this.value)">
            <option value="" ${effTown===''?'selected':''}>全部鄉鎮</option>
            ${townList.map(t=>`<option value="${esc(t)}" ${effTown===t?'selected':''}>${esc(t)} ${townCounts[t]}</option>`).join('')}</select></div>`;
    }
  } else if(pFilter.town){ pFilter.town=''; }

  // 面積級距：依目前狀態／通路／區域動態計算筆數，只在有面積資料時顯示
  const areaPool = SEED.filter(p=> inStatus(p) && inOrganic(p,pFilter.organic) && (!pFilter.cat||p.category===pFilter.cat) && (!pFilter.region||p.region===pFilter.region));
  const areaCounts={}; let areaTot=0;
  areaPool.forEach(p=>{ const n=areaVal(p); if(n!=null){ areaTot++; const b=AREA_BANDS.find(x=>x.test(n)); if(b)areaCounts[b.k]=(areaCounts[b.k]||0)+1; } });
  const effArea = areaTot>0 ? pFilter.area : '';   // 此條件下沒有面積資料就不套用，避免清空結果
  if(areaTot>0){
    h += `<div class="rowsel"><span class="rowsel-l">面積</span><select class="regsel" onchange="setPArea(this.value)">
          <option value="" ${effArea===''?'selected':''}>全部 ${areaTot}</option>
          ${AREA_BANDS.filter(b=>areaCounts[b.k]).map(b=>`<option value="${b.k}" ${effArea===b.k?'selected':''}>${b.label} ${areaCounts[b.k]}</option>`).join('')}</select></div>`;
  }

  const q = pFilter.q.trim();
  const core = pFilter.region ? countyCore(pFilter.region) : '';
  const res = SEED.filter(p=>{
    if(!inStatus(p)) return false;
    if(!inOrganic(p,pFilter.organic)) return false;
    if(pFilter.cat && p.category!==pFilter.cat) return false;
    if(pFilter.region && p.region!==pFilter.region) return false;
    if(pFilter.town && prospTown(p,core)!==pFilter.town) return false;
    if(effArea && !inAreaBand(p,effArea)) return false;
    if(q){ const blob=(p.name+p.address+p.phone+p.contact+p.region); if(!blob.includes(q)) return false; }
    return true;
  });
  // 篩選後可一鍵把這批名單加進「拜訪行程」（智慧拜訪規劃的指定加入清單）
  const pickedKeys = new Set((smartCfg.picks||[]).map(x=>x.key));
  const addable = res.filter(p=>!pickedKeys.has(pkP(p)) && p.address && !isDropped(p.id));
  h += `<div class="count">符合 ${res.length} 筆${res.length>pLimit?`（顯示前 ${pLimit} 筆，可搜尋縮小範圍）`:''}</div>`;
  if(addable.length){
    h += `<div class="btn-row" style="margin:0 0 8px"><button class="btn btn-pri" onclick="prospAddAllToRoute()">＋ 將篩選後 ${addable.length} 筆加入拜訪行程</button></div>`;
  }
  h += `<div class="card">`;
  if(!res.length){ h+=`<div class="empty"><div class="big">🔍</div>找不到符合的名單</div>`; }
  else {
    h += res.slice(0,pLimit).map(p=>{
      const o=overlay[p.id]; const di=dueInfo(o); const ex=statusOf(p)==='existing';
      const dropped=isDropped(p.id);
      const tag = ex?`<span class="badge b-農會">既有</span>`:(isContacted(p.id)?`<span class="badge b-合作社">✅已拜訪</span>`:'');
      const trackTag = (!dropped&&!ex&&isTracking(p.id))?`<span class="badge pill-due">🎯追蹤中</span>`:'';
      const dropTag = dropped?`<span class="badge pill-over">🚫放棄</span>`:'';
      const av=areaVal(p);
      const areaTag = av!=null?`<span class="badge b-有機農戶">${av.toFixed(1)}公頃</span>`:'';
      const pill = dropped?`${dropTag}<span class="badge b-${p.category}">${p.category}</span>${areaTag}`
        :(di?`<span class="badge ${di.cls}">${di.txt}</span>${areaTag}${trackTag}${tag}`:`<span class="badge b-${p.category}">${p.category}</span>${areaTag}${trackTag}${tag}`);
      const dropSub = (dropped&&o&&o.droppedReason)?`<div class="sub" style="color:var(--muted)">放棄原因：${esc(o.droppedReason)}</div>`:'';
      const inRoute = pickedKeys.has(pkP(p));
      const addBtn = (p.address&&!dropped) ? `<button class="btn btn-out" style="flex:none;padding:6px 10px;font-size:13px;${inRoute?'color:var(--green);border-color:var(--green)':''}" onclick="event.stopPropagation();${inRoute?`prospAddToRoute('${p.id}')`:`routeAskDay('prosp','${p.id}')`}">${inRoute?'✅ 已排':'🗓 排路線'}</button>` : '';
      return `<div class="item" onclick="viewProspect('${p.id}')">
        <div class="avatar" style="background:${colorFor(p.name)}">${esc((p.name||'?').trim().charAt(0))}</div>
        <div class="body"><div class="nm">${esc(p.name)}</div><div class="sub">${esc([p.region,p.address].filter(Boolean).join(' · '))}</div>${dropSub}<div class="meta" style="margin-top:5px">${pill}</div></div>
        ${addBtn}
      </div>`;
    }).join('');
  }
  h += `</div>`;
  if(res.length>pLimit) h+=`<div class="more" onclick="pLimit+=60;render()">顯示更多 ▼</div>`;
  viewHTML(h);
  const inp=$('#psearch'); if(inp&&pFilter._focus){ inp.focus(); inp.setSelectionRange(inp.value.length,inp.value.length); pFilter._focus=false; }
}
function onPSearch(v){ pFilter.q=v; pFilter._focus=true; pLimit=60; renderProspects(); }
function setPStatus(s){ pFilter.status=s; pFilter.cat=''; pLimit=60; renderProspects(); }
function setPCat(c){
  pFilter.cat=c;
  // 選的通路與有機/非有機衝突時，自動把屬性放寬，避免 0 筆
  if(c==='有機農戶' && pFilter.organic==='non') pFilter.organic='';
  else if(c && c!=='有機農戶' && pFilter.organic==='org') pFilter.organic='';
  pLimit=60; renderProspects();
}
function setPRegion(r){ pFilter.region=r; pFilter.town=''; pLimit=60; renderProspects(); }
function setPTown(t){ pFilter.town=t; pLimit=60; renderProspects(); }
function setPArea(k){ pFilter.area=k; pLimit=60; renderProspects(); }
// 把一筆目標名單做成「智慧拜訪規劃」的指定加入項目（與 smartPool 同結構）
function pkP(p){ return (p&&p.src==='agr')?p.id:'p'+p.id; }   // 農業儀表板名單用同一把鑰匙,兩邊加入不重複
// 加入排路線:先選哪天去(本週＋下週,或不指定讓一週排程自動分配);已產生的一週路線會直接放進那天
function routeAskDay(kind,id){
  const it = kind==='cust' ? (()=>{const c=findCust(id); return c&&custPickItem(c);})() : (()=>{const p=SEED.find(x=>x.id===id); return p&&prospPickItem(p);})();
  if(!it) return; if(!it.address){ toast('沒有地址，無法排路線'); return; }
  window._rtAsk=it; const today=todayStr(), m=thisMonday(); let h=`<div style="font-size:15px;font-weight:700;margin-bottom:8px">${esc(it.name)}</div><div class="tagline" style="margin-bottom:10px">選哪天去拜訪（已產生的一週路線會直接排進那天）</div>`;
  [[0,'本週'],[7,'下週']].forEach(([off,lb])=>{ h+=`<div style="font-size:12.5px;color:var(--muted);margin:8px 0 4px">${lb}</div><div class="wdays">`;
    for(let i=0;i<7;i++){ const d=addDays(m,off+i); if(d<today) continue; const wd=new Date(d+'T00:00:00').getDay(); h+=`<button type="button" class="chip" onclick="routeAddWithDay('${d}')">週${WD_NAME[wd]} ${d.slice(5)}${d===today?'・今':''}</button>`; }
    h+=`</div>`; });
  h+=`<div class="btn-row" style="margin-top:14px"><button class="btn btn-out" onclick="routeAddWithDay('')">📅 不指定日期（自動分配）</button></div>`;
  openModal('🗓 加入排路線', h);
}
function routeAddWithDay(d){
  const it=window._rtAsk; if(!it) return; closeModal();
  if(!smartCfg.picks.some(x=>x.key===it.key)) smartCfg.picks.push(Object.assign({},it,{day:d,src:it.src||'戰情室'}));
  const p=weekCfg.wplan; let put=false;
  if(d&&p&&p.days&&p.days[d]&&!Object.values(p.days).flat().some(t=>(t.name+t.address)===(it.name+it.address))){ p.days[d].push(Object.assign({},it,{reason:'指定',sort:-1,overdue:false,_pk:it.key})); weekRebuildDay(d); put=true; }
  savePicks(); sfx('success'); toast(`🗓 已加入排路線${d?'（'+d.slice(5)+(put?'，已排進當天路線':'')+'）':''}`); render();
}
function prospPickItem(p){
  const exIds=existingProspectIds();
  return {key:pkP(p), kind:'prosp', id:p.id, name:p.name, channel:p.category||'其他',
    status:exIds.has(p.id)?'existing':'cold', grade:(overlay[p.id]&&overlay[p.id].grade)||'',
    address:p.address||'', phone:p.phone||'', district:district(p.address),
    organic:p.category==='有機農戶'?'org':'non', area:areaVal(p), region:p.region, dwell:SMART_DWELL, fixed:''};
}
function prospAddToRoute(id){
  const p=SEED.find(x=>x.id===id); if(!p) return;
  if(!p.address){ toast('此名單沒有地址，無法排入行程'); return; }
  if(smartCfg.picks.some(x=>x.key===pkP(p))){ toast('已在排路線待排清單（到「排路線」可改日或移除）'); renderProspects(); return; }
  smartCfg.picks.push(prospPickItem(p)); sfx('success'); toast('已加入拜訪行程：'+p.name); renderProspects();
}
function prospAddAllToRoute(){
  const tot=(document.querySelector('[onclick="prospAddAllToRoute()"]')||{}).textContent||''; const m=tot.match(/(\d+)\s*筆/); const cnt=m?+m[1]:0;
  const lim=60; let over=0;
  if(cnt>lim && !confirm(`篩選結果共 ${cnt} 筆，一週跑不完。\n要加入前 ${lim} 筆嗎？（建議先用縣市／鄉鎮／面積縮小範圍）`)) return;
  const core = pFilter.region ? countyCore(pFilter.region) : '';
  const q = pFilter.q.trim();
  const exist=new Set(smartCfg.picks.map(x=>x.key));
  let n=0;
  SEED.forEach(p=>{
    if(!inStatus_pf(p)||!inOrganic(p,pFilter.organic)) return;
    if(pFilter.cat && p.category!==pFilter.cat) return;
    if(pFilter.region && p.region!==pFilter.region) return;
    if(pFilter.town && prospTown(p,core)!==pFilter.town) return;
    if(pFilter.area && !inAreaBand(p,pFilter.area)) return;
    if(q){ const blob=(p.name+p.address+p.phone+p.contact+p.region); if(!blob.includes(q)) return; }
    if(!p.address || exist.has(pkP(p))) return;
    if(n>=lim) { over++; return; }
    smartCfg.picks.push(prospPickItem(p)); exist.add(pkP(p)); n++;
  });
  if(n){ sfx('success'); toast(`已加入 ${n} 筆到排路線待排清單${over?`（其餘 ${over} 筆未加入）`:''}`); } else toast('沒有可加入的名單');
  renderProspects();
}
// 與 renderProspects 內 inStatus 同邏輯（供 prospAddAllToRoute 使用）
function inStatus_pf(p){ const ex=existingProspectIds().has(p.id); const st=ex?'existing':'cold'; if(pFilter.status==='dropped') return isDropped(p.id); if(isDropped(p.id)) return false; if(!pFilter.status) return true; if(pFilter.status==='visited') return isContacted(p.id); if(pFilter.status==='tracking') return isTracking(p.id); return st===pFilter.status; }
function setPOrganic(v){
  pFilter.organic=v;
  // 屬性與目前通路衝突時，放寬通路（保留通路篩選始終可用）
  if(v==='org' && pFilter.cat && pFilter.cat!=='有機農戶') pFilter.cat='';
  else if(v==='non' && pFilter.cat==='有機農戶') pFilter.cat='';
  pLimit=60; renderProspects();
}

function custByProspect(id){ return customers.find(c=>c.fromProspect===id); }
// 在「表格分析」填過的客戶輪廓(同一台裝置),客戶卡一併顯示
function dashProfile(id){ const all=LS.get('agrcrm_v2',{}); const c=all[id.slice(1)]||all['crmlist_CL'+id]||all['crmlist_'+id]; if(!c) return '';
  const F=[['leader','負責人/聯絡人'],['phone','電話'],['crop','主要作物'],['scale','種植規模'],['brand','使用品牌'],['form','性狀'],['spec','規格'],['item','品目'],['price','單價'],['usage','用量'],['fee','年肥料金額'],['pay','票期'],['delivery','運送'],['warehouse','倉庫'],['store','可屯包數'],['offer','優惠條件'],['decider','決策者與習慣']];
  let r=''; F.forEach(([k,t])=>{ if(c[k]) r+=drow(t, k==='phone'?telLink(c[k]):esc(c[k])); });
  if((c.months||[]).length) r+=drow('用肥月份', c.months.map(m=>m+'月').join('、')); if((c.tags||[]).length) r+=drow('標籤', esc(c.tags.join('、')));
  (c.comps||[]).forEach(x=>{ r+=drow('競品', esc([x.brand,x.form,x.spec,x.price,x.terms].filter(Boolean).join(' '))); });
  return r?`<div class="sec-title"><span class="bar"></span>我填的客戶輪廓</div><div class="card">${r}</div>`:''; }
function viewProspect(id){
  const p=SEED.find(x=>x.id===id); if(!p) return;
  const o=overlay[id]||{}; const di=dueInfo(o);
  const exCust=custByProspect(id);
  let h='';
  h+=`<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px">
      <span class="badge b-${p.category}">${p.category}</span>
      ${p.region?`<span class="badge b-其他">${esc(p.region)}</span>`:''}
      ${p.custom?`<span class="badge pill-due">📌 臨時新增</span>`:''}
      ${exCust?`<span class="badge b-合作社">✅ 已是我的客戶</span>`:''}
      ${di?`<span class="badge ${di.cls}">下次：${di.txt}</span>`:''}</div>`;
  if(exCust) h+=`<div class="info">這個目標客戶已轉成「我的客戶」，名單統計已自動從「陌生」改記為「既有」。拜訪排程請到客戶資料管理。</div>`;
  if(o.dropped) h+=`<div class="info" style="background:var(--red-l,#fdecec);color:var(--red,#c0392b)">🚫 此目標客戶已列入「放棄名單」，不會再排進拜訪路線或名單統計。${o.droppedReason?`<br>放棄原因：${esc(o.droppedReason)}`:''}${o.droppedAt?`<br>列入日期：${esc(o.droppedAt)}`:''}</div>`;
  h+=`<div class="card">`;
  h+=drow('地址', mapLink(p.address));
  h+=drow('電話', telLink(p.phone));
  if(p.contact) h+=drow('聯絡人', esc(p.contact));
  if(p.crop) h+=drow('作物/種類', esc(p.crop));
  if(p.cert) h+=drow('驗證機構', esc(p.cert));
  if(p.area) h+=drow('面積(公頃)', esc(p.area));
  if(p.price) h+=drow('參考價格', esc(p.price));
  if(p.brand) h+=drow('使用品牌', esc(p.brand));
  if(p.ingredient) h+=drow('原料', esc(p.ingredient));
  if(p.spec) h+=drow('規格', esc(p.spec));
  if(p.notes) h+=drow('名單資訊', esc(p.notes));
  h+=`</div>`;
  h+=dashProfile(id);

  // 拜訪管理
  h+=`<div class="sec-title"><span class="bar"></span>拜訪管理</div><div class="card">`;
  h+=`<div class="field-2"><div class="field"><label>聯絡狀態</label><select id="p-st"><option value="">自動（依拜訪紀錄）</option>${['已聯絡','跟進中','已成交','婉拒'].map(s=>`<option ${o.st===s?'selected':''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label>拜訪頻率（天）</label><input type="number" id="p-freq" min="1" placeholder="例如 30" value="${o.freq||''}"></div></div>`;
  h+=`<div class="field"><label>備註</label><textarea id="p-note" rows="2" placeholder="需求、用肥習慣、田區位置…">${esc(o.note||'')}</textarea></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>上次拜訪日</label>${rocDateInput('p-last',o.last)}</div>
      <div class="field"><label>下次拜訪日</label>${rocDateInput('p-next',o.next)}</div></div>`;
  if(p.address&&!o.dropped) h+=`<div class="btn-row" style="margin-bottom:8px">${(smartCfg.picks||[]).some(x=>x.key===pkP(p))?`<button class="btn btn-out" style="color:var(--green);border-color:var(--green)" onclick="closeModal();go('route')">✅ 已在排路線 → 前往</button>`:`<button class="btn btn-pri" onclick="routeAskDay('prosp','${id}')">🗓 加入排路線（選哪天去）</button>`}</div>`;
  h+=`<div class="btn-row"><button class="btn btn-out" onclick="visitForm('prosp','${id}')">📍 記錄拜訪</button>
      <button class="btn btn-gray" onclick="saveProspectSchedule('${id}')">💾 儲存</button></div>`;
  h+=`</div>`;

  // 種植・用肥情報
  h+=fertCard(p, o);

  // 後續跟進
  h+=followBlock('prosp', id, o.follow);

  // 互動紀錄
  h+=interactionBlock(o.inter, `addProspectInter('${id}')`, 'prosp', id);

  if(exCust){
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="closeModal();viewCustomer('${exCust.id}')">👤 查看 / 編輯客戶資料</button></div>`;
  } else if(o.dropped){
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="restoreProspect('${id}')">↩️ 還原至目標名單</button></div>`;
    h+=`<div class="tagline" style="margin:-4px 0 8px">若該客戶恢復營業或重新評估值得開發，可還原回名單，重新排進拜訪。</div>`;
  } else {
    const tracking=!!o.tracking;
    h+=`<div class="btn-row"><button class="btn ${tracking?'btn-gray':'btn-out'}" onclick="toggleProspectTracking('${id}')">${tracking?'✅ 追蹤中（點此移出管理）':'🎯 存入追蹤管理'}</button></div>`;
    h+=`<div class="tagline" style="margin:-4px 0 8px">標記後可在「目標名單 ▸ 狀態 ▸ 🎯 追蹤中」一次檢視所有追蹤中的目標客戶。</div>`;
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="convertToCustomer('${id}')">⭐ 轉為我的客戶（+1 既有 / −1 陌生）</button></div>`;
    h+=`<div class="btn-row"><button class="btn btn-out" style="color:var(--red,#c0392b);border-color:var(--red,#c0392b)" onclick="dropProspect('${id}')">🚫 移出名單（暫停營業 / 列入放棄名單）</button></div>`;
    h+=`<div class="tagline" style="margin:-4px 0 8px">遇到暫停營業、結束營業或不再開發的目標客戶，移出後會列入「放棄名單」並附原因備註，之後不再排進路線。</div>`;
  }
  if(p.custom){ h+=`<div class="btn-row"><button class="btn btn-out" onclick="editCustomProspect('${id}')">✏️ 編輯臨時資料</button></div>`; }
  openModal(p.name, h);
}

// ---------- 臨時目標客戶（手動新增，本機儲存，併入 SEED 後各處自動納入） ----------
function addCustomProspect(){ openCustomProspectForm(null); }
function editCustomProspect(id){ const p=SEED.find(x=>x.id===id); if(p) openCustomProspectForm(p); }
function cpLocate(){ getGeo(coord=>{ const el=$('#cp-addr'); if(el) el.value=coord; toast('已帶入目前位置座標'); }); }
function openCustomProspectForm(p){
  const isEdit=!!p; p=p||{};
  const cats=['農會','合作社','肥料行','有機農戶','驗證機構','友善團體','其他'];
  const regs=regionsSorted();
  let h=`<div class="info">把你在網路或路上看到的潛在客戶臨時加進來，會一起出現在名單、戰情地圖與排路線中。資料只存在你的手機本機。</div>`;
  h+=`<div class="card">`;
  h+=`<div class="field"><label>名稱 *</label><input id="cp-name" value="${esc(p.name||'')}" placeholder="例如 ○○農產行 / ○○農場"></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>通路 / 屬性</label><select id="cp-cat">${cats.map(c=>`<option ${(p.category||'肥料行')===c?'selected':''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label>區域</label><select id="cp-region"><option value="">（未填）</option>${regs.map(r=>`<option ${p.region===r?'selected':''}>${esc(r)}</option>`).join('')}</select></div></div>`;
  h+=`<div class="field"><label>地址</label><div style="display:flex;gap:6px"><input id="cp-addr" style="flex:1;min-width:0" value="${esc(p.address||'')}" placeholder="地址或座標"><button type="button" class="btn btn-out" style="white-space:nowrap;padding:0 12px" onclick="cpLocate()">📍 定位</button></div></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>電話</label><input id="cp-phone" value="${esc(p.phone||'')}" placeholder="可空"></div>
      <div class="field"><label>聯絡人</label><input id="cp-contact" value="${esc(p.contact||'')}" placeholder="可空"></div></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>面積(公頃)</label><input id="cp-area" type="number" inputmode="decimal" value="${esc(p.area||'')}" placeholder="可空"></div>
      <div class="field"><label>作物 / 種類</label><input id="cp-crop" value="${esc(p.crop||'')}" placeholder="可空"></div></div>`;
  h+=`<div class="field"><label>備註（來源、觀察）</label><input id="cp-notes" value="${esc(p.notes||'')}" placeholder="例如 FB 看到 / 路過 ○○路口"></div>`;
  h+=`</div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="saveCustomProspect('${isEdit?p.id:''}')">💾 儲存</button>${isEdit?`<button class="btn btn-gray" onclick="delCustomProspect('${p.id}')">🗑️ 刪除</button>`:''}</div>`;
  openModal(isEdit?'編輯臨時目標客戶':'新增臨時目標客戶', h);
}
function saveCustomProspect(id){
  const g=i=>{const el=$('#'+i);return el?el.value.trim():'';};
  const name=g('cp-name'); if(!name){ toast('請填名稱'); return; }
  const data={ category:($('#cp-cat')&&$('#cp-cat').value)||'肥料行', region:($('#cp-region')&&$('#cp-region').value)||'', name, address:g('cp-addr'), phone:g('cp-phone'), contact:g('cp-contact'), area:g('cp-area'), crop:g('cp-crop'), notes:g('cp-notes'), custom:true };
  if(id){ const cp=customProspects.find(x=>x.id===id); if(cp)Object.assign(cp,data); const s=SEED.find(x=>x.id===id); if(s)Object.assign(s,data); toast('已更新'); }
  else { id='CP'+Date.now(); const obj=Object.assign({id},data); customProspects.push(obj); SEED.push(obj); toast('已新增臨時目標客戶'); }
  saveProspects(); closeModal(); render(); viewProspect(id);
}
function delCustomProspect(id){
  if(!confirm('確定刪除這筆臨時目標客戶？此動作無法復原。')) return;
  customProspects=customProspects.filter(x=>x.id!==id);
  const i=SEED.findIndex(x=>x.id===id); if(i>=0) SEED.splice(i,1);
  if(overlay[id]){ delete overlay[id]; saveOverlay(); }
  saveProspects(); closeModal(); toast('已刪除'); render();
}

// ---------- 🔎 智慧目標客戶搜尋（找有聲量的種植農民 → 解析欄位 → 一鍵加入臨時目標客戶） ----------
// 注意：本機 App 無法自行爬網，這裡幫忙產生精準搜尋連結；找到人後把文字貼回來，前端自動解析欄位（不連網、不上傳）。
const SS_CROP_GROUPS={
  '果樹類':['芒果','鳳梨','香蕉','火龍果','芭樂','葡萄','柑橘','柳丁','茂谷柑','荔枝','龍眼','百香果','酪梨','木瓜','蓮霧','紅棗','草莓','棗子','文旦柚','椪柑','水蜜桃','梨','柿子','李子','哈密瓜','洋香瓜'],
  '雜糧':['水稻','稻米','玉米','大豆','花生','紅豆','黑豆','小麥','高粱','薏仁','地瓜','馬鈴薯','蕎麥','芝麻'],
  '蔬菜':['高麗菜','大白菜','青江菜','番茄','苦瓜','絲瓜','南瓜','茭白筍','洋蔥','大蒜','薑','蘿蔔','萵苣','菠菜','空心菜','茄子','甜椒','四季豆','金針','菇類','韭菜','芹菜','有機蔬菜'],
  '特作 / 飲料作物':['茶葉','烏龍茶','紅茶','咖啡','可可','蜂蜜']
};
const SS_CROPS=Object.values(SS_CROP_GROUPS).reduce((a,b)=>a.concat(b),[]);
function smartProspectSearch(){
  const regs=regionsSorted();
  const allBar=(which)=>`<div style="display:flex;gap:8px;margin:6px 0 8px"><button type="button" class="btn btn-out" style="padding:3px 14px;font-size:12px" onclick="ssSelAll('${which}',true)">全選</button><button type="button" class="btn btn-out" style="padding:3px 14px;font-size:12px" onclick="ssSelAll('${which}',false)">清除</button></div>`;
  let h=`<div class="info">勾選條件後按「🤖 一鍵自動爬取」，系統會自動向 Google 新聞抓取相關報導、直接帶到下方欄位，<b>不用手動貼文字</b>。只查公開資訊、不會上傳你的客戶資料。若網路或免費代理不穩抓不到，可改用「🔎 產生搜尋連結」自己找，或把作物＋縣市告訴你的 LINE 助理代爬。</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>① 勾選條件（可複選 / 全選）</div><div class="card">`;
  h+=`<div class="field"><label>作物 / 農產品（可複選）</label><div class="ss-dd-head" onclick="ssDD(this)" style="display:flex;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:var(--card2,#f1efe6);cursor:pointer"><span>點此挑選作物 <b id="ss-cnt-crop" style="color:#4d5d2a"></b></span><span class="ss-dd-arrow">▾</span></div><div class="ss-dd-body" style="display:none;border:1px solid var(--line);border-top:none;border-radius:0 0 10px 10px;padding:4px 12px 12px;margin-top:-1px">${allBar('crop')}${Object.keys(SS_CROP_GROUPS).map(g=>`<div style="margin-top:8px"><div style="font-size:12px;color:var(--muted,#8a8f7a);margin-bottom:3px">${g}</div><div style="display:flex;flex-wrap:wrap;gap:7px">${SS_CROP_GROUPS[g].map(c=>`<label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;flex:0 0 auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:5px 12px;font-size:13px;line-height:1"><input type="checkbox" class="ss-cropck" value="${esc(c)}" onchange="ssToggleElev();ssCnt('crop')" style="margin:0;width:15px;height:15px;flex:0 0 auto">${esc(c)}</label>`).join('')}</div></div>`).join('')}</div><input id="ss-crop" placeholder="其他自訂（可用、分隔，例：愛文芒果）" oninput="ssToggleElev()" style="margin-top:8px"></div>`;
  h+=`<div class="field" id="ss-elev-wrap" style="display:none"><label>🫖 茶葉海拔分級</label><select id="ss-elev"><option value="">不限海拔</option><option value="高山茶">高山茶（1000m 以上）</option><option value="中海拔茶">中海拔（500–1000m）</option><option value="平地茶">低海拔 / 平地（500m 以下）</option></select></div>`;
  h+=`<div class="field"><label>區域（縣市，可複選，全不選＝全台）</label><div class="ss-dd-head" onclick="ssDD(this)" style="display:flex;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:var(--card2,#f1efe6);cursor:pointer"><span>點此挑選區域 <b id="ss-cnt-reg" style="color:#4d5d2a"></b></span><span class="ss-dd-arrow">▾</span></div><div class="ss-dd-body" style="display:none;border:1px solid var(--line);border-top:none;border-radius:0 0 10px 10px;padding:10px 12px;margin-top:-1px">${allBar('reg')}<div id="ss-reg" style="display:flex;flex-wrap:wrap;gap:8px">${regs.map(r=>`<label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;flex:0 0 auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:6px 13px;font-size:14px;line-height:1"><input type="checkbox" class="ss-regck" value="${esc(r)}" onchange="ssCnt('reg')" style="margin:0;width:16px;height:16px;flex:0 0 auto">${esc(r)}</label>`).join('')}</div></div></div>`;
  h+=`<div class="field"><label>聲量關鍵字（可複選）</label><div class="ss-dd-head" onclick="ssDD(this)" style="display:flex;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:var(--card2,#f1efe6);cursor:pointer"><span>點此挑選關鍵字 <b id="ss-cnt-kw" style="color:#4d5d2a"></b></span><span class="ss-dd-arrow">▾</span></div><div class="ss-dd-body" style="display:none;border:1px solid var(--line);border-top:none;border-radius:0 0 10px 10px;padding:10px 12px;margin-top:-1px">${allBar('kw')}<div id="ss-kw" style="display:flex;flex-wrap:wrap;gap:8px">${['爆紅','網紅','直播','得獎','有機','青農','產銷履歷','友善耕作','故事'].map(k=>`<label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;flex:0 0 auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:6px 13px;font-size:14px;line-height:1"><input type="checkbox" value="${k}" onchange="ssCnt('kw')" style="margin:0;width:16px;height:16px;flex:0 0 auto">${k}</label>`).join('')}</div></div></div>`;
  h+=`<div class="btn-row" style="gap:8px"><button class="btn btn-pri" onclick="ssAutoFetch()">🤖 一鍵自動爬取</button><button class="btn btn-ghost" onclick="ssBuildLinks()">🔎 產生搜尋連結</button></div>`;
  h+=`<div id="ss-auto"></div>`;
  h+=`<div id="ss-links"></div>`;
  h+=`<details style="margin-top:10px"><summary style="cursor:pointer;font-size:13px;color:var(--muted,#8a8f7a)">⚙️ 進階：自動爬取代理（Cloudflare Worker，已內建預設）</summary><div class="field" style="margin-top:8px"><input id="ss-proxy" placeholder="貼上你的 Worker 網址，例：https://crm-proxy.xxx.workers.dev" value="${esc(ssProxy())}"><div class="btn-row" style="margin-top:6px"><button class="btn btn-out" style="padding:5px 14px;font-size:13px" onclick="ssSaveProxy()">💾 儲存代理</button></div><div class="tagline" style="font-size:12px;margin-top:4px">已內建你的 Worker，免設定即可用。換 Worker 時才需改這裡。</div></div></details>`;
  h+=`</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>② 自動讀取的資料（可直接修改）</div><div class="card">`;
  h+=ocrButtonHTML('ss-paste');
  h+=`<div class="field"><label>抓到的農民資訊（自動爬取／拍照辨識會自動填入；也可手動貼上 FB／新聞／名片／地圖文字）</label><textarea id="ss-paste" rows="5" placeholder="按「🤖 一鍵自動爬取」或「📷 拍照辨識」後這裡會自動帶入內容…"></textarea></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="ssParse()">🪄 解析欄位</button></div>`;
  h+=`<div id="ss-parsed"></div>`;
  h+=`</div>`;
  openModal('🔎 智慧目標客戶搜尋', h);
}
function ssCrops(){
  const a=[...document.querySelectorAll('.ss-cropck:checked')].map(c=>c.value);
  const t=(($('#ss-crop')&&$('#ss-crop').value)||'').split(/[、,，]/).map(s=>s.trim()).filter(Boolean);
  return [...new Set(a.concat(t))];
}
function ssDD(head){ const b=head.nextElementSibling; if(!b)return; const open=b.style.display==='none'; b.style.display=open?'':'none'; const a=head.querySelector('.ss-dd-arrow'); if(a)a.textContent=open?'▴':'▾'; }
function ssCnt(which){
  if(which==='crop'){ const n=document.querySelectorAll('.ss-cropck:checked').length; const e=$('#ss-cnt-crop'); if(e)e.textContent=n?('已選 '+n+' 項'):''; }
  if(which==='kw'){ const n=document.querySelectorAll('#ss-kw input:checked').length; const e=$('#ss-cnt-kw'); if(e)e.textContent=n?('已選 '+n+' 項'):''; }
  if(which==='reg'){ const n=document.querySelectorAll('.ss-regck:checked').length; const e=$('#ss-cnt-reg'); if(e)e.textContent=n?('已選 '+n+' 縣市'):''; }
}
function ssSelAll(which,on){
  const sel = which==='crop' ? '.ss-cropck' : which==='kw' ? '#ss-kw input[type=checkbox]' : '.ss-regck';
  document.querySelectorAll(sel).forEach(c=>{ c.checked=on; });
  if(which==='crop') ssToggleElev();
  ssCnt(which);
}
function ssRegionsSel(){ return [...document.querySelectorAll('.ss-regck:checked')].map(c=>c.value); }
const DEFAULT_SSPROXY='https://crm-proxy.yuan780903.workers.dev';   // 使用者自有的 Cloudflare Worker（內建預設，免手動設定）
function ssProxy(){ const v=(LS.get('crm_ssproxy','')||'').trim().replace(/\/+$/,''); return v||DEFAULT_SSPROXY; }
function ssSaveProxy(){ const v=(($('#ss-proxy')&&$('#ss-proxy').value)||'').trim().replace(/\/+$/,''); LS.set('crm_ssproxy',v); toast(v?'已儲存代理 ✓':'已清除代理'); }
function ssToggleElev(){
  const tea=ssCrops().some(c=>/茶/.test(c));
  const w=$('#ss-elev-wrap'); if(w) w.style.display=tea?'':'none';
}
function ssElev(){
  const w=$('#ss-elev-wrap'); if(!w||w.style.display==='none') return '';
  return ($('#ss-elev')&&$('#ss-elev').value)||'';
}
function ssBuildLinks(){
  const crops=ssCrops();
  const crop=crops.join(' ');
  const elev=ssElev();
  const region=ssRegionsSel().join(' ');
  const kws=[...document.querySelectorAll('#ss-kw input:checked')].map(c=>c.value);
  if(!crops.length && !region && !kws.length){ toast('至少勾一個作物或選關鍵字'); return; }
  const news=encodeURIComponent([crop,elev,region,...kws,'農民'].filter(Boolean).join(' '));
  const gen=encodeURIComponent([crop,elev,region,...kws,'農場'].filter(Boolean).join(' '));
  const fb=encodeURIComponent([crop,elev,region,'農場'].filter(Boolean).join(' '));
  const yt=encodeURIComponent([crop,elev,region,'農民'].filter(Boolean).join(' '));
  const map=encodeURIComponent([crop,elev,region,'農場 茶園 果園'].filter(Boolean).join(' '));
  const links=[
    ['📰 Google 新聞（找報導 / 爆紅）',`https://www.google.com/search?tbm=nws&q=${news}`],
    ['🔍 Google 一般搜尋',`https://www.google.com/search?q=${gen}`],
    ['📘 Facebook 貼文 / 粉專',`https://www.facebook.com/search/top?q=${fb}`],
    ['▶️ YouTube（直播 / 介紹）',`https://www.youtube.com/results?search_query=${yt}`],
    ['🗺️ Google 地圖（農場 / 果園）',`https://www.google.com/maps/search/${map}`],
    ['📗 上下游新聞市集',`https://www.newsmarket.com.tw/?s=${encodeURIComponent([crop,kws[0]].filter(Boolean).join(' '))}`],
    ['🌾 農傳媒 AgriHarvest',`https://www.agriharvest.tw/?s=${encodeURIComponent([crop,kws[0]].filter(Boolean).join(' '))}`]
  ];
  let html=`<div class="tagline" style="margin:8px 0 4px">點開連結瀏覽，找到有聲量的農民後，複製那段文字貼到下方解析。</div>`;
  html+=links.map(([t,u])=>`<a class="btn btn-out" style="display:block;text-align:left;text-decoration:none;margin:4px 0" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('');
  $('#ss-links').innerHTML=html;
}
async function ssAutoFetch(){
  const crops=ssCrops(); const elev=ssElev();
  const kws=[...document.querySelectorAll('#ss-kw input:checked')].map(c=>c.value);
  if(!crops.length && !ssRegionsSel().length && !kws.length){ toast('至少勾一個作物或選關鍵字'); return; }
  const box=$('#ss-auto');
  const regions=ssRegionsSel(); const regList=regions.length?regions.slice(0,4):[''];
  if(box) box.innerHTML='<div class="tagline" style="margin:8px 0">🤖 自動爬取中…（向 Google 新聞查詢 '+regList.length+' 個地區，約 5–12 秒，視網路而定）</div>';
  const saved=ssProxy();
  const proxies=[
    ...(saved?[u=>saved+(saved.indexOf('?')>=0?'&':'?')+'url='+encodeURIComponent(u)]:[]),
    u=>'https://corsproxy.io/?url='+encodeURIComponent(u),
    u=>'https://api.allorigins.win/raw?url='+encodeURIComponent(u),
    u=>'https://api.allorigins.win/get?url='+encodeURIComponent(u),
    u=>'https://api.codetabs.com/v1/proxy/?quest='+u,
    u=>'https://thingproxy.freeboard.io/fetch/'+u
  ];
  let lastErr='';
  const fetchRss=async(rss)=>{
    for(const mk of proxies){
      try{
        const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),16000);
        const r=await fetch(mk(rss),{signal:ctl.signal}); clearTimeout(tm);
        if(!r.ok){ lastErr='HTTP '+r.status; continue; }
        let tx=await r.text();
        if(tx && tx.charAt(0)==='{'){ try{ const j=JSON.parse(tx); tx=j.contents||''; }catch(e){} }
        // 只要是有效的 RSS（即使 0 篇）就算連線成功，回傳給上層判斷篇數
        if(tx && (tx.indexOf('<item')>=0 || tx.indexOf('<rss')>=0 || tx.indexOf('<feed')>=0)) return tx;
        lastErr='回應非 RSS';
      }catch(e){ lastErr=(e&&e.name==='AbortError')?'逾時':((e&&e.message)||'連線失敗'); }
    }
    return '';
  };
  window._ssCand=[]; const seen={}; let got=0;
  for(const rg of regList){
    const cropTerms=elev?crops.filter(c=>!/茶/.test(c)):crops;
    const q=[cropTerms.join(' '),elev,rg,...kws].filter(Boolean).join(' ');
    const rss='https://news.google.com/rss/search?q='+encodeURIComponent(q)+'&hl=zh-TW&gl=TW&ceid=TW:zh-Hant';
    const xml=await fetchRss(rss); if(!xml) continue; got++;
    let doc=null; try{ doc=new DOMParser().parseFromString(xml,'text/xml'); }catch(e){}
    const items=doc?[].slice.call(doc.querySelectorAll('item')).slice(0,12):[];
    items.forEach(it=>{
      const gt=s=>{ const e=it.querySelector(s); return e?e.textContent:''; };
      const title=gt('title'); if(!title||seen[title]) return; seen[title]=1;
      const desc=gt('description').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
      window._ssCand.push(title+'\n'+desc+'\n'+gt('link'));
    });
  }
  if(!got){ if(box) box.innerHTML='<div class="info">⚠️ 自動爬取連線失敗'+(lastErr?'（'+esc(lastErr)+'）':'')+'。請確認手機有網路；若仍不行，可改按「🔎 產生搜尋連結」自己找，或把「作物＋縣市」告訴你的 LINE 助理代爬，再把文字貼到下方。</div>'; return; }
  const cands=window._ssCand;
  if(!cands.length){ if(box) box.innerHTML='<div class="info">沒抓到相關報導，換個作物或關鍵字再試。</div>'; return; }
  let h=`<div class="tagline" style="margin:8px 0 4px">🤖 自動抓到 ${cands.length} 則相關報導，已把第 1 則帶到下方欄位。新聞常為政策／通路，請從清單挑出真正的個別農民：</div>`;
  cands.forEach((txt,i)=>{
    const d=parseLead(txt); const title=txt.split('\n')[0];
    const meta=[d.name?'👤'+esc(d.name):'',d.crop?'🌱'+esc(d.crop):'',d.address?'📍'+esc(d.address):'',d.phone?'📞'+esc(d.phone):''].filter(Boolean).join('　');
    h+=`<div class="card" style="padding:10px;margin:6px 0"><div style="font-weight:600;font-size:14px;margin-bottom:4px">${esc(title)}</div>${meta?`<div class="tagline" style="font-size:12px">${meta}</div>`:''}<div class="btn-row" style="margin-top:6px"><button class="btn btn-out" style="padding:4px 12px;font-size:13px" onclick="ssUseCand(${i})">🪄 帶到下方</button></div></div>`;
  });
  if(box) box.innerHTML=h;
  ssUseCand(0);
}
function ssUseCand(i){
  const t=(window._ssCand||[])[i]||''; const pa=$('#ss-paste'); if(pa) pa.value=t;
  ssParse(); const el=$('#ss-parsed'); if(el) el.scrollIntoView({behavior:'smooth',block:'center'});
}
function parseLead(text){
  const t=String(text||'');
  const mobile=(t.match(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/)||[])[0]||'';
  const tel=(t.match(/0\d{1,2}[-\s)]?\s?\d{3,4}[-\s]?\d{4}/)||[])[0]||'';
  const phone=(mobile||tel||'').replace(/[\s)]/g,'');
  const url=(t.match(/https?:\/\/[^\s)）」』]+/)||[])[0]||'';
  // 地址：抓「○○縣/市 ○○鄉/鎮/市/區 …」整段
  let address='';
  const cm=t.match(/((?:台|臺)?[一-龥]{1,3}[縣市][一-龥]{1,4}[區鄉鎮市][^\n，,。、；;]{0,22})/);
  if(cm){ address=cm[1].trim(); }
  else { const core=countyCore(t); if(core){ const tn=matchTown(t,core); address=core+(/[縣市]$/.test(core)?'':( /市/.test(core)?'市':'縣'))+(tn||''); } }
  const core2=countyCore(address||t);
  const am=t.match(/(\d+(?:\.\d+)?)\s*(公頃|甲|分地|分)/);
  const area=am?am[1]:'';
  const selCrops=(typeof ssCrops==='function')?ssCrops():[];
  const crop=selCrops.find(c=>t.includes(c))||SS_CROPS.find(c=>t.includes(c))||selCrops[0]||'';
  let name=(t.match(/[一-龥]{2,10}(?:生態農場|有機農場|休閒農場|觀光果園|農場|果園|農園|農莊|果園|莊園|茶園|蜂場)/)||[])[0]||'';
  if(!name){
    const lines=t.split(/\n/).map(s=>s.trim()).filter(Boolean);
    const nm=lines.find(l=>l.length>=2&&l.length<=14&&/[一-龥]/.test(l)&&!/https?:|\d{6,}|電話|地址/.test(l));
    name=nm||(crop?crop+'農友':'');
  }
  return {name, phone, address, region:core2, area, crop, source:url};
}
function ssParse(){
  const txt=($('#ss-paste')&&$('#ss-paste').value)||'';
  if(!txt.trim()){ toast('請先貼上文字'); return; }
  const d=parseLead(txt);
  const regs=regionsSorted();
  const cats=['農會','合作社','肥料行','有機農戶','驗證機構','友善團體','其他'];
  const rcore=normR(d.region||'').replace(/[縣市]$/,'');
  let h=`<div class="tagline" style="margin:8px 0">自動抓到以下欄位，確認 / 修改後按新增（抓不到的請手動補）：</div>`;
  h+=`<div class="field"><label>名稱 *</label><input id="ssp-name" value="${esc(d.name)}"></div>`;
  h+=`<div class="field-2"><div class="field"><label>通路 / 屬性</label><select id="ssp-cat">${cats.map(c=>`<option ${c==='有機農戶'?'selected':''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label>區域</label><select id="ssp-region"><option value="">（未填）</option>${regs.map(r=>`<option ${rcore&&normR(r).includes(rcore)?'selected':''}>${esc(r)}</option>`).join('')}</select></div></div>`;
  h+=`<div class="field"><label>地址</label><input id="ssp-addr" value="${esc(d.address)}"></div>`;
  h+=`<div class="field-2"><div class="field"><label>電話</label><input id="ssp-phone" value="${esc(d.phone)}"></div>
      <div class="field"><label>作物 / 種類</label><input id="ssp-crop" value="${esc(d.crop)}"></div></div>`;
  h+=`<div class="field-2"><div class="field"><label>面積(公頃)</label><input id="ssp-area" type="number" inputmode="decimal" value="${esc(d.area)}"></div>
      <div class="field"><label>聯絡人</label><input id="ssp-contact" value=""></div></div>`;
  h+=`<div class="field"><label>備註 / 聲量來源</label><input id="ssp-notes" value="${esc(d.source?('來源:'+d.source):'')}"></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="ssAdd()">➕ 新增為臨時目標客戶</button></div>`;
  $('#ss-parsed').innerHTML=h;
}
function ssAdd(){
  const g=i=>{const e=$('#'+i);return e?e.value.trim():'';};
  const name=g('ssp-name'); if(!name){ toast('請填名稱'); return; }
  const id='CP'+Date.now();
  const obj={ id, category:($('#ssp-cat')&&$('#ssp-cat').value)||'有機農戶', region:($('#ssp-region')&&$('#ssp-region').value)||'',
    name, address:g('ssp-addr'), phone:g('ssp-phone'), contact:g('ssp-contact'),
    area:g('ssp-area'), crop:g('ssp-crop'), notes:g('ssp-notes'), custom:true };
  customProspects.push(obj); SEED.push(obj); saveProspects();
  toast('已新增臨時目標客戶：'+name);
  $('#ss-parsed').innerHTML=`<div class="info">✅ 已加入「${esc(name)}」到臨時目標客戶。可繼續貼下一位，或關閉視窗到「目標客戶」查看。</div>`;
  const pa=$('#ss-paste'); if(pa)pa.value='';
  render();
}

function drow(k,v){ return `<div class="drow"><div class="k">${k}</div><div class="v">${v||'—'}</div></div>`; }

function interactionBlock(inter, addFn, kind, id){
  inter = inter||[];
  const canDel = !!(kind && id);
  let h=`<div class="sec-title"><span class="bar"></span>互動紀錄 (${inter.length})</div><div class="card">`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="${addFn}">＋ 新增紀錄</button></div>`;
  if(inter.length){
    h+=`<div class="timeline" style="margin-top:12px">`;
    [...inter].reverse().forEach((it,i)=>{
      const oi=inter.length-1-i;  // 還原成原始索引（時間軸是反向顯示）
      const tons=(it.tons!=null&&+it.tons>0)?` ・${(+it.tons)} 噸`:'';
      const delBtn=canDel?`<button class="fdel" title="刪除這筆紀錄" onclick="delInterRecord('${kind}','${id}',${oi})">✕</button>`:'';
      const photoN=(it.photos&&it.photos.length)||0;
      const photoLink=(photoN&&canDel)?`<div style="margin-top:4px"><a href="javascript:void(0)" onclick="viewInterPhotos('${kind}','${id}',${oi})" style="font-size:12.5px">📷 查看照片 ${photoN}</a></div>`:'';
      h+=`<div class="tl"><div class="tl-h"><span>${esc(it.type||'紀錄')}${tons}${photoN?' 📷'+photoN:''}</span><span>${esc(it.date)}${delBtn}</span></div><div class="tl-c">${esc(it.content)}</div>${photoLink}</div>`;
    });
    h+=`</div>`;
  } else { h+=`<div class="tagline" style="margin-top:10px">尚無紀錄</div>`; }
  h+=`</div>`; return h;
}
// 刪除單筆互動紀錄（修正誤記的拜訪），並重算 last/next 下次拜訪日
function delInterRecord(kind,id,idx){
  const hd=getHolder(kind,id); if(!hd||!hd.inter||!hd.inter[idx]) return;
  const it=hd.inter[idx];
  if(!confirm(`刪除這筆紀錄？\n${it.date||''}　${it.type||'紀錄'}｜${it.content||''}`)) return;
  hd.inter.splice(idx,1);
  const visitDates=hd.inter.filter(x=>!x.type||x.type==='拜訪').map(x=>x.date).filter(Boolean).sort();
  hd.last = visitDates.length? visitDates[visitDates.length-1] : '';
  hd.next = (hd.freq && hd.last)? addDays(hd.last,hd.freq) : (hd.last? hd.next : '');
  saveHolder(kind); toast('已刪除紀錄');
  kind==='cust'? custGroup(id,'mgmt') : viewProspect(id);
}

// ---------- 拜訪紀錄 + 後續跟進（目標客戶與既有客戶共用） ----------
function getHolder(kind,id){ return kind==='cust' ? findCust(id) : (overlay[id]=overlay[id]||{}); }
function saveHolder(kind){ kind==='cust'?saveCust():saveOverlay(); }
function reopenDetail(kind,id){ kind==='cust'?custGroup(id,'mgmt'):viewProspect(id); }
// 點「記錄拜訪」：一次記下內容＋後續跟進，並自動往後排下次拜訪
function visitForm(kind,id){
  const nm = kind==='cust' ? ((findCust(id)||{}).name||'') : ((SEED.find(x=>x.id===id)||{}).name||'');
  recordStop(kind, id, nm);
}
function addFollow(kind,id){
  let h=`<div class="field"><label>跟進事項</label><input id="nf-text" placeholder="例如：下週二送樣品"></div>`;
  h+=`<div class="field"><label>跟進期限（選填）</label>${rocDateInput('nf-due','')}</div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" id="nf-save">新增</button></div>`;
  openModal('新增跟進事項', h);
  $('#nf-save').onclick=()=>{ const t=$('#nf-text').value.trim(); if(!t){toast('請填寫事項');return;}
    const hd=getHolder(kind,id); hd.follow=hd.follow||[]; hd.follow.push({id:'F'+Date.now(),text:t,due:$('#nf-due').value||'',done:false,created:todayStr()});
    saveHolder(kind); toast('已新增跟進'); reopenDetail(kind,id); render(); };
}
function toggleFollow(kind,id,fid){ const hd=getHolder(kind,id); const f=(hd.follow||[]).find(x=>x.id===fid); if(f){ f.done=!f.done; f.doneDate=f.done?todayStr():''; saveHolder(kind); reopenDetail(kind,id); render(); } }
function delFollow(kind,id,fid){ const hd=getHolder(kind,id); hd.follow=(hd.follow||[]).filter(x=>x.id!==fid); saveHolder(kind); reopenDetail(kind,id); render(); }
function followBlock(kind,id,follows){
  follows=follows||[];
  const open=follows.filter(f=>!f.done).length;
  let h=`<div class="sec-title"><span class="bar"></span>後續跟進 (${open} 待辦)</div><div class="card">`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="addFollow('${kind}','${id}')">＋ 新增跟進事項</button></div>`;
  if(follows.length){
    const sorted=[...follows].sort((a,b)=>(a.done-b.done)||((a.due||'9999').localeCompare(b.due||'9999')));
    h+=`<div style="margin-top:8px">`;
    sorted.forEach(f=>{
      const od=!f.done&&f.due&&f.due<todayStr();
      h+=`<div class="fitem ${f.done?'done':''}">
        <input type="checkbox" ${f.done?'checked':''} onclick="toggleFollow('${kind}','${id}','${f.id}')">
        <div class="ftext"><div>${esc(f.text)}</div>${f.due?`<div class="fdue ${od?'over':''}">📅 ${esc(f.due)}${od?'・逾期':''}</div>`:''}</div>
        <button class="fdel" onclick="delFollow('${kind}','${id}','${f.id}')">✕</button></div>`;
    });
    h+=`</div>`;
  } else { h+=`<div class="tagline" style="margin-top:10px">尚無跟進事項，拜訪後可在這裡記下一步。</div>`; }
  h+=`</div>`; return h;
}

function saveProspectSchedule(id){
  const o = overlay[id]||{};
  o.freq = $('#p-freq').value ? +$('#p-freq').value : null;
  o.last = $('#p-last').value || o.last;
  o.next = $('#p-next').value || (o.last&&o.freq?addDays(o.last,o.freq):o.next);
  if($('#p-st')){ if($('#p-st').value) o.st=$('#p-st').value; else delete o.st; }
  if($('#p-note')){ const n=$('#p-note').value.trim(); if(n) o.note=n; else delete o.note; }
  overlay[id]=o; saveOverlay(); toast('已儲存'); viewProspect(id); render();
}
function logProspectVisit(id){
  const o = overlay[id]||{}; const t=todayStr();
  o.last=t; if(o.freq) o.next=addDays(t,o.freq);
  o.inter=o.inter||[]; o.inter.push({date:t,type:'拜訪',content:'完成拜訪'});
  overlay[id]=o; saveOverlay(); toast('已記錄今日拜訪'); viewProspect(id);
}
function addProspectInter(id){
  interForm(it=>{ const o=overlay[id]||{}; o.inter=o.inter||[]; o.inter.push(it); overlay[id]=o; saveOverlay(); toast('已新增紀錄'); viewProspect(id); });
}

// ====== 目標客戶：種植・用肥情報（下拉可選，沒有的可自行新增並自動記錄） ======
const FERT_BASE_OPTS = {
  fertName: ['台肥','友嘉','英倍多','旺得富','沛豐','黑師傅'],
  pinmu: ['粒狀複合肥','粉狀有機肥','有機質肥料','化學複合肥','液體肥料','水溶性肥料','尿素','過磷酸鈣'],
  term: ['現金','貨到付款','月結30天','月結60天','月結90天','票期30天','票期60天','票期90天','票期120天'],
  truck: ['自取','3.5噸貨車','8.5噸貨車','11噸貨車','21噸聯結車','宅配'],
  freq: ['每月','每兩個月','每季','每半年','每年','一年兩次','一年三次','不定期'],
  crop: ['水稻','茶葉','蔬菜','果樹','芒果','鳳梨','文旦柚','蓮霧','番茄','花卉','檳榔','咖啡']
};
function fertOpts(field){
  const store=LS.get('crm_fert_opts',{}); const custom=Array.isArray(store[field])?store[field]:[];
  const out=[], seen=new Set();
  (FERT_BASE_OPTS[field]||[]).concat(custom).forEach(v=>{ if(v&&!seen.has(v)){ seen.add(v); out.push(v); } });
  return out;
}
function fertAddOpt(field,val){
  val=(val||'').trim(); if(!val) return;
  const store=LS.get('crm_fert_opts',{}); const arr=Array.isArray(store[field])?store[field]:[];
  if(!(FERT_BASE_OPTS[field]||[]).includes(val) && !arr.includes(val)){ arr.push(val); store[field]=arr; LS.set('crm_fert_opts',store); }
}
function fertSel(field,label,val){
  const opts=fertOpts(field); const isNew=val && !opts.includes(val); const id='ft-'+field;
  let h=`<div class="field"><label>${label}</label>`;
  h+=`<select id="${id}" onchange="fertToggleNew('${field}')"><option value="">（未填）</option>`;
  opts.forEach(o=>{ h+=`<option ${(!isNew&&val===o)?'selected':''}>${esc(o)}</option>`; });
  h+=`<option value="__new__" ${isNew?'selected':''}>＋ 自行輸入（存檔後自動記錄）</option></select>`;
  h+=`<input id="${id}-new" placeholder="輸入新項目" value="${isNew?esc(val):''}" style="margin-top:6px;display:${isNew?'block':'none'}"></div>`;
  return h;
}
function fertToggleNew(field){ const s=$('#ft-'+field), i=$('#ft-'+field+'-new'); if(s&&i) i.style.display=(s.value==='__new__')?'block':'none'; }
function fertReadSel(field){ const s=$('#ft-'+field); if(!s) return ''; if(s.value==='__new__'){ const i=$('#ft-'+field+'-new'); const v=i?i.value.trim():''; if(v) fertAddOpt(field,v); return v; } return s.value; }
function fertMonthsRow(sel){
  sel=sel||[]; let h=`<div class="field"><label>每年使用月份</label><div style="display:flex;flex-wrap:wrap;gap:6px">`;
  for(let m=1;m<=12;m++){ const on=sel.includes(m); h+=`<label style="display:inline-flex;align-items:center;gap:3px;font-size:13px;padding:4px 8px;border:1px solid var(--line);border-radius:8px"><input type="checkbox" class="ft-month" value="${m}" ${on?'checked':''}>${m}月</label>`; }
  h+=`</div></div>`; return h;
}
function fertReadMonths(){ return [...document.querySelectorAll('.ft-month:checked')].map(c=>+c.value); }
function fertCard(p,o){
  const f=o.fert||{}; const isCo=(p.category==='合作社');
  let h=`<div class="sec-title"><span class="bar"></span>種植・用肥情報</div><div class="card">`;
  h+=`<div class="tagline" style="margin-bottom:8px">拜訪時記下對方目前用肥狀況；下拉沒有的選「＋ 自行輸入」，存檔後會自動加入選單供下次選取。</div>`;
  h+=fertSel('fertName','目前使用肥料名稱',f.fertName);
  h+=`<div class="field-2">${fertSel('pinmu','肥料品目',f.pinmu)}${fertSel('term','票期',f.term)}</div>`;
  h+=`<div class="field"><label>肥料價格</label><input id="ft-price" value="${esc(f.price||'')}" placeholder="例如 560 元/包、18000 元/噸"></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>含運與否</label><select id="ft-freight"><option value="">（未填）</option>${['含運','不含運','自取'].map(x=>`<option ${f.freight===x?'selected':''}>${x}</option>`).join('')}</select></div>
      ${fertSel('truck','運輸車輛',f.truck)}</div>`;
  h+=`<div class="field-2">${fertSel('freq','肥料使用頻率',f.freq)}
      <div class="field"><label>用量噸數（每次／年）</label><input id="ft-tons" type="number" inputmode="decimal" value="${esc(f.tons||'')}" placeholder="噸"></div></div>`;
  h+=fertMonthsRow(f.months);
  h+=`<div class="field-2">
      <div class="field"><label>種植面積（公頃）</label><input id="ft-area" type="number" inputmode="decimal" value="${esc(f.area||'')}" placeholder="公頃"></div>
      ${fertSel('crop','種植作物',f.crop)}</div>`;
  if(isCo){
    h+=`<div class="field-2">
        <div class="field"><label>班員人數</label><input id="ft-members" type="number" inputmode="numeric" value="${esc(f.members||'')}" placeholder="人"></div>
        <div class="field"><label>總種植面積（公頃）</label><input id="ft-totalArea" type="number" inputmode="decimal" value="${esc(f.totalArea||'')}" placeholder="公頃"></div></div>`;
  }
  h+=`<div class="field"><label>目前使用肥料優劣勢</label><textarea id="ft-proscons" rows="3" placeholder="優勢：價格便宜… ／ 劣勢：肥效慢、不易溶…">${esc(f.prosCons||'')}</textarea></div>`;
  h+=`<div class="field"><label>備註</label><textarea id="ft-note" rows="2" placeholder="其他補充">${esc(f.note||'')}</textarea></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="saveProspectFert('${p.id}')">💾 儲存用肥情報</button></div>`;
  h+=`</div>`;
  return h;
}
function saveProspectFert(id){
  const o=overlay[id]||{}; const p=SEED.find(x=>x.id===id)||{};
  const g=i=>{ const el=$('#'+i); return el?el.value.trim():''; };
  const f={
    fertName:fertReadSel('fertName'), pinmu:fertReadSel('pinmu'), price:g('ft-price'),
    freight:($('#ft-freight')&&$('#ft-freight').value)||'', term:fertReadSel('term'),
    truck:fertReadSel('truck'), freq:fertReadSel('freq'), tons:g('ft-tons'),
    months:fertReadMonths(), area:g('ft-area'), crop:fertReadSel('crop'),
    prosCons:g('ft-proscons'), note:g('ft-note')
  };
  if(p.category==='合作社'){ f.members=g('ft-members'); f.totalArea=g('ft-totalArea'); }
  o.fert=f; overlay[id]=o; saveOverlay(); sfx('success'); toast('已儲存用肥情報'); viewProspect(id);
}
// 把目標客戶標記為「追蹤中」存入管理（可於名單狀態「🎯 追蹤中」檢視）
function toggleProspectTracking(id){
  const o=overlay[id]||{};
  o.tracking=!o.tracking;
  if(o.tracking) o.trackedAt=todayStr(); else delete o.trackedAt;
  overlay[id]=o; saveOverlay();
  if(o.tracking) sfx('success');
  toast(o.tracking?'已存入追蹤管理':'已移出追蹤管理');
  viewProspect(id); render();
}
// 移出名單→列入「放棄名單」（暫停營業 / 結束營業 / 不再開發），需填原因備註
function dropProspect(id){
  const p=SEED.find(x=>x.id===id); if(!p) return;
  const o=overlay[id]||{};
  let h=`<div class="info">把「${esc(p.name)}」移出目標客戶名單，列入「放棄名單」。之後不會再排進拜訪路線與名單統計，但仍可在「目標名單 ▸ 狀態 ▸ 🚫 放棄名單」查到並隨時還原。</div>`;
  h+=`<div class="field"><label>放棄原因 *</label>
      <select id="dp-reason-sel" onchange="dropReasonSel(this.value)">
        <option value="暫停營業">暫停營業</option>
        <option value="結束營業">結束營業</option>
        <option value="已轉用他牌、短期難切入">已轉用他牌、短期難切入</option>
        <option value="價格 / 條件談不攏">價格 / 條件談不攏</option>
        <option value="規模太小 / 效益不符">規模太小 / 效益不符</option>
        <option value="聯絡不上 / 無意願">聯絡不上 / 無意願</option>
        <option value="__other__">＋ 其他（自行輸入）</option>
      </select></div>`;
  h+=`<div class="field" id="dp-other-wrap" style="display:none"><label>其他原因</label><input id="dp-reason-other" placeholder="請簡述原因"></div>`;
  h+=`<div class="field"><label>補充備註（選填）</label><textarea id="dp-note" placeholder="例如：老闆退休、店面頂讓、下次○月後再評估…"></textarea></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" id="dp-save" style="background:var(--red,#c0392b);border-color:var(--red,#c0392b)">🚫 確認移出</button><button class="btn btn-gray" onclick="viewProspect('${id}')">取消</button></div>`;
  openModal('移出名單 → 放棄名單', h);
  $('#dp-save').onclick=()=>{
    const sel=($('#dp-reason-sel')&&$('#dp-reason-sel').value)||'';
    let reason = sel==='__other__' ? (($('#dp-reason-other')&&$('#dp-reason-other').value.trim())||'') : sel;
    if(!reason){ toast('請選擇或填寫放棄原因'); return; }
    const note=($('#dp-note')&&$('#dp-note').value.trim())||'';
    const oo=overlay[id]||{};
    oo.dropped=true; oo.droppedReason=reason; oo.droppedNote=note; oo.droppedAt=todayStr();
    delete oo.tracking; delete oo.trackedAt;   // 放棄即清除追蹤標記
    overlay[id]=oo; saveOverlay(); sfx('success');
    toast('已移出名單，列入放棄名單');
    closeModal(); render();
  };
}
function dropReasonSel(v){ const w=$('#dp-other-wrap'); if(w) w.style.display = v==='__other__'?'block':'none'; }
function restoreProspect(id){
  const o=overlay[id]; if(!o){ viewProspect(id); return; }
  if(!confirm('確定要把這個目標客戶從「放棄名單」還原回目標名單嗎？')) return;
  delete o.dropped; delete o.droppedReason; delete o.droppedNote; delete o.droppedAt;
  overlay[id]=o; saveOverlay(); sfx('success'); toast('已還原至目標名單');
  viewProspect(id); render();
}

function convertToCustomer(id){
  const p=SEED.find(x=>x.id===id); if(!p) return;
  const o=overlay[id]||{};
  const typeMap={'農會':'農會','合作社':'合作社','肥料行':'經銷商','有機農戶':'直接農民'};
  const c = {
    id:'C'+Date.now(), name:p.name, type:typeMap[p.category]||'其他',
    phone:p.phone, address:p.address, contact:p.contact||'',
    idno:'', birth:'', taxid:'', terms:'', checkPeriod:'', invoiceType:'', truck:'', deliveryTime:'',
    currentFert:p.brand||'', price:p.price||'', conditions:'', grade:'',
    freq:o.freq||null, last:o.last||'', next:o.next||'', notes:p.notes||'',
    inter:o.inter?[...o.inter]:[], fromProspect:id
  };
  closeModal();
  editCustomer(c, true);
}

// ========== 我的客戶 ==========
// 由地址取「縣市」（去掉郵遞區號後，取開頭 縣/市）
function cityOf(addr){
  if(!addr) return '';
  let s=String(addr).replace(/^[0-9０-９]+\s*/,'').trim();
  const m=s.match(/^[一-龥]{1,2}[縣市]/);
  return m?normR(m[0]):'';
}
function cityCmp(a,b){
  const ia=REGION_ORDER.findIndex(x=>normR(a).includes(x));
  const ib=REGION_ORDER.findIndex(x=>normR(b).includes(x));
  return (ia<0?99:ia)-(ib<0?99:ib)||a.localeCompare(b);
}
// 客戶分區用縣市：經銷商以「經銷區域」、直接農民以「使用肥料區域」第一筆判讀；未填則退回基本資料地址
function custCity(c){
  const regs = c.type==='經銷商' ? c.salesRegions : c.type==='直接農民' ? c.fertRegions : null;
  if(Array.isArray(regs)){ for(const r of regs){ const ci=cityOf(r); if(ci) return ci; } }
  return cityOf(c.address);
}
// 地區（縣市＋鄉鎮市區，例：台南市佳里區）；顯示用「台」
function regionFull(addr){
  const c=cityOf(addr), d=district(addr);
  if(!c&&!d) return '未填地區';
  return ((c||'')+(d||'')).replace(/臺/g,'台');
}
// 取一筆電話，以手機（09開頭）優先
function pickPhone(p){
  if(!p) return '';
  const parts=String(p).split(/[\/、,，;；\s]+/).map(x=>x.trim()).filter(Boolean);
  const mob=parts.find(x=>/^09\d{8}$/.test(x.replace(/[^\d]/g,'')));
  return mob||parts[0]||'';
}
let cFilter={q:'', grade:'', type:'', city:'', town:'', org:'', status:'active'};
// 依狀態取基底名單：使用中（隱藏停用）或 停用客戶
function custStatusBase(){ return cFilter.status==='inactive' ? customers.filter(c=>c.inactive) : customers.filter(c=>!c.inactive); }
function renderCustomers(){
  let h=`<div class="info">🔒 這一頁的資料（含身分證、統編、出生年月日）只儲存在你這台裝置的瀏覽器，不會上傳。請定期到「設定」備份。</div>`;
  // 搜尋框：只更新結果區、不重建輸入框，並避開中文（注音）組字中觸發搜尋
  h+=`<div class="search"><input id="cust-q" placeholder="🔍 搜尋我的客戶" value="${esc(cFilter.q)}" oninput="onCustSearchInput(this)" oncompositionstart="cFilter._composing=true" oncompositionend="cFilter._composing=false;onCustSearchInput(this)"></div>`;
  const base=custStatusBase();
  const activeN=customers.filter(c=>!c.inactive).length, inactiveN=customers.filter(c=>c.inactive).length;
  // 篩選下拉（改用下拉式選單，畫面不擁擠）
  const gc={}; base.forEach(c=>{ gc[c.grade||'']=(gc[c.grade||'']||0)+1; });
  const tcnt={}; base.forEach(c=>{ const t=c.type||'其他'; tcnt[t]=(tcnt[t]||0)+1; });
  const types=CUST_TYPES.filter(t=>tcnt[t]);
  const cities=[...new Set(base.map(c=>custCity(c)).filter(Boolean))].sort(cityCmp);
  const orgs=[...new Set(base.map(c=>c.org).filter(Boolean))].sort();
  h+=`<div class="field-2">
      <div class="field"><label>分級</label><select onchange="cFilter.grade=this.value;renderCustomers()">
        <option value="">全部分級（${base.length}）</option>
        ${GRADES.map(g=>`<option value="${g}" ${cFilter.grade===g?'selected':''}>${g}・${GRADE_LABEL[g]}（${gc[g]||0}）</option>`).join('')}
        <option value="none" ${cFilter.grade==='none'?'selected':''}>未分級（${gc['']||0}）</option></select></div>
      <div class="field"><label>通路</label><select onchange="cFilter.type=this.value;renderCustomers()">
        <option value="">全部通路</option>
        ${types.map(t=>`<option value="${esc(t)}" ${cFilter.type===t?'selected':''}>${esc(t)}（${tcnt[t]}）</option>`).join('')}</select></div></div>`;
  h+=`<div class="field-2">
      <div class="field"><label>地區</label><select onchange="setCCity(this.value)">
        <option value="">全部地區</option>${cities.map(ci=>`<option value="${esc(ci)}" ${cFilter.city===ci?'selected':''}>${esc(ci)}</option>`).join('')}</select></div>
      <div class="field"><label>組織</label><select onchange="cFilter.org=this.value;renderCustResults()">
        <option value="">全部組織</option>${orgs.map(o=>`<option value="${esc(o)}" ${cFilter.org===o?'selected':''}>${esc(o)}</option>`).join('')}
        <option value="__none" ${cFilter.org==='__none'?'selected':''}>（未分組）</option></select></div></div>`;
  // 鄉鎮篩選：選了地區（縣市）才出現，依目前分級／通路／組織／地區動態列出有客戶的鄉鎮
  if(cFilter.city){
    const core=countyCore(cFilter.city);
    const tc={};
    base.forEach(c=>{ if((cFilter.grade==='none'?c.grade:(cFilter.grade&&c.grade!==cFilter.grade))) return;
      if(cFilter.type&&(c.type||'其他')!==cFilter.type) return;
      if(custCity(c)!==cFilter.city) return;
      if(cFilter.org==='__none'?c.org:(cFilter.org&&(c.org||'')!==cFilter.org)) return;
      const tn=matchTown(c.address,core); if(tn) tc[tn]=(tc[tn]||0)+1; });
    const tl=Object.keys(tc).sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    if(!tl.includes(cFilter.town)) cFilter.town='';
    if(tl.length){
      h+=`<div class="field"><label>鄉鎮</label><select onchange="setCTown(this.value)">
          <option value="" ${cFilter.town===''?'selected':''}>全部鄉鎮</option>
          ${tl.map(t=>`<option value="${esc(t)}" ${cFilter.town===t?'selected':''}>${esc(t)}（${tc[t]}）</option>`).join('')}</select></div>`;
    }
  } else if(cFilter.town){ cFilter.town=''; }
  h+=`<div class="field"><label>狀態</label><select onchange="cFilter.status=this.value;renderCustomers()">
        <option value="active" ${cFilter.status!=='inactive'?'selected':''}>✅ 使用中（${activeN}）</option>
        <option value="inactive" ${cFilter.status==='inactive'?'selected':''}>⏸️ 停用客戶（${inactiveN}）</option></select></div>`;
  h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" style="width:100%;padding:14px;font-size:16px;font-weight:700" onclick="custSearch()">🔍 搜尋客戶</button></div>`;
  h+=`<div class="btn-row" style="margin-top:6px"><button class="btn btn-pri" style="width:100%;padding:13px;font-weight:700" onclick="editCustomer(null,true)">＋ 手動新增客戶（下拉選欄位）</button></div>`;
  h+=`<div class="btn-row" style="margin-top:6px;gap:6px"><button class="btn btn-out" onclick="custPasteImport()">📋 貼文字自動建檔</button><button class="btn btn-out" onclick="orgManager()">🏷️ 整理組織（批次歸戶）</button></div>`;
  h+=`<div id="cust-results"></div>`;
  viewHTML(h);
  renderCustResults();
}
function onCustSearchInput(el){ cFilter.q=el.value; if(cFilter._composing) return; renderCustResults(); }
function renderCustResults(){
  const box=document.getElementById('cust-results'); if(!box) return;
  const q=cFilter.q.trim();
  const base=custStatusBase();
  const tcore = cFilter.city ? countyCore(cFilter.city) : '';
  const res=base.filter(c=>{
    if(cFilter.grade==='none'){ if(c.grade) return false; }
    else if(cFilter.grade){ if(c.grade!==cFilter.grade) return false; }
    if(cFilter.type && (c.type||'其他')!==cFilter.type) return false;
    if(cFilter.city && custCity(c)!==cFilter.city) return false;
    if(cFilter.town && matchTown(c.address,tcore)!==cFilter.town) return false;
    if(cFilter.org==='__none'){ if(c.org) return false; }
    else if(cFilter.org){ if((c.org||'')!==cFilter.org) return false; }
    return !q||(c.name+c.phone+c.address+(c.contact||'')+(c.org||'')).includes(q);
  });
  const active = cFilter.grade||cFilter.type||cFilter.city||cFilter.town||cFilter.org||q;
  let h=`<div class="count">${cFilter.status==='inactive'?`⏸️ 停用客戶 ${base.length} 位`:`共 ${base.length} 位客戶`}${active?`，符合 ${res.length} 位`:''}</div>`;
  // 篩選後可一鍵把這批客戶加進「拜訪行程」
  const pickedKeys=new Set((smartCfg.picks||[]).map(x=>x.key));
  const addable=res.filter(c=>!pickedKeys.has('c'+c.id) && c.address);
  if(addable.length){
    h+=`<div class="btn-row" style="margin:0 0 8px"><button class="btn btn-pri" onclick="custAddAllToRoute()">＋ 將篩選後 ${addable.length} 位加入拜訪行程</button></div>`;
  }
  if(!res.length){
    h+=`<div class="card"><div class="empty"><div class="big">${cFilter.status==='inactive'?'⏸️':'👤'}</div>${cFilter.status==='inactive'?'目前沒有停用的客戶。':(customers.length?'找不到符合的客戶':'還沒有客戶。<br>點右下角 ＋ 新增，或到名單「轉為我的客戶」。')}</div></div>`;
  } else {
    // 依地區分組（縣市層級），每個縣市獨立一塊
    const cityKey=c=>{ const ci=custCity(c); return ci?ci.replace(/臺/g,'台'):'未填地區'; };
    const groups={};
    res.forEach(c=>{ const d=cityKey(c); (groups[d]=groups[d]||[]).push(c); });
    const dists=Object.keys(groups).sort((a,b)=>{ if(a==='未填地區')return 1; if(b==='未填地區')return -1; return cityCmp(a,b)||a.localeCompare(b); });
    dists.forEach(d=>{
      const list=groups[d];
      h+=`<div class="sec-title"><span class="bar"></span>${esc(d)} <span style="color:var(--muted);font-weight:400;font-size:12px">${list.length} 位</span></div>`;
      // 地區內再依通路分類
      const byType={};
      list.forEach(c=>{ const t=c.type||'其他'; (byType[t]=byType[t]||[]).push(c); });
      const typeOrder=CUST_TYPES.filter(t=>byType[t]).concat(Object.keys(byType).filter(t=>!CUST_TYPES.includes(t)));
      h+=`<div class="card">`;
      typeOrder.forEach(t=>{
        h+=`<div style="display:flex;align-items:center;gap:7px;padding:7px 4px 4px;font-size:12px;color:var(--muted)"><span class="badge b-${t}">${esc(t)}</span><span>${byType[t].length} 位</span></div>`;
        byType[t].slice().sort((a,b)=>a.name.localeCompare(b.name)).forEach(c=>{
          const di=dueInfo(c);
          const gtag=c.grade?`<span class="badge grade-${c.grade}">${c.grade}</span>`:'';
          const otag=c.org?`<span class="badge" style="background:#64748b;color:#fff">${esc(c.org)}</span>`:'';
          const itag=c.inactive?`<span class="badge" style="background:#9a9a8a;color:#fff">⏸️ 停用</span>`:'';
          const pill=(c.inactive?'':(di?`<span class="badge ${di.cls}">${di.txt}</span>`:''))+gtag+otag+itag;
          const inRoute=pickedKeys.has('c'+c.id);
          const addBtn = c.address ? `<button class="btn btn-out" style="flex:none;padding:6px 10px;font-size:13px;${inRoute?'color:var(--green);border-color:var(--green)':''}" onclick="event.stopPropagation();${inRoute?`custAddToRoute('${c.id}')`:`routeAskDay('cust','${c.id}')`}">${inRoute?'✅ 已排':'🗓 排路線'}</button>` : '';
          h+=`<div class="item" onclick="viewCustomer('${c.id}')">
            <div class="avatar" style="background:${colorFor(c.name)}">${esc((c.name||'?').trim().charAt(0))}</div>
            <div class="body"><div class="nm">${esc(c.name)}</div><div class="sub">${esc(pickPhone(c.phone)||'—')}</div>${pill?`<div class="meta" style="margin-top:5px">${pill}</div>`:''}</div>
            ${addBtn}
          </div>`;
        });
      });
      h+=`</div>`;
    });
  }
  box.innerHTML=h;
  return res.length;
}
function custSearch(){
  const el=document.getElementById('cust-q'); if(el) cFilter.q=el.value;
  const n=renderCustResults();
  const box=document.getElementById('cust-results');
  if(box) box.scrollIntoView({behavior:'smooth', block:'start'});
  toast(`🔍 找到 ${n} 位客戶`);
}
function setCGrade(g){ cFilter.grade=g; renderCustomers(); }
function setCType(t){ cFilter.type=t; renderCustomers(); }
function setCCity(ci){ cFilter.city=ci; cFilter.town=''; renderCustomers(); }
function setCTown(t){ cFilter.town=t; renderCustResults(); }
// 把一位客戶做成「智慧拜訪規劃」的指定加入項目（與 smartPool 同結構）
function custPickItem(c){
  const chan=TYPE2CHAN[c.type]||c.type||'其他';
  return {key:'c'+c.id, kind:'cust', id:c.id, name:c.name, channel:chan, status:'existing',
    grade:c.grade||'', address:c.address||'', phone:c.phone||'', district:district(c.address),
    organic:chan==='有機農戶'?'org':'non', area:custAreaHa(c), dwell:SMART_DWELL, fixed:''};
}
function custAddToRoute(id){
  const c=findCust(id); if(!c) return;
  if(!c.address){ toast('此客戶沒有地址，無法排入行程'); return; }
  if(smartCfg.picks.some(x=>x.key==='c'+id)){ toast('已在拜訪行程名單中'); renderCustResults(); return; }
  smartCfg.picks.push(custPickItem(c)); sfx('success'); toast('已加入拜訪行程：'+c.name); renderCustResults();
}
function custAddAllToRoute(){
  const q=cFilter.q.trim();
  const tcore=cFilter.city?countyCore(cFilter.city):'';
  const exist=new Set(smartCfg.picks.map(x=>x.key));
  let n=0;
  custStatusBase().forEach(c=>{
    if(cFilter.grade==='none'?c.grade:(cFilter.grade&&c.grade!==cFilter.grade)) return;
    if(cFilter.type&&(c.type||'其他')!==cFilter.type) return;
    if(cFilter.city&&custCity(c)!==cFilter.city) return;
    if(cFilter.town&&matchTown(c.address,tcore)!==cFilter.town) return;
    if(cFilter.org==='__none'?c.org:(cFilter.org&&(c.org||'')!==cFilter.org)) return;
    if(q&&!(c.name+c.phone+c.address+(c.contact||'')+(c.org||'')).includes(q)) return;
    if(!c.address||exist.has('c'+c.id)) return;
    smartCfg.picks.push(custPickItem(c)); exist.add('c'+c.id); n++;
  });
  if(n){ sfx('success'); toast(`已加入 ${n} 位到拜訪行程，可到「排路線」排程`); } else toast('沒有可加入的客戶');
  renderCustResults();
}

// ---------- 組織（批次歸戶）----------
function orgManager(){
  const orgs=[...new Set(customers.map(c=>c.org).filter(Boolean))].sort();
  const pre=(cFilter.org && cFilter.org!=='__none')?cFilter.org:'';
  let h=`<div class="field"><label>組織名稱</label><input id="org-name" list="org-dl" placeholder="例如 打貓合作社" value="${esc(pre)}"><datalist id="org-dl">${orgs.map(o=>`<option value="${esc(o)}">`).join('')}</datalist></div>`;
  h+=`<div class="search" style="margin-top:4px"><input id="org-q" placeholder="🔍 篩選客戶名稱" oninput="orgFilterList(this.value)"></div>`;
  h+=`<div class="hint" style="margin:6px 0;color:var(--muted);font-size:11.5px;line-height:1.6">勾選要歸入此組織的客戶，按下方「指派」。可重複操作，把不同客戶加進同一個組織。</div>`;
  h+=`<div id="org-list" style="max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:10px">`;
  customers.slice().sort((a,b)=>cityCmp(cityOf(a.address),cityOf(b.address))||a.name.localeCompare(b.name)).forEach(c=>{
    h+=`<label class="org-pick" data-name="${esc(c.name)}" style="display:flex;align-items:center;gap:9px;padding:9px 11px;border-bottom:1px solid var(--line)">
      <input type="checkbox" value="${c.id}" style="width:18px;height:18px;flex:none">
      <span style="flex:1;min-width:0"><b>${esc(c.name)}</b> <span style="color:var(--muted);font-size:12px">${esc(cityOf(c.address)||'')}</span>${c.org?` <span class="badge" style="background:#64748b;color:#fff">${esc(c.org)}</span>`:''}</span></label>`;
  });
  h+=`</div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="assignOrg()">指派到組織</button></div>`;
  openModal('整理組織', h);
}
function orgFilterList(q){ q=(q||'').trim(); document.querySelectorAll('#org-list .org-pick').forEach(el=>{ el.style.display=(!q||el.dataset.name.includes(q))?'flex':'none'; }); }
function assignOrg(){
  const name=$('#org-name').value.trim(); if(!name){ toast('請輸入組織名稱'); return; }
  const ids=[...document.querySelectorAll('#org-list input:checked')].map(i=>i.value);
  if(!ids.length){ toast('請至少勾選一位客戶'); return; }
  const set=new Set(ids); let n=0;
  customers.forEach(c=>{ if(set.has(c.id)){ c.org=name; n++; } });
  saveCust(); closeModal(); toast(`已將 ${n} 位歸入「${name}」`); renderCustomers();
}

// ===== 客戶詳情：卡片選單（一張卡片 → 一頁內容）=====
const CUST_SECTIONS = [
  {key:'basic',    icon:'📋', title:'基本資料'},
  {key:'products', icon:'💰', title:'產品報價'},
  {key:'rivals',   icon:'⚔️', title:'競品肥料'},
  {key:'deal',     icon:'🚚', title:'交易 / 配送'},
  {key:'farm',     icon:'🌱', title:'種植 / 用肥'},
  {key:'visit',    icon:'📅', title:'拜訪管理'},
  {key:'follow',   icon:'🔔', title:'後續跟進'},
  {key:'inter',    icon:'💬', title:'互動紀錄'},
  {key:'notes',    icon:'📝', title:'備註'},
];
// 三大群組（卡片）：基本資料(含交易配送/種植用肥/備註)、產品相關價格(報價/競品)、拜訪管理(分級/跟進/互動)
const CUST_GROUPS = [
  {key:'profile', icon:'📋', title:'基本資料'},
  {key:'pricing', icon:'💰', title:'產品相關價格'},
  {key:'mgmt',    icon:'📅', title:'拜訪管理'},
];
function groupSummary(c,key){
  if(key==='profile'){ const parts=[regionFull(c.address)].filter(x=>x&&x!=='未填地區'); const ph=pickPhone(c.phone); if(ph)parts.push(ph); if(c.checkPeriod)parts.push('票期 '+c.checkPeriod); const rg=c.type==='經銷商'?(c.salesRegions||[]):c.type==='直接農民'?(c.fertRegions||[]):[]; if(rg.length)parts.push((c.type==='經銷商'?'經銷區 ':'肥料區 ')+rg.length); return parts.length?parts.join('・'):'點此填寫'; }
  if(key==='pricing'){ const a=[]; const np=(c.products||[]).length, nr=(c.rivals||[]).length; if(np)a.push(np+' 報價'); if(nr)a.push(nr+' 競品'); return a.length?a.join('・'):'尚未填寫'; }
  if(key==='mgmt'){ const di=dueInfo(c); const open=(c.follow||[]).filter(f=>!f.done).length; const a=[c.grade?gradeText(c.grade):'未分級']; if(di)a.push('下次 '+di.txt); if(open)a.push(open+' 待辦'); return a.join('・'); }
  return '';
}
function custSectionSummary(c,key){
  switch(key){
    case 'basic':    return [pickPhone(c.phone),regionFull(c.address)].filter(x=>x&&x!=='未填地區').join('・')||'點此填寫';
    case 'products': return (c.products&&c.products.length)?`${c.products.length} 筆報價`:'尚未填寫';
    case 'rivals':   return (c.rivals&&c.rivals.length)?`${c.rivals.length} 筆競品`:'尚未填寫';
    case 'deal':     { const parts=[]; if(c.checkPeriod)parts.push('票期：'+c.checkPeriod); if(c.invoiceType)parts.push(c.invoiceType); if(c.creditLimit)parts.push('額度 '+c.creditLimit+' 萬'); const rg=c.type==='經銷商'?(c.salesRegions||[]):c.type==='直接農民'?(c.fertRegions||[]):[]; if(rg.length)parts.push((c.type==='經銷商'?'經銷區':'肥料區')+' '+rg.length); if(Array.isArray(c.mapLocations)&&c.mapLocations.length)parts.push('📍'+c.mapLocations.length); return parts.length?parts.join('・'):'尚未設定'; }
    case 'farm':     { const a=[]; if(c.plantArea)a.push(c.plantArea+(c.plantAreaUnit||'公頃')); if(Array.isArray(c.crops)&&c.crops.length)a.push(c.crops.slice(0,2).join('、')+(c.crops.length>2?'…':'')); if(c.fertTons)a.push(c.fertTons+'噸/年'); return a.length?a.join('・'):'尚未填寫'; }
    case 'visit':    { const di=dueInfo(c); return (c.grade?gradeText(c.grade):'未分級')+(di?`・下次 ${di.txt}`:''); }
    case 'follow':   { const n=(c.follow||[]).filter(f=>!f.done).length; return n?`${n} 項待辦`:'無待辦'; }
    case 'inter':    return (c.inter&&c.inter.length)?`${c.inter.length} 筆紀錄`:'尚無紀錄';
    case 'notes':    return c.notes?String(c.notes).slice(0,16)+(c.notes.length>16?'…':''):'無';
  }
  return '';
}
function custTile(id,key,icon,title,sum,onclick){
  return `<div class="item" onclick="${onclick}">
    <div class="avatar" style="background:#64748b;font-size:19px">${icon}</div>
    <div class="body"><div class="nm">${esc(title)}</div><div class="sub">${esc(sum||'')}</div></div>
    <div class="meta" style="color:var(--muted);font-size:20px">›</div></div>`;
}
function viewCustomer(id){
  const c=customers.find(x=>x.id===id); if(!c) return;
  const di=dueInfo(c);
  let h=`<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px">
      <span class="badge b-${c.type}">${c.type}</span>
      ${c.inactive?`<span class="badge" style="background:#9a9a8a;color:#fff">⏸️ 已停用</span>`:''}
      ${c.org?`<span class="badge" style="background:#64748b;color:#fff">🏷️ ${esc(c.org)}</span>`:''}
      ${c.grade?`<span class="badge grade-${c.grade}">${esc(gradeText(c.grade))}</span>`:''}
      ${(!c.inactive&&di)?`<span class="badge ${di.cls}">下次：${di.txt}</span>`:''}</div>`;
  // 經銷 / 使用肥料區域（唯讀總覽，設定後可直接看到）
  const _rg = c.type==='經銷商'?(c.salesRegions||[]):c.type==='直接農民'?(c.fertRegions||[]):[];
  if(_rg.length){
    const _lbl = c.type==='經銷商'?'經銷區域':'使用肥料區域';
    h+=`<div class="card" style="padding:12px 14px"><div class="grp-sub" style="margin-bottom:8px;padding-bottom:6px">📍 ${_lbl}（${_rg.length}）</div>`+
       `<div style="display:flex;flex-wrap:wrap;gap:6px">`+_rg.map(r=>`<span class="reg-chip" style="cursor:default">${r==='線上通路'?'🌐':'📍'} ${esc(r)}</span>`).join('')+`</div>`+
       (c.type==='經銷商'?`<div class="hint" style="color:var(--muted);font-size:11.5px;margin-top:8px">這些區域已在「戰情地圖」標示為有經銷商經營。</div>`:'')+`</div>`;
  }
  h+=`<div class="card">`;
  CUST_GROUPS.forEach(g=>{ h+=custTile(id,g.key,g.icon,g.title,groupSummary(c,g.key),`custGroup('${id}','${g.key}')`); });
  (c.cards||[]).forEach(cd=>{ h+=custTile(id,'cd'+cd.id,'🗂️',cd.title,cd.body?String(cd.body).slice(0,16)+(cd.body.length>16?'…':''):'點此填寫',`custCustomCard('${id}','${cd.id}')`); });
  h+=`</div>`;
  h+=`<div class="btn-row" style="margin-top:2px">
    <button class="btn btn-pri" onclick="custFullView('${id}')">📋 客戶資料全貌（可複製）</button>
    <button class="btn btn-out" onclick="openFormulaCalc('${id}')">🌱 配方計算</button>
  </div>`;
  h+=`<div class="btn-row"><button class="btn btn-out" onclick="addCustCard('${id}')">⚙️ 新增卡片</button>
      <button class="btn btn-gray" onclick="toggleInactive('${id}')">${c.inactive?'▶️ 啟用客戶':'⏸️ 停用客戶'}</button></div>`;
  h+=`<div class="btn-row"><button class="btn btn-red" onclick="delCustomer('${id}')">刪除</button></div>`;
  openModal(c.name, h);
}
function openFormulaCalc(id){
  const c=customers.find(x=>x.id===id); if(!c){ toast('找不到客戶資料'); return; }
  const o=overlay[id]||{};
  const data={
    name: c.name||'',
    address: c.address||'',
    crops: Array.isArray(c.crops)?c.crops:[],
    plantArea: c.plantArea||'',
    plantAreaUnit: c.plantAreaUnit||'公頃',
    crop: (o.fert&&o.fert.crop)||''
  };
  LS.set('fert_crm_import', data);
  window.open('../有機質肥料配方計算系統.html','_blank');
}
function sectionTitleOf(key){ const s=CUST_SECTIONS.find(x=>x.key===key); return s?s.title:key; }
function custBackBar(id){ return `<div class="btn-row" style="margin-top:0;margin-bottom:12px"><button class="btn btn-gray" onclick="viewCustomer('${id}')">← 返回</button></div>`; }
function custSection(id,key){
  const c=findCust(id); if(!c) return;
  let h=custBackBar(id);
  if(key==='basic'){
    h+=`<div class="card">`;
    if(c.sysno)h+=drow('系統編號',esc(c.sysno));
    h+=drow('電話',telLink(c.phone));
    h+=drow('通訊地址',mapLink(c.address));
    if(c.contact)h+=drow('聯絡人',esc(c.contact));
    if(c.filedDate)h+=drow('建檔日期',esc(toROCDate(c.filedDate)));
    if(c.taxid)h+=drow('統一編號',esc(c.taxid));
    if(c.idno)h+=drow('身分證字號',esc(c.idno));
    if(c.birth)h+=drow('出生年月日',esc(toROCDate(c.birth)));
    if(c.regAddress)h+=drow('戶籍地址',mapLink(c.regAddress));
    h+=`</div><div class="btn-row"><button class="btn btn-pri" onclick="editCustomer(findCust('${id}'))">✏️ 編輯基本資料</button></div>`;
  } else if(key==='products'){
    h+=`<div class="card"><div id="prod-rows">${(c.products&&c.products.length?c.products:[]).map(p=>productRowHTML(p)).join('')}</div>`;
    h+=`<button type="button" class="btn btn-out" style="margin-top:8px" onclick="addProductRow()">＋ 新增產品報價</button>`;
    h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="saveCustProducts('${id}')">💾 儲存產品報價</button></div></div>`;
  } else if(key==='rivals'){
    h+=`<div class="card"><div class="hint" style="color:var(--muted);font-size:12px;margin-bottom:8px">目前使用（銷售）的競品肥料，掌握對手價格與條件。</div>`;
    h+=`<div id="rival-rows">${(c.rivals&&c.rivals.length?c.rivals:[]).map(r=>rivalRowHTML(r)).join('')}</div>`;
    h+=`<button type="button" class="btn btn-out" style="margin-top:8px" onclick="addRivalRow()">＋ 新增競品肥料</button>`;
    h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="saveCustRivals('${id}')">💾 儲存競品肥料</button></div></div>`;
  } else if(key==='deal'){
    h+=`<div class="card">`+checkPeriodHTML(c.checkPeriod||'')+invoiceTypeHTML(c.invoiceType||'');
    h+=`<div class="field"><label>額度（萬元）</label><input id="c-credit" type="number" inputmode="decimal" value="${esc(c.creditLimit||'')}" placeholder="例如 50"></div>`;
    if(c.type==='經銷商') h+=regionEditorHTML('經銷區域', getSalesRegions(c), '經銷商實際銷售涵蓋的縣市／鄉鎮');
    else if(c.type==='直接農民') h+=regionEditorHTML('使用肥料區域', getFertRegions(c), '實際施肥的縣市／鄉鎮（與居住地可能不同，影響業績判讀）');
    h+=locEditorHTML(getMapLocs(c));
    if(c.terms)h+=drow('交易條件',esc(c.terms));
    if(c.price)h+=drow('價格',esc(c.price));
    if(c.conditions)h+=drow('其他條件',esc(c.conditions));
    if(c.currentFert)h+=drow('目前用肥',esc(c.currentFert));
    if(c.truck)h+=drow('運送車輛',esc(c.truck));
    if(c.deliveryTime)h+=drow('送貨時間',esc(c.deliveryTime));
    h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="saveCustDeal('${id}')">💾 儲存交易資料</button></div></div>`;
  } else if(key==='farm'){
    const crops=Array.isArray(c.crops)?c.crops:[];
    const months=Array.isArray(c.fertMonths)?c.fertMonths:[];
    const customCrops=crops.filter(x=>!COMMON_CROPS.includes(x));
    h+=`<div class="card">`;
    h+=`<div class="field-2"><div class="field"><label>種植面積</label><input id="c-area" type="number" inputmode="decimal" value="${esc(c.plantArea||'')}" placeholder="例如 2.5"></div>
        <div class="field"><label>單位</label><select id="c-areaunit">${AREA_UNITS.map(u=>`<option ${(c.plantAreaUnit||'公頃')===u?'selected':''}>${u}</option>`).join('')}</select></div></div>`;
    h+=`<div class="field"><label>每年使用肥料噸數（噸）</label><input id="c-ferttons" type="number" inputmode="decimal" value="${esc(c.fertTons||'')}" placeholder="例如 12"></div>`;
    h+=`<div class="field"><label>作物類別（可複選）</label><div class="chips chips-wrap" id="c-crops">`+
       COMMON_CROPS.map(cr=>`<button type="button" class="chip ${crops.includes(cr)?'on':''}" data-c="${esc(cr)}" onclick="this.classList.toggle('on')">${esc(cr)}</button>`).join('')+`</div>`;
    h+=`<input id="c-cropother" placeholder="其他作物（多項用、分隔）" value="${esc(customCrops.join('、'))}" style="margin-top:7px;width:100%;border:1px solid var(--line);border-radius:9px;padding:9px 10px;font-size:14px;font-family:inherit"></div>`;
    h+=`<div class="field"><label>使用肥料時機（月份・可複選）</label><div class="chips chips-wrap" id="c-months">`+
       Array.from({length:12},(_,i)=>i+1).map(m=>`<button type="button" class="chip ${months.includes(m)?'on':''}" data-m="${m}" onclick="this.classList.toggle('on')">${m}月</button>`).join('')+`</div></div>`;
    h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="saveCustFarm('${id}')">💾 儲存種植資料</button></div></div>`;
  } else if(key==='visit'){
    h+=`<div class="card"><div class="field"><label>客戶分級（決定拜訪頻率）</label><select id="c-grade" onchange="if(this.value)document.getElementById('c-freq').value={A:7,B:30,C:90,D:365}[this.value]">
        <option value="" ${!c.grade?'selected':''}>未分級</option>
        ${GRADES.map(g=>`<option value="${g}" ${c.grade===g?'selected':''}>${g} 級・${GRADE_LABEL[g]}拜訪</option>`).join('')}
        </select></div>`;
    h+=`<div class="field-2"><div class="field"><label>拜訪頻率(天)</label><input type="number" id="c-freq" value="${c.freq||''}" min="1"></div>
        <div class="field"><label>下次拜訪日</label>${rocDateInput('c-next',c.next)}</div></div>`;
    h+=`<div class="btn-row"><button class="btn btn-out" onclick="visitForm('cust','${id}')">📍 記錄拜訪</button>
        <button class="btn btn-pri" onclick="saveCustSchedule('${id}')">儲存排程</button></div></div>`;
  } else if(key==='follow'){
    h+=followBlock('cust', id, c.follow);
  } else if(key==='inter'){
    h+=interactionBlock(c.inter, `addCustInter('${id}')`, 'cust', id);
  } else if(key==='notes'){
    h+=`<div class="card"><div class="field"><label>備註</label><textarea id="c-notes" placeholder="輸入備註…">${esc(c.notes||'')}</textarea></div>
        <div class="btn-row"><button class="btn btn-pri" onclick="saveCustNotes('${id}')">💾 儲存備註</button></div></div>`;
  }
  openModal(`${c.name}・${sectionTitleOf(key)}`, h);
}
function findCust(id){ return customers.find(x=>x.id===id); }

// ===== 三大群組編輯頁 =====
function farmFieldsHTML(c){
  const crops=Array.isArray(c.crops)?c.crops:[];
  const months=Array.isArray(c.fertMonths)?c.fertMonths:[];
  const customCrops=crops.filter(x=>!COMMON_CROPS.includes(x));
  let h=`<div class="field-2"><div class="field"><label>種植面積</label><input id="c-area" type="number" inputmode="decimal" value="${esc(c.plantArea||'')}" placeholder="例如 2.5"></div>
      <div class="field"><label>單位</label><select id="c-areaunit">${AREA_UNITS.map(u=>`<option ${(c.plantAreaUnit||'公頃')===u?'selected':''}>${u}</option>`).join('')}</select></div></div>`;
  h+=`<div class="field"><label>每年使用肥料噸數（噸）</label><input id="c-ferttons" type="number" inputmode="decimal" value="${esc(c.fertTons||'')}" placeholder="例如 12"></div>`;
  h+=`<div class="field"><label>作物類別（可複選）</label><div class="chips chips-wrap" id="c-crops">`+
     COMMON_CROPS.map(cr=>`<button type="button" class="chip ${crops.includes(cr)?'on':''}" data-c="${esc(cr)}" onclick="this.classList.toggle('on')">${esc(cr)}</button>`).join('')+`</div>`;
  h+=`<input id="c-cropother" placeholder="其他作物（多項用、分隔）" value="${esc(customCrops.join('、'))}" style="margin-top:7px;width:100%;border:1px solid var(--line);border-radius:9px;padding:9px 10px;font-size:14px;font-family:inherit"></div>`;
  h+=`<div class="field"><label>使用肥料時機（月份・可複選）</label><div class="chips chips-wrap" id="c-months">`+
     Array.from({length:12},(_,i)=>i+1).map(m=>`<button type="button" class="chip ${months.includes(m)?'on':''}" data-m="${m}" onclick="this.classList.toggle('on')">${m}月</button>`).join('')+`</div></div>`;
  return h;
}
function profileRegionBlock(c){
  if(c.type==='經銷商') return regionEditorHTML('經銷區域', getSalesRegions(c), '經銷商實際銷售涵蓋的縣市／鄉鎮');
  if(c.type==='直接農民') return regionEditorHTML('使用肥料區域', getFertRegions(c), '實際施肥的縣市／鄉鎮（與居住地可能不同，影響業績判讀）');
  return '';
}
function onProfileTypeChange(){
  const t=$('#f-type').value; const c=findCust(window._curCustId); if(!c) return;
  const rw=document.getElementById('reg-wrap');
  if(rw) rw.innerHTML = t==='經銷商'?regionEditorHTML('經銷區域',getSalesRegions(c),'經銷商實際銷售涵蓋的縣市／鄉鎮'):t==='直接農民'?regionEditorHTML('使用肥料區域',getFertRegions(c),'實際施肥的縣市／鄉鎮（與居住地可能不同，影響業績判讀）'):'';
  const fw=document.getElementById('farm-wrap'); if(fw) fw.style.display=(t==='經銷商')?'none':'';
}
function custGroup(id,key){
  const c=findCust(id); if(!c) return;
  window._curCustId=id;
  let h=custBackBar(id);
  if(key==='profile'){
    const _orgs=[...new Set(customers.map(x=>x.org).filter(Boolean))].sort();
    h+=`<div class="card"><div class="grp-sub">📋 基本資料</div>`;
    h+=field('名稱','f-name',c.name,'text',true,'客戶名稱');
    h+=`<div class="field"><label>客戶類型</label><select id="f-type" onchange="onProfileTypeChange()">${CUST_TYPES.map(t=>`<option ${c.type===t?'selected':''}>${t}</option>`).join('')}</select></div>`;
    h+=`<div class="field"><label>所屬組織</label><input id="f-org" list="f-org-dl" value="${esc(c.org||'')}" placeholder="例如 打貓合作社"><datalist id="f-org-dl">${_orgs.map(o=>`<option value="${esc(o)}">`).join('')}</datalist></div>`;
    h+=field('系統編號','f-sysno',c.sysno);
    h+=field('電話','f-phone',c.phone,'tel');
    h+=field('聯絡人','f-contact',c.contact);
    h+=field('通訊地址','f-address',c.address);
    h+=field('建檔日期','f-filedDate',c.filedDate,'date');
    h+=`</div>`;
    h+=`<div class="card sens-card"><div class="grp-sub">🔒 稅務 / 法務（敏感，僅存本機）</div>`;
    h+=field('統一編號','f-taxid',c.taxid);
    h+=field('身分證字號','f-idno',c.idno);
    h+=field('出生年月日','f-birth',c.birth,'date');
    h+=field('戶籍地址','f-regAddress',c.regAddress);
    h+=`</div>`;
    h+=`<div class="card"><div class="grp-sub">🚚 交易 / 配送</div>`;
    h+=checkPeriodHTML(c.checkPeriod||'');
    h+=invoiceTypeHTML(c.invoiceType||'');
    h+=field('額度（萬元）','f-creditLimit',c.creditLimit,'number',false,'例如 50');
    h+=mortgageEditorHTML(c);
    h+=`<div id="reg-wrap">`+profileRegionBlock(c)+`</div>`;
    h+=locEditorHTML(getMapLocs(c));
    h+=field('其他條件','f-conditions',c.conditions);
    h+=field('運送車輛大小','f-truck',c.truck,'text',false,'例如 3.5噸 / 小貨車');
    h+=field('送貨時間','f-deliveryTime',c.deliveryTime,'text',false,'例如 週二上午');
    h+=`</div>`;
    h+=`<div class="card" id="farm-wrap" style="${c.type==='經銷商'?'display:none':''}"><div class="grp-sub">🌱 種植 / 用肥</div>`+farmFieldsHTML(c)+`</div>`;
    h+=`<div class="card"><div class="grp-sub">📝 備註</div><div class="field"><textarea id="f-notes" placeholder="輸入備註…">${esc(c.notes||'')}</textarea></div></div>`;
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="saveCustProfile('${id}')">💾 儲存基本資料</button></div>`;
    openModal(`${c.name}・基本資料`, h);
  } else if(key==='pricing'){
    h+=`<div class="card"><div class="grp-sub">💰 產品報價</div><div id="prod-rows">${(c.products||[]).map(productRowHTML).join('')}</div>`;
    h+=`<button type="button" class="btn btn-out" style="margin-top:8px" onclick="addProductRow()">＋ 新增產品報價</button></div>`;
    h+=`<div class="card"><div class="grp-sub">⚔️ 競品肥料</div><div class="hint" style="color:var(--muted);font-size:12px;margin-bottom:8px">目前使用（銷售）的競品肥料，掌握對手價格與條件。</div><div id="rival-rows">${(c.rivals||[]).map(rivalRowHTML).join('')}</div>`;
    h+=`<button type="button" class="btn btn-out" style="margin-top:8px" onclick="addRivalRow()">＋ 新增競品肥料</button></div>`;
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="saveCustPricing('${id}')">💾 儲存產品 / 競品</button></div>`;
    openModal(`${c.name}・產品相關價格`, h);
  } else if(key==='mgmt'){
    h+=`<div class="card"><div class="grp-sub">📅 拜訪分級</div>`;
    h+=`<div class="field"><label>客戶分級（決定拜訪頻率）</label><select id="c-grade" onchange="if(this.value)document.getElementById('c-freq').value={A:7,B:30,C:90,D:365}[this.value]">
        <option value="" ${!c.grade?'selected':''}>未分級</option>
        ${GRADES.map(g=>`<option value="${g}" ${c.grade===g?'selected':''}>${g} 級・${GRADE_LABEL[g]}拜訪</option>`).join('')}
        </select></div>`;
    h+=`<div class="field-2"><div class="field"><label>拜訪頻率(天)</label><input type="number" id="c-freq" value="${c.freq||''}" min="1"></div>
        <div class="field"><label>下次拜訪日</label>${rocDateInput('c-next',c.next)}</div></div>`;
    h+=`<div class="btn-row"><button class="btn btn-out" onclick="visitForm('cust','${id}')">📍 記錄拜訪</button>
        <button class="btn btn-pri" onclick="saveCustSchedule('${id}')">儲存排程</button></div></div>`;
    h+=followBlock('cust', id, c.follow);
    h+=interactionBlock(c.inter, `addCustInter('${id}')`, 'cust', id);
    openModal(`${c.name}・拜訪管理`, h);
  }
}
function saveCustProfile(id){
  const c=findCust(id); const g=i=>{const e=$('#'+i); return e?e.value.trim():'';};
  const name=g('f-name'); if(!name){ toast('請填寫名稱'); return; }
  const type=$('#f-type').value;
  Object.assign(c,{ name, type, org:g('f-org'), sysno:g('f-sysno'), phone:g('f-phone'), contact:g('f-contact'),
    address:g('f-address'), filedDate:g('f-filedDate'), taxid:g('f-taxid'), idno:g('f-idno'), birth:g('f-birth'), regAddress:g('f-regAddress'),
    checkPeriod:readCheckPeriod(), invoiceType:g('f-invoiceType'), creditLimit:g('f-creditLimit'), conditions:g('f-conditions'),
    mortgageSet:($('#f-mortset')?$('#f-mortset').value:''), mortgageType:($('#f-morttype')?$('#f-morttype').value:''), mortgageAmount:g('f-mortamt'),
    truck:g('f-truck'), deliveryTime:g('f-deliveryTime'), notes:g('f-notes') });
  const regs=readRegionChips(); if(type==='經銷商') c.salesRegions=regs; else if(type==='直接農民') c.fertRegions=regs;
  c.mapLocations=readMapLocs();
  if(type!=='經銷商'){
    c.plantArea=g('c-area'); c.plantAreaUnit=$('#c-areaunit')?$('#c-areaunit').value:'公頃'; c.fertTons=g('c-ferttons');
    const sel=[...document.querySelectorAll('#c-crops .chip.on')].map(b=>b.dataset.c);
    const other=(g('c-cropother')||'').split(/[、,，\s]+/).map(s=>s.trim()).filter(Boolean);
    c.crops=[...new Set([...sel,...other])];
    c.fertMonths=[...document.querySelectorAll('#c-months .chip.on')].map(b=>+b.dataset.m).sort((a,b)=>a-b);
  }
  saveCust(); toast('已儲存基本資料'); render(); custGroup(id,'profile');
}
function saveCustPricing(id){ const c=findCust(id); c.products=readProducts(); c.rivals=readRivals(); saveCust(); toast('已儲存產品 / 競品'); render(); custGroup(id,'pricing'); }

// ===== 客戶資料全貌（一頁式・可複製）=====
function buildFullProfile(c){
  const secs=[];
  const b=[]; const add=(k,v)=>{ if(v!==''&&v!=null) b.push([k,v]); };
  add('名稱',c.name); add('類型',c.type); add('所屬組織',c.org); add('系統編號',c.sysno);
  add('電話',c.phone); add('聯絡人',c.contact); add('通訊地址',c.address); add('建檔日期',toROCDate(c.filedDate));
  add('統一編號',c.taxid); add('身分證字號',c.idno); add('出生年月日',toROCDate(c.birth)); add('戶籍地址',c.regAddress);
  if(c.notes) b.push(['備註',c.notes]);
  secs.push({title:'基本資料', rows:b});
  const d=[]; const addd=(k,v)=>{ if(v!==''&&v!=null) d.push([k,v]); };
  addd('票期',c.checkPeriod); addd('發票形式',c.invoiceType); addd('額度（萬元）',c.creditLimit);
  const regs = c.type==='經銷商'?(c.salesRegions||[]):c.type==='直接農民'?(c.fertRegions||[]):[];
  if(regs.length) addd(c.type==='經銷商'?'經銷區域':'使用肥料區域', regs.join('、'));
  (c.mapLocations||[]).forEach((l,i)=> d.push([`位置${i+1}（${l.type}）`, l.url]));
  addd('抵押設定',mortgageSummary(c)); addd('其他條件',c.conditions);
  addd('運送車輛',c.truck); addd('送貨時間',c.deliveryTime);
  secs.push({title:'交易 / 配送', rows:d});
  if(c.type!=='經銷商'){
    const f=[];
    if(c.plantArea) f.push(['種植面積', c.plantArea+(c.plantAreaUnit||'公頃')]);
    if(Array.isArray(c.crops)&&c.crops.length) f.push(['作物類別', c.crops.join('、')]);
    if(c.fertTons) f.push(['每年用肥噸數', c.fertTons+' 噸']);
    if(Array.isArray(c.fertMonths)&&c.fertMonths.length) f.push(['使用肥料時機', c.fertMonths.map(m=>m+'月').join('、')]);
    if(f.length) secs.push({title:'種植 / 用肥', rows:f});
  }
  secs.push({title:'產品報價', rows:(c.products||[]).map((p,i)=>[`產品${i+1}`, `${p.name||''} ${prodText(p)}`.trim()])});
  secs.push({title:'競品肥料', rows:(c.rivals||[]).map((r,i)=>[`競品${i+1}`, `${r.name||''} ${rivalText(r)}${r.note?'（'+r.note+'）':''}`.trim()])});
  const m=[]; m.push(['分級', c.grade?gradeText(c.grade):'未分級']);
  if(c.freq) m.push(['拜訪頻率', c.freq+' 天']);
  if(c.next) m.push(['下次拜訪', c.next]); if(c.last) m.push(['最近拜訪', c.last]);
  (c.follow||[]).filter(f=>!f.done).forEach((f,i)=> m.push([`待辦${i+1}`, f.text+(f.due?'（'+f.due+'）':'')]));
  secs.push({title:'拜訪管理', rows:m});
  const inter=(c.inter||[]).slice(-5).reverse().map(it=>[it.date||'', `${it.type||''} ${it.content||''}`.trim()]);
  if(inter.length) secs.push({title:'互動紀錄（近5筆）', rows:inter});
  return secs;
}
function custFullText(c){
  let out=`【${c.name}】${c.type||''}${c.inactive?'（已停用）':''}\n`;
  buildFullProfile(c).forEach(s=>{ if(!s.rows.length) return; out+=`\n■ ${s.title}\n`; s.rows.forEach(([k,v])=>{ out+=(k?`${k}：`:'')+v+'\n'; }); });
  return out.trim();
}
function custFullView(id){
  const c=findCust(id); if(!c) return;
  let h=custBackBar(id);
  h+=`<div class="btn-row" style="margin-top:0;margin-bottom:6px"><button class="btn btn-pri" onclick="copyCustFull('${id}')">📋 複製全部文字</button>
      <button class="btn btn-out" onclick="exportCustPDF('${id}')">🖨️ 輸出 PDF</button></div>`;
  h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;margin:0 2px 10px">「輸出 PDF」會開啟列印預覽，iPhone 可選「儲存到檔案」存成 PDF，再用 LINE/Email 傳出。</div>`;
  buildFullProfile(c).forEach(s=>{ if(!s.rows.length) return; h+=`<div class="grp-sub" style="margin:8px 0 6px 2px">${esc(s.title)}</div><div class="card">`; s.rows.forEach(([k,v])=>{ h+=drow(k||'·', esc(String(v))); }); h+=`</div>`; });
  openModal(`${c.name}・資料全貌`, h);
}
function buildCustPrintHTML(c){
  const secs=buildFullProfile(c);
  let body=`<h1>${esc(c.name)}</h1><div class="sub">${esc(c.type||'')}${c.inactive?'（已停用）':''} ｜ 碩成肥料 ｜ 列印日期 ${esc(todayStr())}</div>`;
  secs.forEach(s=>{ if(!s.rows.length) return; body+=`<h2>${esc(s.title)}</h2><table>`; s.rows.forEach(([k,v])=>{ body+=`<tr><th>${esc(k||'·')}</th><td>${esc(String(v))}</td></tr>`; }); body+=`</table>`; });
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.name)}_客戶資料</title>
<style>*{box-sizing:border-box}body{font-family:-apple-system,"PingFang TC","Microsoft JhengHei",system-ui,sans-serif;color:#1f2937;margin:18px;font-size:13px;line-height:1.55}
h1{font-size:20px;margin:0 0 4px}.sub{color:#666;font-size:12px;margin-bottom:16px;border-bottom:2px solid #1b4d8f;padding-bottom:9px}
h2{font-size:14px;color:#143a6e;margin:15px 0 6px;border-left:4px solid #1b4d8f;padding-left:8px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
th,td{border:1px solid #d8dee8;padding:6px 8px;text-align:left;vertical-align:top;word-break:break-word}
th{width:32%;background:#eef2f8;font-weight:700;color:#143a6e;white-space:nowrap}
@page{margin:12mm}@media print{body{margin:0}}</style></head>
<body>${body}<scr`+`ipt>window.onload=function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},350);};</scr`+`ipt></body></html>`;
}
function exportCustPDF(id){
  const c=findCust(id); if(!c){ return; }
  const html=buildCustPrintHTML(c);
  const w=window.open('','_blank');
  if(w&&w.document){ w.document.open(); w.document.write(html); w.document.close(); return; }
  // 後備：用隱藏 iframe 列印（彈窗被擋時）
  let ifr=document.getElementById('pdf-frame'); if(ifr) ifr.remove();
  ifr=document.createElement('iframe'); ifr.id='pdf-frame';
  ifr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(ifr);
  const doc=ifr.contentWindow.document; doc.open(); doc.write(html); doc.close();
  setTimeout(()=>{ try{ ifr.contentWindow.focus(); ifr.contentWindow.print(); }catch(e){ toast('此瀏覽器不支援列印，請改用「複製全部文字」'); } }, 500);
}
function copyCustFull(id){ const c=findCust(id); if(!c) return; const txt=custFullText(c);
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(()=>toast('已複製全部資料'),()=>fallbackCopy(txt)); } else fallbackCopy(txt); }
function fallbackCopy(txt){ const ta=document.createElement('textarea'); ta.value=txt; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.focus(); ta.select(); try{ document.execCommand('copy'); toast('已複製全部資料'); }catch(e){ toast('複製失敗，請手動選取'); } document.body.removeChild(ta); }

// ----- 自訂卡片 -----
function addCustCard(id){
  const c=findCust(id); if(!c) return;
  let h=`<div class="field"><label>卡片名稱</label><input id="cc-title" placeholder="例如：土壤檢測、特殊備註"></div>
    <div class="field"><label>內容（選填）</label><textarea id="cc-body" placeholder="可先空白，之後再填"></textarea></div>
    <div class="btn-row"><button class="btn btn-gray" onclick="viewCustomer('${id}')">取消</button>
      <button class="btn btn-pri" id="cc-save">新增卡片</button></div>`;
  openModal('新增卡片', h);
  $('#cc-save').onclick=()=>{ const t=$('#cc-title').value.trim(); if(!t){toast('請輸入卡片名稱');return;}
    c.cards=c.cards||[]; c.cards.push({id:'K'+Date.now(),title:t,body:$('#cc-body').value.trim()});
    saveCust(); toast('已新增卡片'); viewCustomer(id); render(); };
}
function custCustomCard(id,cardId){
  const c=findCust(id); if(!c) return; const cd=(c.cards||[]).find(x=>x.id===cardId); if(!cd){ viewCustomer(id); return; }
  let h=custBackBar(id);
  h+=`<div class="card"><div class="field"><label>卡片名稱</label><input id="cc-title" value="${esc(cd.title)}"></div>
      <div class="field"><label>內容</label><textarea id="cc-body" placeholder="輸入內容…">${esc(cd.body||'')}</textarea></div>
      <div class="btn-row"><button class="btn btn-pri" onclick="saveCustomCard('${id}','${cardId}')">💾 儲存</button>
        <button class="btn btn-red" onclick="delCustomCard('${id}','${cardId}')">刪除卡片</button></div></div>`;
  openModal(`${c.name}・${cd.title}`, h);
}
function saveCustomCard(id,cardId){ const c=findCust(id); const cd=(c.cards||[]).find(x=>x.id===cardId); if(!cd)return; const t=$('#cc-title').value.trim(); if(!t){toast('請輸入卡片名稱');return;} cd.title=t; cd.body=$('#cc-body').value.trim(); saveCust(); toast('已儲存'); viewCustomer(id); render(); }
function delCustomCard(id,cardId){ if(!confirm('確定刪除這張卡片？'))return; const c=findCust(id); c.cards=(c.cards||[]).filter(x=>x.id!==cardId); saveCust(); toast('已刪除卡片'); viewCustomer(id); render(); }

function saveCustSchedule(id){ const c=findCust(id); c.grade=$('#c-grade').value; c.freq=$('#c-freq').value?+$('#c-freq').value:(c.grade?GRADE_FREQ[c.grade]:null); c.next=$('#c-next').value||(c.freq?addDays(c.last||todayStr(),c.freq):c.next); saveCust(); toast('已儲存'); render(); custGroup(id,'mgmt'); }
function saveCustProducts(id){ const c=findCust(id); c.products=readProducts(); saveCust(); toast('已儲存產品報價'); custSection(id,'products'); render(); }
function saveCustDeal(id){ const c=findCust(id); c.checkPeriod=readCheckPeriod(); const iv=$('#f-invoiceType'); if(iv)c.invoiceType=iv.value; const cr=$('#c-credit'); c.creditLimit=cr?cr.value.trim():(c.creditLimit||''); const regs=readRegionChips(); if(c.type==='經銷商') c.salesRegions=regs; else if(c.type==='直接農民') c.fertRegions=regs; c.mapLocations=readMapLocs(); saveCust(); toast('已儲存交易資料'); custSection(id,'deal'); render(); }
function saveCustRivals(id){ const c=findCust(id); c.rivals=readRivals(); saveCust(); toast('已儲存競品肥料'); custSection(id,'rivals'); render(); }
function saveCustFarm(id){
  const c=findCust(id);
  c.plantArea=($('#c-area').value||'').trim(); c.plantAreaUnit=$('#c-areaunit').value||'公頃';
  c.fertTons=($('#c-ferttons').value||'').trim();
  const sel=[...document.querySelectorAll('#c-crops .chip.on')].map(b=>b.dataset.c);
  const other=($('#c-cropother').value||'').split(/[、,，\s]+/).map(s=>s.trim()).filter(Boolean);
  c.crops=[...new Set([...sel, ...other])];
  c.fertMonths=[...document.querySelectorAll('#c-months .chip.on')].map(b=>+b.dataset.m).sort((a,b)=>a-b);
  saveCust(); toast('已儲存種植資料'); custSection(id,'farm'); render();
}
function toggleInactive(id){ const c=findCust(id); if(!c)return; if(!c.inactive){ if(!confirm('確定停用此客戶？資料會保留，但會標示為停用。'))return; c.inactive=true; toast('已停用客戶（資料保留）'); } else { c.inactive=false; toast('已重新啟用客戶'); } saveCust(); viewCustomer(id); render(); }
function saveCustNotes(id){ const c=findCust(id); c.notes=$('#c-notes').value.trim(); saveCust(); toast('已儲存備註'); custSection(id,'notes'); render(); }
function logCustVisit(id){ const c=findCust(id); const t=todayStr(); c.last=t; if(c.freq)c.next=addDays(t,c.freq); c.inter=c.inter||[]; c.inter.push({date:t,type:'拜訪',content:'完成拜訪'}); saveCust(); toast('已記錄拜訪'); viewCustomer(id); }
function addCustInter(id){ interForm(it=>{ const c=findCust(id); c.inter=c.inter||[]; c.inter.push(it); saveCust(); toast('已新增'); custGroup(id,'mgmt'); }); }
function delCustomer(id){ if(!confirm('確定刪除這位客戶？此動作無法復原。'))return; customers=customers.filter(c=>c.id!==id); saveCust(); closeModal(); toast('已刪除'); render(); }

function field(label,id,val,type='text',req=false,ph=''){
  const inner = type==='date'
    ? rocDateInput(id,val)
    : `<input type="${type}" id="${id}" value="${esc(val||'')}" placeholder="${esc(ph)}">`;
  return `<div class="field"><label>${label}${req?' <span class="req">*</span>':''}</label>${inner}</div>`;
}
// ===== 民國日期選擇器（畫面顯示民國年，底層仍存西元 ISO yyyy-mm-dd） =====
function rocDateInput(id,val){
  const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((val||'').trim());
  const yy=m?(+m[1]-1911):'', mm=m?(+m[2]):'', dd=m?(+m[3]):'';
  const nowR=new Date().getFullYear()-1911;
  let yo=`<option value="">年</option>`;
  for(let i=nowR+5;i>=1;i--) yo+=`<option value="${i}" ${yy===i?'selected':''}>${i}</option>`;
  let mo=`<option value="">月</option>`;
  for(let i=1;i<=12;i++) mo+=`<option value="${i}" ${mm===i?'selected':''}>${i}</option>`;
  let dao=`<option value="">日</option>`;
  for(let i=1;i<=31;i++) dao+=`<option value="${i}" ${dd===i?'selected':''}>${i}</option>`;
  return `<input type="hidden" id="${id}" value="${esc(val||'')}">`
    +`<div class="rocdate" style="display:flex;gap:6px;align-items:center">`
    +`<span style="font-size:13px;color:var(--muted);flex:0 0 auto">民國</span>`
    +`<select data-rd="${id}" data-p="y" onchange="rocDateSync('${id}')" style="flex:1.3;min-width:0">${yo}</select>`
    +`<select data-rd="${id}" data-p="m" onchange="rocDateSync('${id}')" style="flex:1;min-width:0">${mo}</select>`
    +`<select data-rd="${id}" data-p="d" onchange="rocDateSync('${id}')" style="flex:1;min-width:0">${dao}</select>`
    +`</div>`;
}
function rocDateSync(id){
  const y=document.querySelector(`select[data-rd="${id}"][data-p="y"]`);
  const mo=document.querySelector(`select[data-rd="${id}"][data-p="m"]`);
  const d=document.querySelector(`select[data-rd="${id}"][data-p="d"]`);
  const hid=document.getElementById(id);
  if(!y||!mo||!d||!hid) return;
  if(y.value&&mo.value&&d.value){
    const yr=(+y.value)+1911;
    hid.value=`${yr}-${String(+mo.value).padStart(2,'0')}-${String(+d.value).padStart(2,'0')}`;
  } else hid.value='';
}
// 西元 ISO → 民國顯示字串（例：2021-04-19 → 民國110年4月19日）
function toROCDate(iso){
  const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((iso||'').trim());
  if(!m) return iso||'';
  return `民國${+m[1]-1911}年${+m[2]}月${+m[3]}日`;
}

// ---------- 產品報價（多筆）----------
function productRowHTML(p){
  p=p||{};
  const sel=(arr,v,extra='')=>arr.map(x=>`<option ${x===v?'selected':''}>${x}</option>`).join('');
  const isCustom = p.name && !PRODUCTS.includes(p.name);
  return `<div class="prow">
    <select class="pp-name" onchange="onProdNameSel(this)">
      <option value="">產品…</option>
      ${PRODUCTS.map(x=>`<option ${x===p.name?'selected':''}>${esc(x)}</option>`).join('')}
      <option value="__other" ${isCustom?'selected':''}>＋ 其他（手動輸入新產品）</option>
    </select>
    <input class="pp-name-other" placeholder="輸入新產品名稱" value="${isCustom?esc(p.name):''}" style="margin-top:6px;display:${isCustom?'block':'none'}">
    <div class="prow-2">
      <select class="pp-form">${sel(FORMS,p.form||'粒狀')}</select>
      <select class="pp-weight">${sel(WEIGHTS,p.weight||'20')}</select>
      <input class="pp-price" type="number" inputmode="decimal" placeholder="單價" value="${esc(p.price||'')}">
      <select class="pp-freight">${sel(FREIGHTS,p.freight||'含運')}</select>
      <button type="button" class="prow-del" onclick="this.closest('.prow').remove()">✕</button>
    </div></div>`;
}
function addProductRow(){ const c=document.getElementById('prod-rows'); if(c) c.insertAdjacentHTML('beforeend', productRowHTML()); }
function onProdNameSel(s){ const t=s.closest('.prow').querySelector('.pp-name-other'); if(!t)return; const other=(s.value==='__other'); t.style.display=other?'block':'none'; if(!other)t.value=''; else t.focus(); }
function readProducts(){
  return [...document.querySelectorAll('#prod-rows .prow')].map(el=>{
    let name=el.querySelector('.pp-name').value;
    if(name==='__other'){ const t=el.querySelector('.pp-name-other'); name=t?t.value.trim():''; }
    return {
      name,
      form:el.querySelector('.pp-form').value,
      weight:el.querySelector('.pp-weight').value,
      price:el.querySelector('.pp-price').value.trim(),
      freight:el.querySelector('.pp-freight').value
    };
  }).filter(p=>p.name);
}
function prodText(p){ return `${p.form}${p.weight}kg・$${p.price||'—'}・${p.freight}`; }

// ---------- 競品肥料（多筆）----------
function rivalRowHTML(r){
  r=r||{};
  const sel=(arr,v)=>arr.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
  return `<div class="prow rrow">
    <input class="rv-name" placeholder="競品產品名稱" value="${esc(r.name||'')}">
    <div class="rrow-2">
      <select class="rv-form">${sel(FORMS,r.form||'粒狀')}</select>
      <input class="rv-price" type="number" inputmode="decimal" placeholder="價格" value="${esc(r.price||'')}">
      <select class="rv-freight">${sel(FREIGHTS,r.freight||'含運')}</select>
      <button type="button" class="prow-del" onclick="this.closest('.rrow').remove()">✕</button>
    </div>
    <input class="rv-check rv-line" placeholder="票期，例如 月結30天 / 現金" value="${esc(r.checkPeriod||'')}">
    <input class="rv-note rv-line" placeholder="備註" value="${esc(r.note||'')}">
  </div>`;
}
function addRivalRow(){ const c=document.getElementById('rival-rows'); if(c) c.insertAdjacentHTML('beforeend', rivalRowHTML()); }
function readRivals(){
  return [...document.querySelectorAll('#rival-rows .rrow')].map(el=>({
    name:el.querySelector('.rv-name').value.trim(),
    form:el.querySelector('.rv-form').value,
    price:el.querySelector('.rv-price').value.trim(),
    freight:el.querySelector('.rv-freight').value,
    checkPeriod:el.querySelector('.rv-check').value.trim(),
    note:el.querySelector('.rv-note').value.trim()
  })).filter(r=>r.name);
}
function rivalText(r){ return [`${r.form||''}${r.price?'・$'+r.price:''}`, r.freight, r.checkPeriod].filter(Boolean).join('・'); }

// ---------- 區域選擇（縣市／鄉鎮・可多筆）：經銷區域 / 使用肥料區域 ----------
function getSalesRegions(c){ if(!Array.isArray(c.salesRegions)){ c.salesRegions = c.salesRegion ? [c.salesRegion] : []; } return c.salesRegions; }
function getFertRegions(c){ if(!Array.isArray(c.fertRegions)){ c.fertRegions = (c.fertLocation && countyCore(c.fertLocation)) ? [c.fertLocation] : []; } return c.fertRegions; }
function townsOfCounty(county){ if(!window.TW_MAP||!county) return []; const list=townsByCore()[countyCore(county)]||[]; return list.map(x=>x.raw).slice().sort((a,b)=>a.localeCompare(b,'zh-Hant')); }
function regionChipHTML(r){ const ic=(r==='線上通路')?'🌐':'📍'; return `<span class="reg-chip" data-r="${esc(r)}">${ic} ${esc(r)}<button type="button" onclick="this.parentNode.remove()">✕</button></span>`; }
function regionEditorHTML(label, regions, hint){
  const cn=countyNames();
  let h=`<div class="field"><label>${label}（縣市／鄉鎮・可複選）</label>`;
  if(hint) h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;margin:-2px 0 6px">${hint}</div>`;
  h+=`<div id="reg-chips" style="display:flex;flex-wrap:wrap;margin-bottom:${(regions&&regions.length)?'7px':'0'}">${(regions||[]).map(regionChipHTML).join('')}</div>`;
  h+=`<div class="field-2"><div class="field" style="margin:0"><select id="reg-county" onchange="onRegCountyChange()"><option value="">選縣市…</option><option value="線上通路">🌐 線上通路</option>${cn.map(n=>`<option>${esc(n)}</option>`).join('')}</select></div>`;
  h+=`<div class="field" style="margin:0"><select id="reg-town"><option value="">全縣市（不分鄉鎮）</option></select></div></div>`;
  h+=`<button type="button" class="btn btn-out" style="margin-top:8px" onclick="addRegionChip()">＋ 新增區域</button></div>`;
  return h;
}
function onRegCountyChange(){ const c=$('#reg-county').value, t=$('#reg-town'); if(c==='線上通路'){ t.innerHTML='<option value="">（線上通路免選鄉鎮）</option>'; t.disabled=true; return; } t.disabled=false; const tw=c?townsOfCounty(c):[]; t.innerHTML='<option value="">全縣市（不分鄉鎮）</option>'+tw.map(x=>`<option>${esc(x)}</option>`).join(''); }
function addRegionChip(){ const c=$('#reg-county').value; if(!c){ toast('請先選縣市'); return; } const tw=$('#reg-town').value; const r=(c==='線上通路')?'線上通路':(tw?`${c} ${tw}`:c); const box=$('#reg-chips'); if([...box.querySelectorAll('.reg-chip')].some(el=>el.dataset.r===r)){ toast('已加入此區域'); return; } box.style.marginBottom='7px'; box.insertAdjacentHTML('beforeend', regionChipHTML(r)); $('#reg-county').value=''; const t=$('#reg-town'); t.disabled=false; t.innerHTML='<option value="">全縣市（不分鄉鎮）</option>'; }
function readRegionChips(){ const box=$('#reg-chips'); if(!box) return []; return [...box.querySelectorAll('.reg-chip')].map(el=>el.dataset.r); }

// ---------- 抵押設定（取代原「交易條件」，下拉為主）----------
const MORTGAGE_SET = ['有設定','無設定'];
const MORTGAGE_TYPE = ['動產','不動產'];
function mortgageEditorHTML(c){
  const set=c.mortgageSet||'', type=c.mortgageType||'', amt=c.mortgageAmount||'';
  let h=`<div class="field"><label>有無設定抵押</label><select id="f-mortset"><option value="" ${!set?'selected':''}>未設定</option>${MORTGAGE_SET.map(o=>`<option ${set===o?'selected':''}>${o}</option>`).join('')}</select></div>`;
  h+=`<div class="field-2"><div class="field"><label>動產 / 不動產</label><select id="f-morttype"><option value="" ${!type?'selected':''}>未選</option>${MORTGAGE_TYPE.map(o=>`<option ${type===o?'selected':''}>${o}</option>`).join('')}</select></div>`;
  h+=`<div class="field"><label>金額（萬元）</label><input id="f-mortamt" type="number" inputmode="decimal" value="${esc(amt)}" placeholder="例如 300"></div></div>`;
  return h;
}
function mortgageSummary(c){ const set=c.mortgageSet||''; if(!set) return ''; if(set==='無設定') return '無設定抵押'; const parts=[c.mortgageType, c.mortgageAmount?c.mortgageAmount+' 萬':''].filter(Boolean); return '有設定抵押'+(parts.length?'（'+parts.join('・')+'）':''); }

// ---------- 位置資訊（住家 / 下貨位置 + Google 地圖網址，可多筆）----------
// 取得目前 GPS 座標（需 HTTPS 與使用者授權；座標只用於本機帶入欄位/產生地圖連結，不外傳）
function getGeo(onOk){
  if(!navigator.geolocation){ toast('此裝置不支援定位'); return; }
  if(isInLineApp()){ toast('LINE 內建瀏覽器無法定位，請點右下「⋯」用 Safari 開啟，或手動輸入地址'); return; }
  toast('定位中…請允許位置權限');
  navigator.geolocation.getCurrentPosition(
    pos=>{ const la=pos.coords.latitude.toFixed(6), ln=pos.coords.longitude.toFixed(6); onOk(la+','+ln); },
    err=>{ toast(err && err.code===1 ? '已拒絕定位權限：請到 iPhone 設定→隱私權→定位服務→Safari 開啟，再重新整理' : '定位失敗，請稍後再試或手動輸入地址'); },
    {enableHighAccuracy:true, timeout:10000, maximumAge:0}
  );
}
function getMapLocs(c){ if(!Array.isArray(c.mapLocations)) c.mapLocations=[]; return c.mapLocations; }
function locChipHTML(l){
  const url=(l&&l.url)||''; const type=(l&&l.type)||'位置';
  const link = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="loc-open">🔗 開啟</a>` : '';
  return `<div class="loc-chip" data-type="${esc(type)}" data-url="${esc(url)}">`
    + `<span class="loc-t">📍 ${esc(type)}</span>`
    + (url?`<span class="loc-u">${esc(url)}</span>`:`<span class="loc-u loc-empty">未填網址</span>`)
    + link
    + `<button type="button" class="loc-del" onclick="this.closest('.loc-chip').remove()">✕</button></div>`;
}
function locEditorHTML(locs){
  let h=`<div class="field"><label>位置資訊（住家／下貨位置・可新增多筆）</label>`;
  h+=`<div class="hint">選好類型後可按「📍 用目前定位」就地擷取座標，或貼上 Google 地圖網址，方便日後導航或分享給司機</div>`;
  h+=`<div id="loc-chips" style="display:flex;flex-direction:column;gap:6px;margin-bottom:${(locs&&locs.length)?'7px':'0'}">${(locs||[]).map(locChipHTML).join('')}</div>`;
  h+=`<div class="loc-add"><select id="loc-type">${LOC_TYPES.map(t=>`<option>${t}</option>`).join('')}</select>`
    + `<input id="loc-url" type="url" inputmode="url" placeholder="貼上 Google 地圖網址"></div>`;
  h+=`<div class="btn-row" style="margin-top:6px;gap:8px"><button type="button" class="btn btn-out" onclick="addMapLoc()">＋ 新增位置</button><button type="button" class="btn btn-out" onclick="addMapLocGeo()">📍 用目前定位</button></div>`;
  h+=`</div>`;
  return h;
}
function normLocUrl(u){ u=(u||'').trim(); if(!u) return ''; if(!/^https?:\/\//i.test(u)) u='https://'+u.replace(/^\/+/,''); return u; }
function addMapLoc(){
  const t=$('#loc-type').value; const u=normLocUrl($('#loc-url').value);
  if(!u){ toast('請貼上 Google 地圖網址'); return; }
  const box=$('#loc-chips'); if(!box) return;
  if([...box.querySelectorAll('.loc-chip')].some(el=>el.dataset.url===u)){ toast('已加入此網址'); return; }
  box.style.marginBottom='7px';
  box.insertAdjacentHTML('beforeend', locChipHTML({type:t,url:u}));
  $('#loc-url').value='';
}
function addMapLocGeo(){
  const t=($('#loc-type')&&$('#loc-type').value)||'位置';
  getGeo(coord=>{
    const u='https://www.google.com/maps/search/?api=1&query='+coord;
    const box=$('#loc-chips'); if(!box) return;
    if([...box.querySelectorAll('.loc-chip')].some(el=>el.dataset.url===u)){ toast('已加入此位置'); return; }
    box.style.marginBottom='7px';
    box.insertAdjacentHTML('beforeend', locChipHTML({type:t,url:u}));
    toast('已加入目前定位（'+coord+'）');
  });
}
function readMapLocs(){
  const box=$('#loc-chips');
  const out = box ? [...box.querySelectorAll('.loc-chip')].map(el=>({type:el.dataset.type||'位置',url:el.dataset.url||''})) : [];
  // 若使用者打了網址但忘了按「＋新增位置」，儲存時自動納入
  const ui=$('#loc-url'); const ut=$('#loc-type');
  if(ui){ const u=normLocUrl(ui.value); if(u && !out.some(l=>l.url===u)) out.push({type:(ut&&ut.value)||'位置', url:u}); }
  return out.filter(l=>l.url);
}

// ---------- 票期下拉（現金 / 月結N天 / 手動）----------
function checkPeriodHTML(v){
  const known=CHECK_PERIODS.includes(v);
  const isCustom=v && !known;
  return `<div class="field"><label>票期</label>
    <select id="f-checksel" onchange="onCheckSel()">
      <option value="" ${!v?'selected':''}>未設定</option>
      ${CHECK_PERIODS.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('')}
      <option value="__other" ${isCustom?'selected':''}>其他（手動輸入）</option>
    </select>
    <input id="f-checktext" placeholder="自訂票期，例如 月結90天" value="${isCustom?esc(v):''}" style="margin-top:6px;display:${isCustom?'block':'none'}"></div>`;
}
function invoiceTypeHTML(v){
  v=v||'';
  return `<div class="field"><label>發票形式</label><select id="f-invoiceType">
    <option value="" ${!v?'selected':''}>未設定</option>
    <option value="二聯式" ${v==='二聯式'?'selected':''}>二聯式</option>
    <option value="三聯式" ${v==='三聯式'?'selected':''}>三聯式</option>
  </select></div>`;
}
function onCheckSel(){ const s=$('#f-checksel').value, t=$('#f-checktext'); t.style.display=(s==='__other')?'block':'none'; if(s!=='__other') t.value=''; }
function readCheckPeriod(){ const s=$('#f-checksel').value; return s==='__other' ? $('#f-checktext').value.trim() : (s||''); }

// ---------- 貼文字自動建檔 ----------
function custPasteImport(){
  let h=`<div class="info">把客戶的名片、Email 簽名、SAP 客戶檔欄位，或任何含「名稱／電話／統編／身分證／地址」的文字貼進來，系統會自動拆好欄位。🔒 只存本機、不上傳。<br>· <b>單筆</b>：開啟新增表單確認後儲存。<br>· <b>多筆批次</b>：選多張照片，或用<b>空白行</b>分隔每位客戶，會出現勾選清單一次建立。</div>`;
  h+=ocrButtonHTML('cpi-text', true);
  h+=`<div class="field"><label>貼上客戶資料文字（或用上方拍照辨識帶入；多位客戶請用空白行分隔）</label><textarea id="cpi-text" rows="9" placeholder="例：\n大豐農場\n統編 12345678\n聯絡人 王大明\n0912-345-678\n臺南市玉井區中正路100號\n出生 1975/3/8"></textarea></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="custPasteParse()">🪄 解析並開啟新增表單</button></div>`;
  openModal('📋 貼文字自動建檔', h);
}
function parseCustomerText(text){
  const t=String(text||'');
  const lines=t.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const grab=(labels)=>{ const re=new RegExp('(?:'+labels+')\\s*[:：]?\\s*(.+)'); for(const ln of lines){ const m=ln.match(re); if(m&&m[1]){ const v=m[1].trim().replace(/[，。；;]+$/,''); if(v) return v; } } return ''; };
  // 統一編號（8 碼，避開電話）
  let taxid=(t.match(/(?:統一?編號|統編|營利事業)\D{0,4}(\d{8})/)||[])[1] || (t.match(/(?:^|[^\d])(\d{8})(?:[^\d]|$)/)||[])[1] || '';
  // 身分證字號
  let idno=((t.match(/[A-Za-z][12]\d{8}/)||[])[0]||'').toUpperCase();
  // 出生年月日（支援西元與民國）
  let birth='';
  const bm=t.match(/(?:生日|出生)\D{0,4}(\d{2,4})[\/\-\.年](\d{1,2})[\/\-\.月](\d{1,2})/) || t.match(/(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if(bm){ let y=+bm[1]; if(y<1911) y+=1911; birth=y+'-'+String(+bm[2]).padStart(2,'0')+'-'+String(+bm[3]).padStart(2,'0'); }
  // 電話
  const mobile=(t.match(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/)||[])[0]||'';
  const tel=(t.match(/0\d{1,2}[-\s)]?\s?\d{3,4}[-\s]?\d{4}/)||[])[0]||'';
  const phone=(mobile||tel||'').replace(/[\s)]/g,'');
  // 地址
  let address=grab('通訊地址|營業地址|公司地址|地址');
  if(!address){ const cm=t.match(/((?:台|臺)?[一-龥]{1,3}[縣市][一-龥]{1,4}[區鄉鎮市][^\n，,。、；;]{0,30})/); if(cm) address=cm[1].trim(); }
  let regAddress=grab('戶籍地址|戶籍');
  // 聯絡人
  let contact=grab('聯絡人|聯 ?絡 ?人|窗口|負責人|主人');
  // 組織
  let org=grab('所屬組織|組織|歸戶');
  // 名稱
  let name=grab('客戶名稱|公司名稱|名稱|店名|戶名|姓名');
  if(!name){ const f=lines[0]; if(f && f.length>=2 && f.length<=8 && !/[:：\d]/.test(f) && !/[縣市鄉鎮區路街號段巷弄村鄰]/.test(f)) name=f; }
  if(!name) name=(t.match(/[一-龥A-Za-z0-9]{2,16}(?:股份有限公司|有限公司|企業社|合作社|農會|農場|果園|農園|茶園|資材行|商行|農莊|蜂場)/)||[])[0]||'';
  if(!name){ const nm=lines.find(l=>l.length>=2&&l.length<=16&&/[一-龥A-Za-z]/.test(l)&&!/[:：]/.test(l)&&!/https?:|\d{6,}|統編|電話|地址|身分證|出生|生日/.test(l)); name=nm||''; }
  // 類型推測
  let type='直接農民';
  if(/農會/.test(t)) type='農會';
  else if(/合作社/.test(t)) type='合作社';
  else if(/經銷|資材行|農藥行|肥料行|商行|企業社|有限公司|股份/.test(t)) type='經銷商';
  return {name, phone, address, regAddress, contact, org, taxid, idno, birth, type};
}
function custPasteParse(){
  const t=($('#cpi-text')&&$('#cpi-text').value)||''; if(!t.trim()){ toast('請先貼上文字'); return; }
  const blocks=t.split(/\n\s*\n|\n-{2,}\n/).map(s=>s.trim()).filter(Boolean);
  if(blocks.length>1){ custBatchReview(blocks); return; }
  const d=parseCustomerText(t);
  const found=['name','phone','address','taxid','idno','birth','contact','org'].filter(k=>d[k]).length;
  if(!found){ toast('沒抓到可用欄位，請檢查文字內容'); return; }
  closeModal();
  editCustomer(Object.assign({id:'C'+Date.now(), inter:[]}, d), true);
  toast('已帶入 '+found+' 個欄位，請確認後儲存');
}
function custBatchReview(blocks){
  const drafts=blocks.map(b=>parseCustomerText(b)).filter(d=>['name','phone','address','taxid','idno'].some(k=>d[k]));
  if(!drafts.length){ toast('沒抓到可用欄位，請檢查文字內容'); return; }
  window._custBatch=drafts;
  let h=`<div class="info">辨識／貼上的 <b>${drafts.length}</b> 筆資料如下，請勾選要建立的客戶（可取消明顯辨識錯誤的）。建立後可再進每位客戶補欄位。🔒 只存本機。</div>`;
  h+=drafts.map((d,i)=>{
    const meta=[d.type,d.phone?'📞'+d.phone:'',d.taxid?'統編 '+d.taxid:'',d.address?'📍'+d.address:'',d.contact?'👤'+d.contact:''].filter(Boolean).join('　');
    return `<label class="card" style="display:flex;gap:10px;align-items:flex-start;padding:10px;margin:6px 0;cursor:pointer"><input type="checkbox" class="cb-batch" data-i="${i}" checked style="margin-top:3px;width:18px;height:18px;flex:0 0 auto"><span style="min-width:0"><b>${esc(d.name||'(未辨識到名稱)')}</b><br><span class="tagline" style="font-size:12px">${esc(meta)||'—'}</span></span></label>`;
  }).join('');
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick="custBatchCreate()">✅ 建立勾選的客戶</button></div>`;
  openModal('📋 批次建檔確認', h);
}
function custBatchCreate(){
  const drafts=window._custBatch||[];
  const idx=[...document.querySelectorAll('.cb-batch:checked')].map(c=>+c.dataset.i);
  if(!idx.length){ toast('請至少勾選一位'); return; }
  let n=0;
  idx.forEach(i=>{ const d=drafts[i]; if(!d) return; const c=Object.assign({id:'C'+Date.now()+'_'+i, inter:[], type:d.type||'直接農民'}, d); if(!c.name) c.name='未命名客戶'; customers.push(c); n++; });
  saveCust(); closeModal(); toast('已建立 '+n+' 位客戶'); go('customers');
}
function editCustomer(c, isNew){
  c = c || {id:'C'+Date.now(), type:'直接農民', inter:[]};
  const isAdd = isNew || !customers.some(x=>x.id===c.id);
  let h=`<fieldset class="fset"><legend>基本資料</legend>`;
  h+=field('名稱','f-name',c.name,'text',true,'客戶名稱');
  h+=`<div class="field"><label>客戶類型</label><select id="f-type">${CUST_TYPES.map(t=>`<option ${c.type===t?'selected':''}>${t}</option>`).join('')}</select></div>`;
  const _orgs=[...new Set(customers.map(x=>x.org).filter(Boolean))].sort();
  h+=`<div class="field"><label>所屬組織</label><input id="f-org" list="f-org-dl" value="${esc(c.org||'')}" placeholder="例如 打貓合作社"><datalist id="f-org-dl">${_orgs.map(o=>`<option value="${esc(o)}">`).join('')}</datalist></div>`;
  h+=field('系統編號','f-sysno',c.sysno,'text',false,'內部系統編號');
  h+=field('電話','f-phone',c.phone,'tel');
  h+=field('聯絡人','f-contact',c.contact);
  // 縣市 / 鄉鎮下拉（自動帶入地址開頭；仍可在下方地址欄補門牌路名）
  const _counties=countyNames();
  const _curCity=cityOf(c.address)||'';
  const _selCounty=_curCity?(_counties.find(n=>n===_curCity)||_counties.find(n=>countyCore(n)===countyCore(_curCity))||''):'';
  const _curTown=_selCounty?matchTown(c.address,countyCore(_selCounty)):'';
  const _townList=_selCounty?(townsByCore()[countyCore(_selCounty)]||[]):[];
  h+=`<div class="field"><label>縣市 / 鄉鎮（下拉選，自動帶入地址開頭）</label>
    <div class="field-2">
      <select id="f-city-sel" onchange="onCustCitySel()"><option value="">選縣市</option>${_counties.map(n=>`<option ${n===_selCounty?'selected':''}>${esc(n)}</option>`).join('')}</select>
      <select id="f-town-sel" onchange="onCustTownSel()"><option value="">選鄉鎮</option>${_townList.map(t=>`<option ${t.raw===_curTown?'selected':''}>${esc(t.raw)}</option>`).join('')}</select>
    </div></div>`;
  h+=field('通訊地址','f-address',c.address);
  h+=field('建檔日期','f-filedDate',c.filedDate,'date');
  h+=`</fieldset>`;
  h+=`<fieldset class="fset sens"><legend>🔒 稅務 / 法務（敏感，僅存本機）</legend>`;
  h+=field('統一編號','f-taxid',c.taxid);
  h+=field('身分證字號','f-idno',c.idno);
  h+=field('出生年月日','f-birth',c.birth,'date');
  h+=field('戶籍地址','f-regAddress',c.regAddress);
  h+=`</fieldset>`;
  h+=`<fieldset class="fset"><legend>產品報價（可多筆）</legend>
    <div id="prod-rows">${(c.products||[]).map(productRowHTML).join('')}</div>
    <div class="more" style="margin-top:8px" onclick="addProductRow()">＋ 新增產品報價</div></fieldset>`;
  h+=`<fieldset class="fset"><legend>競品肥料（目前使用 / 銷售・可多筆）</legend>
    <div id="rival-rows">${(c.rivals||[]).map(rivalRowHTML).join('')}</div>
    <div class="more" style="margin-top:8px" onclick="addRivalRow()">＋ 新增競品肥料</div></fieldset>`;
  h+=`<fieldset class="fset"><legend>交易條件</legend>`;
  h+=checkPeriodHTML(c.checkPeriod);
  h+=invoiceTypeHTML(c.invoiceType||'');
  h+=field('額度（萬元）','f-creditLimit',c.creditLimit,'number',false,'例如 50');
  h+=mortgageEditorHTML(c);
  h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;margin:2px 0 6px">經銷區域（經銷商）／使用肥料區域（直接農民）請到「交易 / 配送」卡片用縣市鄉鎮下拉設定。</div>`;
  h+=field('其他條件','f-conditions',c.conditions);
  h+=`</fieldset>`;
  h+=`<fieldset class="fset"><legend>物流配送</legend>`;
  h+=field('運送車輛大小','f-truck',c.truck,'text',false,'例如 3.5噸 / 小貨車');
  h+=field('送貨時間','f-deliveryTime',c.deliveryTime,'text',false,'例如 週二上午');
  h+=`</fieldset>`;
  h+=`<fieldset class="fset"><legend>客戶分級 / 拜訪</legend>`;
  h+=`<div class="field"><label>客戶分級（決定拜訪頻率）</label><select id="f-grade" onchange="onGradeChange()">
      <option value="" ${!c.grade?'selected':''}>未分級</option>
      ${GRADES.map(g=>`<option value="${g}" ${c.grade===g?'selected':''}>${g} 級・${GRADE_LABEL[g]}拜訪</option>`).join('')}
      </select></div>`;
  h+=field('拜訪頻率（天）','f-freq',c.freq,'number',false,'分級後自動帶入，可微調');
  h+=`<div class="field"><label>備註</label><textarea id="f-notes">${esc(c.notes||'')}</textarea></div>`;
  h+=`</fieldset>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" onclick='saveCustomer(${JSON.stringify(c.id)},${isAdd})'>💾 儲存</button></div>`;
  openModal(isAdd?'新增客戶':'編輯客戶', h);
  // 記住地址目前的「縣市＋鄉鎮」開頭，之後改下拉才能正確替換而不重複
  { const a=$('#f-address'); if(a && _selCounty){
      let actCity=''; for(const v of [_selCounty,_selCounty.replace(/台/g,'臺')]){ if((c.address||'').startsWith(v)){ actCity=v; break; } }
      let actTown=''; if(_curTown){ const after=(c.address||'').slice(actCity.length); if(after.startsWith(_curTown)) actTown=_curTown; }
      const pre=actCity+actTown; if(pre) a.dataset.locpre=pre;
  } }
  window._draft=c;
}
function onCustCitySel(){
  const sel=$('#f-city-sel').value, ts=$('#f-town-sel');
  const list=sel?(townsByCore()[countyCore(sel)]||[]):[];
  ts.innerHTML='<option value="">選鄉鎮</option>'+list.map(t=>`<option>${esc(t.raw)}</option>`).join('');
  onCustTownSel();
}
function onCustTownSel(){
  const a=$('#f-address'); if(!a) return;
  const city=$('#f-city-sel').value, town=$('#f-town-sel').value;
  const prev=a.dataset.locpre||''; let rest=a.value;
  if(prev && rest.startsWith(prev)) rest=rest.slice(prev.length);
  const pre=(city||'')+(town||'');
  a.value=pre+rest; a.dataset.locpre=pre;
}
function onGradeChange(){ const g=$('#f-grade').value; if(g) $('#f-freq').value=GRADE_FREQ[g]; }
function saveCustomer(id, isAdd){
  const name=$('#f-name').value.trim(); if(!name){ toast('請填寫名稱'); return; }
  const base = isAdd ? (window._draft||{id,inter:[]}) : findCust(id);
  const g=i=>$('#'+i).value.trim();
  Object.assign(base,{ id, name, type:$('#f-type').value, org:g('f-org'), sysno:g('f-sysno'), phone:g('f-phone'), contact:g('f-contact'),
    address:g('f-address'), filedDate:g('f-filedDate'), taxid:g('f-taxid'), idno:g('f-idno'), birth:g('f-birth'),
    regAddress:g('f-regAddress'), checkPeriod:readCheckPeriod(), invoiceType:g('f-invoiceType'), conditions:g('f-conditions'),
    mortgageSet:($('#f-mortset')?$('#f-mortset').value:''), mortgageType:($('#f-morttype')?$('#f-morttype').value:''), mortgageAmount:g('f-mortamt'),
    truck:g('f-truck'), deliveryTime:g('f-deliveryTime'),
    creditLimit:g('f-creditLimit'),
    grade:$('#f-grade').value, notes:g('f-notes'), products:readProducts(), rivals:readRivals() });
  const freq=$('#f-freq').value; base.freq=freq?+freq:(base.grade?GRADE_FREQ[base.grade]:null);
  if(base.freq && !base.next) base.next = addDays(todayStr(), base.freq);
  base.inter = base.inter||[];
  if(isAdd) customers.push(base);
  // 由目標客戶轉成既有客戶後，自動把它移出「追蹤中」
  if(base.fromProspect && overlay[base.fromProspect] && overlay[base.fromProspect].tracking){
    delete overlay[base.fromProspect].tracking; delete overlay[base.fromProspect].trackedAt; saveOverlay();
  }
  saveCust(); closeModal(); toast('已儲存'); go('customers');
}

// ---------- 互動紀錄表單 ----------
function interForm(cb){
  const types=['拜訪','電話','報價','成交','其他'];
  let h=`<div class="field"><label>日期</label>${rocDateInput('i-date',todayStr())}</div>`;
  h+=`<div class="field"><label>類型</label><select id="i-type">${types.map(t=>`<option>${t}</option>`).join('')}</select></div>`;
  h+=`<div class="field"><label>內容</label><textarea id="i-content" placeholder="談了什麼、結果、下一步…"></textarea></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" id="i-save">儲存紀錄</button></div>`;
  openModal('新增互動紀錄', h);
  $('#i-save').onclick=()=>{ const content=$('#i-content').value.trim(); if(!content){toast('請填寫內容');return;} cb({date:$('#i-date').value,type:$('#i-type').value,content}); };
}

// ========== 設定 / 備份 ==========
function renderSettings(){
  const size=((JSON.stringify(overlay).length+JSON.stringify(customers).length)/1024).toFixed(0);
  let h=`<div class="info">所有資料只存在這台裝置的瀏覽器中。換手機、清除瀏覽器資料前，請先「匯出備份」。</div>`;
  // 負責銷售區域（連動戰情地圖）
  h+=`<div class="sec-title"><span class="bar"></span>負責銷售區域</div><div class="card">`;
  const _cN=countyNames(), _reg=getRegions();
  h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;line-height:1.7;margin-top:0">選擇你負責的縣市（可複選），會自動帶到「戰情地圖」並縮放顯示。</div>`;
  if(_cN.length){
    h+=`<div class="chips chips-wrap" style="margin-top:8px"><button class="chip ${!_reg.length?'on':''}" onclick="clearSoldierCounties()">🌏 全台灣</button>`+
      _cN.map(n=>`<button class="chip ${_reg.includes(n)?'on':''}" onclick="setSoldierCounty('${esc(n)}')">${esc(n)}</button>`).join('')+`</div>`;
    h+=`<div class="hint" style="font-size:11px;color:var(--muted);margin-top:6px">${_reg.length?'已選 '+_reg.length+' 區':'目前涵蓋全台灣'}</div>`;
  } else { h+=`<div class="hint" style="color:var(--muted)">地圖資料載入中，請稍候再設定。</div>`; }
  h+=`</div>`;
  // 操作偏好（互動音效）
  h+=`<div class="sec-title"><span class="bar"></span>操作偏好</div><div class="card">`;
  h+=`<label style="display:flex;align-items:center;gap:8px;margin:2px;font-size:13px"><input type="checkbox" ${_sfxOn?'checked':''} onchange="setSfx(this.checked)" style="width:18px;height:18px">點按時播放簡短互動音效</label>`;
  h+=`<div class="hint" style="margin:6px 2px 0;color:var(--muted);font-size:11px">按鈕、晶片、分頁、下拉選單等互動時發出輕音提示。完全在本機合成、不需網路、可隨時關閉。</div>`;
  h+=`</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>資料統計</div><div class="card">`;
  h+=drow('名單庫', SEED.length+' 筆（內建）');
  h+=drow('我的客戶', customers.length+' 位');
  h+=drow('已排程名單', Object.keys(overlay).length+' 筆');
  h+=drow('本機資料量', size+' KB');
  h+=`</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>備份與還原</div><div class="card">`;
  { const lb=[localStorage.getItem('crm_last_backup')||'',localStorage.getItem('crm_gdrive_last')||''].sort().pop(); h+=drow('上次備份', lb?new Date(lb).toLocaleString('zh-TW',{hour12:false}):'還沒備份過'); }
  h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="exportJSON()">⬇️ 匯出備份 (JSON)</button></div>`;
  h+=`<div class="hint" style="margin-top:6px;color:var(--muted);font-size:11px">一份檔案包含：客戶、拜訪紀錄、農會客戶卡、自建客戶、客戶輪廓、青農聯誼會、競品、待排清單與庶務。</div>`;
  h+=`<div class="btn-row"><button class="btn btn-out" onclick="exportCSV()">📊 匯出客戶 (CSV/Excel)</button></div>`;
  h+=`<div class="btn-row"><button class="btn btn-gray" onclick="document.getElementById('imp').click()">⬆️ 匯入還原 (JSON)</button></div>`;
  h+=`<input type="file" id="imp" accept="application/json,.json" style="display:none" onchange="importJSON(this)">`;
  h+=`<div class="hint" style="margin-top:8px;color:var(--muted);font-size:11px">匯入會合併客戶與排程；同名客戶會新增為另一筆。</div>`;
  h+=`</div>`;
  // 與 LINE 訂貨平台整合：匯出客戶產品價格
  h+=`<div class="sec-title"><span class="bar"></span>與 LINE 訂貨平台整合</div><div class="card">`;
  h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;line-height:1.7;margin-top:0">把客戶的「💰 產品報價」價格送到 LINE 訂貨平台的客戶產品價目表。<br>點下方按鈕複製後，到訂貨平台價目表頁〔📥 從客戶管理系統匯入〕貼上即可。<b>訂貨平台已存在的客戶不會被覆蓋</b>。</div>`;
  h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="exportPricesForBot()">💰 匯出價格給訂貨平台</button></div>`;
  h+=`</div>`;
  // Google 雲端硬碟備份
  const _gcid=gdriveClientId(), _glast=gdriveLast();
  h+=`<div class="sec-title"><span class="bar"></span>Google 雲端硬碟備份</div><div class="card">`;
  h+=`<div class="hint" style="color:var(--muted);font-size:11.5px;line-height:1.7;margin-top:0">把全部資料（含客戶個資）備份到<b>你自己的</b> Google 雲端硬碟。⚠️ 資料會以<b>原文</b>存到 Google，請確認帳號只有你能登入。需先做一次性設定（見下方說明）。</div>`;
  h+=`<div class="field" style="margin-top:8px"><label>Google OAuth 用戶端 ID</label><input id="gd-cid" value="${esc(_gcid)}" placeholder="xxxxx.apps.googleusercontent.com" style="font-size:12px"></div>`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="saveGdriveClientId(document.getElementById('gd-cid').value)">💾 儲存 ID</button></div>`;
  h+=`<label style="display:flex;align-items:center;gap:8px;margin:10px 2px 2px;font-size:13px"><input type="checkbox" ${gdriveAuto()?'checked':''} onchange="toggleGdriveAuto(this.checked)" style="width:18px;height:18px">每天自動備份（每次開App超過約20小時就自動上傳）</label>`;
  h+=`<label style="display:flex;align-items:center;gap:8px;margin:8px 2px 2px;font-size:13px"><input type="checkbox" ${gdriveOnExit()?'checked':''} onchange="toggleGdriveOnExit(this.checked)" style="width:18px;height:18px">改客戶／加目標客戶／確認路線後，<b>離開App時自動備份</b></label>`;
  h+=`<div class="hint" style="margin:2px 2px 0;color:var(--muted);font-size:11px;line-height:1.6">開啟後，當天第一次操作會跳一次 Google 授權（之後就免）；只要資料有變更，切換離開或關閉App時會自動把最新資料傳到你的雲端。</div>`;
  h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="gdriveBackup('')">☁️ 立即備份到雲端</button></div>`;
  h+=`<div class="btn-row"><button class="btn btn-gray" onclick="gdriveRestore()">⬇️ 從雲端還原最新備份</button></div>`;
  h+=`<div class="hint" style="margin-top:6px;color:var(--muted);font-size:11px">上次雲端備份：${_glast?esc(new Date(_glast).toLocaleString('zh-TW')):'尚未備份'}</div>`;
  h+=`<details style="margin-top:8px"><summary style="font-size:12.5px;color:#475569;cursor:pointer;font-weight:600">📋 一次性設定教學（換手機時也照這個做‧點開）</summary><div style="font-size:11.5px;line-height:1.9;color:#475569;margin-top:6px">
    <b>建議用電腦操作。</b>到 <b>Google Cloud Console</b>（console.cloud.google.com）用你的 Google 帳號登入，沿用預設的「My First Project」即可。<br>
    <b>1.</b> 點「<b>Google Auth Platform</b>」（管理類別，說明寫 OAuth 設定和憑證）→「開始使用 / Get started」。<br>
    <b>2.</b> 填：應用程式名稱 <b>碩成CRM</b>、支援信箱選自己、<b>目標對象選「外部 External」</b>、聯絡信箱填自己 → 同意 → 建立。<br>
    <b>3.</b> 左側「<b>目標對象 / Audience</b>」→ 測試使用者「+ Add users」→ 把<b>你自己的 Gmail</b> 加進去 → 儲存。<br>
    <b>4.</b> 左側「<b>用戶端 / Clients</b>」→「建立用戶端」→ 類型選「<b>網頁應用程式</b>」。<br>
    <b>5.</b> 「已授權的 JavaScript 來源」新增：<b>https://yuan780903-cpu.github.io</b> → 建立。<br>
    <b>6.</b> 複製跳出的<b>用戶端 ID</b>（結尾 .apps.googleusercontent.com），貼到上面欄位按「儲存 ID」。<br>
    <b>7.</b> 漢堡選單 ☰ →「API 和服務 → 程式庫」搜尋 <b>Google Drive API</b> 並<b>啟用</b>（沒開備份會失敗）。<br>
    （用戶端 ID 不是密碼，只存你手機本機；權限只開放本App建立的備份檔，看不到你雲端其他檔案。）</div></details>`;
  h+=`</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>匯入既有客戶（SAP 客戶檔）</div><div class="card">`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-pri" onclick="document.getElementById('impxls').click()">📥 匯入 SAP 客戶檔 (.xls)</button></div>`;
  h+=`<input type="file" id="impxls" accept=".xls,.csv,.txt,.tsv" style="display:none" onchange="importCustomerFile(this)">`;
  h+=`<div class="hint" style="margin-top:8px;color:var(--muted);font-size:11.5px;line-height:1.7">支援 SAP「客戶/收貨人 ZSD29」匯出的 .xls 檔。會自動帶入<b>系統編號、名稱、電話、通訊地址、戶籍地址、統編、建檔日期</b>；已存在(同系統編號或同名)只補空欄、不覆蓋。檔案在你手機<b>本機</b>讀取，不會上傳。</div>`;
  h+=`</div>`;
  h+=`<div class="sec-title"><span class="bar"></span>使用說明</div><div class="card" style="font-size:13px;line-height:1.7;color:#475569">
    <b>📱 加到主畫面：</b>用 Safari/Chrome 開啟後，選「分享 → 加入主畫面」，即可像 App 一樣使用（離線可用）。<br>
    <b>🎯 名單：</b>3,547 筆全國農會／合作社／肥料行／有機農戶。可搜尋、依類別篩選，設定拜訪頻率後自動排程。<br>
    <b>⭐ 開發客戶：</b>名單中點「轉為我的客戶」即可補上完整資料。<br>
    <b>🧭 切換功能：</b>用畫面最下方的導覽列（或 LINE 選單）切換地圖／名單／路線／客戶／競品／週報／設定。</div>`;
  viewHTML(h);
}
function download(name, content, type){
  const blob=new Blob([content],{type}); const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function backupBundle(){ return {ver:2, exported:new Date().toISOString(), customers, overlay, competitors, soldier, prospects:customProspects, extraRecords:_extraRec, faCrm:LS.get('crm_fa',{}), dash:{crm:LS.get('agrcrm_v2',{}),custom:LS.get('agr_custom_v1',{}),unions:LS.get('unions_v1',[])}, routeInbox:smartCfg.picks||[], weekTasks:weekCfg.wtasks||{}}; }
// 備份新欄位還原(農會客戶卡/待排清單/庶務)
function restoreDash(x,merge){ if(!x||typeof x!=='object') return;   // 農業儀表板的客戶輪廓/自建客戶/青農聯誼會
  if(x.crm&&typeof x.crm==='object') LS.set('agrcrm_v2', merge?Object.assign(LS.get('agrcrm_v2',{}),x.crm):x.crm);
  const byId=(a,b)=>{ const m=new Map((a||[]).map(o=>[o.id,o])); (b||[]).forEach(o=>{ if(o&&o.id) m.set(o.id,o); }); return [...m.values()]; };
  if(x.custom&&typeof x.custom==='object'){ const c=merge?LS.get('agr_custom_v1',{}):{}; Object.keys(x.custom).forEach(k=>{ c[k]=merge?byId(c[k],x.custom[k]):x.custom[k]; }); LS.set('agr_custom_v1',c); }
  if(Array.isArray(x.unions)&&x.unions.length) LS.set('unions_v1', merge?byId(LS.get('unions_v1',[]),x.unions):x.unions);
}
function restoreExtras(d,merge){ try{ restoreDash(d.dash,merge); if(d.faCrm&&typeof d.faCrm==='object') LS.set('crm_fa', merge?Object.assign(LS.get('crm_fa',{}),d.faCrm):d.faCrm); if(Array.isArray(d.routeInbox)){ const ks=new Set((smartCfg.picks||[]).map(x=>x.key)); smartCfg.picks=merge?(smartCfg.picks||[]).concat(d.routeInbox.filter(x=>!ks.has(x.key))):d.routeInbox; savePicks(); } if(d.weekTasks&&typeof d.weekTasks==='object'){ weekCfg.wtasks=merge?Object.assign(weekCfg.wtasks||{},d.weekTasks):d.weekTasks; weekSaveTasks(); } }catch(e){ console.log('restoreExtras',e); } }
function exportJSON(){
  download(`客戶管理備份_${todayStr()}.json`, JSON.stringify(backupBundle()), 'application/json');
  localStorage.setItem('crm_last_backup', new Date().toISOString()); toast('已匯出備份'); if(tab==='settings') renderSettings();
}
function exportCSV(){
  const cols=[['sysno','系統編號'],['name','名稱'],['type','類型'],['grade','分級'],['inactive','停用'],['phone','電話'],['contact','聯絡人'],['address','通訊地址'],['regAddress','戶籍地址'],['taxid','統編'],['idno','身分證'],['birth','生日'],['filedDate','建檔日期'],['checkPeriod','票期'],['invoiceType','發票形式'],['creditLimit','額度(萬元)'],['mortgageSet','有無設定抵押'],['mortgageType','抵押動產/不動產'],['mortgageAmount','抵押金額(萬元)'],['fertRegions','使用肥料區域'],['salesRegions','經銷區域'],['plantArea','種植面積'],['crops','作物類別'],['fertTons','年用肥噸數'],['fertMonths','用肥月份'],['products','產品報價'],['rivals','競品肥料'],['conditions','其他條件'],['truck','運送車輛'],['deliveryTime','送貨時間'],['mapLocations','位置資訊'],['freq','拜訪頻率'],['next','下次拜訪'],['notes','備註']];
  const head=cols.map(c=>c[1]).join(',');
  const fmt=(c,k)=>{ if(k==='products') return (c.products||[]).map(p=>`${p.name} ${prodText(p)}`).join(' / '); if(k==='rivals') return (c.rivals||[]).map(r=>`${r.name} ${rivalText(r)}${r.note?'('+r.note+')':''}`).join(' / '); if(k==='salesRegions'||k==='fertRegions'||k==='crops') return (c[k]||[]).join('、'); if(k==='fertMonths') return (c.fertMonths||[]).map(m=>m+'月').join('、'); if(k==='mapLocations') return (c.mapLocations||[]).map(l=>`${l.type}:${l.url}`).join(' / '); if(k==='plantArea') return c.plantArea?c.plantArea+(c.plantAreaUnit||'公頃'):''; if(k==='inactive') return c.inactive?'停用':''; return c[k]??''; };
  const rows=customers.map(c=>cols.map(([k])=>`"${String(fmt(c,k)).replace(/"/g,'""')}"`).join(','));
  download(`我的客戶_${todayStr()}.csv`, '﻿'+head+'\n'+rows.join('\n'), 'text/csv');
  toast('已匯出 CSV');
}
function exportPricesForBot(){
  const rows=[];
  (customers||[]).forEach(c=>{
    const nm=(c.name||'').trim(); if(!nm) return;
    (c.products||[]).forEach(p=>{
      const pn=(p.name||'').trim(); if(!pn) return;
      rows.push({ customer:nm, name:pn, form:(p.form||'').trim(),
                  weight:String(p.weight||'').trim(), price:String(p.price||'').trim() });
    });
  });
  if(!rows.length){ toast('沒有可匯出的產品報價，請先在客戶的「💰 產品報價」填價格'); return; }
  const txt=JSON.stringify(rows);
  copyText(txt, `已複製 ${rows.length} 筆價格，請到訂貨平台價目表貼上`);
  const custN=new Set(rows.map(r=>r.customer)).size;
  openModal('匯出價格給訂貨平台', `<div class="info">已複製 <b>${rows.length}</b> 筆產品報價（${custN} 位客戶）到剪貼簿。<br>到 LINE 訂貨平台「客戶產品價目表」頁 →〔📥 從客戶管理系統匯入〕→ 貼上 →〔開始匯入〕。<br>訂貨平台已存在的客戶會自動跳過、不覆蓋。</div>
    <div class="field" style="margin-top:8px"><label>若沒自動複製，點下框全選後手動複製：</label><textarea rows="6" style="width:100%;font-size:11px" onclick="this.select()" readonly>${esc(txt)}</textarea></div>
    <div class="btn-row"><button class="btn btn-out" onclick='copyText(${JSON.stringify(txt)},"已複製")'>📋 再複製一次</button></div>`);
}
function importJSON(input){
  const f=input.files[0]; if(!f)return; const r=new FileReader();
  r.onload=()=>{ try{ const d=JSON.parse(r.result);
    if(Array.isArray(d.customers)){ const ids=new Set(customers.map(c=>c.id)); d.customers.forEach(c=>{ if(ids.has(c.id))c.id='C'+Date.now()+Math.random().toString(36).slice(2,5); customers.push(c); }); }
    if(d.overlay) Object.assign(overlay, d.overlay);
    restoreExtras(d,true);
    if(Array.isArray(d.competitors)){ const cids=new Set(competitors.map(c=>c.id)); d.competitors.forEach(c=>{ if(!cids.has(c.id)) competitors.push(c); }); saveComp(); }
    if(d.soldier && typeof d.soldier==='object'){ Object.assign(soldier, d.soldier); saveSoldier(); }
    if(Array.isArray(d.prospects)){ const pids=new Set(customProspects.map(p=>p.id)); d.prospects.forEach(p=>{ if(p&&p.id&&!pids.has(p.id)){ customProspects.push(p); if(!SEED.some(s=>s.id===p.id)) SEED.push(p); } }); saveProspects(); }
    if(d.extraRecords&&typeof d.extraRecords==='object'){ Object.assign(_extraRec, d.extraRecords); saveExtraRec(); }
    saveCust(); saveOverlay(); toast('已匯入還原'); render();
  }catch(e){ alert('檔案格式錯誤，無法匯入'); } };
  r.readAsText(f); input.value='';
}

// ---------- Google 雲端硬碟備份（存到使用者自己的 Drive；drive.file 權限只看得到本App建立的檔）----------
const GDRIVE_SCOPE='https://www.googleapis.com/auth/drive.file';
let _gToken=null;   // {token, exp}
function gdriveClientId(){ return (localStorage.getItem('crm_gdrive_clientid')||'').trim(); }
function gdriveLast(){ return localStorage.getItem('crm_gdrive_last')||''; }
function gdriveAuto(){ return localStorage.getItem('crm_gdrive_auto')==='1'; }
function saveGdriveClientId(v){ localStorage.setItem('crm_gdrive_clientid',(v||'').trim()); _gToken=null; toast('已儲存用戶端 ID'); }
function toggleGdriveAuto(on){ localStorage.setItem('crm_gdrive_auto', on?'1':'0'); toast(on?'已開啟每天自動備份':'已關閉自動備份'); }
function gdriveOnExit(){ return localStorage.getItem('crm_gdrive_onexit')==='1'; }
function toggleGdriveOnExit(on){
  localStorage.setItem('crm_gdrive_onexit', on?'1':'0');
  if(on){ toast('已開啟：離開App時自動備份'); prewarmDriveToken(); }
  else toast('已關閉離開時自動備份');
}
// 在App使用中先取得一個無彈窗授權 token，這樣離開時才來得及直接上傳（離開瞬間無法再跳授權視窗）
function prewarmDriveToken(){
  if(!gdriveOnExit()||!gdriveClientId()) return;
  getDriveToken('silent').catch(e=>console.log('prewarm token skip:', e.message));
}
// 離開／關閉App時：若資料有變更且已有可用 token，靜默備份一次（沿用每日備份的同一檔名覆蓋）
let _exitBackupBusy=false;
async function backupOnExit(){
  if(_exitBackupBusy) return;
  if(!gdriveOnExit()||!gdriveClientId()) return;
  if(!_crmDirty) return;
  if(!(_gToken && _gToken.exp>Date.now()+5000)) return;   // 沒有現成 token 就略過，待下次開App預熱或手動備份
  _exitBackupBusy=true;
  const token=_gToken.token;
  _crmDirty=false;   // 樂觀清除，避免 visibilitychange/pagehide 重複觸發
  try{
    const name=`碩成CRM備份_${todayStr()}.json`;
    const ex=await driveFindFile(token,name);
    await driveUpload(token,name,JSON.stringify(backupBundle()), ex&&ex.id, true);
    localStorage.setItem('crm_gdrive_last', new Date().toISOString());
  }catch(e){ _crmDirty=true; console.log('exit backup failed:', e.message); }
  finally{ _exitBackupBusy=false; }
}
function loadGIS(){ return new Promise((res,rej)=>{ if(window.google&&google.accounts&&google.accounts.oauth2) return res(); const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; s.async=true; s.onload=()=>res(); s.onerror=()=>rej(new Error('無法載入 Google 登入元件，請確認網路')); document.head.appendChild(s); }); }
// ---------- 拍照 / 選照片 文字辨識（OCR，全程在本機瀏覽器執行，圖片不上傳） ----------
function loadTesseract(){ return new Promise((res,rej)=>{ if(window.Tesseract) return res(); const s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; s.async=true; s.onload=()=>res(); s.onerror=()=>rej(new Error('無法載入文字辨識元件，請確認網路')); document.head.appendChild(s); }); }
async function ocrToTextarea(input, textareaId){
  const files=input&&input.files?[...input.files]:[]; if(!files.length){ return; }
  const ta=$('#'+textareaId); const tip=$('#ocr-tip');
  const setTip=m=>{ if(tip) tip.textContent=m; };
  setTip('📷 文字辨識中…首次使用需下載辨識模型（約 10–20 秒，之後會快很多）');
  try{
    await loadTesseract();
    let ocrProg='📷 辨識中…';
    const worker=await Tesseract.createWorker(['chi_tra','eng'],1,{ logger:m=>{ if(m&&m.status==='recognizing text') setTip(ocrProg+' '+Math.round((m.progress||0)*100)+'%'); } });
    const blocks=[];
    for(let i=0;i<files.length;i++){
      ocrProg=files.length>1?('📷 辨識第 '+(i+1)+'/'+files.length+' 張…'):'📷 辨識中…';
      setTip(ocrProg);
      const r=await worker.recognize(files[i]);
      let text=(r&&r.data&&r.data.text)||'';
      text=text.replace(/([一-鿿])[ \t]+(?=[一-鿿])/g,'$1') // 去掉中文字之間的空白
               .replace(/[ \t]{2,}/g,' ').replace(/\n{2,}/g,'\n').trim();
      if(text) blocks.push(text);
    }
    await worker.terminate();
    if(!blocks.length){ setTip('⚠️ 沒辨識到文字，請拍清楚、置中、光線充足，或改用打字。'); return; }
    if(ta){ ta.value=(ta.value?ta.value+'\n\n':'')+blocks.join('\n\n'); }
    setTip('✅ 辨識完成 '+blocks.length+' 張，請檢查文字內容後再解析。');
  }catch(e){ setTip('⚠️ 辨識失敗：'+((e&&e.message)||e)); }
  finally{ if(input) input.value=''; }
}
function ocrButtonHTML(textareaId, multi){
  const label=multi?'📷 拍照 / 選多張照片辨識':'📷 拍照 / 選照片辨識文字';
  return `<div class="btn-row" style="gap:6px;margin-top:6px"><label class="btn btn-out" style="cursor:pointer;margin:0">${label}<input type="file" accept="image/*"${multi?' multiple':''} style="display:none" onchange="ocrToTextarea(this,'${textareaId}')"></label></div><div id="ocr-tip" class="tagline" style="font-size:12px;margin:4px 0;color:var(--muted)"></div>`;
}
function getDriveToken(mode){   // mode==='silent' → 用 prompt:'none'（無彈窗，需既有授權）；否則互動授權
  return new Promise(async (resolve,reject)=>{
    const cid=gdriveClientId(); if(!cid){ reject(new Error('尚未填入 Google 用戶端 ID')); return; }
    if(_gToken && _gToken.exp>Date.now()+60000){ resolve(_gToken.token); return; }
    try{ await loadGIS(); }catch(e){ return reject(e); }
    const tc=google.accounts.oauth2.initTokenClient({
      client_id:cid, scope:GDRIVE_SCOPE,
      callback:(resp)=>{ if(resp&&resp.access_token){ _gToken={token:resp.access_token, exp:Date.now()+(resp.expires_in||3600)*1000}; resolve(resp.access_token); } else reject(new Error(resp&&resp.error?resp.error:'授權失敗')); },
      error_callback:(err)=>reject(new Error((err&&err.type)||'授權失敗或被取消'))
    });
    try{ tc.requestAccessToken({prompt: mode==='silent'?'none':''}); }catch(e){ reject(e); }
  });
}
async function driveFindFile(token,name){
  const q=encodeURIComponent(`name='${name}' and trashed=false`);
  const r=await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=modifiedTime desc`,{headers:{Authorization:'Bearer '+token}});
  if(!r.ok) throw new Error('Drive 查詢失敗 '+r.status);
  const j=await r.json(); return (j.files&&j.files[0])||null;
}
async function driveUpload(token,name,content,existingId,keepalive){
  const boundary='crmbnd'+Date.now();
  const meta=existingId?{}:{name, mimeType:'application/json'};
  const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const url=existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;
  const opt={method:existingId?'PATCH':'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary}, body};
  if(keepalive) opt.keepalive=true;   // 讓請求在頁面被隱藏／關閉後仍能送出完成
  const r=await fetch(url,opt);
  if(!r.ok){ const t=await r.text(); throw new Error('上傳失敗 '+r.status+' '+t.slice(0,100)); }
  return r.json();
}
// ---------- 拜訪照片：本機 IndexedDB 儲存（壓縮後 JPEG），雲端僅上傳到使用者自己的 Google Drive ----------
let _photoDBp=null;
function photoDB(){
  return _photoDBp || (_photoDBp=new Promise((res,rej)=>{
    const rq=indexedDB.open('crm_photos',1);
    rq.onupgradeneeded=()=>{ const db=rq.result; if(!db.objectStoreNames.contains('ph')) db.createObjectStore('ph'); };
    rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error);
  }));
}
async function photoPut(id,dataURL){ const db=await photoDB(); return new Promise((res,rej)=>{ const tx=db.transaction('ph','readwrite'); tx.objectStore('ph').put(dataURL,id); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
async function photoGet(id){ const db=await photoDB(); return new Promise((res,rej)=>{ const tx=db.transaction('ph','readonly'); const rq=tx.objectStore('ph').get(id); rq.onsuccess=()=>res(rq.result||null); rq.onerror=()=>rej(rq.error); }); }
async function photoDel(id){ try{ const db=await photoDB(); return new Promise(res=>{ const tx=db.transaction('ph','readwrite'); tx.objectStore('ph').delete(id); tx.oncomplete=()=>res(); tx.onerror=()=>res(); }); }catch(e){} }
function compressImage(file, maxEdge=1280, quality=0.72){
  return new Promise((res,rej)=>{
    const fr=new FileReader();
    fr.onload=()=>{ const img=new Image(); img.onload=()=>{
      let w=img.width, h=img.height;
      if(Math.max(w,h)>maxEdge){ const r=maxEdge/Math.max(w,h); w=Math.round(w*r); h=Math.round(h*r); }
      const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
      cv.getContext('2d').drawImage(img,0,0,w,h);
      try{ res(cv.toDataURL('image/jpeg',quality)); }catch(e){ rej(e); }
    }; img.onerror=()=>rej(new Error('圖片讀取失敗')); img.src=fr.result; };
    fr.onerror=()=>rej(new Error('檔案讀取失敗')); fr.readAsDataURL(file);
  });
}
function dataURLtoBlob(d){ const i=d.indexOf(','); const head=d.slice(0,i), b64=d.slice(i+1); const mime=(head.match(/:(.*?);/)||[])[1]||'image/jpeg'; const bin=atob(b64); const u=new Uint8Array(bin.length); for(let k=0;k<bin.length;k++)u[k]=bin.charCodeAt(k); return new Blob([u],{type:mime}); }
async function driveEnsureFolder(token,name){
  const q=encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const r=await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)`,{headers:{Authorization:'Bearer '+token}});
  if(r.ok){ const j=await r.json(); if(j.files&&j.files[0]) return j.files[0].id; }
  const cr=await fetch('https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder'})});
  if(!cr.ok) throw new Error('建立雲端資料夾失敗 '+cr.status);
  const cj=await cr.json(); return cj.id;
}
async function driveUploadImage(token,name,blob,folderId){
  const meta={name}; if(folderId) meta.parents=[folderId];
  const boundary='crmimg'+Date.now();
  const head=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${blob.type||'image/jpeg'}\r\n\r\n`;
  const tail=`\r\n--${boundary}--`;
  const body=new Blob([head, blob, tail],{type:'multipart/related; boundary='+boundary});
  const r=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',{method:'POST',headers:{Authorization:'Bearer '+token},body});
  if(!r.ok){ const t=await r.text(); throw new Error('照片上傳失敗 '+r.status+' '+t.slice(0,80)); }
  return r.json();
}
// 把尚未上傳的照片（metas）上傳到使用者自己的 Google 雲端硬碟資料夾「碩成CRM拜訪照片」
async function uploadPhotosToDrive(metas, onProgress){
  const token=await getDriveToken('');
  const folderId=await driveEnsureFolder(token,'碩成CRM拜訪照片');
  let done=0;
  for(const m of metas){
    if(m.driveId){ done++; if(onProgress)onProgress(done,metas.length); continue; }
    const dataURL=await photoGet(m.id);
    if(!dataURL){ done++; if(onProgress)onProgress(done,metas.length); continue; }
    const res=await driveUploadImage(token, m.name||(m.id+'.jpg'), dataURLtoBlob(dataURL), folderId);
    m.driveId=res.id; m.driveLink=res.webViewLink||'';
    done++; if(onProgress)onProgress(done,metas.length);
  }
  return metas;
}

// ---------- 統一「記錄拜訪」表單（既有客戶 / 目標客戶 / 額外行程共用；含照片紀錄＋選擇性雲端上傳）----------
function recordStop(kind,id,name){
  window._recCtx={kind,id,name:name||''};
  let pre={};
  if(kind==='extra'){ pre=_extraRec[id]||{}; window._recPhotos=(pre.photos||[]).map(p=>Object.assign({},p)); }
  else { window._recPhotos=[]; }
  const titleName = name? '：'+name : '';
  let h=`<div class="field"><label>拜訪日期</label>${rocDateInput('rec-date', pre.date||todayStr())}</div>`;
  h+=`<div class="field"><label>拜訪結果 / 內容${kind==='extra'?'（選填）':''}</label><textarea id="rec-content" placeholder="談了什麼、對方反應、結果…">${esc(pre.content||'')}</textarea></div>`;
  h+=`<div class="field"><label>本次噸數（選填，成交 / 預估）</label><input id="rec-tons" type="number" inputmode="decimal" step="0.1" min="0" placeholder="例如：2.6（噸），沒有可留空" value="${(pre.tons!=null&&+pre.tons>0)?(+pre.tons):''}"></div>`;
  if(kind!=='extra'){
    h+=`<div class="field"><label>後續跟進事項（選填）</label><input id="rec-follow" placeholder="例如：下週二送試用樣品 / 補報價單"></div>`;
    h+=`<div class="field"><label>跟進期限（選填）</label>${rocDateInput('rec-due','')}</div>`;
  }
  h+=`<div class="field"><label>📷 照片紀錄（選填）</label>
    <label class="btn btn-out" style="cursor:pointer;margin:0">＋ 拍照 / 選照片<input type="file" accept="image/*" capture="environment" multiple style="display:none" onchange="recAddPhotos(this)"></label>
    <div id="rec-photos" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px"></div>
    <div class="tagline" style="margin-top:4px">照片預設只存在這支手機。可勾選下方一併備份到你自己的 Google 雲端硬碟。</div></div>`;
  h+=`<label style="display:flex;align-items:center;gap:6px;margin:4px 2px"><input type="checkbox" id="rec-upload" ${gdriveClientId()?'':'disabled'}><span style="font-size:13px">儲存後同時上傳照片到我的 Google 雲端硬碟${gdriveClientId()?'':'（需先到設定填 Google 用戶端 ID）'}</span></label>`;
  h+=`<div id="rec-uptip" class="tagline" style="font-size:12px;color:var(--muted)"></div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" id="rec-save">儲存紀錄</button><button class="btn btn-gray" onclick="closeModal()">取消</button></div>`;
  openModal('記錄拜訪'+titleName, h);
  recRenderPhotos();
  $('#rec-save').onclick=()=>saveStopRecord();
}
async function recAddPhotos(input){
  const files=input&&input.files?[...input.files]:[]; if(input)input.value='';
  if(!files.length) return;
  const tip=$('#rec-uptip'); if(tip) tip.textContent='處理照片中…';
  for(const f of files){
    try{ const dataURL=await compressImage(f); const pid='ph'+Date.now()+Math.random().toString(36).slice(2,6);
      await photoPut(pid,dataURL); (window._recPhotos=window._recPhotos||[]).push({id:pid, name:pid+'.jpg', ts:Date.now()}); }
    catch(e){ console.log('photo skip', e&&e.message); }
  }
  if(tip) tip.textContent='';
  recRenderPhotos();
}
async function recRenderPhotos(){
  const box=$('#rec-photos'); if(!box) return;
  const metas=window._recPhotos||[];
  if(!metas.length){ box.innerHTML=`<span class="tagline" style="color:var(--muted)">尚無照片</span>`; return; }
  box.innerHTML=metas.map(m=>`<div style="position:relative;width:74px;height:74px"><img data-pid="${m.id}" style="width:74px;height:74px;object-fit:cover;border-radius:8px;border:1px solid var(--line);background:#f0f0f0"><button onclick="recDelPhoto('${m.id}')" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;border:none;background:#d9534f;color:#fff;font-size:12px;line-height:1;cursor:pointer">✕</button>${m.driveId?'<span style="position:absolute;bottom:2px;right:2px;font-size:12px">☁️</span>':''}</div>`).join('');
  for(const m of metas){ const d=await photoGet(m.id); const img=box.querySelector(`img[data-pid="${m.id}"]`); if(img&&d) img.src=d; }
}
function recDelPhoto(pid){ window._recPhotos=(window._recPhotos||[]).filter(m=>m.id!==pid); photoDel(pid); recRenderPhotos(); }
async function saveStopRecord(){
  const ctx=window._recCtx||{}; const kind=ctx.kind, id=ctx.id;
  const date=($('#rec-date')&&$('#rec-date').value)||todayStr();
  const content=($('#rec-content')&&$('#rec-content').value.trim())||'';
  const tons=parseFloat($('#rec-tons')&&$('#rec-tons').value)||0;
  const metas=(window._recPhotos||[]).map(m=>({id:m.id,name:m.name,ts:m.ts,driveId:m.driveId,driveLink:m.driveLink}));
  const doUpload=!!($('#rec-upload')&&$('#rec-upload').checked);
  const saveBtn=$('#rec-save'); if(saveBtn) saveBtn.disabled=true;
  let uploadErr=null;
  if(doUpload && metas.length){
    const tip=$('#rec-uptip'); if(tip) tip.textContent='上傳雲端中… 0/'+metas.length;
    try{ await uploadPhotosToDrive(metas,(d,t)=>{ if(tip) tip.textContent=`上傳雲端中… ${d}/${t}`; }); if(tip) tip.textContent='✅ 已上傳雲端'; }
    catch(e){ uploadErr=e; if(tip) tip.textContent='⚠️ 雲端上傳失敗（照片已存本機）'; }
  }
  if(kind==='extra'){
    _extraRec[id]=Object.assign({}, _extraRec[id], {date, content, tons, name:ctx.name||(_extraRec[id]&&_extraRec[id].name)||'', photos:metas});
    saveExtraRec();
  } else {
    const hd=getHolder(kind,id); if(!hd){ if(saveBtn)saveBtn.disabled=false; toast('找不到資料'); return; }
    hd.inter=hd.inter||[];
    const it={date,type:'拜訪',content:content||'完成拜訪'};
    if(tons>0) it.tons=tons;
    if(metas.length) it.photos=metas;
    hd.inter.push(it);
    hd.last=date; if(hd.freq) hd.next=addDays(date,hd.freq);
    const ft=$('#rec-follow')?$('#rec-follow').value.trim():'';
    if(ft){ hd.follow=hd.follow||[]; hd.follow.push({id:'F'+Date.now(),text:ft,due:($('#rec-due')?$('#rec-due').value:'')||'',done:false,created:date}); }
    saveHolder(kind);
  }
  sfx('success');
  toast(uploadErr? ('已存本機，雲端上傳失敗：'+uploadErr.message) : ('已記錄拜訪'+(doUpload&&metas.length?'（含雲端備份）':'')));
  closeModal();
  if(kind==='extra'){ renderRoute(); }
  else { reopenDetail(kind,id); }
  render();
}
// 檢視某筆紀錄的照片（本機有就顯示原圖；若僅有雲端連結則提供連結）
async function viewPhotos(metas, title){
  metas=metas||[]; if(!metas.length){ toast('這筆紀錄沒有照片'); return; }
  let h=`<div style="display:flex;flex-direction:column;gap:12px">`;
  h+=metas.map(m=>`<div><img data-pid="${m.id}" alt="（此裝置無本機照片）" style="width:100%;border-radius:10px;border:1px solid var(--line);background:#f0f0f0">${m.driveLink?`<div style="text-align:right;margin-top:4px"><a href="${esc(m.driveLink)}" target="_blank" style="font-size:12px">☁️ 在 Google 雲端開啟</a></div>`:''}</div>`).join('');
  h+=`</div>`;
  openModal(title||'拜訪照片', h);
  for(const m of metas){ const img=$('#m-body img[data-pid="'+m.id+'"]'); const d=await photoGet(m.id); if(img&&d) img.src=d; }
}
function viewInterPhotos(kind,id,idx){ const hd=getHolder(kind,id); const it=hd&&hd.inter&&hd.inter[idx]; viewPhotos(it&&it.photos, '拜訪照片'); }
function viewExtraPhotos(exId){ const r=_extraRec[exId]; viewPhotos(r&&r.photos, '拜訪照片'); }

async function gdriveBackup(mode){
  try{
    if(mode!=='silent') toast('連結 Google 中…');
    const token=await getDriveToken(mode);
    const name=`碩成CRM備份_${todayStr()}.json`;
    const content=JSON.stringify(backupBundle());
    // 查詢＋上傳加一次自動重試，避免偶發網路中斷造成備份失敗
    let lastErr=null;
    for(let attempt=0; attempt<2; attempt++){
      try{
        const ex=await driveFindFile(token,name);
        await driveUpload(token,name,content, ex&&ex.id);
        lastErr=null; break;
      }catch(err){ lastErr=err; if(attempt===0) await new Promise(r=>setTimeout(r,800)); }
    }
    if(lastErr) throw lastErr;
    localStorage.setItem('crm_gdrive_last', new Date().toISOString());
    _crmDirty=false;
    toast('✅ 已備份到 Google 雲端硬碟');
    if(tab==='settings') renderSettings();
  }catch(e){
    if(mode==='silent'){ console.log('silent backup skipped:', e.message); return; }
    toast('雲端備份失敗：'+e.message);
  }
}
async function gdriveRestore(){
  if(!confirm('將從 Google 雲端硬碟取回最新備份，並「覆蓋」這台裝置目前的客戶／排程資料。確定要還原嗎？')) return;
  try{
    toast('連結 Google 中…');
    const token=await getDriveToken('');
    const q=encodeURIComponent(`name contains '碩成CRM備份' and trashed=false`);
    const r=await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=modifiedTime desc`,{headers:{Authorization:'Bearer '+token}});
    if(!r.ok) throw new Error('查詢失敗 '+r.status);
    const j=await r.json(); const f=j.files&&j.files[0];
    if(!f){ toast('雲端找不到備份檔'); return; }
    const dr=await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`,{headers:{Authorization:'Bearer '+token}});
    if(!dr.ok) throw new Error('下載失敗 '+dr.status);
    const d=await dr.json();
    if(Array.isArray(d.customers)){ customers=d.customers; saveCust(); }
    if(d.overlay&&typeof d.overlay==='object'){ overlay=d.overlay; saveOverlay(); }
    restoreExtras(d,false);
    if(Array.isArray(d.competitors)){ competitors=d.competitors; saveComp(); }
    if(d.soldier&&typeof d.soldier==='object'){ Object.assign(soldier,d.soldier); saveSoldier(); }
    if(Array.isArray(d.prospects)){ customProspects=d.prospects; customProspects.forEach(p=>{ if(p&&p.id&&!SEED.some(s=>s.id===p.id)) SEED.push(p); }); saveProspects(); }
    if(d.extraRecords&&typeof d.extraRecords==='object'){ _extraRec=d.extraRecords; saveExtraRec(); }
    toast('✅ 已從雲端還原'); render();
  }catch(e){ toast('還原失敗：'+e.message); }
}
function maybeAutoBackup(){
  if(!gdriveAuto()||!gdriveClientId()) return;
  const last=gdriveLast(); if(last && (Date.now()-new Date(last).getTime()) < 20*3600*1000) return;
  setTimeout(()=>gdriveBackup('silent'), 3000);   // 試無彈窗備份；iPhone Safari 可能擋，會自動略過待手動
}

// ---------- 匯入 SAP 客戶檔（Big5 定位字元 .xls）----------
function fmtYmd(s){ s=(s||'').trim(); return /^\d{8}$/.test(s) ? s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8) : s; }
// 解析 SAP ZSD29 匯出：主列(第1欄有系統編號)=客戶；子列(第2欄有編號)=同一客戶的戶籍地
function parseCustomerTSV(text){
  const lines=text.split(/\r\n|\n|\r/);
  const out=[]; let cur=null;
  for(const line of lines){
    if(!line) continue;
    const c=line.split('\t');
    if(c.length<7) continue;
    const code=(c[0]||'').trim(), sub=(c[1]||'').trim(), name=(c[2]||'').trim();
    const tel=(c[4]||'').trim(), addr=(c[6]||'').trim(), tax=(c[8]||'').trim(), cdate=(c[9]||'').trim();
    if(code==='客戶/收貨人' || /^客戶/.test(code)) continue; // 標題列
    if(code){
      cur={ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),
        sysno:code, name, type:'直接農民',
        phone:(tel&&tel!=='0')?tel:'', address:addr, regAddress:'', taxid:tax,
        filedDate:fmtYmd(cdate), contact:'', idno:'', birth:'', terms:'', checkPeriod:'',
        creditLimit:'', fertRegions:[], salesRegions:[], rivals:[], inactive:false,
        plantArea:'', plantAreaUnit:'公頃', crops:[], fertTons:'', fertMonths:[], mapLocations:[],
        conditions:'', currentFert:'', truck:'', deliveryTime:'', grade:'', notes:'',
        freq:null, last:'', next:'', inter:[], products:[] };
      out.push(cur);
    } else if(sub && cur && addr){ // 子列＝同客戶戶籍地
      if(!cur.regAddress) cur.regAddress=addr;
      else cur.notes=(cur.notes?cur.notes+'\n':'')+'其他地址：'+addr;
    }
  }
  return out.filter(c=>c.name);
}
function importCustomerFile(input){
  const f=input.files[0]; if(!f) return;
  const r=new FileReader();
  r.onload=()=>{
    let text='';
    try{ text=new TextDecoder('big5').decode(r.result); }catch(e){ text=''; }
    // big5 解不出（出現大量替代字元）就改 utf-8
    if(!text || (text.match(/�/g)||[]).length>20){
      try{ text=new TextDecoder('utf-8').decode(r.result); }catch(e){}
    }
    let rows;
    try{ rows=parseCustomerTSV(text); }catch(e){ alert('檔案解析失敗：'+e.message); return; }
    if(!rows.length){ alert('讀不到客戶資料，請確認是 SAP ZSD29 匯出的檔案'); return; }
    const bySys=new Map(), byName=new Map();
    customers.forEach(c=>{ if(c.sysno)bySys.set(c.sysno,c); byName.set(c.name,c); });
    let add=0, upd=0;
    rows.forEach(nc=>{
      const ex=(nc.sysno&&bySys.get(nc.sysno)) || byName.get(nc.name);
      if(ex){
        ['sysno','phone','address','regAddress','taxid','filedDate'].forEach(k=>{ if(nc[k]&&!ex[k]) ex[k]=nc[k]; });
        upd++;
      } else { customers.push(nc); if(nc.sysno)bySys.set(nc.sysno,nc); byName.set(nc.name,nc); add++; }
    });
    saveCust(); render();
    alert(`✅ 匯入完成\n新增 ${add} 位、更新 ${upd} 位\n（身分證、出生年月日、票期、產品報價等請逐筆補上）`);
  };
  r.readAsArrayBuffer(f); input.value='';
}

// ========== 拜訪路線規劃 ==========
// rules: 多組條件，每組 {status, channel, grade, n}，分別挑選後合併成一條路線
let routeCfg = {regions:[], home:'', start:'08:00', end:'17:00', dwell:40, nl:'', rules:[{status:'',channel:'',grade:'',n:5}], _last:''};
const ROUTE_CHANS = ['農會','合作社','肥料行','有機農戶'];
// 自然語言→組合：完全離線解析（免費、不外傳）
const CN_NUM={零:0,一:1,二:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
function cn2num(s){ if(/^[0-9]+$/.test(s))return +s; if(s==='十')return 10; const m=s.match(/^(.)?十(.)?$/); if(m){const t=m[1]?(CN_NUM[m[1]]||1):1; const o=m[2]?(CN_NUM[m[2]]||0):0; return t*10+o;} return CN_NUM[s]||null; }
function parseRouteText(raw){
  const s=(raw||'').replace(/[、，,+＋和跟與及\/個家]/g,' ');
  const re=/(陌生|生客|開發|既有|回訪|老客戶?)?\s*(農會|合作社|肥料行|經銷商|資材行|直接農民|有機農戶|農戶|農民)\s*([ABCDabcd])?\s*級?\s*([0-9]+|[一二兩三四五六七八九十]+)?/g;
  const out=[]; let m;
  while((m=re.exec(s))){
    if(!m[2]){ if(m.index===re.lastIndex) re.lastIndex++; continue; }
    const st=/陌生|生客|開發/.test(m[1]||'')?'cold':(/既有|回訪|老客/.test(m[1]||'')?'existing':'');
    let ch=m[2]; if(ch==='經銷商'||ch==='資材行')ch='肥料行'; if(ch==='直接農民'||ch==='農戶'||ch==='農民')ch='有機農戶';
    const g=(m[3]||'').toUpperCase();
    let n=m[4]?cn2num(m[4]):1; if(!n||n<1)n=1; n=Math.min(9,n);
    out.push({status:st, channel:ch, grade:g, n});
  }
  return out;
}
function parseNL(){
  const nlEl=$('#r-nl'); routeCfg.nl=nlEl?nlEl.value:'';
  const homeEl=$('#r-home'); if(homeEl)routeCfg.home=homeEl.value.trim();
  const sEl=$('#r-start'); if(sEl)routeCfg.start=sEl.value||'08:00';
  const eEl=$('#r-end'); if(eEl)routeCfg.end=eEl.value||'17:00';
  const dEl=$('#r-dwell'); if(dEl)routeCfg.dwell=Math.max(10,+dEl.value||40);
  const rules=parseRouteText(routeCfg.nl);
  if(!rules.length){ toast('看不懂耶，照範例輸入，例如「陌生農會1 既有合作社2」'); return; }
  routeCfg.rules=rules; renderRoute(); toast(`已建立 ${rules.length} 組條件，可再微調`);
}
const ST_OPTS = [['','全部狀態'],['cold','陌生目標客戶'],['existing','既有客戶']];
function statusOpts(v){ return ST_OPTS.map(([k,l])=>`<option value="${k}" ${v===k?'selected':''}>${l}</option>`).join(''); }
function chanOpts(v){ return `<option value="" ${v===''?'selected':''}>全部通路</option>`+ROUTE_CHANS.map(c=>`<option value="${c}" ${v===c?'selected':''}>${c}</option>`).join(''); }
function gradeOpts(v){ return `<option value="" ${v===''?'selected':''}>全部分級</option>`+GRADES.map(g=>`<option value="${g}" ${v===g?'selected':''}>${g}級・${GRADE_LABEL[g]}</option>`).join(''); }
function ruleCard(r,i,canDel){
  return `<div class="rcard">
    <div class="rcard-h"><b>組合 ${i+1}</b>${canDel?`<button class="rule-del" onclick="removeRule(${i})">✕ 移除</button>`:''}</div>
    <div class="field-2">
      <div class="field"><label>客戶狀態</label><select class="rr-status">${statusOpts(r.status)}</select></div>
      <div class="field"><label>通路</label><select class="rr-channel">${chanOpts(r.channel)}</select></div></div>
    <div class="field-2">
      <div class="field"><label>分級(僅既有)</label><select class="rr-grade">${gradeOpts(r.grade)}</select></div>
      <div class="field"><label>家數</label><input class="rr-n" type="number" min="1" max="9" value="${r.n}"></div></div>
  </div>`;
}
// ========== 整合路線頁：每週排程為主軸＋智慧時間安排＋加料＋單選每日＋寫入存檔 ==========
// 一頁搞定：自動收集到期/逾期/分級對象→分配各出訪日→每日就近排序與抵達時刻；
// 需要時用「加料」(條件組合/關鍵字)加入特定對象；按💾寫入存檔後，每天打開頁首即見今日行程，
// 依行程拜訪完按「完成今日拜訪」一鍵寫入週報。全程本機計算、不外傳。
function renderRoute(){
  const regs=regionsSorted();
  if(!weekCfg._inited){ const tn=regs.find(r=>normR(r).includes('臺南')); weekCfg.regions=tn?[tn]:[]; smartCfg.f.regions=tn?[tn]:[]; weekCfg._inited=1;
    // 還原上次存檔時用的出發/回家/時間設定（smartCfg 不落地，靠存檔的 cfg 帶回，重整後仍在）
    const sp=loadWeekPlan(); if(sp && sp.cfg){ const c=sp.cfg;
      if(!smartCfg.startLoc && c.startLoc) smartCfg.startLoc=c.startLoc;
      if(!smartCfg.endLoc && c.endLoc) smartCfg.endLoc=c.endLoc;
      if(!smartCfg.lunchLoc && c.lunchLoc) smartCfg.lunchLoc=c.lunchLoc;
      if(c.startTime) smartCfg.startTime=c.startTime; if(c.endTime) smartCfg.endTime=c.endTime;
      if(c.lunchStart) smartCfg.lunchStart=c.lunchStart; if(c.lunchEnd) smartCfg.lunchEnd=c.lunchEnd;
      if(c.dwell) weekCfg.dwell=c.dwell;
    }
  }
  if(!weekCfg.date) weekCfg.date=todayStr();
  smartCfg.f.regions=weekCfg.regions;   // 加料關鍵字搜尋跟著當日區域
  let h='';
  // ── 今日行程（讀已寫入存檔）──
  h+=`<div id="route-today">${renderTodayCard()}</div>`;
  // ── 當日規劃設定 ──
  const wk=true;
  h+=`<div class="sec-title" style="margin-top:6px"><span class="bar"></span>${wk?'一週路線規劃':'當日路線規劃'}</div>`;
  h+=`<div class="card">`;
  if(wk){
    const ws=weekCfg.start||thisMonday();
    h+=`<div class="field"><label>週次（選該週任一天，自動對齊週一）</label>${rocDateInput('w-start',ws)}<div class="wdays" style="margin-top:6px"><button type="button" class="chip" onclick="setWeekStart(0)">本週</button><button type="button" class="chip" onclick="setWeekStart(7)">下週</button><button type="button" class="chip" onclick="setWeekStart(14)">下下週</button></div><div class="tagline" style="margin-top:4px">${ws} ～ ${addDays(ws,6)}</div></div>`;
    h+=`<div class="field"><label>出訪日</label><div class="wdays">${[1,2,3,4,5,6,0].map(wd=>{ const dd=addDays(ws,wd===0?6:wd-1), past=dd<todayStr(); return `<button type="button" class="chip ${weekCfg.days.includes(wd)?'on':''}" style="${past?'opacity:.45;text-decoration:line-through':''}" onclick="toggleWeekDay(${wd})">週${WD_NAME[wd]} ${dd.slice(5)}</button>`; }).join('')}</div>${ws<=todayStr()&&addDays(ws,6)>=todayStr()?'<div class="tagline" style="margin-top:4px">已過的日子不會排入。</div>':''}</div>`;
    h+=`<div class="field"><label>每日最多家數</label><input type="number" id="w-max" min="1" max="12" value="${weekCfg.maxPerDay}"></div>`;
    h+=`<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin:4px 0 10px;cursor:pointer"><input type="checkbox" id="w-fill" ${weekCfg.autoFill!==false?'checked':''} style="width:18px;height:18px;accent-color:var(--green)"> 每天空檔自動補滿目標客戶（從負責區域名單挑同鄉鎮、有電話的）</label>`;
  } else {
    h+=`<div class="field"><label>拜訪日期</label>${rocDateInput('w-date',weekCfg.date)}</div>`;
    h+=`<div class="field"><label>最多家數</label><input type="number" id="w-max" min="1" max="12" value="${weekCfg.maxPerDay}"></div>`;
  }
  h+=weekDDOne('mode','_ddMode','排入對象',[{v:'all',t:'到期＋依分級建議（推薦）'},{v:'due',t:'只排已設下次拜訪日'},{v:'none',t:'只排我手動挑選的'}]);
  // 篩選：點開打勾清單下拉複選（不選＝全部）
  h+=weekDD('custTypes','_ddType','客戶類型',[{v:'cust',t:'既有客戶'},{v:'prosp',t:'目標客戶'}]);
  h+=weekDD('regions','_ddRegion','區域',regionsSorted().map(r=>({v:r,t:r})));
  h+=weekDD('towns','_ddTown','鄉鎮',weekTownOptions(),'先選上方「區域」，才會列出鄉鎮。');
  h+=weekDD('channels','_ddChan','通路',WEEK_CHANS.map(c=>({v:c,t:c})));
  h+=weekDD('grades','_ddGrade','分級',[{v:'A',t:'A級'},{v:'B',t:'B級'},{v:'C',t:'C級'},{v:'D',t:'D級'},{v:'none',t:'未分級'}]);
  h+=`</div>`;
  // ── 篩選後的客戶（依上方下拉條件即時列出，可逐一/全選加入）──
  h+=renderFilteredList();
  // ── 新增客戶（指定加入）──
  h+=renderAddOn();
  // ── 額外行程（固定時段約訪）──
  h+=renderExtras();
  // ── 出發/回家/時間（可收合，供每日智慧時間排序）──
  h+=renderLocCard();
  // ── 產生當日路線 ──
  if(wk){
    h+=`<div class="btn-row"><button class="btn btn-pri" onclick="planWeekly()">🗓 產生一週路線</button></div>`;
    h+=`<div id="week-result">${weekCfg.wplan?renderWeekResult():(weekCfg._wlast||'')}</div>`;
  }
  viewHTML(h);
  if(smartCfg._kwFocus){ const el=$('#sm-kw'); if(el){ el.focus(); el.setSelectionRange(el.value.length,el.value.length); } smartCfg._kwFocus=false; }
}

// 加料區：條件組合(陌生農會1…) + 關鍵字挑特定客戶（重用 smartCfg.picks / routeCfg.rules）
function weekToggleAdd(){ syncWeek(); syncSmart(); weekCfg._addOpen=weekCfg._addOpen?0:1; renderRoute(); }
function renderAddOn(){
  const comboN=(routeCfg.rules||[]).filter(r=>r.status||r.channel||r.grade).length;
  let h=`<div class="sec-title"><span class="bar"></span>＋ 新增客戶（指定加入）<button class="rule-del" style="float:right" onclick="weekToggleAdd()">${weekCfg._addOpen?'▲ 收合':'▼ 展開'}</button></div>`;
  if(!weekCfg._addOpen){
    h+=`<div class="card" style="padding:12px 14px;color:var(--muted);font-size:12.5px">把「自動收集」以外的特定對象也排進來：用關鍵字挑單一客戶/名單，或用條件組合（例如 陌生農會1）整批加入。${(smartCfg.picks.length||comboN)?`<br>目前已加：指定 ${smartCfg.picks.length} 家＋條件 ${comboN} 組。`:''}</div>`;
    return h;
  }
  // 條件組合
  // ① 關鍵字挑單一客戶（重用 smartPool / smartCfg.picks）── 放最前面，最常用
  const f=smartCfg.f;
  h+=`<div class="card"><div class="field"><label>🔍 搜尋客戶/名單加入（打名稱／地址／電話）</label>
      <div style="position:relative"><input id="sm-kw" value="${esc(f.kw||'')}" placeholder="例如 翁俊榮 / 義竹 / 0912…" oninput="smartKwInput(this.value)" autocomplete="off" style="width:100%;box-sizing:border-box;padding-right:34px"><button type="button" id="sm-kw-clear" onclick="var i=document.getElementById('sm-kw');if(i){i.value='';i.focus();}smartKwInput('')" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:transparent;font-size:16px;color:var(--muted);cursor:pointer;display:${(f.kw||'').trim()?'block':'none'}">✕</button></div></div>`;
  h+=`<div id="sm-pool">${smartPoolListHTML()}</div>`;
  h+=`</div>`;
  // 指定清單
  if(smartCfg.picks.length){
    h+=`<div class="sec-title"><span class="bar"></span>已指定加入（${smartCfg.picks.length}）<button class="rule-del" style="float:right" onclick="smartClearPicks()">✕ 全部清除</button></div><div class="card" style="padding:8px 12px">`;
    smartCfg.picks.forEach((p,i)=>{ h+=`<div class="pk-row" data-k="${p.key}" style="padding:8px 0;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px"><div class="avatar" style="background:${colorFor(p.name)};width:26px;height:26px;font-size:13px">${i+1}</div><div style="flex:1;min-width:0"><div class="nm" style="font-size:14px">${esc(p.name)}</div><div class="sub" style="font-size:11.5px">${esc([p.district,p.channel].filter(Boolean).join(' · '))}</div></div><button class="rule-del" onclick="smartRemovePick('${p.key}')">✕</button></div>`; });
    h+=`</div>`;
  }
  // ② 進階：條件組合整批加入
  h+=`<div class="card"><div class="field"><label>🤖 進階：條件組合整批加入（自動拆解，挑到期優先）</label><input id="r-nl" value="${esc(routeCfg.nl)}" placeholder="例如：陌生農會1 既有合作社2"></div>
    <div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="parseNL()">✨ 解析成組合</button></div>`;
  h+=`<div id="rules">${(routeCfg.rules||[]).map((r,i)=>ruleCard(r,i,true)).join('')}</div>`;
  h+=`<div class="more" onclick="addRule()">＋ 新增一組條件</div>`;
  h+=`<div class="tagline" style="margin-top:6px">這些條件挑出的對象會整批加入本週計畫（即使未到期）。看得懂：陌生／既有・農會／合作社／肥料行／有機農戶・可加 A~D 級・數字＝家數。</div></div>`;
  return h;
}

// 額外行程（固定時段約訪）：鎖定日期與時間，其餘自動排程就近銜接
function weekToggleExtra(){ syncWeek(); syncSmart(); weekCfg._extraOpen=weekCfg._extraOpen?0:1; renderRoute(); }
function renderExtras(){
  const list=weekCfg.extras||[];
  let h=`<div class="sec-title"><span class="bar"></span>＋ 額外行程（固定時段約訪）<button class="rule-del" style="float:right" onclick="weekToggleExtra()">${weekCfg._extraOpen?'▲ 收合':'▼ 展開'}</button></div>`;
  if(!weekCfg._extraOpen){
    h+=`<div class="card" style="padding:12px 14px;color:var(--muted);font-size:12.5px">已約好時間的行程（例如 週三 10:00 拜訪某農會）會鎖在指定日期與時間，其餘自動安排會避開、就近銜接。${list.length?`<br>目前已加 ${list.length} 筆。`:''}</div>`;
    return h;
  }
  h+=`<div class="card">`;
  if(list.length){
    list.forEach(x=>{ h+=`<div class="pk-row" style="padding:8px 0;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px"><div class="avatar" style="background:#c4811b;width:26px;height:26px;font-size:12px">📌</div><div style="flex:1;min-width:0"><div class="nm" style="font-size:14px">${esc(x.name||'約訪')}　<span style="color:var(--green)">${esc(x.date||'')} ${esc(x.time||'')}</span></div><div class="sub" style="font-size:11.5px">${esc(x.address||'（未填地點，就地排序）')}</div></div><button class="rule-del" onclick="removeExtra('${x.id}')">✕</button></div>`; });
  }
  h+=`<div class="field"><label>名稱</label><input id="ex-name" placeholder="例如 拜訪嘉義縣農會"></div>`;
  h+=`<div class="field-2"><div class="field"><label>日期</label>${rocDateInput('ex-date', weekCfg.date)}</div><div class="field"><label>時間</label><input type="time" id="ex-time" value="10:00"></div></div>`;
  h+=`<div class="field"><label>地點（可留空，會就近排序）</label><input id="ex-addr" placeholder="地址或 Google 地圖座標/網址" onchange="smartNormLoc(this)"></div>`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="addExtra()">＋ 加入這筆約訪</button></div>`;
  h+=`<div class="tagline" style="margin-top:6px">約訪日期要落在上方選的出訪日，才會排進行程（鎖定該時段，其餘行程就近銜接）。</div>`;
  h+=`</div>`;
  return h;
}
function addExtra(){
  syncWeek();
  const gv=id=>{const el=$('#'+id);return el?el.value:'';};
  const name=(gv('ex-name').trim())||'約訪';
  const date=gv('ex-date');
  const time=gv('ex-time');
  const address=gv('ex-addr').trim();
  if(!date){ toast('請選約訪日期'); return; }
  if(!time){ toast('請選約訪時間'); return; }
  if(!Array.isArray(weekCfg.extras)) weekCfg.extras=[];
  weekCfg.extras.push({id:'ex'+Date.now(), name, date, time, address});
  toast('已加入額外行程');
  renderRoute();
}
function removeExtra(id){ weekCfg.extras=(weekCfg.extras||[]).filter(x=>x.id!==id); renderRoute(); }

// 出發・回家・時間（可收合，供每日智慧時間排序用）
function weekToggleLoc(){ syncWeek(); syncSmart(); weekCfg._locOpen=weekCfg._locOpen?0:1; renderRoute(); }
function locFieldRow(id, label, val){
  return `<div class="field"><label>${esc(label)}</label><div style="display:flex;gap:6px"><input id="${id}" value="${esc(val||'')}" placeholder="地址或座標，可貼 Google 地圖網址" onchange="smartNormLoc(this)" style="flex:1;min-width:0;box-sizing:border-box"><button type="button" class="btn btn-out" style="padding:6px 9px;white-space:nowrap" onclick="smartLocate('${id}')">📍</button><button type="button" class="btn btn-out" style="padding:6px 9px;white-space:nowrap" onclick="smartMapPick('${id}')">🗺</button></div></div>`;
}
function renderLocCard(){
  const sl=smartCfg.startLoc||'', st=smartCfg.startTime||'08:00', et=smartCfg.endTime||'17:00';
  const summ=`${sl?('出發 '+(sl.length>14?sl.slice(0,14)+'…':sl)):'出發未設'}｜${st}~${et}`;
  let h=`<div class="sec-title"><span class="bar"></span>出發・回家・時間<button class="rule-del" style="float:right" onclick="weekToggleLoc()">${weekCfg._locOpen?'▲ 收合':'▼ 展開'}</button></div>`;
  if(!weekCfg._locOpen){
    h+=`<div class="card" style="padding:12px 14px;color:var(--muted);font-size:12.5px">設定出發/回家地點與時間、每家停留與中午休息，系統才能估算各站抵達時刻並就近排序。<br>目前：${esc(summ)}</div>`;
    return h;
  }
  h+=`<div class="card">`;
  const badStart = smartCfg.startLoc && !smartLatLng(smartCfg.startLoc);
  const badEnd = smartCfg.endLoc && !smartLatLng(smartCfg.endLoc);
  if(badStart||badEnd) h+=`<div class="info" style="background:var(--amber-l);color:var(--amber)">⚠️ ${badStart?'出發位置':''}${badStart&&badEnd?'、':''}${badEnd?'回家位置':''}無法定位（找不到鄉鎮）。請按右側 📍 取得目前位置，或貼上 Google 地圖網址／座標（例如 23.03,120.25），否則第一站車程會估得太短、時間不準。</div>`;
  h+=locFieldRow('sm-startloc','出發位置（家／公司）',smartCfg.startLoc);
  h+=locFieldRow('sm-endloc','回家位置（留空＝同出發）',smartCfg.endLoc);
  h+=`<div class="field-2"><div class="field"><label>出發時間</label><input type="time" id="sm-start" value="${esc(smartCfg.startTime||'08:00')}"></div><div class="field"><label>希望回到家</label><input type="time" id="sm-end" value="${esc(smartCfg.endTime||'17:00')}"></div></div>`;
  h+=`<div class="field"><label>每家停留（分鐘）</label><input type="number" id="w-dwell" min="5" max="120" value="${weekCfg.dwell||SMART_DWELL}"></div>`;
  h+=`<div class="field-2"><div class="field"><label>中午休息起</label><input type="time" id="sm-lunch1" value="${esc(smartCfg.lunchStart||'12:00')}"></div><div class="field"><label>中午休息迄</label><input type="time" id="sm-lunch2" value="${esc(smartCfg.lunchEnd||'13:00')}"></div></div>`;
  h+=locFieldRow('sm-lunchloc','中午休息地點（留空＝就地休息）',smartCfg.lunchLoc);
  h+=`</div>`;
  return h;
}

// 每日時間排序引擎（最近鄰＋2-opt 就近排序＋約定到達＋中午休息→估抵達時刻；離線/OSRM 皆可）
function scheduleDayPlan(items, cfg, opts){
  const keepOrder = !!(opts && opts.keepOrder);
  const toMin=t=>{const[a,b]=(t||'').split(':').map(Number);return (a||0)*60+(b||0);};
  const fmt=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(Math.round(((m%60)+60)%60)).padStart(2,'0')}`;
  const startLoc=cfg.startLoc||'', endLoc=cfg.endLoc||startLoc;
  const startLL=smartLatLng(startLoc), endLL=smartLatLng(endLoc);
  const s=toMin(cfg.startTime||'08:00');
  const ls=toMin(cfg.lunchStart||'12:00'), le=toMin(cfg.lunchEnd||'13:00');
  const lunchLoc=cfg.lunchLoc||'', lunchDur=Math.max(0,le-ls);
  const dwellOf=p=>Math.max(5,p.dwell||cfg.dwell||SMART_DWELL);
  const freeItems=items.filter(p=>!p.fixed).map(p=>Object.assign({},p,{_ll:smartLatLng(p.address)}));
  const free=keepOrder?freeItems:optimizeFreeOrder(freeItems, startLL, endLL);
  const fixed=items.filter(p=>p.fixed).map(p=>Object.assign({},p,{_at:toMin(p.fixed)})).sort((a,b)=>a._at-b._at);
  const result=[]; let lunchDone=false, prevAddr=startLoc, t=s, lateFix=false;
  const hasPrev=()=>!!(result.length||startLoc);
  const insertLunchBefore=(stopAddr)=>{
    if(lunchDone) return;
    const naive=t + (hasPrev()?smartTravel(prevAddr,stopAddr):0);
    if(naive < ls) return;
    let larr = lunchLoc ? t + (hasPrev()?smartTravel(prevAddr,lunchLoc):0) : t; larr=Math.max(larr,ls);
    result.push({lunch:true,arrive:fmt(larr),leave:fmt(larr+lunchDur),address:lunchLoc||''});
    t=larr+lunchDur; if(lunchLoc) prevAddr=lunchLoc; lunchDone=true;
  };
  let fi=0, ui=0;
  while(ui<free.length || fi<fixed.length){
    const nextFx = fi<fixed.length ? fixed[fi] : null; let useFixed=false;
    if(nextFx){
      if(ui>=free.length) useFixed=true;
      else if(nextFx._at <= t + smartTravel(prevAddr, nextFx.address)) useFixed=true;
      else { const fr=free[ui]; const afterFree = t + (hasPrev()?smartTravel(prevAddr,fr.address):0) + dwellOf(fr) + smartTravel(fr.address, nextFx.address); if(afterFree > nextFx._at) useFixed=true; }
    }
    if(useFixed){ const fx=fixed[fi++]; insertLunchBefore(fx.address); let arr=Math.max(t + (hasPrev()?smartTravel(prevAddr,fx.address):0), fx._at); if(arr>fx._at) lateFix=true; result.push(Object.assign({},fx,{arrive:fmt(arr),leave:fmt(arr+dwellOf(fx)),_dur:dwellOf(fx),fixedMark:true})); t=arr+dwellOf(fx); prevAddr=fx.address; }
    else{ const p=free[ui++]; insertLunchBefore(p.address); let arr=t + (hasPrev()?smartTravel(prevAddr,p.address):0); result.push(Object.assign({},p,{arrive:fmt(arr),leave:fmt(arr+dwellOf(p)),_dur:dwellOf(p)})); t=arr+dwellOf(p); prevAddr=p.address; }
  }
  if(!lunchDone && result.length && ls>=s){
    let larr = lunchLoc ? t + smartTravel(prevAddr,lunchLoc) : Math.max(t,ls); larr=Math.max(larr,ls);
    result.push({lunch:true,arrive:fmt(larr),leave:fmt(larr+lunchDur),address:lunchLoc||''}); t=larr+lunchDur; if(lunchLoc) prevAddr=lunchLoc;
  }
  const homeMin = result.length ? t+smartTravel(prevAddr,endLoc) : s;
  return {result, home:fmt(homeMin), lateFix};
}

// 產生當日路線：自動收集（到期/分級）+ 加料(條件/指定) → 依急迫度挑入當日上限 → 套智慧時間排序
function planWeek(){
  syncWeek(); syncSmart(); syncRoute();
  const date=weekCfg.date||todayStr();
  const includeGrade=weekCfg.mode==='all';
  // 收集到期/分級對象，截止日＝當日（當日（含）以前到期者才納入）
  let targets=weekCfg.mode==='none'?[]:collectVisitTargets(weekCfg.regions,date,includeGrade);
  const seen=new Set(); targets.forEach(t=>seen.add(t.name+t.address));
  const exIds=existingProspectIds();
  const regs=weekCfg.regions||[]; const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  // 加料：條件組合
  if((routeCfg.rules||[]).some(r=>r.status||r.channel||r.grade)){
    let pool=[];
    customers.forEach(c=>{ if(c.inactive||!c.address)return; if(!cores.length||cores.some(core=>normR(c.address).includes(core))) pool.push({kind:'cust',id:c.id,name:c.name,channel:TYPE2CHAN[c.type]||c.type,status:'existing',grade:c.grade||'',address:c.address,phone:c.phone,district:district(c.address),due:dueInfo(c)}); });
    SEED.forEach(p=>{ if(!p.address)return; if(!cores.length||regs.some(rg=>normR(p.region)===normR(rg))||cores.some(core=>normR(p.address).includes(core))) pool.push({kind:'prosp',id:p.id,name:p.name,channel:p.category,status:exIds.has(p.id)?'existing':'cold',grade:'',address:p.address,phone:p.phone,district:district(p.address),due:dueInfo(overlay[p.id])}); });
    const used=new Set(); const byDue=(a,b)=>((a.due?a.due.sort:999)-(b.due?b.due.sort:999));
    routeCfg.rules.forEach(r=>{ if(!(r.status||r.channel||r.grade))return;
      pool.filter(x=>!used.has(x.name+x.address)&&!seen.has(x.name+x.address)&&(!r.status||x.status===r.status)&&(!r.channel||x.channel===r.channel)&&(!r.grade||x.grade===r.grade)).sort(byDue).slice(0,r.n).forEach(x=>{ used.add(x.name+x.address); seen.add(x.name+x.address); targets.push(Object.assign({},x,{reason:'加料',sort:x.due?x.due.sort:998,overdue:x.due?x.due.sort<0:false})); }); });
  }
  // 加料：手動指定（smartCfg.picks）
  smartCfg.picks.forEach(p=>{
    const k=(p.name||'')+(p.address||''); if(seen.has(k))return; seen.add(k);
    targets.push({kind:p.kind,id:p.id,name:p.name,channel:p.channel||'其他',grade:p.grade||'',address:p.address||'',phone:p.phone||'',district:district(p.address||''),reason:'指定',sort:-1,overdue:false,dwell:p.dwell,fixed:p.fixed});
  });
  if(!targets.length){ weekCfg.plan=null; weekCfg._last=`<div class="card empty"><div class="big">📭</div>${date} 沒有到期或指定的對象。<br>到「我的客戶／名單」設定分級或下次拜訪日，或放寬上方「客戶類型／區域／鄉鎮／通路／分級」篩選，或用「＋新增客戶」加入特定對象。</div>`; renderRoute(); return; }
  // 依鄉鎮急迫度排序：同鄉鎮集中、急的先排
  const townUrg={}; targets.forEach(t=>{ const k=t.district||'其他'; if(!(k in townUrg)||t.sort<townUrg[k]) townUrg[k]=t.sort; });
  targets.sort((a,b)=>{ const ua=townUrg[a.district||'其他'],ub=townUrg[b.district||'其他']; if(ua!==ub)return ua-ub; const da=a.district||'其他',db=b.district||'其他'; if(da!==db)return da.localeCompare(db,'zh-Hant'); return a.sort-b.sort; });
  const cap=weekCfg.maxPerDay;
  const scheduled=targets.slice(0,cap), overflow=targets.slice(cap);
  const items=scheduled.slice();
  // 額外行程（固定時段約訪）：僅納入與當日相同日期者
  (weekCfg.extras||[]).forEach(x=>{
    if(x.date!==date) return;
    items.push({kind:'extra', id:x.id, name:x.name||'約訪', channel:'其他', grade:'', address:x.address||'', phone:'', district:district(x.address||''), reason:'約訪', sort:-2, overdue:false, fixed:x.time});
  });
  const cfg={startLoc:smartCfg.startLoc, endLoc:smartCfg.endLoc, startTime:smartCfg.startTime, endTime:smartCfg.endTime, lunchStart:smartCfg.lunchStart, lunchEnd:smartCfg.lunchEnd, lunchLoc:smartCfg.lunchLoc, dwell:weekCfg.dwell||SMART_DWELL};
  const buildBucket=()=>{ const sd=scheduleDayPlan(items, cfg); return {date, wd:new Date(date).getDay(), stops:sd.result, home:sd.home, lateFix:sd.lateFix}; };
  weekCfg.plan={date, cfg, overflow:overflow.map(o=>({name:o.name,district:o.district})), bucket:buildBucket(), overdue:targets.filter(t=>t.overdue).length, total:targets.length, scheduled:items.filter(t=>t.kind!=='extra').length};
  weekCfg._last='';
  renderRoute();
  setTimeout(()=>{ const el=$('#week-result'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },60);
  // 線上 OSRM 校正後重排一次（只送鄉鎮中心座標、不含個資）
  if(navigator.onLine!==false){
    const lls=[smartLatLng(cfg.startLoc),smartLatLng(cfg.endLoc),smartLatLng(cfg.lunchLoc)].concat(items.map(t=>smartLatLng(t.address))).filter(Boolean);
    osrmFillTable(lls).then(ok=>{ if(ok && weekCfg.plan){ weekCfg.plan.bucket=buildBucket(); weekCfg.plan.osrm=true; const el=$('#week-result'); if(el) el.innerHTML=renderPlanResult(); } }).catch(()=>{});
  }
}

function renderPlanResult(){
  const p=weekCfg.plan; if(!p) return weekCfg._last||'';
  const today=todayStr();
  const b=p.bucket; const cnt=b.stops.filter(s=>!s.lunch).length;
  let h=`<div class="sec-title"><span class="bar"></span>當日拜訪路線${p.osrm?' <span class="badge" style="background:#1b4d8f;color:#dceaff;float:right">✅ 線上路網校正</span>':''}</div><div class="card">`;
  h+=drow('日期', `${p.date}（週${WD_NAME[b.wd]}）${p.date===today?'　•今日':''}`);
  h+=drow('排入', `${p.scheduled} 家（逾期 ${p.overdue}）`);
  if(p.overflow.length) h+=drow('未排入', `${p.overflow.length} 家超過「最多家數」上限，可調高家數或改排其他日`);
  h+=`</div>`;
  h+=`<div class="sec-title" style="margin-top:14px"><span class="bar"></span>${p.date.slice(5)}（週${WD_NAME[b.wd]}）　(${cnt} 家)</div>`;
  h+= cnt ? dayStopsHTML(b, p.cfg, p.date===today) : `<div class="card empty" style="padding:16px">這天暫無安排</div>`;
  const saved=loadWeekPlan();
  h+=`<div class="btn-row" style="gap:8px;margin-top:12px"><button class="btn btn-pri" onclick="saveWeekPlan()">💾 寫入存檔（當天看今日行程）</button><button class="btn btn-out" onclick="planWeek()">🔄 重新規劃</button>${saved?`<button class="btn btn-gray" onclick="clearWeekPlan()">清除存檔</button>`:''}</div>`;
  if(saved) h+=`<div class="tagline" style="margin:2px 2px 0">已存檔於 ${(saved.savedAt||'').slice(0,16).replace('T',' ')}。可分別產生並存多天，到了那天頁首會自動顯示當日行程。</div>`;
  h+=`<div class="tagline" style="margin:8px 2px 0">排序原則：逾期/急迫優先、同鄉鎮集中減少往返；抵達時刻以最近鄰＋2-opt 就近順序＋約定到達＋中午休息估算。站間車程離線估算（鄉鎮中心點直線距離×1.3 倍、依距離抓 24–88 km/h），連網會用 OSRM 實際路網校正（只送鄉鎮中心座標、不含個資）。實際依路況而異，僅供參考。</div>`;
  return h;
}

// 單日行程清單（今日行程卡與計畫結果共用）：時刻＋導航＋整條路線＋完成當日拜訪
function dayStopsHTML(b, cfg, isToday, hideFinish){
  const stops=b.stops.filter(s=>!s.lunch);
  const toMin=t=>{const[a,c]=(t||'').split(':').map(Number);return (a||0)*60+(c||0);};
  let h='';
  if(cfg && cfg.endTime && b.home && toMin(b.home)>toMin(cfg.endTime)) h+=`<div class="info" style="background:var(--amber-l);color:var(--amber)">⚠️ 預估約 ${b.home} 才到家，略晚於 ${cfg.endTime}，可減少家數或提早出發。</div>`;
  h+=`<div class="card" style="padding:4px 14px">`;
  let idx=0;
  b.stops.forEach(x=>{
    if(x.lunch){ h+=`<div class="item" style="background:#fdf6e8"><div class="avatar" style="background:#c4811b">🍱</div><div class="body"><div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span style="font-size:20px;font-weight:800;line-height:1.05">${x.arrive}</span><span style="font-size:12px;color:var(--muted)">中午休息</span></div><div class="nm" style="margin-top:4px">🍱 中午休息</div>${x.address?`<div class="sub">${esc(x.address)}</div>`:''}</div><div class="meta">${x.address?`<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.address)}" target="_blank" onclick="event.stopPropagation()">導航</a>`:''}</div></div>`; return; }
    idx++;
    const tel=(x.phone||'').split('/')[0].replace(/[^\d+]/g,'');
    const onclick=x.kind==='cust'?`viewCustomer('${x.id}')`:(x.kind==='prosp'?`viewProspect('${x.id}')`:'');
    const recDone = x.kind==='extra' ? !!_extraRec[x.id] : false;
    const recLink=`<br><a href="javascript:void(0)" onclick="event.stopPropagation();recordStop('${x.kind}','${x.id}','${jsq(x.name)}')">📝 記錄${recDone?' ✅':''}</a>`;
    const extraMark = x.kind==='extra' ? ' <span class="badge">額外</span>' : '';
    h+=`<div class="item"${onclick?` onclick="${onclick}"`:''}><div class="avatar" style="background:${colorFor(x.name)}">${idx}</div><div class="body"><div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span style="font-size:20px;font-weight:800;line-height:1.05">${x.arrive}</span><span style="font-size:12px;color:var(--muted)">${x._dur?('停留 '+x._dur+' 分'):''}</span></div><div class="nm" style="margin-top:3px">${esc(x.name)}${x.fixedMark?' <span class="badge pill-due">📌 約定</span>':''}${extraMark}</div>${(x.district||x.address)?`<div class="sub">${esc([x.district,x.address].filter(Boolean).join(' · '))}</div>`:''}<div class="tagline" style="margin-top:4px">${x.reason?`<span class="badge ${x.overdue?'pill-over':((x.reason==='加料'||x.reason==='指定')?'':'pill-due')}">${esc(x.reason)}</span> `:''}<span class="badge b-${x.channel}">${esc(x.channel)}</span>${x.grade?` <span class="badge grade-${x.grade}">${x.grade}</span>`:''}${x.status==='cold'?' <span class="badge">陌生</span>':''}</div></div><div class="meta">${x.address?`<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.address)}" target="_blank" onclick="event.stopPropagation()">導航</a>`:''}${tel.length>=6?`<br><a href="tel:${tel}" onclick="event.stopPropagation()">電話</a>`:''}${onclick?`<br><a href="javascript:void(0)" onclick="event.stopPropagation();${onclick}">📋 拜訪管理</a>`:''}${recLink}</div></div>`;
  });
  if(stops.length) h+=`<div class="item" style="background:#e8f0fa"><div class="avatar" style="background:#1b4d8f">🏁</div><div class="body"><div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span style="font-size:20px;font-weight:800;line-height:1.05">${b.home||''}</span><span style="font-size:12px;color:var(--muted)">預估回家</span></div></div></div>`;
  h+=`</div>`;
  const mapStops=stops.filter(x=>x.address);
  if(mapStops.length){ const origin=(cfg&&cfg.startLoc)||mapStops[0].address; const dest=(cfg&&cfg.endLoc)||origin; const wp=mapStops.map(x=>encodeURIComponent(x.address)).join('%7C'); const url=`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}&travelmode=driving&waypoints=${wp}`; h+=`<div class="btn-row" style="margin-top:8px"><a class="btn btn-out" style="text-decoration:none" href="${url}" target="_blank">🚗 用 Google 地圖開這天路線</a></div>`; }
  const recordable=stops.filter(x=>x.kind==='cust'||x.kind==='prosp'||x.kind==='extra');
  if(recordable.length && !hideFinish) h+=`<div class="btn-row" style="margin-top:4px"><button class="btn btn-pri" onclick="weekFinishDay('${b.date}')">✅ 完成${isToday?'今日':'當日'}拜訪（記錄 ${recordable.length} 家 → 週報）</button></div>`;
  return h;
}

// ── 寫入存檔 / 讀取 / 今日行程 ──
function saveWeekPlan(){
  if(!weekCfg.plan){ toast('請先產生路線'); return; }
  const p=weekCfg.plan; const b=p.bucket;
  const slimB={date:b.date, wd:b.wd, home:b.home,
    stops:b.stops.map(s=> s.lunch ? {lunch:true,arrive:s.arrive,leave:s.leave,address:s.address||''}
      : {kind:s.kind,id:s.id,name:s.name,channel:s.channel,grade:s.grade||'',address:s.address||'',phone:s.phone||'',district:s.district||'',reason:s.reason||'',status:s.status||'',arrive:s.arrive,leave:s.leave,_dur:s._dur||0,fixedMark:!!s.fixedMark,overdue:!!s.overdue}) };
  // 合併進既有存檔：同日覆蓋，可分別存多天
  let plan=loadWeekPlan();
  if(!plan || !Array.isArray(plan.buckets)) plan={buckets:[]};
  plan.cfg=p.cfg;
  plan.buckets=(plan.buckets||[]).filter(x=>x.date!==b.date);
  plan.buckets.push(slimB);
  plan.buckets.sort((a,b)=>a.date.localeCompare(b.date));
  plan.start=plan.buckets[0].date; plan.weekEnd=plan.buckets[plan.buckets.length-1].date;
  plan.savedAt=new Date().toISOString();
  LS.set('crm_week_plan', plan);
  sfx('success');
  toast(`已寫入 ${b.date.slice(5)} 行程，當天打開頁首即見今日行程`);
  renderRoute();
}
function loadWeekPlan(){ return LS.get('crm_week_plan', null); }
// 重新計算已存行程的時刻（用最新的出發地點/時間設定＋OSRM），但「不重排順序、不更動站別」
function routeRefreshTimes(){
  syncSmart(); syncWeek();
  let plan=loadWeekPlan();
  if(!plan || !Array.isArray(plan.buckets) || !plan.buckets.length){ toast('沒有已存的行程可重新計算'); return; }
  const cfg={startLoc:smartCfg.startLoc, endLoc:smartCfg.endLoc, startTime:smartCfg.startTime, endTime:smartCfg.endTime, lunchStart:smartCfg.lunchStart, lunchEnd:smartCfg.lunchEnd, lunchLoc:smartCfg.lunchLoc, dwell:weekCfg.dwell||SMART_DWELL};
  const rebuild=()=>{
    plan.buckets=plan.buckets.map(b=>{
      const items=b.stops.filter(s=>!s.lunch).map(s=>({kind:s.kind,id:s.id,name:s.name,channel:s.channel,grade:s.grade||'',address:s.address||'',phone:s.phone||'',district:s.district||'',reason:s.reason||'',status:s.status||'',dwell:s._dur||cfg.dwell,fixed:s.fixedMark?s.arrive:'',overdue:s.overdue}));
      const sd=scheduleDayPlan(items,cfg,{keepOrder:true});
      return {date:b.date, wd:b.wd, home:sd.home,
        stops:sd.result.map(s=> s.lunch ? {lunch:true,arrive:s.arrive,leave:s.leave,address:s.address||''}
          : {kind:s.kind,id:s.id,name:s.name,channel:s.channel,grade:s.grade||'',address:s.address||'',phone:s.phone||'',district:s.district||'',reason:s.reason||'',status:s.status||'',arrive:s.arrive,leave:s.leave,_dur:s._dur||0,fixedMark:!!s.fixedMark,overdue:!!s.overdue}) };
    });
    plan.cfg=cfg; plan.savedAt=new Date().toISOString();
    LS.set('crm_week_plan', plan);
  };
  rebuild();
  sfx('success'); toast('已用最新出發地點/設定重新計算時間（順序不變）');
  renderRoute();
  // 連網時再用 OSRM 實際路網校正一次（只送鄉鎮中心座標、不含個資）
  if(navigator.onLine!==false){
    const lls=[smartLatLng(cfg.startLoc),smartLatLng(cfg.endLoc),smartLatLng(cfg.lunchLoc)];
    plan.buckets.forEach(b=>b.stops.forEach(s=>{ if(!s.lunch) lls.push(smartLatLng(s.address)); }));
    osrmFillTable(lls.filter(Boolean)).then(ok=>{ if(ok){ rebuild(); renderRoute(); } }).catch(()=>{});
  }
}
function clearWeekPlan(){ if(!confirm('清除已寫入的本週行程存檔？')) return; LS.set('crm_week_plan', null); toast('已清除存檔'); renderRoute(); }
function renderTodayCard(){
  const plan=loadWeekPlan(); const today=todayStr();
  if(!plan || !Array.isArray(plan.buckets) || !plan.buckets.length) return `<div class="info" style="background:#eef3fb;color:#143a6e">尚未寫入行程。請在下方選好週次與出訪日、產生一週路線後按「💾 寫入存檔」，到了那天打開這頁，頁首就會直接顯示今日行程。</div>`;
  const b=plan.buckets.find(x=>x.date===today);
  if(!b){ const dates=plan.buckets.map(x=>x.date.slice(5)).join('、');
    return `<div class="card" style="padding:12px 14px"><div style="display:flex;align-items:center;gap:8px"><span style="font-size:13px;font-weight:700;color:#143a6e">📅 已存行程：${dates}</span><button class="rule-del" style="margin-left:auto" onclick="clearWeekPlan()">✕ 清除</button></div><div style="font-size:12.5px;color:var(--muted);margin-top:6px">今天沒有已存的行程，可於下方選日期重新規劃。</div></div>`; }
  const stops=b.stops.filter(s=>!s.lunch);
  let h=`<div class="sec-title" style="margin-top:0"><span class="bar"></span>📍 今日行程　${today.slice(5)}（週${WD_NAME[b.wd]}）<button class="rule-del" style="float:right" onclick="clearWeekPlan()">✕ 清除存檔</button></div>`;
  if((b.tasks||[]).length) h+=`<div class="card" style="padding:10px 14px;background:#fffaf0;border-color:#f3dfb4"><div style="font-size:13px;font-weight:800;color:#8a5a00;margin-bottom:4px">🗂 今日庶務／報告</div>${b.tasks.map(t=>`<div style="font-size:14px;padding:3px 0">${WTASK_SLOT[t.slot]||''}｜${esc(t.label)}${t.note?` <span style="color:var(--muted);font-size:12px">${esc(t.note)}</span>`:''}</div>`).join('')}</div>`;
  if(!stops.length){ h+=(b.tasks||[]).length?'':`<div class="card empty" style="padding:16px">今天沒有排定拜訪。</div>`; return h; }
  h+=dayStopsHTML(b, plan.cfg, true);
  h+=`<div class="btn-row" style="margin-top:8px"><button class="btn btn-out" onclick="routeRefreshTimes()">🔄 重新計算時間（順序不變）</button></div>`;
  h+=`<div class="tagline" style="margin:4px 2px 0">改了下方「出發・回家・時間」設定（例如重新定位出發地點）後，按這顆只會更新各站到達時刻，不會更動站別或順序。</div>`;
  return h;
}
function weekFinishDay(date){
  let plan=loadWeekPlan(); let b=plan && (plan.buckets||[]).find(x=>x.date===date);
  if(!b && weekCfg.plan && weekCfg.plan.bucket && weekCfg.plan.bucket.date===date) b=weekCfg.plan.bucket;
  if(!b){ toast('找不到該日行程'); return; }
  window._routeToday=b.stops.filter(x=>!x.lunch && (x.kind==='cust'||x.kind==='prosp'||x.kind==='extra')).map(x=>({kind:x.kind,id:x.id,name:x.name}));
  if(!window._routeToday.length){ toast('這天沒有可記錄的客戶'); return; }
  routeFinishToday();
}

// ── 依篩選列出客戶（逐一/全選加入指定清單）──
function weekFilterPool(){
  const regs=weekCfg.regions||[]; const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  const exIds=existingProspectIds();
  const types=weekCfg.custTypes||[], chans=weekCfg.channels||[], towns=weekCfg.towns||[], grades=weekCfg.grades||[];
  const okType=k=>!types.length||types.includes(k);
  const okChan=ch=>!chans.length||chans.includes(chanBucket(ch));
  const okTown=d=>!towns.length||towns.includes(d);
  const okGrade=g=>!grades.length||grades.includes(g||'none');
  // 有地理篩選（區域或鄉鎮）時，目標客戶即使尚未設排程/分級也要列出；否則只列已設排程者，避免全部名單湧入
  const narrowGeo = cores.length>0 || towns.length>0;
  const out=[];
  if(okType('cust')) customers.forEach(c=>{ if(c.inactive||!c.address)return; if(cores.length&&!cores.some(core=>normR(c.address).includes(core)))return; const ch=TYPE2CHAN[c.type]||c.type||'其他'; if(!okChan(ch))return; if(!okTown(district(c.address)))return; if(!okGrade(c.grade))return; out.push({key:'c'+c.id,kind:'cust',id:c.id,name:c.name,channel:ch,status:'existing',grade:c.grade||'',address:c.address,phone:c.phone||'',district:district(c.address)}); });
  if(okType('prosp')) SEED.forEach(p=>{ if(!p.address)return; if(overlay[p.id]&&overlay[p.id].dropped)return; if(!overlay[p.id]&&!narrowGeo)return; if(cores.length&&!(regs.some(rg=>normR(p.region||'')===normR(rg))||cores.some(core=>normR(p.address).includes(core))))return; if(!okChan(p.category||'其他'))return; if(!okTown(district(p.address)))return; const g=(overlay[p.id]&&overlay[p.id].grade)||''; if(!okGrade(g))return; out.push({key:pkP(p),kind:'prosp',id:p.id,name:p.name,channel:p.category||'其他',status:exIds.has(p.id)?'existing':'cold',grade:g,address:p.address,phone:p.phone||'',district:district(p.address)}); });
  out.sort((a,b)=>(a.district||'').localeCompare(b.district||'','zh-Hant')||(a.name||'').localeCompare(b.name||'','zh-Hant'));
  return out;
}
function weekToggleFlt(){ syncWeek(); syncSmart(); weekCfg._fltOpen=weekCfg._fltOpen?0:1; renderRoute(); }
// 篩選後的客戶清單（依上方下拉條件即時列出）：放在篩選器正下方，逐一/全選加入
function renderFilteredList(){
  const fp=weekFilterPool();
  const pkset=new Set(smartCfg.picks.map(p=>p.key));
  const unadded=fp.filter(x=>!pkset.has(x.key));
  let h=`<div class="sec-title" style="margin-top:6px"><span class="bar"></span>📋 篩選後的客戶（${fp.length}）<button class="rule-del" style="float:right" onclick="weekToggleFlt()">${weekCfg._fltOpen?'▲ 收合':'▼ 展開列出'}</button></div>`;
  if(!weekCfg._fltOpen){
    h+=`<div class="card" style="padding:12px 14px;color:var(--muted);font-size:12.5px">依上方「客戶類型／區域／鄉鎮／通路／分級」列出符合的客戶，點「▼ 展開列出」即可逐一或一次全部加入本週計畫。${fp.length?`<br>目前符合 <b style="color:var(--ink)">${fp.length}</b> 家。`:'<br>目前沒有符合的客戶，請放寬上方篩選。'}</div>`;
    return h;
  }
  if(!fp.length){ h+=`<div class="card empty" style="padding:14px">沒有符合的客戶，請放寬上方篩選或先在「我的客戶／名單」設定。</div>`; return h; }
  h+=`<div class="btn-row" style="flex-wrap:wrap;gap:8px"><button class="btn btn-pri" onclick="weekAddAllFiltered()">＋ 全選加入（${unadded.length}）</button></div>`;
  h+=`<div class="card" style="padding:4px 14px;max-height:360px;overflow:auto">`;
  fp.slice(0,80).forEach(x=>{ const added=pkset.has(x.key);
    h+=`<div class="item" style="cursor:default"><div class="body"><div class="nm">${esc(x.name)}</div><div class="sub">${esc([x.district,x.address].filter(Boolean).join(' · '))}</div><div class="tagline" style="margin-top:4px"><span class="badge b-${x.channel}">${esc(x.channel)}</span>${x.grade?` <span class="badge grade-${x.grade}">${x.grade}</span>`:''}${x.status==='cold'?' <span class="badge">陌生</span>':''}</div></div><div class="meta">${added?'<span style="color:var(--muted)">已加入</span>':`<button class="btn btn-out" style="padding:4px 10px" onclick="smartAddPick('${x.key}')">＋ 加入</button>`}</div></div>`; });
  if(fp.length>80) h+=`<div class="tagline" style="padding:8px 2px">符合 ${fp.length}，僅顯示前 80，請縮小區域/鄉鎮。</div>`;
  h+=`</div>`;
  return h;
}
function weekAddAllFiltered(){ syncSmart(); const fp=weekFilterPool(); const have=new Set(smartCfg.picks.map(p=>p.key)); let n=0; fp.forEach(x=>{ if(have.has(x.key))return; smartCfg.picks.push(Object.assign({},x,{dwell:SMART_DWELL,fixed:''})); have.add(x.key); n++; }); if(n) sfx('success'); toast(n?`已加入 ${n} 家到指定清單`:'沒有可加入的客戶'); renderRoute(); }

// ========== 逐日排程嚮導（排程範圍＝無）==========
// 候選＝手動指定(picks)＋條件組合(rules)；逐日挑選、就近排好時刻、一天一天寫入存檔
function wizCandidates(){
  const exIds=existingProspectIds();
  const regs=weekCfg.regions||[]; const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  const out=[]; const seen=new Set();
  const addT=t=>{ const k=(t.name||'')+(t.address||''); if(seen.has(k))return; seen.add(k); t._k=t.kind+'|'+t.id; out.push(t); };
  // 手動指定
  smartCfg.picks.forEach(p=>{ addT({kind:p.kind,id:p.id,name:p.name,channel:p.channel||'其他',grade:p.grade||'',address:p.address||'',phone:p.phone||'',district:district(p.address||''),status:p.status||'',reason:'指定',sort:-1,overdue:false,dwell:p.dwell,fixed:p.fixed}); });
  // 條件組合
  if((routeCfg.rules||[]).some(r=>r.status||r.channel||r.grade)){
    let pool=[];
    customers.forEach(c=>{ if(c.inactive||!c.address)return; if(!cores.length||cores.some(core=>normR(c.address).includes(core))) pool.push({kind:'cust',id:c.id,name:c.name,channel:TYPE2CHAN[c.type]||c.type,status:'existing',grade:c.grade||'',address:c.address,phone:c.phone,district:district(c.address),due:dueInfo(c)}); });
    SEED.forEach(p=>{ if(!p.address)return; if(!cores.length||regs.some(rg=>normR(p.region)===normR(rg))||cores.some(core=>normR(p.address).includes(core))) pool.push({kind:'prosp',id:p.id,name:p.name,channel:p.category,status:exIds.has(p.id)?'existing':'cold',grade:'',address:p.address,phone:p.phone,district:district(p.address),due:dueInfo(overlay[p.id])}); });
    const used=new Set(); const byDue=(a,b)=>((a.due?a.due.sort:999)-(b.due?b.due.sort:999));
    routeCfg.rules.forEach(r=>{ if(!(r.status||r.channel||r.grade))return;
      pool.filter(x=>!used.has(x.name+x.address)&&!seen.has(x.name+x.address)&&(!r.status||x.status===r.status)&&(!r.channel||x.channel===r.channel)&&(!r.grade||x.grade===r.grade)).sort(byDue).slice(0,r.n).forEach(x=>{ used.add(x.name+x.address); addT(Object.assign({},x,{reason:'加料',sort:x.due?x.due.sort:998,overdue:x.due?x.due.sort<0:false})); }); });
  }
  return out;
}
function wizDates(){ const start=weekCfg.start||thisMonday(); const days=weekCfg.days.slice().sort((a,b)=>(a===0?7:a)-(b===0?7:b)); return days.map(wd=>({date:addDays(start, wd===0?6:wd-1), wd})); }
function wizSavedCntByDate(){ const plan=loadWeekPlan(); const m={}; if(plan)(plan.buckets||[]).forEach(b=>{ m[b.date]=b.stops.filter(s=>!s.lunch).length; }); return m; }
function wizAssignedKeys(){ const s=new Set(); Object.values(weekCfg.wizAssign||{}).forEach(arr=>arr.forEach(t=>s.add(t._k))); return s; }
function wizSavedKeys(){ const plan=loadWeekPlan(); const s=new Set(); if(plan)(plan.buckets||[]).forEach(b=>b.stops.forEach(st=>{ if(!st.lunch&&(st.kind==='cust'||st.kind==='prosp')) s.add(st.kind+'|'+st.id); })); return s; }
function wizAvailable(){ const used=wizAssignedKeys(), saved=wizSavedKeys(); return wizCandidates().filter(t=>!used.has(t._k)&&!saved.has(t._k)); }
function wizCfg(){ return {startLoc:smartCfg.startLoc, endLoc:smartCfg.endLoc, startTime:smartCfg.startTime, endTime:smartCfg.endTime, lunchStart:smartCfg.lunchStart, lunchEnd:smartCfg.lunchEnd, lunchLoc:smartCfg.lunchLoc, dwell:weekCfg.dwell||SMART_DWELL}; }
function wizBucket(d){ const arr=(weekCfg.wizAssign[d]||[]).map(t=>Object.assign({},t)); const cfg=wizCfg(); const sd=scheduleDayPlan(arr,cfg); return {date:d, wd:new Date(d).getDay(), stops:sd.result, home:sd.home, cfg}; }
function wizSetDate(d){ weekCfg._wizDate=d; renderRoute(); }
function wizAddToDay(i){ const t=(window._wizAvail||[])[i]; if(!t)return; const d=weekCfg._wizDate; (weekCfg.wizAssign[d]=weekCfg.wizAssign[d]||[]).push(t); renderRoute(); }
function wizAddAllToDay(){ const d=weekCfg._wizDate; const arr=weekCfg.wizAssign[d]=weekCfg.wizAssign[d]||[]; const room=Math.max(0,(weekCfg.maxPerDay||6)-arr.length); const add=(window._wizAvail||[]).slice(0,room); if(!add.length){ toast('這天已達每日上限'); return; } add.forEach(t=>arr.push(t)); sfx('success'); renderRoute(); }
function wizRemoveFromDay(i){ const d=weekCfg._wizDate; const arr=weekCfg.wizAssign[d]; if(arr){ arr.splice(i,1); if(!arr.length) delete weekCfg.wizAssign[d]; } renderRoute(); }
function wizClearDay(){ delete weekCfg.wizAssign[weekCfg._wizDate]; renderRoute(); }
function wizSaveDay(){
  syncWeek(); syncSmart();
  const d=weekCfg._wizDate; const arr=weekCfg.wizAssign[d]||[];
  if(!arr.length){ toast('這天還沒加入客戶'); return; }
  const bucket=wizBucket(d); const cfg=bucket.cfg;
  const start=weekCfg.start||thisMonday(), weekEnd=addDays(start,6);
  let plan=loadWeekPlan();
  if(!plan || plan.start!==start) plan={start, weekEnd, days:weekCfg.days.slice(), cfg, overflow:[], buckets:[]};
  plan.cfg=cfg; plan.savedAt=new Date().toISOString();
  const slim=bucket.stops.map(s=> s.lunch ? {lunch:true,arrive:s.arrive,leave:s.leave,address:s.address||''}
    : {kind:s.kind,id:s.id,name:s.name,channel:s.channel,grade:s.grade||'',address:s.address||'',phone:s.phone||'',district:s.district||'',reason:s.reason||'指定',status:s.status||'',arrive:s.arrive,leave:s.leave,_dur:s._dur||0,fixedMark:!!s.fixedMark,overdue:!!s.overdue});
  plan.buckets=(plan.buckets||[]).filter(b=>b.date!==d);
  plan.buckets.push({date:d, wd:bucket.wd, home:bucket.home, stops:slim});
  plan.buckets.sort((a,b)=>a.date.localeCompare(b.date));
  LS.set('crm_week_plan', plan);
  delete weekCfg.wizAssign[d];
  sfx('success'); toast(`已存檔 ${d.slice(5)} 行程`);
  const dates=wizDates().map(x=>x.date); const savedNow=new Set((plan.buckets||[]).map(b=>b.date));
  weekCfg._wizDate=dates.find(x=>!savedNow.has(x))||d;
  renderRoute();
}
function renderWizard(){
  const dates=wizDates();
  if(!dates.length) return `<div class="card empty" style="padding:16px">請先在上方選「出訪日」。</div>`;
  const savedCnt=wizSavedCntByDate();
  if(!weekCfg._wizDate || !dates.some(x=>x.date===weekCfg._wizDate)){ const u=dates.find(x=>!(savedCnt[x.date]>0)); weekCfg._wizDate=(u||dates[0]).date; }
  const d=weekCfg._wizDate;
  let h=`<div class="sec-title" style="margin-top:6px"><span class="bar"></span>逐日排程嚮導</div>`;
  h+=`<div class="info" style="background:#eef3fb;color:#143a6e">選一天 → 從候選加入要拜訪的客戶 → 系統就近排好時刻 → 按「存這天」→ 再排下一天。已存的天會出現在頁首「今日行程」。<br>候選來自上方「＋ 新增客戶」（搜尋／依篩選列出／條件組合）所加入的對象。</div>`;
  // 日期晶片
  h+=`<div class="field"><label>選擇日期</label><div class="wdays">`+dates.map(x=>{ const sc=savedCnt[x.date]||0; const as=(weekCfg.wizAssign[x.date]||[]).length; const on=x.date===d; return `<button type="button" class="chip ${on?'on':''}" onclick="wizSetDate('${x.date}')">週${WD_NAME[x.wd]} ${x.date.slice(5)}${sc?` ✅${sc}`:(as?` ・${as}`:'')}</button>`; }).join('')+`</div></div>`;
  // 當日已加入
  const arr=weekCfg.wizAssign[d]||[];
  h+=`<div class="sec-title"><span class="bar"></span>${d.slice(5)}（週${WD_NAME[new Date(d).getDay()]}）已加入 ${arr.length} 家${savedCnt[d]?`　<span class="badge" style="background:#1b7a3a;color:#dfffe9">已存檔 ${savedCnt[d]} 家</span>`:''}</div>`;
  if(!arr.length){ h+=`<div class="card empty" style="padding:14px">這天還沒加入客戶，從下方候選清單挑選。${savedCnt[d]?'（已存檔過，可再加新客戶覆蓋存檔）':''}</div>`; }
  else{
    h+=`<div class="card" style="padding:8px 12px">`;
    arr.forEach((t,i)=>{ h+=`<div class="pk-row" style="padding:8px 0;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px"><div class="avatar" style="background:${colorFor(t.name)};width:26px;height:26px;font-size:13px">${i+1}</div><div style="flex:1;min-width:0"><div class="nm" style="font-size:14px">${esc(t.name)}</div><div class="sub" style="font-size:11.5px">${esc([t.district,t.channel].filter(Boolean).join(' · '))}</div></div><button class="rule-del" onclick="wizRemoveFromDay(${i})">✕</button></div>`; });
    h+=`</div>`;
    const bk=wizBucket(d);
    h+=`<div class="sec-title"><span class="bar"></span>這天路線預覽</div>`;
    h+=dayStopsHTML(bk, bk.cfg, false, true);
  }
  h+=`<div class="btn-row" style="gap:8px;margin-top:10px"><button class="btn btn-pri" onclick="wizSaveDay()">💾 存這天，排下一天</button>${arr.length?`<button class="btn btn-gray" onclick="wizClearDay()">清空這天</button>`:''}</div>`;
  // 候選清單
  const avail=wizAvailable(); window._wizAvail=avail;
  h+=`<div class="sec-title" style="margin-top:14px"><span class="bar"></span>候選清單（${avail.length}）</div>`;
  if(!avail.length){ h+=`<div class="card empty" style="padding:14px">沒有候選客戶了。請到上方「＋ 新增客戶」用搜尋、「依篩選列出客戶」或條件組合加入對象。</div>`; }
  else{
    const room=Math.max(0,(weekCfg.maxPerDay||6)-arr.length);
    h+=`<div class="btn-row" style="flex-wrap:wrap;gap:8px"><button class="btn btn-out" onclick="wizAddAllToDay()">＋ 加入這天（最多 ${room} 家）</button></div>`;
    h+=`<div class="card" style="padding:4px 14px;max-height:340px;overflow:auto">`;
    avail.slice(0,80).forEach((t,i)=>{ h+=`<div class="item" style="cursor:default"><div class="body"><div class="nm">${esc(t.name)}</div><div class="sub">${esc([t.district,t.address].filter(Boolean).join(' · '))}</div><div class="tagline" style="margin-top:4px"><span class="badge b-${t.channel}">${esc(t.channel)}</span>${t.grade?` <span class="badge grade-${t.grade}">${t.grade}</span>`:''}${t.reason?` <span class="badge">${esc(t.reason)}</span>`:''}</div></div><div class="meta"><button class="btn btn-out" style="padding:4px 10px" onclick="wizAddToDay(${i})">＋ 這天</button></div></div>`; });
    if(avail.length>80) h+=`<div class="tagline" style="padding:8px 2px">候選 ${avail.length}，僅顯示前 80。</div>`;
    h+=`</div>`;
  }
  h+=`<div class="tagline" style="margin:8px 2px 0">每存一天就會寫入本週行程存檔，頁首「今日行程」會顯示當天。要全部重來可在頁首「✕ 清除存檔」。</div>`;
  return h;
}

// ========== 智慧客戶拜訪路線安排 ==========
// 設出發/回家位置與時間、午休，依篩選把客戶加入名單、可設約定到達時間，
// 「智慧安排」依位置就近排出最佳前後順序並穿插已約客戶。全程本機計算、不外傳。
const SMART_DWELL = 40;
const UNIT_HA = {'公頃':1,'甲':0.9699,'分':0.09699,'坪':0.0033058};
let smartCfg = {
  startLoc:'', startTime:'08:00',
  endLoc:'', endTime:'17:00',
  lunchStart:'12:00', lunchEnd:'13:00', lunchLoc:'',
  f:{ src:'', organic:'', regions:[], channel:'', area:'', grade:'', kw:'' },
  picks:(function(){ try{ const v=JSON.parse(localStorage.getItem('crm_route_inbox')); return Array.isArray(v)?v:[]; }catch(e){ return []; } })(),   // 待排清單(本機持久化;農業儀表板也會寫入) {key,kind,id,name,channel,grade,address,phone,district,organic,area,dwell,fixed,day,src}
  _last:'', _inited:0, _poolOpen:0
};
function custAreaHa(c){ const n=parseFloat(c.plantArea); if(isNaN(n))return null; return n*(UNIT_HA[c.plantAreaUnit||'公頃']||1); }
// 地理排序索引：縣市(由北而南)*10萬 + 鄉鎮在官方清單的序（同縣市內大致地理相鄰）
function smartGeoIdx(addr){
  const core=countyCore(addr);
  const ci = core ? REGION_ORDER.indexOf(core) : 99;
  const tn = core ? matchTown(addr,core) : '';
  let ti=9999;
  if(tn){ const tw=window.TW_MAP.towns; const idx=tw.findIndex(t=>countyCore(t.c)===core && t.t===tn); if(idx>=0)ti=idx; }
  return (ci<0?99:ci)*100000 + ti;
}
// ---- 離線距離估算（不外傳）----
// 由 map-data.js 的鄉鎮 SVG 路徑算出中心點，再以校正後的仿射轉換換成近似經緯度，
// 用 haversine 算直線距離→換算開車時間。座標(定位)地址可直接用。全程本機計算。
const GEO_LAT=[-1.892765e-5,-2.349097e-3,2.531461e+1];
const GEO_LNG=[2.571412e-3,7.081449e-6,1.194307e+2];
function smartTownCentroids(){
  if(window._tcen) return window._tcen;
  const m={};
  if(window.TW_MAP&&window.TW_MAP.towns){
    window.TW_MAP.towns.forEach(t=>{
      const nums=(t.d||'').replace(/[A-Za-z]/g,' ').trim().split(/\s+/).map(Number).filter(n=>!isNaN(n));
      let sx=0,sy=0,n=0; for(let i=0;i+1<nums.length;i+=2){ sx+=nums[i]; sy+=nums[i+1]; n++; }
      if(n){ const core=countyCore(t.c); const ll=[GEO_LAT[0]*(sx/n)+GEO_LAT[1]*(sy/n)+GEO_LAT[2], GEO_LNG[0]*(sx/n)+GEO_LNG[1]*(sy/n)+GEO_LNG[2]]; m[core+'|'+t.t]=ll; (m[core]=m[core]||[]).push(ll); }
    });
    // 縣市中心＝該縣市各鄉鎮中心平均
    Object.keys(m).forEach(k=>{ if(k.includes('|'))return; const arr=m[k]; m['#'+k]=[arr.reduce((s,p)=>s+p[0],0)/arr.length, arr.reduce((s,p)=>s+p[1],0)/arr.length]; });
  }
  window._tcen=m; return m;
}
// 從 Google 地圖網址 / 座標字串取出 [lat,lng]（純前端解析，不連網）
function parseGmaps(s){
  s=String(s||'');
  const m=s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
      || s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
      || s.match(/[?&](?:q|query|ll|center|destination|daddr)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
      || s.match(/\/(-?\d+\.\d+),(-?\d+\.\d+)(?:[\/,?]|$)/);
  if(m){ const la=+m[1], ln=+m[2]; if(la>=20&&la<=27&&ln>=118&&ln<=123) return [la,ln]; }
  return null;
}
function smartLatLng(addr){
  if(!addr) return null;
  const mc=String(addr).trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if(mc){ const la=+mc[1], ln=+mc[2]; if(la>=20&&la<=27&&ln>=118&&ln<=123) return [la,ln]; }
  const gm=parseGmaps(addr); if(gm) return gm;   // 貼上 Google 地圖網址也能精準定位
  const C=smartTownCentroids(); const core=countyCore(addr);
  if(core){
    const tn=matchTown(addr,core); if(tn&&C[core+'|'+tn]) return C[core+'|'+tn];
    // 退一步：用鄉鎮「基底名」（去掉區/鄉/鎮/市）比對，例如「台南永康砲校」→ 永康區
    const a2=normR(addr); const list=townsByCore()[core]||[]; let best='',bl=0;
    for(const t of list){ const base=t.n.replace(/[區鄉鎮市]$/,''); if(base.length>=2 && a2.includes(base) && base.length>bl){ best=t.raw; bl=base.length; } }
    if(best&&C[core+'|'+best]) return C[core+'|'+best];
    return C['#'+core]||null;   // 只知縣市→用縣市中心
  }
  // 沒有縣市字樣→用鄉鎮市區名稱比對（例如「楠西7-11」→ 楠西）
  const t=smartTownByName(addr);
  if(t){ const k=countyCore(t.c)+'|'+t.t; if(C[k]) return C[k]; }
  return null;
}
function smartTownByName(addr){
  if(!window.TW_MAP||!window.TW_MAP.towns) return null;
  const s=normR(addr); let best=null,bl=0;
  window.TW_MAP.towns.forEach(t=>{
    const base=normR(t.t).replace(/[區鄉鎮市]$/,'');
    if(base.length>=2 && s.indexOf(base)>=0 && base.length>bl){ best=t; bl=base.length; }
  });
  return best;
}
function kmBetween(a,b){ const R=6371,d2r=Math.PI/180; const dla=(b[0]-a[0])*d2r,dlo=(b[1]-a[1])*d2r; const x=Math.sin(dla/2)**2+Math.cos(a[0]*d2r)*Math.cos(b[0]*d2r)*Math.sin(dlo/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
// 以「開車走高速公路為主」估速：短程市區較慢、中長程上快速道路/國道
function driveMin(km){ const rk=km*1.30; let sp; if(rk<5)sp=24; else if(rk<15)sp=38; else if(rk<35)sp=55; else if(rk<70)sp=72; else sp=88; return Math.max(7, Math.round(rk/sp*60)+3); }
// ---- 線上實際路網車程（OSRM，可選；只送鄉鎮中心座標，不送任何客戶地址/個資）----
window._osrmDur = window._osrmDur || {};
function llKey(ll){ return ll[0].toFixed(4)+','+ll[1].toFixed(4); }
function osrmLookup(a,b){ if(!a||!b)return null; const v=window._osrmDur[llKey(a)+'>'+llKey(b)]; return v==null?null:v; }
async function osrmFillTable(lls){
  // 只取唯一的鄉鎮中心座標送出（去重），不含任何地址文字
  const uniq=[], seen={};
  lls.forEach(ll=>{ if(!ll)return; const k=llKey(ll); if(!(k in seen)){ seen[k]=uniq.length; uniq.push(ll); } });
  if(uniq.length<2 || uniq.length>90) return false;
  const pts=uniq.map(c=>c[1].toFixed(5)+','+c[0].toFixed(5)).join(';');  // OSRM 是 lng,lat
  const url=`https://router.project-osrm.org/table/v1/driving/${pts}?annotations=duration`;
  let j;
  try{ const ctrl=new AbortController(); const to=setTimeout(()=>ctrl.abort(),9000);
    const r=await fetch(url,{signal:ctrl.signal}); clearTimeout(to); if(!r.ok)return false; j=await r.json();
  }catch(e){ return false; }
  if(!j||j.code!=='Ok'||!Array.isArray(j.durations)) return false;
  for(let i=0;i<uniq.length;i++) for(let k=0;k<uniq.length;k++){
    const sec=j.durations[i] && j.durations[i][k]; if(sec==null)continue;
    const min=Math.max(6, Math.round(sec/60*1.15)+2);   // 實際車程＋15%路況緩衝
    window._osrmDur[llKey(uniq[i])+'>'+llKey(uniq[k])]=min;
  }
  return true;
}
function smartTravel(a,b){
  const pa=smartLatLng(a), pb=smartLatLng(b);
  if(pa&&pb){ const od=osrmLookup(pa,pb); if(od!=null)return od; return driveMin(kmBetween(pa,pb)); }
  if(!a||!b)return 15;
  // 只有一端能定位：無法量距，給保守值（避免把無法定位的出發點誤當成就在隔壁，低估車程）
  if((pa&&!pb)||(!pa&&pb)) return 25;
  const ca=countyCore(a),cb=countyCore(b); if(ca&&cb&&ca!==cb)return 35; const da=district(a),db=district(b); if(da&&db&&da!==db)return 18; return 10;
}
// 兩座標間的車程（分鐘）：有 OSRM 用實際路網，否則用離線估算
function travelMinLL(a,b){ if(!a||!b)return null; const od=osrmLookup(a,b); if(od!=null)return od; return driveMin(kmBetween(a,b)); }
// 最近鄰 + 2-opt 路徑最佳化（離線/線上皆可，依出發點決定方向，消除來回繞路）
function optimizeFreeOrder(items, startLL, endLL){
  const withLL=items.filter(p=>p._ll), noLL=items.filter(p=>!p._ll);
  noLL.sort((a,b)=>smartGeoIdx(a.address)-smartGeoIdx(b.address));
  if(withLL.length<=1) return withLL.concat(noLL);
  const D=(x,y)=>travelMinLL(x,y);
  // 最近鄰建構
  const left=withLL.slice(), order=[]; let cur=startLL;
  if(!cur){ order.push(left.shift()); cur=order[0]._ll; }
  while(left.length){ let bi=0,bd=Infinity; for(let i=0;i<left.length;i++){ const d=D(cur,left[i]._ll); if(d<bd){bd=d;bi=i;} } const nx=left.splice(bi,1)[0]; order.push(nx); cur=nx._ll; }
  // 2-opt 改良（含「回到出發/回家點」的最後一段，避免結束在最遠的離群點）
  let improved=true, guard=0;
  while(improved && guard++<80){
    improved=false;
    for(let i=0;i<order.length-1;i++){
      const A = i>0 ? order[i-1]._ll : startLL; if(!A) continue;
      const B = order[i]._ll;
      for(let k=i+1;k<order.length;k++){
        const C=order[k]._ll, E=(k<order.length-1)?order[k+1]._ll:(endLL||null);
        const cur=D(A,B)+(E?D(C,E):0);
        const swp=D(A,C)+(E?D(B,E):0);
        if(swp+1e-6 < cur){ let lo=i,hi=k; while(lo<hi){ const t=order[lo];order[lo]=order[hi];order[hi]=t;lo++;hi--; } improved=true; }
      }
    }
  }
  return order.concat(noLL);
}
function smartPool(){
  const f=smartCfg.f;
  const regs=f.regions||[];
  const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  const exIds=existingProspectIds();
  let pool=[];
  if(f.src!=='prosp'){
    customers.forEach(c=>{
      if(c.inactive) return;
      const chan=TYPE2CHAN[c.type]||c.type||'其他';
      pool.push({key:'c'+c.id,kind:'cust',id:c.id,name:c.name,channel:chan,status:'existing',grade:c.grade||'',address:c.address||'',phone:c.phone||'',district:district(c.address),organic:chan==='有機農戶'?'org':'non',area:custAreaHa(c)});
    });
  }
  if(f.src!=='cust'){
    SEED.forEach(p=>{
      pool.push({key:pkP(p),kind:'prosp',id:p.id,name:p.name,channel:p.category||'其他',status:exIds.has(p.id)?'existing':'cold',grade:(overlay[p.id]&&overlay[p.id].grade)||'',address:p.address||'',phone:p.phone||'',district:district(p.address),organic:p.category==='有機農戶'?'org':'non',area:areaVal(p),region:p.region});
    });
  }
  const kw=(f.kw||'').trim().toLowerCase();
  return pool.filter(x=>{
    if(!x.address) return false;
    if(regs.length){ const okR=regs.some(rg=>x.region&&normR(x.region)===normR(rg))||cores.some(core=>normR(x.address).includes(core)); if(!okR)return false; }
    if(f.organic && x.organic!==f.organic) return false;
    if(f.channel && x.channel!==f.channel) return false;
    if(f.grade){ if(f.grade==='none'){ if(x.grade)return false; } else if(x.grade!==f.grade)return false; }
    if(f.area){ const m=parseFloat(f.area); if(!isNaN(m)){ if(x.area==null||x.area<m)return false; } }
    if(kw){ const hay=[x.name,x.address,x.phone,x.district,x.channel].filter(Boolean).join(' ').toLowerCase(); if(!hay.includes(kw)) return false; }
    return true;
  });
}
function syncSmart(){
  const g=id=>{const el=$('#'+id);return el?el.value:undefined;};
  let v;
  if((v=g('sm-startloc'))!==undefined) smartCfg.startLoc=v.trim();
  if((v=g('sm-endloc'))!==undefined) smartCfg.endLoc=v.trim();
  if((v=g('sm-start'))!==undefined) smartCfg.startTime=v||'08:00';
  if((v=g('sm-end'))!==undefined) smartCfg.endTime=v||'17:00';
  if((v=g('sm-lunch1'))!==undefined) smartCfg.lunchStart=v||'12:00';
  if((v=g('sm-lunch2'))!==undefined) smartCfg.lunchEnd=v||'13:00';
  if((v=g('sm-lunchloc'))!==undefined) smartCfg.lunchLoc=v.trim();
  // filters
  if((v=g('sm-src'))!==undefined) smartCfg.f.src=v;
  if((v=g('sm-organic'))!==undefined) smartCfg.f.organic=v;
  // 地區改為多選晶片，由 toggleSmartRegion 直接維護 smartCfg.f.regions
  if((v=g('sm-channel'))!==undefined) smartCfg.f.channel=v;
  if((v=g('sm-grade'))!==undefined) smartCfg.f.grade=v;
  if((v=g('sm-area'))!==undefined) smartCfg.f.area=v;
  if((v=g('sm-kw'))!==undefined) smartCfg.f.kw=v;
  // pick rows (dwell + fixed time)
  document.querySelectorAll('.pk-row').forEach(el=>{
    const k=el.dataset.k, p=smartCfg.picks.find(x=>x.key===k); if(!p)return;
    const d=el.querySelector('.pk-dwell'), fx=el.querySelector('.pk-fixed');
    if(d) p.dwell=Math.max(5,+d.value||SMART_DWELL);
    if(fx) p.fixed=fx.value||'';
    if(p.kind==='custom'){
      const nm=el.querySelector('.pk-name'), ad=el.querySelector('.pk-addr');
      if(nm) p.name=nm.value||'其他行程';
      if(ad){ p.address=ad.value.trim(); p.district=district(p.address); }
    }
  });
}
function smartAddPick(key){
  syncSmart();
  if(smartCfg.picks.some(p=>p.key===key)){ toast('已在名單中'); return; }
  const item=smartPool().find(x=>x.key===key);
  if(!item){ toast('找不到此客戶'); return; }
  smartCfg.picks.push(Object.assign({}, item, {dwell:SMART_DWELL, fixed:''}));
  renderRoute();
}
function smartAddAll(){
  syncSmart();
  const pool=smartPool(); let n=0;
  pool.slice(0,40).forEach(item=>{ if(!smartCfg.picks.some(p=>p.key===item.key)){ smartCfg.picks.push(Object.assign({}, item, {dwell:SMART_DWELL, fixed:''})); n++; } });
  toast(n?`已加入 ${n} 家`:'這些客戶都已在名單中'); renderRoute();
}
function smartLocate(fieldId){
  syncSmart();
  getGeo(coord=>{
    const el=$('#'+fieldId); if(el) el.value=coord;
    if(fieldId==='sm-startloc') smartCfg.startLoc=coord; else if(fieldId==='sm-endloc') smartCfg.endLoc=coord; else if(fieldId==='sm-lunchloc') smartCfg.lunchLoc=coord;
    toast('已帶入目前位置座標');
  });
}
// 開 Google 地圖找地點（用現有文字/座標當搜尋起點）
function smartMapPick(fieldId){
  syncSmart();
  const el=$('#'+fieldId); const q=(el&&el.value.trim())||'';
  const gm=q?smartLatLng(q):null;
  const url=gm ? `https://www.google.com/maps/search/?api=1&query=${gm[0]},${gm[1]}`
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q||'附近 餐廳')}`;
  window.open(url,'_blank');
  toast('在地圖找到位置後，複製座標或連結貼回欄位');
}
// 展開 Google 短網址取座標：透過使用者自有 Worker（或備援公用代理）連到 Google 把短網址展開，
// 再從回應(展開後的地圖頁/網址)解析座標。只送出這條地圖連結本身，不含任何客戶個資。
async function expandMapLink(url){
  const saved=ssProxy();
  const proxies=[
    ...(saved?[u=>saved+(saved.indexOf('?')>=0?'&':'?')+'url='+encodeURIComponent(u)]:[]),
    u=>'https://corsproxy.io/?url='+encodeURIComponent(u),
    u=>'https://api.allorigins.win/raw?url='+encodeURIComponent(u),
    u=>'https://api.codetabs.com/v1/proxy/?quest='+u
  ];
  const grab=tx=>{
    let gm=parseGmaps(tx); if(gm) return gm;
    const m=tx.match(/maps[^"'\s]*?@(-?\d+\.\d+),(-?\d+\.\d+)/) || tx.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || tx.match(/\/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if(m){ const la=+m[1],ln=+m[2]; if(la>=20&&la<=27&&ln>=118&&ln<=123) return [la,ln]; }
    return null;
  };
  for(const mk of proxies){
    try{
      const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),9000);
      const r=await fetch(mk(url),{signal:ctl.signal}); clearTimeout(tm);
      if(r && r.url){ const gu=grab(r.url); if(gu) return gu; }   // 代理若有跟轉，最終網址常含座標
      if(!r.ok) continue;
      let tx=await r.text();
      if(tx && tx.charAt(0)==='{'){ try{ const j=JSON.parse(tx); tx=j.contents||tx; }catch(e){} }
      const gu=grab(tx); if(gu) return gu;
    }catch(e){}
  }
  return null;
}
// 貼上 Google 地圖網址時自動轉成精準座標
function smartNormLoc(el){
  if(!el) return;
  const v=(el.value||'').trim();
  const gm=parseGmaps(v);
  if(gm){ el.value=gm[0].toFixed(6)+','+gm[1].toFixed(6); toast('已從地圖網址取得座標'); syncSmart(); return; }
  if(/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(v)){
    toast('🔄 偵測到 Google 短網址，嘗試連線展開取得座標…');
    expandMapLink(v).then(gm2=>{
      if(gm2){ el.value=gm2[0].toFixed(6)+','+gm2[1].toFixed(6); syncSmart(); sfx&&sfx('success'); toast('✅ 已展開短網址並取得座標'); }
      else toast('⚠️ 短網址展開失敗（可能離線或代理被擋）。請改貼座標(23.03,120.25)或完整地圖網址，或按 📍');
    });
  }
  else if(v && !smartLatLng(v)){
    toast('⚠️ 此位置無法定位。請貼座標(23.03,120.25)或完整地圖網址，或按 📍');
  }
  syncSmart();
}
function smartAddCustom(){
  syncSmart();
  smartCfg.picks.push({key:'x'+Date.now(), kind:'custom', name:'其他行程', address:'', district:'', channel:'其他', organic:'', grade:'', status:'', dwell:30, fixed:''});
  renderRoute();
}
function smartLocateCustom(key){
  syncSmart();
  getGeo(coord=>{
    const p=smartCfg.picks.find(x=>x.key===key); if(p){ p.address=coord; renderRoute(); toast('已帶入目前位置座標'); }
  });
}
function smartRemovePick(key){ syncSmart(); smartCfg.picks=smartCfg.picks.filter(p=>p.key!==key); renderRoute(); }
function smartClearPicks(){ smartCfg.picks=[]; smartCfg._last=''; renderRoute(); }
function smartTogglePool(){ syncSmart(); smartCfg._poolOpen=smartCfg._poolOpen?0:1; const el=$('#sm-pool'); if(el) el.innerHTML=smartPoolListHTML(); else renderRoute(); }
// 符合清單（關鍵字搜尋結果）— 抽出來供原地更新，避免每次打字重繪整頁中斷中文輸入
function smartPoolListHTML(){
  const pool=smartPool(); const pickedKeys=new Set(smartCfg.picks.map(p=>p.key));
  let h=`<div class="btn-row" style="flex-wrap:wrap;gap:8px"><button class="btn btn-out" onclick="smartTogglePool()">${smartCfg._poolOpen?'▲ 收合符合清單':`顯示符合清單（${pool.length}）`}</button></div>`;
  if(smartCfg._poolOpen){
    if(!pool.length) h+=`<div class="card empty" style="padding:14px">沒有符合的對象，放寬條件或換區域。</div>`;
    else{
      h+=`<div class="card" style="padding:4px 14px;max-height:300px;overflow:auto">`;
      pool.slice(0,60).forEach(x=>{ const added=pickedKeys.has(x.key);
        h+=`<div class="item" style="cursor:default"><div class="body"><div class="nm">${esc(x.name)}</div><div class="sub">${esc([x.district,x.address].filter(Boolean).join(' · '))}</div><div class="tagline" style="margin-top:4px"><span class="badge b-${x.channel}">${esc(x.channel)}</span>${x.grade?` <span class="badge grade-${x.grade}">${x.grade}</span>`:''}${x.status==='cold'?' <span class="badge">陌生</span>':''}</div></div><div class="meta">${added?'<span style="color:var(--muted)">已加入</span>':`<button class="btn btn-out" style="padding:4px 10px" onclick="smartAddPick('${x.key}')">＋ 加入</button>`}</div></div>`; });
      if(pool.length>60) h+=`<div class="tagline" style="padding:8px 2px">符合 ${pool.length}，僅顯示前 60，請縮小關鍵字。</div>`;
      h+=`</div>`;
    }
  }
  return h;
}
// 關鍵字搜尋：輸入時即時篩選符合清單（自動展開），並保住輸入焦點
function smartKwInput(v){
  smartCfg.f.kw=v;
  if((v||'').trim()) smartCfg._poolOpen=1;
  // 只原地更新符合清單，不重繪整頁 → 不會中斷注音/拼音組字
  const el=$('#sm-pool');
  if(el){ el.innerHTML=smartPoolListHTML(); const c=$('#sm-kw-clear'); if(c) c.style.display=(v||'').trim()?'block':'none'; }
  else { smartCfg._kwFocus=true; renderRoute(); }
}
// ========== 完成今日拜訪：把今日路線上的客戶一次記成拜訪、寫入週報 ==========
// 不開表單、直接把目標客戶補進「我的客戶」（個資欄位留空，可日後補）
function convertProspectSilent(id, interItem){
  const p=SEED.find(x=>x.id===id); if(!p) return null;
  const exist=custByProspect(id); if(exist) return exist;
  const o=overlay[id]||{};
  const typeMap={'農會':'農會','合作社':'合作社','肥料行':'經銷商','有機農戶':'直接農民'};
  const c={ id:'C'+Date.now()+Math.random().toString(36).slice(2,5), name:p.name, type:typeMap[p.category]||'其他',
    phone:p.phone||'', address:p.address||'', contact:p.contact||'',
    idno:'', birth:'', taxid:'', terms:'', checkPeriod:'', invoiceType:'', truck:'', deliveryTime:'',
    currentFert:p.brand||'', price:p.price||'', conditions:'', grade:(o.grade||''),
    freq:o.freq||null, last:o.last||'', next:o.next||'', notes:p.notes||'',
    inter:o.inter?[...o.inter]:[], fromProspect:id };
  if(interItem){ c.inter.push(interItem); c.last=interItem.date; if(c.freq)c.next=addDays(interItem.date,c.freq); }
  customers.push(c); return c;
}
function routeFinishToday(){
  const list=window._routeToday||[]; if(!list.length){ toast('沒有可記錄的客戶'); return; }
  let h=`<div class="info">把今日路線上的 ${list.length} 家一次記成「已拜訪」，會寫入互動紀錄並流入「拜訪週報」。<b>目標客戶會自動進入「目標客戶 ▸ ✅ 已拜訪」列表</b>；談得有意願時，再到該客戶頁或路線上按「⭐ 轉既有」轉成你的客戶。</div>`;
  h+=`<div class="field"><label>拜訪日期</label>${rocDateInput('rf-date',todayStr())}</div>`;
  h+=`<div class="card" style="padding:6px 12px">`;
  list.forEach((x,i)=>{
    h+=`<div style="padding:7px 0;border-bottom:1px solid var(--line)">
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
        <input type="checkbox" class="rf-on" data-i="${i}" checked>
        <span class="nm" style="font-size:14px">${i+1}. ${esc(x.name)}${x.kind==='prosp'?' <span class="badge">目標</span>':''}${x.kind==='extra'?' <span class="badge">額外</span>':''}</span></label>
      <input class="rf-note" data-i="${i}" placeholder="這家談了什麼／結果（可空）" style="margin-top:5px;width:100%;box-sizing:border-box">
    </div>`;
  });
  h+=`</div>`;
  h+=`<div class="btn-row"><button class="btn btn-pri" id="rf-save">✅ 確認記錄</button><button class="btn btn-gray" onclick="closeModal()">取消</button></div>`;
  openModal('完成今日拜訪', h);
  $('#rf-save').onclick=()=>{
    const date=$('#rf-date').value||todayStr();
    const ons=[...document.querySelectorAll('.rf-on')];
    const notes=[...document.querySelectorAll('.rf-note')];
    let n=0, visP=0;
    ons.forEach((cb,idx)=>{
      if(!cb.checked) return;
      const x=list[idx]; const content=(notes[idx]&&notes[idx].value.trim())||'完成拜訪';
      const it={date,type:'拜訪',content};
      if(x.kind==='extra'){
        _extraRec[x.id]=Object.assign({}, _extraRec[x.id], {date, content, name:x.name||(_extraRec[x.id]&&_extraRec[x.id].name)||'', photos:(_extraRec[x.id]&&_extraRec[x.id].photos)||[]}); n++;
      }else if(x.kind==='cust'){
        const c=findCust(x.id); if(!c)return; c.inter=c.inter||[]; c.inter.push(it); c.last=date; if(c.freq)c.next=addDays(date,c.freq); n++;
      }else{
        const ex=custByProspect(x.id);
        if(ex){ ex.inter=ex.inter||[]; ex.inter.push(it); ex.last=date; if(ex.freq)ex.next=addDays(date,ex.freq); }
        else { const o=overlay[x.id]||{}; o.inter=o.inter||[]; o.inter.push(it); o.last=date; if(o.freq)o.next=addDays(date,o.freq); overlay[x.id]=o; visP++; } // 記成已拜訪，留在目標客戶清單
        n++;
      }
    });
    saveCust(); saveOverlay(); saveExtraRec();
    closeModal();
    toast(`已記錄 ${n} 家拜訪${visP?`，${visP} 家目標客戶已進入「已拜訪」清單`:''}`);
    go('report');
  };
}

// ========== 每週拜訪資料/設定（整合路線頁使用）==========
let weekCfg = { date:'', start:'', days:[1,2,3,4,5], maxPerDay:6, regions:[], mode:'all',
  custTypes:[], channels:[], towns:[], grades:[], extras:[],
  dwell:40, plan:null, _viewDay:'today', _addOpen:0, _extraOpen:0, _locOpen:0, _fltOpen:0,
  _ddType:0, _ddRegion:0, _ddTown:0, _ddChan:0, _ddGrade:0, _ddMode:0,
  _wizDate:'', wizAssign:{}, _inited:0, _last:'' };
// 通路晶片（含「其他」吃掉非主通路），與 collectVisitTargets 的歸類一致
const WEEK_CHANS = ['農會','合作社','肥料行','有機農戶','其他'];
const chanBucket = ch => WEEK_CHANS.includes(ch) && ch!=='其他' ? ch : '其他';
const WD_NAME = ['日','一','二','三','四','五','六'];
function thisMonday(){ const d=new Date(); const w=d.getDay(); d.setDate(d.getDate()+(w===0?-6:1-w)); return ymdLocal(d); }
function gradeFreq(g){ return GRADE_FREQ[g]||null; }
function syncWeek(){
  const s=$('#w-date'); if(s)weekCfg.date=s.value||weekCfg.date;
  const ws=$('#w-start'); if(ws&&ws.value) weekCfg.start=mondayOf(ws.value);
  const m=$('#w-max'); if(m)weekCfg.maxPerDay=Math.max(1,Math.min(12,+m.value||6));
  const dw=$('#w-dwell'); if(dw)weekCfg.dwell=Math.max(5,+dw.value||SMART_DWELL);
  // 區域為多選下拉，由 weekDDPick 直接維護 weekCfg.regions；排入對象 mode 由 weekDDSet 維護
}
function toggleWeekDay(wd){ syncWeek(); syncSmart(); const i=weekCfg.days.indexOf(wd); if(i<0)weekCfg.days.push(wd); else weekCfg.days.splice(i,1); renderRoute(); }
// ── 點開打勾清單下拉複選（手機友善，取代原生 multiple） ──
function weekDD(key, openKey, label, options, emptyMsg){
  if(!Array.isArray(weekCfg[key])) weekCfg[key]=[];
  const sel=weekCfg[key], open=!!weekCfg[openKey];
  const chosen=options.filter(o=>sel.includes(o.v));
  const summ=chosen.length?chosen.map(o=>o.t).join('、'):'全部';
  let h=`<div class="dd"><div class="dd-bar${open?' on':''}" onclick="weekDDToggle('${openKey}')"><span class="dd-lab">${esc(label)}</span><span class="dd-sum${chosen.length?'':' all'}">${esc(summ)}</span><span class="dd-arr">${open?'▲':'▼'}</span></div>`;
  if(open){
    if(!options.length) h+=`<div class="dd-list"><div class="dd-empty">${esc(emptyMsg||'（無可選項目）')}</div></div>`;
    else{ h+=`<div class="dd-list">`+options.map(o=>{const on=sel.includes(o.v);return `<label class="dd-opt${on?' sel':''}"><input type="checkbox" ${on?'checked':''} onchange="weekDDPick('${key}','${esc(o.v)}')">${esc(o.t)}</label>`;}).join('')+`</div>`; }
  }
  return h+`</div>`;
}
function weekDDToggle(openKey){ syncWeek(); syncSmart(); weekCfg[openKey]=!weekCfg[openKey]; renderRoute(); }
function weekDDPick(key,v){ syncWeek(); syncSmart(); if(!Array.isArray(weekCfg[key]))weekCfg[key]=[]; const a=weekCfg[key]; const i=a.indexOf(v); if(i<0)a.push(v); else a.splice(i,1);
  if(key==='regions'){ smartCfg.f.regions=weekCfg.regions.slice(); pruneTowns(); }
  renderRoute(); }
// 單選版下拉（樣式同 weekDD，挑一個就收合）
function weekDDOne(key, openKey, label, options){
  const cur=weekCfg[key], open=!!weekCfg[openKey];
  const chosen=options.find(o=>o.v===cur)||options[0];
  let h=`<div class="dd"><div class="dd-bar${open?' on':''}" onclick="weekDDToggle('${openKey}')"><span class="dd-lab">${esc(label)}</span><span class="dd-sum">${esc(chosen?chosen.t:'')}</span><span class="dd-arr">${open?'▲':'▼'}</span></div>`;
  if(open){ h+=`<div class="dd-list">`+options.map(o=>{const on=o.v===cur;return `<label class="dd-opt${on?' sel':''}"><input type="radio" name="dd_${key}" ${on?'checked':''} onchange="weekDDSet('${key}','${esc(o.v)}','${openKey}')">${esc(o.t)}</label>`;}).join('')+`</div>`; }
  return h+`</div>`;
}
function weekDDSet(key,v,openKey){ syncWeek(); syncSmart(); weekCfg[key]=v; weekCfg[openKey]=0; renderRoute(); }
// 鄉鎮選項：依已選區域，從客戶＋已排程名單動態列出鄉鎮（沒選區域＝先提示）
function weekTownOptions(){
  const regs=weekCfg.regions||[]; const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  if(!cores.length) return [];
  const set=new Set();
  customers.forEach(c=>{ const ad=c.address||''; if(!ad)return; if(!cores.some(core=>normR(ad).includes(core)))return; const d=district(ad); if(d)set.add(d); });
  SEED.forEach(p=>{ const ad=p.address||''; if(!ad)return; if(!(cores.some(core=>normR(ad).includes(core))||regs.some(rg=>normR(p.region||'')===normR(rg))))return; const d=district(ad); if(d)set.add(d); });
  return [...set].sort((a,b)=>a.localeCompare(b,'zh-Hant')).map(t=>({v:t,t}));
}
function pruneTowns(){ const ok=new Set(weekTownOptions().map(o=>o.v)); weekCfg.towns=(weekCfg.towns||[]).filter(t=>ok.has(t)); }
// 收集本週該拜訪的對象（客戶＋有排程/分級的名單）
function collectVisitTargets(regions, weekEnd, includeGrade){
  const regs = Array.isArray(regions) ? regions : (regions?[regions]:[]);
  const cores = regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  const exIds = existingProspectIds();
  const today = todayStr();
  // 客戶類型 / 通路 篩選（不選＝全部）
  const types = weekCfg.custTypes||[], chans = weekCfg.channels||[], towns = weekCfg.towns||[], grades = weekCfg.grades||[];
  const okType = kind => !types.length || types.includes(kind);
  const okChan = ch => !chans.length || chans.includes(chanBucket(ch));
  const okTown = d => !towns.length || towns.includes(d);
  const okGrade = g => !grades.length || grades.includes(g||'none');
  const list=[];
  const push=(o, base)=>{
    let next=o.next||'';
    if(!next && includeGrade && base.grade){ const f=gradeFreq(base.grade); if(f) next = o.last? addDays(o.last,f) : today; }
    if(!next) return;
    if(next>weekEnd) return;          // 還沒到本週範圍
    const d=daysBetween(today,next);
    const reason = o.next ? (d<0?`逾期${-d}天`:(d===0?'今天到期':`${d}天後到期`))
                          : (o.last?`分級${base.grade}・約${gradeFreq(base.grade)}天回訪`:`分級${base.grade}・建議首訪`);
    list.push(Object.assign({}, base, {next, sort:d, overdue:d<0, reason}));
  };
  if(okType('cust')) customers.forEach(c=>{
    if(cores.length && !cores.some(core=>normR(c.address||'').includes(core))) return;
    const ch=TYPE2CHAN[c.type]||c.type||'其他'; if(!okChan(ch)) return;
    if(!okTown(district(c.address))) return;
    if(!okGrade(c.grade)) return;
    push({next:c.next,last:c.last}, {kind:'cust',id:c.id,name:c.name,channel:ch,status:'existing',grade:c.grade||'',address:c.address||'',phone:c.phone||'',district:district(c.address)});
  });
  if(okType('prosp')) SEED.forEach(p=>{
    const o=overlay[p.id]; if(!o) return;   // 名單沒有任何排程才不掃，避免 3547 筆全進來
    if(o.dropped) return;   // 放棄名單不排入拜訪
    if(cores.length && !(regs.some(rg=>normR(p.region||'')===normR(rg)) || cores.some(core=>normR(p.address||'').includes(core)))) return;
    if(!okChan(p.category||'其他')) return;
    if(!okTown(district(p.address))) return;
    if(!okGrade(o.grade)) return;
    push({next:o.next,last:o.last}, {kind:'prosp',id:p.id,name:p.name,channel:p.category||'其他',status:exIds.has(p.id)?'existing':'cold',grade:o.grade||'',address:p.address||'',phone:p.phone||'',district:district(p.address)});
  });
  const seen=new Set();
  return list.filter(x=>{const k=x.name+x.address; if(seen.has(k))return false; seen.add(k); return true;});
}
function readRules(){
  return [...document.querySelectorAll('#rules .rcard')].map(el=>({
    status:el.querySelector('.rr-status').value,
    channel:el.querySelector('.rr-channel').value,
    grade:el.querySelector('.rr-grade').value,
    n:Math.min(9,Math.max(1,+el.querySelector('.rr-n').value||1))
  }));
}
function syncRoute(){
  // 加料條件組合：只在加料展開時才有 DOM；缺欄位時不覆蓋既有設定
  if(!Array.isArray(routeCfg.rules)) routeCfg.rules=[];
  const nlEl=$('#r-nl'); if(nlEl) routeCfg.nl=nlEl.value;
  if($('#rules')) routeCfg.rules=readRules();
}
function addRule(){ syncRoute(); routeCfg.rules.push({status:'',channel:'',grade:'',n:1}); renderRoute(); }
function removeRule(i){ syncRoute(); routeCfg.rules.splice(i,1); if(!routeCfg.rules.length)routeCfg.rules=[{status:'',channel:'',grade:'',n:5}]; renderRoute(); }
// ========== 競品價格（手動登記臉書社團／粉專看到的同業報價）==========
let compFilter = {q:'', region:''};
let compEdit = null;        // 正在編輯的報價 id；null＝新增
const COMP_ITEMS = ['有機質肥料','雜項堆肥','禽畜糞堆肥','植物渣粕肥料','微生物肥料','有機質複合肥料','混合有機質肥料','骨粉','海鳥糞','液體肥料'];
function renderCompetitors(){
  const regs = regionsSorted();
  const c = compEdit ? (competitors.find(x=>x.id===compEdit)||{}) : {};
  const editing = !!compEdit;
  const sel=(arr,v)=>arr.map(x=>`<option ${x===v?'selected':''}>${x}</option>`).join('');
  let h = `<div class="info">🔒 同業多在臉書社團／粉專貼報價，看到就在這裡手動登記，方便比價與訂價。資料只存在本機、不外傳。</div>`;

  // ── 登記表單 ──
  h += `<div class="card"><div class="sec-title" style="margin-top:0"><span class="bar"></span>📝 ${editing?'編輯競品報價':'登記競品報價'}</div>`;
  h += `<div class="field"><label>日期</label>${rocDateInput('k-date',c.date||todayStr())}</div>`;
  h += `<div class="field"><label>業者名稱</label><input id="k-company" value="${esc(c.company||'')}" placeholder="例如 ○○肥料行 / 臉書粉專名稱"></div>`;
  h += `<div class="field"><label>廠牌</label><input id="k-brand" value="${esc(c.brand||c.product||'')}" placeholder="品牌 / 產品名"></div>`;
  h += `<div class="field"><label>肥料品目</label><input id="k-item" list="comp-items" value="${esc(c.item||'')}" placeholder="例如 有機質肥料、雜項堆肥…">
        <datalist id="comp-items">${COMP_ITEMS.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div>`;
  h += `<div class="field-2">
        <div class="field"><label>性狀</label><select id="k-form">${sel(FORMS,c.form||'粒狀')}</select></div>
        <div class="field"><label>含運與否</label><select id="k-freight">${sel(FREIGHTS,c.freight||'含運')}</select></div></div>`;
  h += `<div class="field"><label>報價地區</label>
        <div class="field-2"><select id="k-region"><option value="">縣市</option>${regs.map(r=>`<option ${c.region===r?'selected':''}>${esc(r)}</option>`).join('')}</select>
        <input id="k-town" value="${esc(c.town||'')}" placeholder="鄉鎮區（可空）"></div></div>`;
  h += `<div class="field"><label>價格(元)</label><input id="k-price" type="number" inputmode="decimal" value="${esc(c.price||'')}" placeholder="一包單價"></div>`;
  h += `<div class="field"><label>備註</label><textarea id="k-note" placeholder="規格 / 重量 / 票期 / 來源連結 / 附帶條件…">${esc(c.note||'')}</textarea></div>`;
  h += `<div class="btn-row" style="gap:8px;flex-wrap:wrap">
        <button class="btn btn-out" onclick="compAnalyze()">📊 數據分析</button>
        <button class="btn btn-pri" onclick="saveCompetitor()">💾 ${editing?'更新存檔':'存檔'}</button>
        ${editing?`<button class="btn btn-out" onclick="compCancelEdit()">取消編輯</button>`:''}</div></div>`;

  // ── 找臉書同業報價（同業多貼在 FB 社團／粉專；用瀏覽器開搜尋，看到就登記）──
  h += `<div class="card"><div class="sec-title" style="margin-top:0"><span class="bar"></span>🔎 找臉書同業報價</div>
    <div class="field"><label>搜尋關鍵字</label><input id="fb-kw" value="${esc(compFilter.fbkw||'有機質肥料 20kg 報價')}" placeholder="例如 有機質肥料 20kg 報價" oninput="compFilter.fbkw=this.value" autocomplete="off"></div>
    <div class="btn-row" style="gap:8px;flex-wrap:wrap;margin-top:2px">
      <button class="btn btn-out" onclick="fbSearch('posts')">臉書貼文</button>
      <button class="btn btn-out" onclick="fbSearch('groups')">臉書社團</button>
      <button class="btn btn-out" onclick="fbSearch('pages')">臉書粉專</button>
      <button class="btn btn-out" onclick="fbSearch('google')">Google找FB貼文</button></div>
    <div class="tagline" style="margin-top:7px">點按鈕用瀏覽器開臉書／Google 搜尋；找到同業報價，回到上方表單登記。<br>（臉書擋自動程式、貼文要登入才看得到，無法替你全自動抓取，故用搜尋帶你到貼文最實際。）</div></div>`;

  // ── 篩選列（穩定不重建，避免中文輸入中斷）──
  h += `<div class="search"><input id="csearch" placeholder="🔍 搜尋業者 / 廠牌 / 品目 / 地區" value="${esc(compFilter.q)}" oninput="onCompSearch(this.value)" autocomplete="off"></div>`;
  h += `<div class="rowsel"><span class="rowsel-l">縣市</span><select class="regsel" onchange="compFilter.region=this.value;compRefreshList()">
        <option value="">全部地區</option>${regs.map(r=>`<option ${compFilter.region===r?'selected':''}>${esc(r)}</option>`).join('')}</select></div>`;
  h += `<div id="comp-list">${compListHTML()}</div>`;
  viewHTML(h);
  const inp=$('#csearch'); if(inp&&compFilter._focus){ inp.focus(); inp.setSelectionRange(inp.value.length,inp.value.length); compFilter._focus=false; }
}
function compFiltered(){
  const q=compFilter.q.trim();
  return competitors.filter(c=>{
    if(compFilter.region && c.region!==compFilter.region) return false;
    if(q){ const blob=[c.company,c.brand,c.product,c.item,c.region,c.town,c.note].join(''); if(!blob.includes(q)) return false; }
    return true;
  }).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
}
function compListHTML(){
  const res=compFiltered();
  let h=`<div class="count">共 ${res.length} 筆競品報價</div>`;
  if(!res.length){ h+=`<div class="card empty"><div class="big">🏷️</div>還沒有競品報價。<br>看到同業在臉書社團／粉專貼價格，就用上方表單登記下來。</div>`; }
  else { h+=res.map(compCard).join(''); }
  return h;
}
function compRefreshList(){ const el=$('#comp-list'); if(el) el.innerHTML=compListHTML(); else renderCompetitors(); }
function onCompSearch(v){ compFilter.q=v; compRefreshList(); }   // 只更新清單，搜尋框不重建（中文 IME 安全）
function compCard(c){
  const loc=[c.region,c.town].filter(Boolean).join(' ');
  const brand=c.brand||c.product||'';
  return `<div class="card" style="padding:12px 14px;margin-bottom:10px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
      <div style="min-width:0"><div style="font-weight:700;font-size:15px">${esc(c.company||'競品')}</div>
        <div style="color:var(--muted);font-size:13px;margin-top:1px">${esc(brand)}${c.item?`${brand?'・':''}${esc(c.item)}`:''}</div></div>
      <div style="text-align:right;flex:none"><div style="font-size:19px;font-weight:800;color:var(--red)">${c.price?'$'+esc(c.price):'—'}</div>
        <div style="font-size:11px;color:var(--muted)">${esc(c.freight||'')}</div></div></div>
    <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">
      ${c.form?`<span class="badge b-其他">${esc(c.form)}</span>`:''}
      ${loc?`<span class="badge b-農會">📍 ${esc(loc)}</span>`:''}
      ${c.date?`<span class="badge b-其他">${esc(c.date)}</span>`:''}</div>
    ${c.note?`<div class="tagline" style="margin-top:7px">📝 ${esc(c.note)}</div>`:''}
    <div class="btn-row" style="margin-top:9px;gap:8px">
      <button class="btn btn-out" onclick="editCompetitor('${c.id}')">✏️ 編輯</button>
      <button class="btn btn-out" style="color:var(--red);border-color:var(--red)" onclick="delCompetitor('${c.id}')">🗑️ 刪除</button></div></div>`;
}
function fbSearch(site){
  const kw=(($('#fb-kw')||{}).value||'有機質肥料 報價').trim(), e=encodeURIComponent(kw);
  const url={ posts:`https://www.facebook.com/search/posts/?q=${e}`,
    groups:`https://www.facebook.com/search/groups/?q=${e}`,
    pages:`https://www.facebook.com/search/pages/?q=${e}`,
    google:`https://www.google.com/search?q=${encodeURIComponent('site:facebook.com '+kw)}` }[site];
  if(url) window.open(url,'_blank');
}
function editCompetitor(id){ compEdit=id; renderCompetitors(); window.scrollTo(0,0); }
function compCancelEdit(){ compEdit=null; renderCompetitors(); window.scrollTo(0,0); }
function saveCompetitor(){
  const g=i=>{const e=$('#'+i); return e?e.value.trim():'';};
  const id = compEdit || ('k'+Date.now());
  const obj={ id, date:g('k-date'), company:g('k-company'), brand:g('k-brand'), item:g('k-item'), form:$('#k-form').value,
    region:$('#k-region').value, town:g('k-town'), price:g('k-price'), freight:$('#k-freight').value, note:g('k-note') };
  if(!obj.company && !obj.brand){ toast('至少要填業者名稱或廠牌'); return; }
  const i=competitors.findIndex(x=>x.id===id);
  if(i>=0) competitors[i]=obj; else competitors.unshift(obj);
  saveComp(); compEdit=null; toast(i>=0?'已更新存檔':'已存檔'); sfx('success'); renderCompetitors(); window.scrollTo(0,0);
}
function delCompetitor(id){ if(!confirm('確定刪除這筆競品報價？')) return; competitors=competitors.filter(x=>x.id!==id); if(compEdit===id) compEdit=null; saveComp(); toast('已刪除'); renderCompetitors(); }
// ── 數據分析：依肥料品目 / 廠牌 / 地區彙整均價、最低、最高 ──
function compAnalyze(){
  const data=competitors.map(c=>({...c, _p:parseFloat(String(c.price||'').replace(/[^\d.]/g,''))})).filter(c=>!isNaN(c._p)&&c._p>0);
  if(!data.length){ openModal('📊 競品數據分析', `<div class="card empty"><div class="big">📊</div>還沒有可分析的報價（需要有填價格）。</div>`); return; }
  const stat=arr=>{ const ps=arr.map(x=>x._p); return {n:arr.length, avg:Math.round(ps.reduce((a,b)=>a+b,0)/ps.length), min:Math.min(...ps), max:Math.max(...ps)}; };
  const group=(key,label)=>{
    const m={}; data.forEach(c=>{ const k=(c[key]||'').trim()||'（未填）'; (m[k]=m[k]||[]).push(c); });
    const rows=Object.keys(m).map(k=>{ const s=stat(m[k]); return {k,...s}; }).sort((a,b)=>b.n-a.n);
    let t=`<div class="sec-title"><span class="bar"></span>${label}</div>`;
    t+=`<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:6px"><thead><tr style="color:var(--muted);text-align:left">
      <th style="padding:4px 6px">${label.replace(/依|分析/g,'')}</th><th style="padding:4px 6px;text-align:right">筆數</th><th style="padding:4px 6px;text-align:right">均價</th><th style="padding:4px 6px;text-align:right">最低</th><th style="padding:4px 6px;text-align:right">最高</th></tr></thead><tbody>`;
    rows.forEach(r=>{ t+=`<tr style="border-top:1px solid var(--line)"><td style="padding:5px 6px">${esc(r.k)}</td>
      <td style="padding:5px 6px;text-align:right">${r.n}</td><td style="padding:5px 6px;text-align:right;font-weight:700">$${r.avg}</td>
      <td style="padding:5px 6px;text-align:right;color:var(--green)">$${r.min}</td><td style="padding:5px 6px;text-align:right;color:var(--red)">$${r.max}</td></tr>`; });
    t+=`</tbody></table>`;
    return t;
  };
  const all=stat(data);
  let h=`<div class="card" style="margin-bottom:10px"><div style="display:flex;justify-content:space-around;text-align:center;flex-wrap:wrap;gap:8px">
    <div><div style="font-size:11px;color:var(--muted)">總筆數</div><div style="font-size:20px;font-weight:800">${all.n}</div></div>
    <div><div style="font-size:11px;color:var(--muted)">均價</div><div style="font-size:20px;font-weight:800">$${all.avg}</div></div>
    <div><div style="font-size:11px;color:var(--muted)">最低</div><div style="font-size:20px;font-weight:800;color:var(--green)">$${all.min}</div></div>
    <div><div style="font-size:11px;color:var(--muted)">最高</div><div style="font-size:20px;font-weight:800;color:var(--red)">$${all.max}</div></div></div></div>`;
  h+=`<div class="card">${group('item','依肥料品目分析')}</div>`;
  h+=`<div class="card" style="margin-top:10px">${group('form','依性狀分析')}</div>`;
  h+=`<div class="card" style="margin-top:10px">${group('brand','依廠牌分析')}</div>`;
  h+=`<div class="card" style="margin-top:10px">${group('region','依報價地區分析')}</div>`;
  openModal('📊 競品數據分析', h);
}

// ========== 拜訪週報（彙整本週拜訪紀錄；工作週＝週一～週五）==========
let reportWeekStart=''; // 該週週一（空字串＝本週）
function repMonday(){ return reportWeekStart||thisMonday(); }
function shiftReportWeek(n){ reportWeekStart=addDays(repMonday(),n*7); renderReport(); }
function resetReportWeek(){ reportWeekStart=''; renderReport(); }
// 蒐集某週（週一～週五）內，我的客戶＋目標名單的所有拜訪紀錄
function collectWeekVisits(){
  const mon=repMonday(), fri=addDays(mon,4);
  const inRange=d=>d&&d>=mon&&d<=fri;
  const out=[];
  customers.forEach(c=>{ (c.inter||[]).forEach(it=>{ if(inRange(it.date)) out.push({date:it.date,name:c.name,kind:'客戶',type:it.type||'拜訪',content:it.content||'',tons:+it.tons||0,id:c.id,who:'cust'}); }); });
  Object.keys(overlay).forEach(pid=>{ const o=overlay[pid]; if(!o||!o.inter) return; if(custByProspect(pid)) return; /* 已轉為我的客戶→紀錄改記在客戶卡片，避免重複 */ const p=SEED.find(x=>x.id===pid); const nm=p?p.name:'(名單)'; o.inter.forEach(it=>{ if(inRange(it.date)) out.push({date:it.date,name:nm,kind:'名單',type:it.type||'拜訪',content:it.content||'',tons:+it.tons||0,id:pid,who:'prospect'}); }); });
  out.sort((a,b)=>a.date.localeCompare(b.date));
  return out;
}
// 彙整本週拜訪 + 結構分析 + 跟進 + 下週回訪（純本機規則運算）
function weekAnalysis(){
  const mon=repMonday(), fri=addDays(mon,4);
  const visits=collectWeekVisits();
  const metaOf=v=>{
    if(v.who==='cust'){ const c=findCust(v.id)||{}; return {chan:TYPE2CHAN[c.type]||c.type||'其他', county:cityOf(c.address)||custCity(c)||'未分區', region:regionFull(c.address), grade:c.grade||'', conv:!!c.fromProspect}; }
    const p=SEED.find(x=>x.id===v.id)||{}; const o=overlay[v.id]||{}; return {chan:p.category||'其他', county:cityOf(p.address)||normR(p.region||'')||'未分區', region:regionFull(p.address), grade:o.grade||'', conv:false};
  };
  visits.forEach(v=>{ v.m=metaOf(v); });
  const names=new Set(visits.map(v=>v.name));
  const custVisits=visits.filter(v=>v.who==='cust'), prospVisits=visits.filter(v=>v.who==='prospect');
  const byChan={}, byCounty={}, byGrade={}, tonsByCounty={}, famByCounty={}; let totalTons=0;
  visits.forEach(v=>{
    byChan[v.m.chan]=(byChan[v.m.chan]||0)+1; byCounty[v.m.county]=(byCounty[v.m.county]||0)+1; if(v.m.grade)byGrade[v.m.grade]=(byGrade[v.m.grade]||0)+1;
    const t=+v.tons||0; totalTons+=t; tonsByCounty[v.m.county]=(tonsByCounty[v.m.county]||0)+t;
    (famByCounty[v.m.county]=famByCounty[v.m.county]||new Set()).add(v.name);
  });
  const newCust=[], seenNew=new Set();
  custVisits.forEach(v=>{ if(v.m.conv && !seenNew.has(v.id)){ seenNew.add(v.id); newCust.push(v.name); } });
  // 待跟進（未完成）
  const follows=[];
  customers.forEach(c=>{(c.follow||[]).forEach(f=>{ if(!f.done) follows.push({name:c.name,text:f.text,due:f.due||''}); });});
  Object.keys(overlay).forEach(pid=>{ if(custByProspect(pid))return; const o=overlay[pid]; const p=SEED.find(x=>x.id===pid); ((o&&o.follow)||[]).forEach(f=>{ if(!f.done) follows.push({name:p?p.name:'(名單)',text:f.text,due:f.due||''}); });});
  follows.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
  // 下週應回訪（next 落在下週一～下週五）
  const nwm=addDays(mon,7), nwf=addDays(mon,11), nextWk=[];
  customers.forEach(c=>{ if(c.next&&c.next>=nwm&&c.next<=nwf) nextWk.push({name:c.name,due:c.next,grade:c.grade||''}); });
  Object.keys(overlay).forEach(pid=>{ if(custByProspect(pid))return; const o=overlay[pid]; const p=SEED.find(x=>x.id===pid); if(o&&o.next&&o.next>=nwm&&o.next<=nwf) nextWk.push({name:p?p.name:'(名單)',due:o.next,grade:(o&&o.grade)||''}); });
  nextWk.sort((a,b)=>a.due.localeCompare(b.due));
  return {mon,fri,visits,names,custVisits,prospVisits,byChan,byCounty,byGrade,newCust,follows,nextWk,totalTons,tonsByCounty,famByCounty};
}
function sortedKeys(obj){ return Object.keys(obj).sort((x,y)=>obj[y]-obj[x]); }
function reportText(){
  const a=weekAnalysis();
  let t=`【業務週報】${a.mon} ～ ${a.fri}\n業務員：莊政遠（碩成肥料）\n════════════════\n`;
  if(!a.visits.length){ return t+'\n本週尚無拜訪紀錄。\n建議到「拜訪路線」安排行程，當日跑完後按「完成今日拜訪」即可自動彙整成週報。\n'; }
  const custN=new Set(a.custVisits.map(v=>v.id)).size, prospN=new Set(a.prospVisits.map(v=>v.id)).size;
  t+=`\n一、本週執行摘要\n`;
  t+=`　本週共拜訪 ${a.visits.length} 次、接觸 ${a.names.size} 家（既有客戶 ${custN} 家、目標開發 ${prospN} 家）。\n`;
  if(a.newCust.length) t+=`　本週新轉入「我的客戶」${a.newCust.length} 家：${a.newCust.join('、')}。\n`;
  t+=`　足跡涵蓋 ${Object.keys(a.byCounty).length} 個縣市：${sortedKeys(a.byCounty).map(k=>`${k} ${a.byCounty[k]} 次`).join('、')}。\n`;
  t+=`\n二、拜訪結構分析\n`;
  t+=`　‧ 通路別：${sortedKeys(a.byChan).map(k=>`${k} ${a.byChan[k]}`).join('、')}\n`;
  if(Object.keys(a.byGrade).length) t+=`　‧ 客戶分級：${sortedKeys(a.byGrade).map(k=>`${k}級 ${a.byGrade[k]}`).join('、')}\n`;
  t+=`\n三、每日行程紀要\n`;
  for(let i=0;i<5;i++){
    const d=addDays(a.mon,i); const dv=a.visits.filter(v=>v.date===d); if(!dv.length) continue;
    t+=`\n■ ${d.slice(5)}（週${WD_NAME[new Date(d).getDay()]}）　${dv.length} 家\n`;
    dv.forEach(v=>{ t+=`　・${v.name}（${[v.m.chan,v.m.region].filter(Boolean).join('・')}${v.m.grade?` ${v.m.grade}級`:''}）\n　　${v.content||'完成拜訪'}\n`; });
  }
  let sec=4;
  if(a.follows.length){ t+=`\n四、待跟進事項（${a.follows.length}）\n`; a.follows.slice(0,15).forEach(f=>{ t+=`　‧ ${f.name}：${f.text}${f.due?`（期限 ${f.due}）`:''}\n`; }); sec=5; }
  t+=`\n${sec===5?'五':'四'}、下週工作規劃\n`;
  if(a.nextWk.length){ t+=`　依拜訪頻率，下週應回訪 ${a.nextWk.length} 家：\n`; a.nextWk.slice(0,15).forEach(x=>{ t+=`　‧ ${x.due.slice(5)} ${x.name}${x.grade?` ${x.grade}級`:''}\n`; }); }
  else t+=`　下週無系統排定回訪，建議持續開發目標名單、深耕本週新接觸客戶。\n`;
  t+=`\n────────────────\n本報表由「客戶戰情室」依本機拜訪紀錄自動產生。\n`;
  return t;
}
function copyReport(){
  const t=reportText();
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(t).then(()=>toast('週報文字已複製，可貼到 LINE/記事本')).catch(()=>repFallbackCopy(t)); }
  else repFallbackCopy(t);
}
function repFallbackCopy(t){ const ta=document.createElement('textarea'); ta.value=t; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); toast('週報文字已複製'); }catch(e){ toast('複製失敗，請長按下方文字手動複製'); } document.body.removeChild(ta); }
// 把本週彙整成「結構化資料表」陣列：單一資料源，供畫面表格、複製TSV、封存共用
function reportTableData(a){
  const fmtT=n=>{ n=+n||0; return n? (Math.round(n*10)/10).toString() : ''; };
  const custN=new Set(a.custVisits.map(v=>v.id)).size, prospN=new Set(a.prospVisits.map(v=>v.id)).size;
  const tables=[];
  tables.push({title:'表1　本週執行摘要', headers:['項目','數值'], rows:[
    ['拜訪次數', a.visits.length+' 次'],
    ['接觸家數', a.names.size+' 家'],
    ['既有客戶 / 目標開發', custN+' 家 / '+prospN+' 家'],
    ['本週新轉入客戶', a.newCust.length? a.newCust.length+' 家（'+a.newCust.join('、')+'）' : '0 家'],
    ['涵蓋縣市', Object.keys(a.byCounty).length+' 個'],
    ['成交 / 預估噸數', (fmtT(a.totalTons)||'0')+' 噸'],
  ]});
  const counties=sortedKeys(a.byCounty);
  const r2=counties.map(k=>[k, a.byCounty[k]+' 次', (a.famByCounty[k]?a.famByCounty[k].size:0)+' 家', fmtT(a.tonsByCounty[k])||'-']);
  r2.push(['合計', a.visits.length+' 次', a.names.size+' 家', (fmtT(a.totalTons)||'0')+' 噸']);
  tables.push({title:'表2　區域別彙整', headers:['縣市','拜訪次數','接觸家數','噸數'], rows:r2});
  tables.push({title:'表3　通路別', headers:['通路','次數'], rows:sortedKeys(a.byChan).map(k=>[k, a.byChan[k]+' 次'])});
  if(Object.keys(a.byGrade).length) tables.push({title:'表3-1　客戶分級', headers:['分級','次數'], rows:sortedKeys(a.byGrade).map(k=>[k+'級', a.byGrade[k]+' 次'])});
  const r4=[];
  for(let i=0;i<5;i++){ const d=addDays(a.mon,i); a.visits.filter(v=>v.date===d).forEach(v=>{ r4.push([d.slice(5)+' 週'+WD_NAME[new Date(d).getDay()], v.name, v.m.county||'', v.m.chan||'', v.m.grade?v.m.grade+'級':'', fmtT(v.tons)||'', v.content||'完成拜訪']); }); }
  tables.push({title:'表4　每日拜訪明細', headers:['日期','客戶','縣市','通路','分級','噸數','洽談內容'], rows:r4});
  if(a.follows.length) tables.push({title:'表5　待跟進事項', headers:['客戶','事項','期限'], rows:a.follows.slice(0,30).map(f=>[f.name, f.text, (f.due||'')+(f.due&&f.due<todayStr()?'（逾期）':'')])});
  if(a.nextWk.length) tables.push({title:'表6　下週回訪規劃', headers:['日期','客戶','分級'], rows:a.nextWk.slice(0,30).map(x=>[x.due.slice(5), x.name, x.grade?x.grade+'級':''])});
  return tables;
}
function rtblHTML(t, boldLast){
  let h=`<div class="sec-title"><span class="bar"></span>${esc(t.title)}</div>`;
  h+=`<table class="rtbl"><thead><tr>${t.headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>`;
  if(!t.rows.length){ h+=`<tr><td colspan="${t.headers.length}" style="text-align:center;color:#8a8f7a">—</td></tr>`; }
  t.rows.forEach((r,ri)=>{ const last=boldLast&&ri===t.rows.length-1; h+=`<tr${last?' style="font-weight:700;background:#eef0e4"':''}>${r.map(c=>`<td>${esc(String(c))}</td>`).join('')}</tr>`; });
  h+=`</tbody></table>`; return h;
}
function copyText(t,msg){ if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(t).then(()=>toast(msg||'已複製')).catch(()=>repFallbackCopy(t)); } else repFallbackCopy(t); }
function copyReportTable(){
  const a=weekAnalysis();
  if(!a.visits.length){ toast('本週尚無拜訪紀錄'); return; }
  let t=`業務週報（數據表）　${a.mon} ～ ${a.fri}　業務員：莊政遠（碩成肥料・南區）\n`;
  reportTableData(a).forEach(tb=>{ t+=`\n【${tb.title}】\n${tb.headers.join('\t')}\n`; tb.rows.forEach(r=>{ t+=r.map(c=>String(c)).join('\t')+'\n'; }); });
  copyText(t, '數據表已複製，可貼進 Excel / LINE / Email');
}
// ---------- 白話週報(115.12.04):把拜訪紀錄、行程庶務、下週規劃寫成像人寫的段落,全在本機規則產生 ----------
const PR_POS=/有興趣|有意願|意願高|要訂|下單|訂貨|成交|簽約|同意|願意|可以試|想試|考慮|評估|滿意|回購|加量/;
const PR_NEG=/太貴|貴|價格|比價|殺價|競品|泰霖|其他牌|別家|補助|沒錢|庫存|雨|天氣|颱風|休耕|不需要|沒興趣|拒絕|再說/;
const PR_ACT=/試用包|試用|報價|送樣|樣品|再訪|回訪|回覆|說明會|示範|DM|資料|聯絡|電話/;
function prJoin(a,n){ a=[...new Set(a.filter(Boolean))]; if(!a.length) return ''; const x=a.slice(0,n||4); return x.join('、')+(a.length>x.length?` 等 ${a.length} 個`:''); }
function prShort(t,n){ t=String(t||'').replace(/\s+/g,' ').trim(); return t.length>(n||28)?t.slice(0,n||28)+'…':t; }
function plainReportText(style){
  const a=weekAnalysis(); const plan=loadWeekPlan(); const fri=a.fri, mon=a.mon;
  const bk=((plan&&plan.buckets)||[]).filter(b=>b.date>=mon&&b.date<=addDays(mon,6));
  const tasks=[]; bk.forEach(b=>(b.tasks||[]).forEach(t=>tasks.push({date:b.date,...t})));
  const nb=((plan&&plan.buckets)||[]).filter(b=>b.date>addDays(mon,6)&&b.date<=addDays(mon,13));
  const towns=prJoin(a.visits.map(v=>(v.m.region||'').replace(/^.{2,3}[縣市]/,'')||v.m.county),5);
  const custN=new Set(a.custVisits.map(v=>v.id)).size, prospN=new Set(a.prospVisits.map(v=>v.id)).size;
  const pos=a.visits.filter(v=>PR_POS.test(v.content)), neg=a.visits.filter(v=>PR_NEG.test(v.content)), act=a.visits.filter(v=>PR_ACT.test(v.content));
  const tonsV=a.visits.filter(v=>+v.tons>0);
  const L=[]; const head=`${mon.slice(5).replace('-','/')}～${fri.slice(5).replace('-','/')}`;
  if(style==='line'){
    L.push(`【本週回報 ${head}】`);
    if(a.visits.length) L.push(`這週跑了 ${a.names.size} 家（客戶 ${custN}、開發 ${prospN}），主要在${towns||'轄區'}。`); else L.push('這週沒有外出拜訪紀錄。');
    if(tonsV.length) L.push(`談到量的：${tonsV.map(v=>`${v.name} ${Math.round(v.tons*10)/10} 噸`).slice(0,5).join('、')}。`);
    if(pos.length) L.push(`有意願：${prJoin(pos.map(v=>v.name),5)}。`);
    if(neg.length) L.push(`要處理：${neg.slice(0,3).map(v=>`${v.name}（${prShort(v.content,18)}）`).join('；')}。`);
    if(tasks.length) L.push(`內勤：${prJoin(tasks.map(t=>t.label),4)}。`);
    const nx=nb.reduce((s,b)=>s+(b.stops||[]).filter(x=>!x.lunch).length,0);
    if(nx) L.push(`下週已排 ${nb.length} 天、${nx} 家。`); else if(a.nextWk.length) L.push(`下週要回訪 ${a.nextWk.length} 家：${prJoin(a.nextWk.map(x=>x.name),4)}。`);
    return L.join('\n');
  }
  L.push(`【業務週報】${head}　莊政遠（碩成肥料・南區）`); L.push('');
  // 一、這週做了什麼
  L.push('一、本週重點');
  if(a.visits.length){
    let p1=`這週共外出拜訪 ${a.visits.length} 次、接觸 ${a.names.size} 家，其中既有客戶 ${custN} 家、新開發 ${prospN} 家，主要跑${towns||'轄區各地'}一帶`;
    const dz=sortedKeys(a.byCounty); if(dz.length>1) p1+=`（${dz.map(k=>`${k} ${a.byCounty[k]} 次`).join('、')}）`;
    L.push(p1+'。');
    if(a.newCust.length) L.push(`本週有 ${a.newCust.length} 家從目標名單轉成正式客戶：${a.newCust.join('、')}。`);
    if(tonsV.length) L.push(`談到具體數量的有 ${tonsV.length} 家，合計約 ${Math.round(a.totalTons*10)/10} 噸：${tonsV.slice(0,6).map(v=>`${v.name} ${Math.round(v.tons*10)/10} 噸`).join('、')}。`);
  } else L.push('這週沒有外出拜訪紀錄。');
  if(tasks.length){ const byT={}; tasks.forEach(t=>{ (byT[t.label]=byT[t.label]||[]).push(t.date); });
    L.push(`內勤方面：${Object.entries(byT).map(([k,ds])=>`${k}（${ds.map(d=>'週'+WD_NAME[new Date(d+'T00:00:00').getDay()]).join('、')}）`).join('；')}。`); }
  // 二、客戶反應
  if(a.visits.length){
    L.push(''); L.push('二、客戶反應與市場狀況');
    if(pos.length) L.push(`有意願、值得持續跟進的有 ${pos.length} 家：${pos.slice(0,5).map(v=>`${v.name}（${prShort(v.content)}）`).join('；')}。`);
    if(neg.length) L.push(`遇到的問題主要是：${neg.slice(0,5).map(v=>`${v.name}提到「${prShort(v.content,24)}」`).join('；')}。`);
    if(!pos.length&&!neg.length){ const ex=a.visits.filter(v=>v.content).slice(0,4); if(ex.length) L.push(`拜訪情形：${ex.map(v=>`${v.name}──${prShort(v.content)}`).join('；')}。`); else L.push('本週拜訪以建立關係、介紹產品為主，客戶尚未有明確反應。'); }
    const ch=sortedKeys(a.byChan); if(ch.length) L.push(`拜訪對象以${ch.slice(0,3).map(k=>`${k}（${a.byChan[k]}）`).join('、')}為主。`);
  }
  // 三、待辦
  const sec=a.visits.length?'三':'二';
  const todo=[...act.map(v=>`${v.name}：${prShort(v.content,26)}`), ...a.follows.slice(0,8).map(f=>`${f.name}：${f.text}${f.due?`（${f.due.slice(5)} 前）`:''}`)];
  if(todo.length){ L.push(''); L.push(`${sec}、待跟進事項`); [...new Set(todo)].slice(0,8).forEach((t,i)=>L.push(`${i+1}. ${t}`)); }
  // 四、下週規劃
  L.push(''); L.push(`${todo.length?(sec==='三'?'四':'三'):sec}、下週規劃`);
  if(nb.length){ nb.forEach(b=>{ const st=(b.stops||[]).filter(x=>!x.lunch); const tw=prJoin(st.map(x=>x.district),3); const tk=(b.tasks||[]).map(t=>`${WTASK_SLOT[t.slot]||''}${t.label}`);
      L.push(`週${WD_NAME[b.wd]}（${b.date.slice(5).replace('-','/')}）：${[...tk.filter(x=>/出門前|上午|整天/.test(x)), st.length?`拜訪 ${st.length} 家${tw?`（${tw}）`:''}`:'', ...tk.filter(x=>/下午|回來後/.test(x))].filter(Boolean).join('，')||'未安排'}`); }); }
  else if(a.nextWk.length) L.push(`依拜訪週期，下週應回訪 ${a.nextWk.length} 家：${prJoin(a.nextWk.map(x=>x.name+(x.grade?`(${x.grade})`:'')),8)}。`);
  else L.push('下週持續開發目標名單，並回訪本週有意願的客戶。');
  return L.join('\n');
}
function showPlainReport(style){
  const el=$('#plain-rep'); if(!el) return; const t=plainReportText(style);
  el.innerHTML=`<div class="card" style="padding:12px 14px;border-color:#c9d8ef"><div class="wdays" style="margin:0 0 8px"><button type="button" class="chip ${style==='boss'?'on':''}" onclick="showPlainReport('boss')">📄 給主管（完整版）</button><button type="button" class="chip ${style==='line'?'on':''}" onclick="showPlainReport('line')">💬 LINE 簡短版</button></div>
    <textarea id="plain-txt" style="width:100%;min-height:${style==='line'?180:340}px;font-size:14.5px;line-height:1.75;border:1px solid var(--line);border-radius:10px;padding:10px;font-family:inherit">${esc(t)}</textarea>
    <div class="btn-row" style="margin-top:8px"><button class="btn btn-pri" onclick="copyText($('#plain-txt').value,'白話週報已複製，可直接貼 LINE／Email')">📋 複製</button></div>
    <div class="tagline" style="margin-top:6px">依本週拜訪紀錄（洽談內容、噸數）、排路線的庶務安排、下週已存行程自動寫成。可直接在框內修改再複製。拜訪時「洽談內容」寫越具體，報告越完整。</div></div>`;
  el.scrollIntoView({behavior:'smooth',block:'start'});
}
// ---------- 每期封存（累積成週報 PPTX 素材） ----------
function weekArchive(){ return LS.get('crm_week_archive',[]); }
function archiveWeek(){
  const a=weekAnalysis();
  if(!a.visits.length){ toast('本週沒有拜訪紀錄，無法封存'); return; }
  const arr=weekArchive();
  const rec={ key:a.mon, mon:a.mon, fri:a.fri, savedAt:new Date().toISOString(),
    visits:a.visits.length, names:a.names.size, totalTons:Math.round((a.totalTons||0)*10)/10,
    byCounty:a.byCounty, tonsByCounty:Object.fromEntries(Object.entries(a.tonsByCounty).map(([k,v])=>[k,Math.round(v*10)/10])),
    byChan:a.byChan, byGrade:a.byGrade, newCust:a.newCust, tables:reportTableData(a) };
  const i=arr.findIndex(x=>x.key===rec.key);
  if(i>=0){ if(!confirm('本週（'+a.mon+'）已封存過，要覆蓋更新嗎？')) return; arr[i]=rec; }
  else arr.push(rec);
  arr.sort((x,y)=>x.key.localeCompare(y.key)); LS.set('crm_week_archive',arr);
  toast('已封存本期（累積 '+arr.length+' 期）'); renderReport();
}
function exportWeekArchive(){ const arr=weekArchive(); if(!arr.length){ toast('尚無封存資料'); return; } download('週紀要封存_'+todayStr()+'.json', JSON.stringify(arr,null,2), 'application/json'); toast('已匯出封存 JSON'); }
function delWeekArchive(key){ if(!confirm('刪除這期封存？')) return; LS.set('crm_week_archive', weekArchive().filter(x=>x.key!==key)); toast('已刪除'); renderReport(); }
function archiveListHTML(arr){
  if(!arr||!arr.length) return '';
  let h=`<div class="sec-title"><span class="bar"></span>已封存週紀要（${arr.length} 期）</div>`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-out" onclick="exportWeekArchive()">⤓ 匯出全部（JSON）</button></div>`;
  h+=`<table class="rtbl"><thead><tr><th>週次</th><th>拜訪</th><th>家數</th><th>噸數</th><th></th></tr></thead><tbody>`;
  [...arr].reverse().forEach(x=>{ h+=`<tr><td>${x.mon} ~ ${x.fri}</td><td class="num">${x.visits}</td><td class="num">${x.names}</td><td class="num">${x.totalTons||0}</td><td><button class="btn btn-ghost" style="padding:2px 8px;font-size:11px" onclick="delWeekArchive('${x.key}')">刪</button></td></tr>`; });
  h+=`</tbody></table>`; return h;
}
function renderReport(){
  const a=weekAnalysis();
  const isThis=(repMonday()===thisMonday());
  const arr=weekArchive(); const archived=arr.some(x=>x.key===a.mon);
  let h=`<style>
.rtbl{width:100%;border-collapse:collapse;margin:4px 0 12px;font-size:12.5px;background:#fff;border-radius:8px;overflow:hidden}
.rtbl th,.rtbl td{border:1px solid var(--line,#e2e0d5);padding:6px 8px;text-align:left;vertical-align:top;white-space:pre-wrap}
.rtbl thead th{background:#4d5d2a;color:#fff;font-weight:700;white-space:nowrap}
.rtbl tbody tr:nth-child(even){background:#f6f5ee}
.rtbl td.num{text-align:right;white-space:nowrap}
</style>`;
  h+=`<div class="info">📊 把本週（週一～週五）拜訪自動<b>表格化</b>成可上呈業務副總的數據週報。資料只存本機。<br>跑完拜訪按「💾 封存本期」累積，集滿 2 週即為週報簡報素材。</div>`;
  h+=`<div class="seg"><button class="seg-b" onclick="shiftReportWeek(-1)">← 上一週</button>
      <button class="seg-b ${isThis?'on':''}" onclick="resetReportWeek()">本週</button>
      <button class="seg-b" onclick="shiftReportWeek(1)">下一週 →</button></div>`;
  h+=`<div class="count">${a.mon} ～ ${a.fri}　·　拜訪 ${a.visits.length} 次　·　接觸 ${a.names.size} 家　·　噸數 ${Math.round((a.totalTons||0)*10)/10}${archived?'　·　<span style="color:#4d5d2a;font-weight:700">✓ 已封存</span>':''}</div>`;
  h+=`<div class="btn-row" style="margin-top:0"><button class="btn btn-pri" style="background:#0f3b73;border-color:#0f3b73" onclick="showPlainReport('boss')">🗣 一鍵生成白話週報</button></div><div id="plain-rep"></div>`;
  if(!a.visits.length){
    h+=`<div class="card"><div class="empty"><div class="big">📝</div>本週尚無拜訪紀錄。<br>到「拜訪路線」排行程，當日跑完按「完成今日拜訪」，<br>或在客戶/名單按「記錄拜訪」（可填噸數），這裡就會自動彙整。</div></div>`;
    h+=archiveListHTML(arr); viewHTML(h); return;
  }
  h+=`<div class="btn-row" style="margin-top:0;flex-wrap:wrap;gap:6px">
      <button class="btn btn-pri" onclick="copyReportTable()">📋 複製數據表（給副總）</button>
      <button class="btn btn-out" onclick="archiveWeek()">💾 ${archived?'更新封存':'封存本期'}</button>
      <button class="btn btn-ghost" onclick="copyReport()">📄 複製文字稿</button></div>`;
  reportTableData(a).forEach((t,i)=> h+=rtblHTML(t, i===1));
  h+=archiveListHTML(arr);
  viewHTML(h);
}

// ---------- modal ----------
function openModal(title, html){ $('#m-title').textContent=title; $('#m-body').innerHTML=html; $('#modal').classList.add('show'); }
function closeModal(){ $('#modal').classList.remove('show'); }
$('#modal').addEventListener('click',e=>{ if(e.target.id==='modal') closeModal(); });

// ---------- 啟動 ----------
function isInLineApp(){ return /Line\//i.test(navigator.userAgent||''); }
function appUrl(){ return location.href.split('#')[0].split('?')[0]; }
function copyAppUrl(){
  const u=appUrl();
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(u).then(()=>toast('已複製網址，貼到 Safari 開啟'),()=>toast(u)); }
  else toast(u);
}
function showInAppWarning(){
  if(!isInLineApp()||document.getElementById('inapp-warn')) return;
  const bar=document.createElement('div');
  bar.id='inapp-warn';
  bar.innerHTML=`⚠️ 你正在 <b>LINE 內建瀏覽器</b>開啟，這裡輸入的客戶資料 <b>不會被儲存</b>！<br>請改用手機<b>主畫面的「客戶戰情室」圖示</b>開啟（或用 Safari／Chrome）。
    <div class="wbtns"><button class="wcopy" onclick="copyAppUrl()">複製網址</button><button class="wok" onclick="document.getElementById('inapp-warn').remove()">知道了</button></div>`;
  document.body.appendChild(bar);
}

// ========== 一週排程(115.12 新增):一次排完整週,同鄉鎮集中同一天,可逐站改日 ==========
function mondayOf(d){ const x=new Date(d+'T00:00:00'); if(isNaN(x)) return thisMonday(); const w=x.getDay(); x.setDate(x.getDate()+(w===0?-6:1-w)); return ymdLocal(x); }
function setWeekStart(off){ syncWeek(); syncSmart(); weekCfg.start=addDays(thisMonday(),off); weekCfg.wplan=null; weekCfg._wlast=''; renderRoute(); }
function savePicks(){ try{ localStorage.setItem('crm_route_inbox', JSON.stringify(smartCfg.picks||[])); }catch(e){} }
window.addEventListener('storage', e=>{ if(e.key==='crm_route_inbox'){ try{ smartCfg.picks=JSON.parse(e.newValue)||[]; }catch(_){} if(tab==='route'||tab==='prospects') render(); } });
function weekTargets(dates){
  const weekEnd=dates[dates.length-1].date;
  const includeGrade=weekCfg.mode==='all';
  let targets=weekCfg.mode==='none'?[]:collectVisitTargets(weekCfg.regions,weekEnd,includeGrade);
  const seen=new Set(); targets.forEach(t=>seen.add(t.name+t.address));
  const exIds=existingProspectIds();
  const regs=weekCfg.regions||[]; const cores=regs.map(r=>normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  if((routeCfg.rules||[]).some(r=>r.status||r.channel||r.grade)){
    let pool=[];
    customers.forEach(c=>{ if(c.inactive||!c.address)return; if(!cores.length||cores.some(core=>normR(c.address).includes(core))) pool.push({kind:'cust',id:c.id,name:c.name,channel:TYPE2CHAN[c.type]||c.type,status:'existing',grade:c.grade||'',address:c.address,phone:c.phone,district:district(c.address),due:dueInfo(c)}); });
    SEED.forEach(p=>{ if(!p.address)return; if(!cores.length||regs.some(rg=>normR(p.region)===normR(rg))||cores.some(core=>normR(p.address).includes(core))) pool.push({kind:'prosp',id:p.id,name:p.name,channel:p.category,status:exIds.has(p.id)?'existing':'cold',grade:'',address:p.address,phone:p.phone,district:district(p.address),due:dueInfo(overlay[p.id])}); });
    const used=new Set(); const byDue=(a,b)=>((a.due?a.due.sort:999)-(b.due?b.due.sort:999));
    routeCfg.rules.forEach(r=>{ if(!(r.status||r.channel||r.grade))return;
      pool.filter(x=>!used.has(x.name+x.address)&&!seen.has(x.name+x.address)&&(!r.status||x.status===r.status)&&(!r.channel||x.channel===r.channel)&&(!r.grade||x.grade===r.grade)).sort(byDue).slice(0,r.n).forEach(x=>{ used.add(x.name+x.address); seen.add(x.name+x.address); targets.push(Object.assign({},x,{reason:'加料',sort:x.due?x.due.sort:998,overdue:x.due?x.due.sort<0:false})); }); });
  }
  smartCfg.picks.forEach(p=>{
    const k=(p.name||'')+(p.address||''); if(seen.has(k))return; seen.add(k);
    const ag=(p.kind==='agr'&&SEED.some(x=>x.id===p.key));   // 從儀表板加入的,對應到已併入的名單,拜訪紀錄才記得到
    targets.push({kind:ag?'prosp':p.kind,id:ag?p.key:p.id,name:p.name,channel:p.channel||'其他',grade:p.grade||'',address:p.address||'',phone:p.phone||'',district:p.district||district(p.address||''),status:p.status||'',reason:p.src?('指定・'+p.src):'指定',sort:-1,overdue:false,dwell:p.dwell,fixed:p.fixed,day:p.day||'',_pk:p.key});
  });
  return targets;
}
function planWeekly(){
  syncWeek(); syncSmart(); syncRoute();
  weekCfg.start=mondayOf(weekCfg.start||thisMonday());
  const today=todayStr();
  const dates=wizDates().filter(d=>d.date>=today);   // 已過的日子不排
  if(!dates.length){ toast(weekCfg.days.length?'這週的出訪日都已過，請選下週':'請至少選一個出訪日'); return; }
  const fe=$('#w-fill'); if(fe) weekCfg.autoFill=fe.checked;
  const targets=weekTargets(dates);
  const capD={}; dates.forEach(d=>capD[d.date]=weekCap(d.date));
  const days={}; dates.forEach(d=>days[d.date]=[]);
  const free=[];
  // 指定了日期的(例如從農業儀表板指定週三)先放進該天
  targets.forEach(t=>{ if(t.day && days[t.day] && days[t.day].length<capD[t.day]) days[t.day].push(t); else free.push(t); });
  // 同鄉鎮成群,急的群先排;每群優先放進已有同鄉鎮/同縣市的那天,再放最空的一天(同分取較早的日子)
  const groups={}; free.forEach(t=>{ const k=t.district||'其他'; (groups[k]=groups[k]||[]).push(t); });
  const gl=Object.entries(groups).map(([k,a])=>({k, a:a.sort((x,y)=>x.sort-y.sort), u:Math.min(...a.map(x=>x.sort)), core:countyCore(a[0].address||'')}))
    .sort((a,b)=>a.u-b.u || b.a.length-a.a.length);
  const overflow=[];
  gl.forEach(g=>{ const rest=g.a.slice();
    while(rest.length){
      const ds=dates.map(d=>d.date).filter(d=>days[d].length<capD[d]);
      if(!ds.length){ overflow.push(...rest); break; }
      const score=d=>{ const arr=days[d]; if(arr.some(x=>(x.district||'其他')===g.k)) return 0; if(g.core&&arr.some(x=>countyCore(x.address||'')===g.core)) return 1; if(!arr.length) return 2; return 3; };
      ds.sort((a,b)=>score(a)-score(b) || days[a].length-days[b].length);
      days[ds[0]].push(...rest.splice(0, capD[ds[0]]-days[ds[0]].length));
    } });
  (weekCfg.extras||[]).forEach(x=>{ if(days[x.date]) days[x.date].push({kind:'extra', id:x.id, name:x.name||'約訪', channel:'其他', grade:'', address:x.address||'', phone:'', district:district(x.address||''), reason:'約訪', sort:-2, overdue:false, fixed:x.time}); });
  const cfg=wizCfg();
  weekCfg.wplan={start:weekCfg.start, dates, cfg, days, buckets:{}, overflow, total:targets.length, overdue:targets.filter(t=>t.overdue).length};
  let nFill=0; if(weekCfg.autoFill!==false){ weekCfg._fpool=null; dates.forEach(d=>{ nFill+=weekSmartFill(d.date,true); }); }
  weekCfg.wplan.filled=nFill;
  dates.forEach(d=>weekRebuildDay(d.date));
  weekCfg._wday=(dates.find(d=>days[d.date].length)||dates[0]).date;
  weekCfg._wlast='';
  if(!targets.length && !nFill && !(weekCfg.extras||[]).length && !dates.some(d=>(weekCfg.wtasks||{})[d.date]&&weekCfg.wtasks[d.date].length)){ weekCfg.wplan=null; weekCfg._wlast=`<div class="card empty"><div class="big">📭</div>這週沒有到期或指定的對象，負責區域內也找不到可補位的名單。<br>到「我的客戶／名單」設定分級或下次拜訪日、用上方「＋新增客戶」加入，或從農業儀表板按「🗓 排路線」加入待排清單。</div>`; }
  renderRoute();
  setTimeout(()=>{ const el=$('#week-result'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },60);
  if(weekCfg.wplan && navigator.onLine!==false){
    const lls=[smartLatLng(cfg.startLoc),smartLatLng(cfg.endLoc),smartLatLng(cfg.lunchLoc)];
    Object.values(days).forEach(arr=>arr.forEach(t=>lls.push(smartLatLng(t.address))));
    osrmFillTable(lls.filter(Boolean)).then(ok=>{ if(ok && weekCfg.wplan){ weekCfg.wplan.dates.forEach(d=>weekRebuildDay(d.date)); weekCfg.wplan.osrm=true; const el=$('#week-result'); if(el && tab==='route') el.innerHTML=renderWeekResult(); } }).catch(()=>{});
  }
}
function weekRebuildDay(date){
  const p=weekCfg.wplan; if(!p) return; const items=p.days[date]||[];
  const wd=new Date(date+'T00:00:00').getDay();
  if(!items.length){ p.buckets[date]={date, wd, stops:[], home:''}; return; }
  const sd=scheduleDayPlan(items.map(x=>Object.assign({},x)), weekDayCfg(date, p.cfg));
  p.buckets[date]={date, wd, stops:sd.result.filter(x=>!(x.lunch&&x.arrive===x.leave)), home:sd.home, lateFix:sd.lateFix};
}
function weekSelDay(d){ weekCfg._wday=d; const el=$('#week-result'); if(el) el.innerHTML=renderWeekResult(); }
function weekMoveStop(from, i, to){
  const p=weekCfg.wplan; if(!p) return; const arr=p.days[from]; const t=arr&&arr[i]; if(!t) return;
  arr.splice(i,1);
  if(to==='x'){ toast('已移出本週：'+t.name); }
  else if(to==='o'){ p.overflow.push(t); toast('已移到「未排入」'); }
  else { p.days[to].push(t); weekRebuildDay(to); toast(`${t.name} → ${to.slice(5)}`); }
  weekRebuildDay(from);
  const el=$('#week-result'); if(el) el.innerHTML=renderWeekResult();
}
function weekPullOverflow(i, to){
  const p=weekCfg.wplan; if(!p) return; const t=p.overflow[i]; if(!t||!p.days[to]) return;
  p.overflow.splice(i,1); p.days[to].push(t); weekRebuildDay(to);
  const el=$('#week-result'); if(el) el.innerHTML=renderWeekResult();
}
function renderWeekResult(){
  const p=weekCfg.wplan; if(!p) return weekCfg._wlast||'';
  const today=todayStr(); const toMin=t=>{const[a,c]=(t||'').split(':').map(Number);return (a||0)*60+(c||0);};
  const n=Object.values(p.days).reduce((s,a)=>s+a.filter(x=>x.kind!=='extra').length,0);
  let h=`<div class="sec-title"><span class="bar"></span>一週拜訪路線 ${p.start.slice(5)}～${addDays(p.start,6).slice(5)}${p.osrm?' <span class="badge" style="background:#1b4d8f;color:#dceaff;float:right">✅ 線上路網校正</span>':''}</div>`;
  // 週總覽
  h+=`<div class="card" style="padding:6px 12px"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="color:var(--muted);text-align:left"><th style="padding:6px 4px">日</th><th>拜訪</th><th>主要鄉鎮</th><th>庶務／報告</th><th>回家</th></tr>`;
  p.dates.forEach(({date,wd})=>{ const b=p.buckets[date]; const st=b.stops.filter(s=>!s.lunch); const towns=[...new Set(st.map(s=>s.district).filter(Boolean))].slice(0,3).join('、');
    const late=b.home&&weekDayCfg(date,p.cfg).endTime&&toMin(b.home)>toMin(weekDayCfg(date,p.cfg).endTime); const tk=weekTasksOf(date);
    h+=`<tr onclick="weekSelDay('${date}')" style="cursor:pointer;border-top:1px solid var(--line);${date===weekCfg._wday?'background:#eef3fb;font-weight:700':''}"><td style="padding:7px 4px;white-space:nowrap">週${WD_NAME[wd]} ${date.slice(5)}${date===today?' •今':''}</td><td>${st.length||'—'}</td><td>${esc(towns||'—')}</td><td style="font-size:12px">${tk.length?tk.map(t=>`<span style="display:inline-block;background:#fdf3e1;color:#8a5a00;border-radius:6px;padding:1px 6px;margin:1px">${WTASK_SLOT[t.slot]}・${esc(weekTaskLabel(t))}</span>`).join(''):'—'}</td><td style="${late?'color:var(--amber);font-weight:700':''}">${b.home||'—'}${late?' ⚠️':''}</td></tr>`; });
  h+=`</table><div class="tagline" style="margin:6px 2px">共排入 ${n} 家（逾期 ${p.overdue}${p.filled?`・智慧補位 ${p.filled}`:''}）${p.overflow.length?`・<b style="color:var(--amber)">未排入 ${p.overflow.length} 家</b>`:''}。點某一天看詳細路線、新增客戶或安排報告／庶務。</div></div>`;
  // 日期晶片
  h+=`<div class="wdays" style="margin:10px 0 4px">`+p.dates.map(({date,wd})=>{ const c=p.buckets[date].stops.filter(s=>!s.lunch).length; return `<button type="button" class="chip ${date===weekCfg._wday?'on':''}" onclick="weekSelDay('${date}')">週${WD_NAME[wd]} ${date.slice(5)}・${c}</button>`; }).join('')+`</div>`;
  const d=weekCfg._wday, b=p.buckets[d];
  if(b){
    const cnt=b.stops.filter(s=>!s.lunch).length;
    h+=`<div class="sec-title" style="margin-top:10px"><span class="bar"></span>${d.slice(5)}（週${WD_NAME[b.wd]}）　${cnt} 家</div>`;
    h+=weekTasksHTML(d);
    h+= cnt ? dayStopsHTML(b, weekDayCfg(d,p.cfg), d===today, true) : (weekTasksOf(d).some(t=>t.slot==='day')?'':`<div class="card empty" style="padding:16px">這天還沒有拜訪。按下方「✨ 智慧補滿這天」或「＋ 新增目標客戶」，或安排成內勤（寫報告／庶務）。</div>`);
    h+=weekDayToolsHTML(d);
    const arr=p.days[d]||[];
    if(arr.length){
      const opts=p.dates.filter(x=>x.date!==d).map(x=>`<option value="${x.date}">移到 週${WD_NAME[x.wd]} ${x.date.slice(5)}</option>`).join('');
      h+=`<div class="card" style="padding:6px 12px"><div style="font-size:12.5px;font-weight:700;color:#143a6e;margin:4px 0">↔️ 調整這天</div>`;
      arr.forEach((t,i)=>{ h+=`<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0;font-size:13.5px">${esc(t.name)} <span style="color:var(--muted);font-size:11.5px">${esc(t.district||'')}</span></div><select style="width:auto;flex:none;font-size:12.5px;padding:4px" onchange="if(this.value)weekMoveStop('${d}',${i},this.value)"><option value="">改日／移除</option>${opts}<option value="o">移到未排入</option><option value="x">移出本週</option></select></div>`; });
      h+=`</div>`;
    }
  }
  if(p.overflow.length){
    const opts=p.dates.map(x=>`<option value="${x.date}">排到 週${WD_NAME[x.wd]} ${x.date.slice(5)}</option>`).join('');
    h+=`<div class="sec-title" style="margin-top:10px"><span class="bar"></span>未排入（${p.overflow.length}）</div><div class="card" style="padding:6px 12px">`;
    p.overflow.forEach((t,i)=>{ h+=`<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0;font-size:13.5px">${esc(t.name)} <span style="color:var(--muted);font-size:11.5px">${esc(t.district||'')}</span></div><select style="width:auto;flex:none;font-size:12.5px;padding:4px" onchange="if(this.value)weekPullOverflow(${i},this.value)"><option value="">排入…</option>${opts}</select></div>`; });
    h+=`<div class="tagline" style="margin:6px 2px">超過每日上限。可調高「每日最多家數」、多勾出訪日，或手動排入某天。</div></div>`;
  }
  h+=weekSummaryHTML();
  h+=`<div class="btn-row" style="gap:8px;margin-top:12px"><button class="btn btn-pri" onclick="saveWeekAll()">💾 寫入整週存檔</button><button class="btn btn-out" onclick="planWeekly()">🔄 重新產生</button></div>`;
  h+=`<div class="tagline" style="margin:8px 2px 0">排法：逾期/急迫的先排、同鄉鎮集中同一天、同縣市盡量排在一起，每天再依就近順序＋中午休息算出抵達時刻；從農業儀表板指定日期的會固定在那天。寫入存檔後，每天打開頁首就會顯示當日行程。</div>`;
  return h;
}
// ── 一週排程:庶務/報告、智慧補位、手動新增、整週總表(115.12.04) ──
const WTASK_TYPES=[['report','📝 寫週報／報告'],['office','🏢 進公司／開會'],['phone','📞 電話追蹤客戶'],['ship','📦 出貨／對帳／收款'],['expense','🧾 報帳／行政'],['promo','📣 推廣會／說明會'],['train','🎓 教育訓練'],['other','✏️ 其他']];
const WTASK_SLOT={before:'出門前',am:'上午',pm:'下午',after:'回來後',day:'整天'};
function weekSaveTasks(){ try{ LS.set('crm_week_tasks', weekCfg.wtasks||{}); }catch(e){} }
function weekTasksOf(d){ return ((weekCfg.wtasks||{})[d])||[]; }
function weekTaskLabel(t){ const f=WTASK_TYPES.find(x=>x[0]===t.type); return t.type==='other'&&t.note?t.note:(f?f[1]:'庶務'); }
function weekCap(d){ const tk=weekTasksOf(d), cap=weekCfg.maxPerDay||6; if(tk.some(t=>t.slot==='day')) return 0; if(tk.some(t=>t.slot==='am'||t.slot==='pm')) return Math.ceil(cap/2); return cap; }
function weekDayCfg(d, base){ const c=Object.assign({}, base||wizCfg()), tk=weekTasksOf(d);
  if(tk.some(t=>t.slot==='am')){ const st=c.lunchEnd||'13:00'; c.startTime=st; c.lunchStart=st; c.lunchEnd=st; }
  if(tk.some(t=>t.slot==='pm')) c.endTime=c.lunchStart||'12:00';
  return c; }
function weekRefresh(d){ const p=weekCfg.wplan; if(p&&d) weekRebuildDay(d); const el=$('#week-result'); if(el) el.innerHTML=renderWeekResult(); }
function weekAddTask(d){ const ty=($('#wt-type')||{}).value||'report', sl=($('#wt-slot')||{}).value||'am', nt=(($('#wt-note')||{}).value||'').trim();
  if(ty==='other'&&!nt){ toast('「其他」請填寫內容'); return; }
  weekCfg.wtasks=weekCfg.wtasks||{}; (weekCfg.wtasks[d]=weekCfg.wtasks[d]||[]).push({id:'t'+Date.now(),type:ty,slot:sl,note:nt}); weekSaveTasks();
  const p=weekCfg.wplan;
  if(p&&p.days[d]){ const cap=weekCap(d); while(p.days[d].length>cap){ const i=p.days[d].map(x=>x.reason).lastIndexOf('智慧補位'); const t=p.days[d].splice(i>=0?i:p.days[d].length-1,1)[0]; if(t.reason!=='智慧補位') p.overflow.push(t); } }
  toast('已加入：'+WTASK_SLOT[sl]+' '+weekTaskLabel({type:ty,note:nt})+(sl==='day'?'（這天改內勤，原拜訪移到未排入）':'')); weekRefresh(d); }
function weekDelTask(d,id){ weekCfg.wtasks[d]=weekTasksOf(d).filter(t=>t.id!==id); weekSaveTasks(); weekRefresh(d); }
function weekTasksHTML(d){ const tk=weekTasksOf(d); if(!tk.length) return '';
  return `<div class="card" style="padding:8px 12px;background:#fffaf0;border-color:#f3dfb4">`+tk.map(t=>`<div style="display:flex;align-items:center;gap:8px;padding:5px 0"><span style="flex:none;background:#f0a83a;color:#fff;border-radius:6px;font-size:11.5px;padding:1px 7px">${WTASK_SLOT[t.slot]}</span><span style="flex:1;font-size:14px">${esc(weekTaskLabel(t))}${t.note&&t.type!=='other'?` <span style="color:var(--muted);font-size:12px">${esc(t.note)}</span>`:''}</span><button class="rule-del" onclick="weekDelTask('${d}','${t.id}')">✕</button></div>`).join('')+`</div>`; }
// 補位名單池:負責區域(或篩選區域)內、未放棄、有地址的名單＋客戶;有電話、面積大的優先
function weekFillPool(){
  if(weekCfg._fpool) return weekCfg._fpool;
  let regs=(weekCfg.regions&&weekCfg.regions.length)?weekCfg.regions:getRegions();
  const p=weekCfg.wplan;
  if(!regs.length&&p){ regs=[...new Set(Object.values(p.days).flat().map(t=>countyCore(t.address||'')).filter(Boolean))]; }
  const cores=regs.map(r=>countyCore(r)||normR(r).replace(/[縣市]$/,'')).filter(Boolean);
  const towns=weekCfg.towns||[]; const out=[];
  if(!cores.length){ weekCfg._fpool=out; return out; }
  const inScope=(reg,addr)=>{ const c=countyCore(reg)||countyCore(addr); return c&&cores.includes(c); };
  customers.forEach(c=>{ if(c.inactive||!c.address||!inScope('',c.address)) return; const di=district(c.address); if(towns.length&&!towns.includes(di)) return;
    out.push({kind:'cust',id:c.id,name:c.name,channel:TYPE2CHAN[c.type]||c.type,status:'existing',grade:c.grade||'',address:c.address,phone:c.phone||'',district:di,core:countyCore(c.address),w:3}); });
  SEED.forEach(s=>{ if(!s.address||isDropped(s.id)||!inScope(s.region,s.address)) return; const di=district(s.address)||''; if(towns.length&&!towns.includes(di)) return;
    out.push({kind:'prosp',id:s.id,name:s.name,channel:s.category,status:'cold',grade:'',address:s.address,phone:s.phone||'',district:di,core:countyCore(s.region)||countyCore(s.address),w:(s.phone?2:0)+(+s.area>0?1:0)+(+s.area>=1?1:0)}); });
  weekCfg._fpool=out; return out;
}
function weekUsedKeys(){ const p=weekCfg.wplan, u=new Set(); if(!p) return u; Object.values(p.days).flat().concat(p.overflow).forEach(t=>u.add((t.name||'')+(t.address||''))); return u; }
function weekSmartFill(d, silent){
  const p=weekCfg.wplan; if(!p||!p.days[d]) return 0;
  const room=weekCap(d)-p.days[d].length; if(room<=0){ if(!silent) toast(weekCap(d)?'這天已排滿':'這天是內勤日'); return 0; }
  const pool=weekFillPool(); if(!pool.length){ if(!silent) toast('請先在「設定」選負責區域，或在上方選區域'); return 0; }
  const used=weekUsedKeys(); const arr=p.days[d];
  const dists=new Set(arr.map(t=>t.district).filter(Boolean)), cs=new Set(arr.map(t=>countyCore(t.address||'')).filter(Boolean));
  let cand=pool.filter(x=>!used.has(x.name+x.address));
  if(!dists.size){ // 空的一天:挑本週還沒去、名單最多(有電話優先)的鄉鎮
    const weekD=new Set(Object.values(p.days).flat().map(t=>t.district).filter(Boolean)); const cnt={};
    cand.forEach(x=>{ if(x.district&&!weekD.has(x.district)) cnt[x.district]=(cnt[x.district]||0)+x.w+1; });
    const best=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0]; if(best) dists.add(best[0]);
    const bc=cand.find(x=>x.district===(best||[])[0]); if(bc) cs.add(bc.core);
  }
  const sc=x=>(dists.has(x.district)?0:cs.has(x.core)?10:50)-x.w;
  cand=cand.filter(x=>dists.has(x.district)||cs.has(x.core)).sort((a,b)=>sc(a)-sc(b)).slice(0,room);
  cand.forEach(x=>arr.push(Object.assign({},x,{reason:'智慧補位',sort:997,overdue:false})));
  if(!silent){ weekRebuildDay(d); toast(cand.length?`已補 ${cand.length} 家（${[...dists].join('、')}）`:'附近找不到可補位的名單'); weekRefresh(); }
  return cand.length;
}
function weekSearch(d){ const q=(($('#wq')||{}).value||'').trim(); const box=$('#wq-res'); if(!box) return;
  if(q.length<2){ box.innerHTML='<div class="tagline">輸入至少 2 個字（名稱／電話／地址）</div>'; return; }
  const used=weekUsedKeys(), res=[];
  for(const c of customers){ if(res.length>=20) break; if(c.inactive) continue; if(((c.name||'')+(c.phone||'')+(c.address||'')).includes(q)) res.push({kind:'cust',id:c.id,name:c.name,channel:TYPE2CHAN[c.type]||c.type,status:'existing',grade:c.grade||'',address:c.address||'',phone:c.phone||'',district:district(c.address||'')}); }
  for(const s of SEED){ if(res.length>=20) break; if(isDropped(s.id)) continue; if(((s.name||'')+(s.phone||'')+(s.address||'')).includes(q)) res.push({kind:'prosp',id:s.id,name:s.name,channel:s.category,status:'cold',grade:'',address:s.address||'',phone:s.phone||'',district:district(s.address||'')}); }
  window._wqRes=res;
  box.innerHTML=res.length?res.map((x,i)=>{ const on=used.has(x.name+x.address); return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0;font-size:13.5px">${esc(x.name)} <span style="color:var(--muted);font-size:11.5px">${esc(x.channel||'')}・${esc(x.district||x.address||'')}</span></div>${on?'<span style="color:var(--muted);font-size:12px">已在本週</span>':`<button class="btn btn-out" style="padding:4px 10px;font-size:12.5px;width:auto" onclick="weekAddPick('${d}',${i})">＋ 加入</button>`}</div>`; }).join(''):'<div class="tagline">找不到符合的名單</div>'; }
function weekAddPick(d,i){ const x=(window._wqRes||[])[i], p=weekCfg.wplan; if(!x||!p||!p.days[d]) return;
  p.days[d].push(Object.assign({},x,{reason:'手動新增',sort:-1,overdue:false})); weekRebuildDay(d); toast('已加入 '+x.name); weekRefresh(); setTimeout(()=>{ const q=$('#wq'); if(q){ q.value=weekCfg._wq||''; weekSearch(d);} },0); }
function weekDayToolsHTML(d){
  const opt=WTASK_TYPES.map(([v,t])=>`<option value="${v}">${t}</option>`).join(''), so=Object.entries(WTASK_SLOT).map(([v,t])=>`<option value="${v}" ${v==='am'?'selected':''}>${t}</option>`).join('');
  return `<div class="card" style="padding:10px 12px">
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-pri" style="width:auto;flex:1;min-width:140px" onclick="weekCfg._fpool=null;weekSmartFill('${d}')">✨ 智慧補滿這天</button><button class="btn btn-out" style="width:auto;flex:1;min-width:140px" onclick="const b=$('#wq-box');b.style.display=b.style.display==='none'?'':'none';$('#wq').focus()">＋ 新增目標客戶</button></div>
    <div id="wq-box" style="display:none;margin-top:8px"><input id="wq" placeholder="搜尋名稱／電話／地址（14 萬筆名單＋我的客戶）" oninput="weekCfg._wq=this.value;clearTimeout(window._wqT);window._wqT=setTimeout(()=>weekSearch('${d}'),250)"><div id="wq-res" style="max-height:260px;overflow:auto;margin-top:4px"></div></div>
    <div style="font-size:12.5px;font-weight:700;color:#8a5a00;margin:12px 0 6px">🗂 安排報告／庶務（沒跑客戶的時段）</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><select id="wt-type" style="flex:2;min-width:140px">${opt}</select><select id="wt-slot" style="flex:1;min-width:90px">${so}</select><input id="wt-note" placeholder="備註（選填）" style="flex:2;min-width:120px"><button class="btn btn-out" style="width:auto;padding:8px 14px" onclick="weekAddTask('${d}')">加入</button></div>
    <div class="tagline" style="margin-top:6px">選「上午／下午」這天只排半天拜訪；選「整天」這天就是內勤日，不排拜訪。</div></div>`;
}
function weekSummaryLines(){
  const p=weekCfg.wplan; if(!p) return [];
  return p.dates.map(({date,wd})=>{ const b=p.buckets[date], st=b.stops.filter(s=>!s.lunch), tk=weekTasksOf(date); const parts=[];
    tk.filter(t=>t.slot==='before'||t.slot==='am'||t.slot==='day').forEach(t=>parts.push(`${WTASK_SLOT[t.slot]}${weekTaskLabel(t)}`));
    if(st.length){ const towns=[...new Set(st.map(s=>s.district).filter(Boolean))].join('、'); const nc=st.filter(s=>s.kind==='cust').length;
      parts.push(`${st[0].arrive||''}起拜訪 ${st.length} 家${towns?'（'+towns+'）':''}${nc?`，其中既有客戶 ${nc} 家`:''}`); }
    tk.filter(t=>t.slot==='pm'||t.slot==='after').forEach(t=>parts.push(`${WTASK_SLOT[t.slot]}${weekTaskLabel(t)}`));
    return `週${WD_NAME[wd]} ${date.slice(5)}：${parts.length?parts.join('；'):'未安排'}`; });
}
function weekSummaryHTML(){
  const L=weekSummaryLines(); if(!L.length) return ''; const p=weekCfg.wplan;
  const nv=p.dates.reduce((s,{date})=>s+p.buckets[date].stops.filter(x=>!x.lunch).length,0), nt=p.dates.reduce((s,{date})=>s+weekTasksOf(date).length,0);
  return `<div class="sec-title" style="margin-top:14px"><span class="bar"></span>📋 本週工作總表</div><div class="card" style="padding:10px 14px"><div style="font-size:13px;color:var(--muted);margin-bottom:6px">本週拜訪 ${nv} 家・庶務／報告 ${nt} 項・出勤 ${p.dates.length} 天</div>${L.map(x=>`<div style="font-size:14px;padding:5px 0;border-top:1px solid var(--line)">${esc(x)}</div>`).join('')}<button class="btn btn-out" style="margin-top:8px" onclick="weekCopySummary()">📋 複製總表（可貼給主管）</button></div>`;
}
function weekCopySummary(){ const p=weekCfg.wplan; const t=`【本週工作安排 ${p.start.slice(5)}～${addDays(p.start,6).slice(5)}】\n`+weekSummaryLines().join('\n');
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(()=>toast('已複製'),()=>toast('複製失敗')); else toast('此瀏覽器不支援複製'); }
function saveWeekAll(){
  const p=weekCfg.wplan; if(!p){ toast('請先產生一週路線'); return; }
  let plan=loadWeekPlan(); if(!plan || !Array.isArray(plan.buckets)) plan={buckets:[]};
  const slim=s=> s.lunch ? {lunch:true,arrive:s.arrive,leave:s.leave,address:s.address||''}
    : {kind:s.kind,id:s.id,name:s.name,channel:s.channel,grade:s.grade||'',address:s.address||'',phone:s.phone||'',district:s.district||'',reason:s.reason||'',status:s.status||'',arrive:s.arrive,leave:s.leave,_dur:s._dur||0,fixedMark:!!s.fixedMark,overdue:!!s.overdue};
  const used=new Set(); let nd=0;
  p.dates.forEach(({date})=>{ const b=p.buckets[date]; plan.buckets=plan.buckets.filter(x=>x.date!==date);
    const tk=weekTasksOf(date).map(t=>({type:t.type,slot:t.slot,label:weekTaskLabel(t),note:t.note||''}));
    if(b.stops.some(s=>!s.lunch)||tk.length){ plan.buckets.push({date, wd:b.wd, home:b.home, stops:b.stops.map(slim), tasks:tk}); nd++; }
    (p.days[date]||[]).forEach(t=>{ if(t._pk) used.add(t._pk); }); });
  if(!nd){ toast('這週沒有排入任何客戶或庶務'); return; }
  plan.buckets.sort((a,b)=>a.date.localeCompare(b.date));
  plan.cfg=p.cfg; plan.start=plan.buckets[0].date; plan.weekEnd=plan.buckets[plan.buckets.length-1].date; plan.savedAt=new Date().toISOString();
  LS.set('crm_week_plan', plan);
  // 已排進行程的待排項目移出清單,避免下週重複
  if(used.size){ smartCfg.picks=smartCfg.picks.filter(x=>!used.has(x.key)); savePicks(); }
  sfx('success'); toast(`已寫入 ${nd} 天行程（${p.start.slice(5)} 那週）`);
  renderRoute();
}
// 指定清單有變動就存檔(包一層在會重畫的函式上)
['renderRoute','renderProspects','renderCustResults'].forEach(fn=>{ const o=window[fn]; if(typeof o==='function') window[fn]=function(){ const r=o.apply(this,arguments); savePicks(); return r; }; });

weekCfg.wtasks=LS.get('crm_week_tasks',{})||{};
// 其他分頁(儀表板)改了拜訪紀錄時同步,避免舊資料覆蓋
window.addEventListener('storage',e=>{ if(e.key==='crm_overlay'){ try{ overlay=JSON.parse(e.newValue)||{}; }catch(_){} } if(e.key==='crm_customers'){ try{ customers=JSON.parse(e.newValue)||[]; }catch(_){} } });
// 儀表板背景載完大名單後補進來(同 id 更新電話/地址,不重複)
window.agrAppend=function(rows){ const ix=new Map(SEED.map(p=>[p.id,p])); let n=0;
  rows.forEach(r=>{ const e=ix.get(r.id); if(e){ if(e.src==='agr') Object.assign(e,r); } else { SEED.push(r); ix.set(r.id,r); n++; } });
  window.AGR_N=(window.AGR_N||0)+n;
  const busy=$('#modal').classList.contains('show')||/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');
  if(n&&!busy&&(tab==='prospects'||tab==='map')) render(); };
window.addEventListener('storage',e=>{ if(['crm_overlay','crm_fa','agrcrm_v2','agr_custom_v1','unions_v1'].includes(e.key)) markDirty(); });
function initApp(){
  const valid=['map','prospects','route','customers','compete','report','settings'];
  const hash=(location.hash||'').replace('#','');
  go(valid.includes(hash)?hash:'map');
  showInAppWarning();
  maybeAutoBackup();
  // 先把 Google 登入元件預先載入，避免第一次按備份時因元件還在下載、授權視窗在 await 之後才彈出被瀏覽器當成「非使用者點擊」擋掉
  if(gdriveClientId()) loadGIS().catch(e=>console.log('GIS preload skip:', e.message));
  // 離開App時自動備份：開App先預熱無彈窗 token；切到背景或關閉時若資料有變更就靜默上傳
  prewarmDriveToken();
  document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') backupOnExit(); });
  window.addEventListener('pagehide', backupOnExit);
}
window.addEventListener('hashchange',()=>{ const h=(location.hash||'').replace('#',''); const valid=['map','prospects','route','customers','compete','report','settings']; if(valid.includes(h)) go(h); });
initApp();
