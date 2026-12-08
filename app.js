import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from './vendor/CSS2DRenderer.js';
import { FACILITIES, CATEGORIES, BUILDING_LINKS, SOURCE } from './facilities.js?v=20261209';
import { FLOORS, FLOOR_SOURCE } from './floors.js?v=20261209';
import { api, onUser, loadUser, logout, openAuth, getUser } from './auth.js?v=20261209';

const FLOOR_H = 3.4;          // 층 높이(m) 추정치
const DEFAULT_LEVELS = 5;     // 층수 정보가 없는 캠퍼스 건물
const DEFAULT_LEVELS_OUT = 3; // 캠퍼스 밖 건물
const ORANGE = new THREE.Color('#ff8a1f');
const ORANGE_HI = new THREE.Color('#ffd0a0');
const GRAY_EDGE = new THREE.Color('#3a3f49');

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 게시물·층 안내에서 쓰는 건물 이름 (글로벌빌리지 동관/서관은 하나로)
const bkey = (b) => (b.name || '').replace(/ [동서]관$/, '');

// '3층' → 3, '지하1층' → -1, '옥상' → 'roof'
function floorIndex(floor) {
  if (!floor) return null;
  if (floor === '옥상') return 'roof';
  const m = floor.match(/^(지하)?(\d+)층$/);
  if (!m) return null;
  return m[1] ? -Number(m[2]) : Number(m[2]);
}

// ---------- 데이터 ----------
const data = await (await fetch('data/campus.json')).json();
const buildings = new Map(data.buildings.map((b) => [b.id, b]));
for (const b of buildings.values()) {
  b.dir = b.campus ? FLOORS[bkey(b)] : null;              // 학교 홈페이지 층 안내
  const top = b.dir ? Math.max(0, ...b.dir.floors.map((f) => floorIndex(f.floor)).filter((n) => typeof n === 'number')) : 0;
  b.estimated = b.levels == null && !top;
  b.levelsShown = Math.max(b.levels ?? 0, top) || (b.campus ? DEFAULT_LEVELS : DEFAULT_LEVELS_OUT);
  b.height = b.levelsShown * FLOOR_H;
  let cx = 0, cz = 0;
  for (const [x, z] of b.pts) { cx += x; cz += z; }
  b.center = new THREE.Vector3(cx / b.pts.length, 0, cz / b.pts.length);
  b.facilities = [];
}
FACILITIES.forEach((f, i) => {
  f.idx = i;
  f.ids = BUILDING_LINKS[f.building] || [];
  for (const id of f.ids) buildings.get(id)?.facilities.push(f);
});

// ---------- 3D 기본 ----------
const wrap = $('canvasWrap');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
wrap.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
wrap.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#05060a');
scene.fog = new THREE.Fog('#05060a', 700, 1900);

const camera = new THREE.PerspectiveCamera(42, 1, 1, 5000);
const HOME = { pos: new THREE.Vector3(-120, 430, 560), target: new THREE.Vector3(0, 0, 0) };
camera.position.copy(HOME.pos);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI / 2.15;
controls.minDistance = 40;
controls.maxDistance = 1500;
controls.target.copy(HOME.target);

// ---------- 지형 / 길 (어두운 바탕) ----------
function shapeOf(pts) {
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}
function flat(pts, color, y) {
  const g = new THREE.ShapeGeometry(shapeOf(pts));
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, depthWrite: false }));
  m.position.y = y;
  m.renderOrder = -1;
  scene.add(m);
  return m;
}
// 바닥은 깊이를 기록하지 않아 지하층이 비쳐 보임
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshBasicMaterial({ color: '#07090d', transparent: true, opacity: 0.92, depthWrite: false }));
ground.rotation.x = -Math.PI / 2;
ground.renderOrder = -2;
scene.add(ground);
const grid = new THREE.GridHelper(1600, 80, '#1a1d24', '#11141a');
grid.position.y = 0.02;
grid.renderOrder = -1;
scene.add(grid);

flat(data.campus, '#12161d', 0.05);
const campusEdge = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints(data.campus.map(([x, z]) => new THREE.Vector3(x, 0.3, z))),
  new THREE.LineDashedMaterial({ color: '#ff8a1f', transparent: true, opacity: 0.35, dashSize: 6, gapSize: 4 }));
campusEdge.computeLineDistances();
scene.add(campusEdge);
for (const a of data.areas) if (a.pts.length > 2) flat(a.pts, a.type === 'parking' ? '#14161b' : '#0f171a', 0.08);

const ROAD_W = { primary: 14, secondary: 12, tertiary: 10, residential: 7, unclassified: 7, service: 5, living_street: 6,
  footway: 2.6, path: 2.4, pedestrian: 4, steps: 2.4, cycleway: 2.4, track: 3 };
function ribbon(pts, w) {
  const pos = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    const [px, pz] = pts[Math.max(i - 1, 0)];
    const [nx, nz] = pts[Math.min(i + 1, pts.length - 1)];
    let dx = nx - px, dz = nz - pz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const ox = -dz * w / 2, oz = dx * w / 2;
    pos.push(x + ox, 0, z + oz, x - ox, 0, z - oz);
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const roadMat = new THREE.MeshBasicMaterial({ color: '#1c2029', side: THREE.DoubleSide, depthWrite: false });
const pathMat = new THREE.MeshBasicMaterial({ color: '#171a21', side: THREE.DoubleSide, depthWrite: false });
for (const r of data.roads) {
  if (r.pts.length < 2) continue;
  const w = ROAD_W[r.type] ?? 5;
  const m = new THREE.Mesh(ribbon(r.pts, w), w < 4 ? pathMat : roadMat);
  m.position.y = w < 4 ? 0.14 : 0.12;
  m.renderOrder = -1;
  scene.add(m);
}

// ---------- 건물: 투명한 몸체 + 주황 외곽선 ----------
const meshes = [];
function outlineOf(pts, y) {
  return new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, y, z)));
}
for (const b of buildings.values()) {
  const g = new THREE.ExtrudeGeometry(shapeOf(b.pts), { depth: b.height, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const fillOpacity = b.campus ? (b.dir ? 0.1 : 0.06) : 0.03;
  const mat = new THREE.MeshBasicMaterial({ color: b.campus ? ORANGE : new THREE.Color('#5a606b'), transparent: true, opacity: fillOpacity, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  mesh.userData.bid = b.id;
  const edgeMat = new THREE.LineBasicMaterial({ color: b.campus ? ORANGE : GRAY_EDGE, transparent: true, opacity: b.campus ? 0.95 : 0.55 });
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), edgeMat));
  // 캠퍼스 건물은 층마다 얇은 선을 그려 층이 보이게
  if (b.campus) {
    const lineMat = new THREE.LineBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.16 });
    for (let i = 1; i < b.levelsShown; i++) mesh.add(new THREE.Line(outlineOf(b.pts, i * FLOOR_H), lineMat));
    b.floorLineMat = lineMat;
  }
  scene.add(mesh);
  Object.assign(b, { mesh, edgeMat, fillOpacity });
  meshes.push(mesh);
}

let selected = [];
let hovered = null;
function paintBuilding(b) {
  const sel = selected.includes(b.id), hov = hovered === b;
  b.mesh.material.opacity = sel ? 0.02 : hov ? b.fillOpacity + 0.12 : b.fillOpacity;
  b.edgeMat.color.copy(sel || hov ? ORANGE_HI : b.campus ? ORANGE : GRAY_EDGE);
  b.edgeMat.opacity = sel || hov ? 1 : b.campus ? 0.95 : 0.55;
  if (b.floorLineMat) b.floorLineMat.opacity = sel ? 0 : hov ? 0.35 : 0.16;
}

// ---------- 라벨 ----------
function catDots(facs) {
  const cats = [...new Set(facs.map((f) => f.cat))];
  return `<span class="dots">${cats.map((c) => `<span class="dot" style="background:${CATEGORIES[c].color}"></span>`).join('')}</span>`;
}
function displayName(b) {
  if (b.id === 469080345) return '뉴밀레니엄관 (NM관)';
  return b.name;
}
const groupOf = (b) => (b.name.startsWith('글로벌빌리지') ? BUILDING_LINKS['글로벌빌리지'] : [b.id]);
for (const b of buildings.values()) {
  if (!b.campus || !b.name) continue;
  const el = document.createElement('div');
  el.className = 'blabel';
  el.innerHTML = `${esc(displayName(b))}${b.dir ? `<span class="count">${b.levelsShown}F</span>` : ''}${b.facilities.length ? ` ${catDots(b.facilities)}` : ''}`;
  el.addEventListener('click', (e) => { e.stopPropagation(); openBuilding(groupOf(b)); });
  const obj = new CSS2DObject(el);
  obj.position.set(b.center.x, b.height + 6, b.center.z);
  scene.add(obj);
  b.label = el;
}

// ---------- 층 표시 (선택한 건물) ----------
const floorGroup = new THREE.Group();
scene.add(floorGroup);
let floorSlabs = [];
let activeFloor = null;   // '3층' 같은 이름
let floorLabelObj = null;

function floorY(fi, b) {
  if (fi === 'roof') return b.height + 0.2;
  if (fi < 0) return fi * FLOOR_H + 0.2;
  return (fi - 1) * FLOOR_H + 0.2;
}
// 건물의 층 목록 (층수 + 홈페이지 층 안내 + 편의시설 층)
function floorsOf(b) {
  const set = new Set();
  for (let i = 1; i <= b.levelsShown; i++) set.add(`${i}층`);
  for (const f of b.dir?.floors || []) if (floorIndex(f.floor) != null) set.add(f.floor);
  for (const f of b.facilities) if (floorIndex(f.floor) != null) set.add(f.floor);
  return [...set];
}
function buildFloors(ids) {
  floorGroup.clear();
  floorSlabs = [];
  for (const id of ids) {
    const b = buildings.get(id);
    if (!b.campus) continue;
    for (const fl of floorsOf(b)) {
      const fi = floorIndex(fl);
      const g = new THREE.ExtrudeGeometry(shapeOf(b.pts), { depth: fi === 'roof' ? 0.6 : FLOOR_H - 0.5, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      const has = !!(b.dir?.floors.some((f) => f.floor === fl) || b.facilities.some((f) => f.floor === fl));
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
      mesh.position.y = floorY(fi, b);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: ORANGE, transparent: true })));
      mesh.userData = { floor: fl, bid: id, has };
      floorGroup.add(mesh);
      floorSlabs.push(mesh);
    }
  }
  paintFloors();
}
function paintFloors(hoverFloor = null) {
  for (const m of floorSlabs) {
    const on = m.userData.floor === activeFloor, hov = m.userData.floor === hoverFloor;
    m.material.opacity = on ? 0.55 : hov ? 0.28 : m.userData.has ? 0.1 : 0.04;
    m.children[0].material.opacity = on || hov ? 1 : m.userData.has ? 0.75 : 0.3;
    m.children[0].material.color.copy(on ? ORANGE_HI : ORANGE);
  }
}
function setActiveFloor(fl, { scroll = true } = {}) {
  activeFloor = fl;
  paintFloors();
  if (floorLabelObj) { scene.remove(floorLabelObj); floorLabelObj = null; }
  const slab = floorSlabs.find((m) => m.userData.floor === fl);
  if (slab) {
    const b = buildings.get(slab.userData.bid);
    const el = document.createElement('div');
    el.className = 'flabel';
    el.textContent = `${displayName(b)} · ${fl}`;
    floorLabelObj = new CSS2DObject(el);
    floorLabelObj.position.set(b.center.x, slab.position.y + FLOOR_H + 1.5, b.center.z);
    scene.add(floorLabelObj);
  }
  for (const r of $('detail').querySelectorAll('.frow')) {
    const on = r.dataset.floor === fl;
    r.classList.toggle('active', on);
    if (on && scroll) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

// ---------- 선택 & 카메라 ----------
function setSelected(ids) {
  const prev = selected;
  selected = ids;
  for (const id of new Set([...prev, ...ids])) {
    const b = buildings.get(id);
    paintBuilding(b);
    b.label?.classList.toggle('sel', ids.includes(id));
  }
  activeFloor = null;
  if (floorLabelObj) { scene.remove(floorLabelObj); floorLabelObj = null; }
  buildFloors(ids);
}

let fly = null;
function flyTo(target, distance) {
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (dir.y < 0.35) { dir.y = 0.35; dir.normalize(); }
  fly = {
    start: performance.now(),
    fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
    toTarget: target.clone(), toPos: target.clone().add(dir.multiplyScalar(distance)),
  };
}
function flyHome(top = false) {
  fly = {
    start: performance.now(), fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
    toTarget: HOME.target.clone(), toPos: top ? new THREE.Vector3(0, 900, 1) : HOME.pos.clone(),
  };
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function focusBuildings(ids) {
  const c = new THREE.Vector3();
  let h = 0, r = 0;
  for (const id of ids) { const b = buildings.get(id); c.add(b.center); h = Math.max(h, b.height); }
  c.divideScalar(ids.length);
  for (const id of ids) for (const [x, z] of buildings.get(id).pts) r = Math.max(r, Math.hypot(x - c.x, z - c.z));
  c.y = h * 0.45;
  flyTo(c, Math.max(110, r * 2.4 + h * 1.5));
}

// ---------- 패널: 목록 ----------
let activeCat = 'all';
const chips = $('chips');
function renderChips() {
  const cats = [['all', { label: '전체' }], ...Object.entries(CATEGORIES)];
  chips.innerHTML = cats.map(([k, c]) =>
    `<button class="chip" type="button" data-cat="${k}" aria-pressed="${k === activeCat}">${c.color ? `<span class="dot" style="background:${c.color}"></span>` : ''}${c.label}</button>`
  ).join('');
}
chips.addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  activeCat = b.dataset.cat;
  renderChips();
  renderList();
});

function whereText(f) {
  const parts = [f.building, f.floor].filter(Boolean).join(' ');
  return parts || '위치 정보 없음';
}
// 검색 대상: 편의시설 + 건물 층 안내(학과·사무실 이름)
const ROOMS = [];
const seenKeys = new Set();
for (const b of buildings.values()) {
  if (!b.dir || seenKeys.has(bkey(b))) continue;
  seenKeys.add(bkey(b));
  for (const f of b.dir.floors) for (const room of f.rooms) ROOMS.push({ key: bkey(b), b, floor: f.floor, room });
}
function renderList() {
  const q = $('search').value.trim().toLowerCase();
  const items = FACILITIES.filter((f) =>
    (activeCat === 'all' || f.cat === activeCat) &&
    (!q || [f.name, f.building, f.floor, CATEGORIES[f.cat].label, f.note].join(' ').toLowerCase().includes(q))
  );
  const rooms = q && activeCat === 'all' ? ROOMS.filter((r) => `${r.room} ${r.key} ${r.floor}`.toLowerCase().includes(q)).slice(0, 40) : [];
  if (!items.length && !rooms.length) { $('list').innerHTML = '<p class="empty">검색 결과가 없습니다.</p>'; return; }
  const groups = {};
  for (const f of items) (groups[f.cat] ||= []).push(f);
  $('list').innerHTML = (rooms.length ? `
    <div class="group-title"><span class="dot" style="background:#ff8a1f"></span>건물 층 안내 · ${rooms.length}</div>
    ${rooms.map((r) => `
      <button class="item" type="button" data-room="${r.b.id}" data-floor="${esc(r.floor)}">
        <span class="dot" style="background:#ff8a1f"></span>
        <span><div class="item-name">${esc(r.room)}</div><div class="item-where">${esc(r.key)} ${esc(r.floor)}</div></span>
      </button>`).join('')}` : '') + Object.entries(groups).map(([cat, fs]) => `
    <div class="group-title"><span class="dot" style="background:${CATEGORIES[cat].color}"></span>${CATEGORIES[cat].label} · ${fs.length}</div>
    ${fs.map((f) => `
      <button class="item" type="button" data-idx="${f.idx}">
        <span class="dot" style="background:${CATEGORIES[f.cat].color}"></span>
        <span>
          <div class="item-name">${esc(f.name)}${!f.ids.length && f.cat !== 'centum' ? '<span class="badge">3D 위치 없음</span>' : ''}</div>
          <div class="item-where">${esc(whereText(f))}${f.hours ? ` · ${esc(f.hours)}` : ''}</div>
        </span>
      </button>`).join('')}
  `).join('');
}
$('search').addEventListener('input', renderList);
$('list').addEventListener('click', (e) => {
  const it = e.target.closest('.item');
  if (!it) return;
  if (it.dataset.room) { openBuilding(groupOf(buildings.get(Number(it.dataset.room))), it.dataset.floor); return; }
  openFacility(FACILITIES[Number(it.dataset.idx)]);
});

// ---------- 패널: 건물 상세 ----------
function facHTML(f, active) {
  const info = [
    f.tel && `☎ ${f.tel.split(' / ').map((t) => `<a href="tel:${t.replace(/[^0-9]/g, '')}">${esc(t)}</a>`).join(' / ')}`,
    f.hours && `🕘 ${esc(f.hours)}`,
    f.note && esc(f.note),
  ].filter(Boolean).join('<br>');
  return `<div class="fac${active ? ' active' : ''}" data-idx="${f.idx}">
    <div class="fac-name"><span class="dot" style="background:${CATEGORIES[f.cat].color}"></span>${esc(f.name)}</div>
    ${info ? `<div class="fac-info">${info}</div>` : ''}
  </div>`;
}
function showDetail(html) {
  $('detail').innerHTML = html;
  $('listView').hidden = true;
  $('detailView').hidden = false;
  $('detail').scrollTop = 0;
}

let currentKeys = null;
let joined = new Set(); // 포트폴리오에 넣은 게시물 id
const TYPE_COLOR = { 공지: '#4dabf7', 공모전: '#ff8a1f', 활동: '#ffd43b', 광고: '#51cf66', 일정: '#b197fc' };
const fmtDate = (d) => d ? d.slice(5).replace('-', '.') : '';
const period = (p) => p.start ? (p.end && p.end !== p.start ? `${fmtDate(p.start)} ~ ${fmtDate(p.end)}` : fmtDate(p.start)) : '';
const today = new Date().toISOString().slice(0, 10);

function postHTML(p) {
  const ended = p.end && p.end < today;
  return `<article class="post${ended ? ' ended' : ''}">
    ${p.image ? `<img class="post-img" src="${esc(p.image)}" alt="" loading="lazy">` : ''}
    <div class="post-top"><span class="post-tag" style="--c:${TYPE_COLOR[p.type]}">${esc(p.type)}</span>
      ${p.building === '전체' ? '<span class="post-all">전체</span>' : ''}
      <span class="post-date">${period(p)}${ended ? ' · 마감' : ''}</span></div>
    ${p.author === 'dongseo.ac.kr' ? '<span class="post-src">동서대 홈페이지</span>' : ''}
    <h3 class="post-title">${esc(p.title)}</h3>
    ${p.body ? `<p class="post-body">${esc(p.body)}</p>` : ''}
    <div class="post-actions">
      ${p.link ? `<a class="post-link" href="${esc(p.link)}" target="_blank" rel="noopener">${p.author === 'dongseo.ac.kr' ? '원문 보기' : '자세히 보기'} ↗</a>` : '<span></span>'}
      ${p.type === '일정' ? '' : joined.has(p.id)
        ? `<a class="join done" href="portfolio.html#p${p.id}" title="포트폴리오에서 보기">✓ 참여함 · 포트폴리오</a>`
        : `<button type="button" class="join" data-join="${p.id}">+ 참여</button>`}
    </div>
  </article>`;
}
async function loadPosts(keys) {
  const news = $('detail').querySelector('[data-pane="news"]');
  const sched = $('detail').querySelector('[data-pane="sched"]');
  if (!news) return;
  if (!getUser()) {
    const gate = `<div class="gate"><p>건물 소식·공모전·일정은 <b>회원만</b> 볼 수 있어요.</p>
      <button type="button" class="btn-primary" data-auth="login">로그인</button> <button type="button" class="btn-ghost" data-auth="signup">회원가입</button></div>`;
    news.innerHTML = sched.innerHTML = gate;
    return;
  }
  if (!keys.length) { news.innerHTML = sched.innerHTML = '<p class="meta">이름 정보가 없는 건물이라 게시물이 없습니다.</p>'; return; }
  try {
    const lists = await Promise.all(keys.map((k) => api(`/api/posts?building=${encodeURIComponent(k)}`)));
    if (currentKeys !== keys) return;
    const all = [...new Map(lists.flatMap((l) => l.posts).map((p) => [p.id, p])).values()];
    const n = all.filter((p) => p.type !== '일정');
    const sc = all.filter((p) => p.type === '일정').sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
    // 이 건물 글 먼저, 그다음 캠퍼스 전체 글. 각각 진행 중인 것 → 마감된 것 순
    const rank = (p) => (p.end && p.end < today ? 1 : 0);
    const sortP = (a, b) => rank(a) - rank(b) || b.created - a.created;
    const own = n.filter((p) => p.building !== '전체').sort(sortP);
    const wide = n.filter((p) => p.building === '전체').sort(sortP);
    news.innerHTML = (own.length ? `<div class="news-head">이 건물 · ${own.length}</div>${own.map(postHTML).join('')}` : '<p class="meta">이 건물에서 열리는 공모전·활동이 아직 없습니다.</p>')
      + (wide.length ? `<div class="news-head">캠퍼스 전체 · ${wide.length}</div>${wide.map(postHTML).join('')}` : '');
    sched.innerHTML = sc.length ? sc.map((p) => `<div class="cal${p.end && p.end < today ? ' ended' : ''}"><span class="cal-date">${period(p)}</span><span>${esc(p.title)}${p.building === '전체' ? '' : ` <span class="post-all">${esc(p.building)}</span>`}</span></div>`).join('') : '<p class="meta">등록된 일정이 없습니다.</p>';
    $('detail').querySelector('[data-count="news"]').textContent = n.length;
    $('detail').querySelector('[data-count="sched"]').textContent = sc.length;
  } catch (e) {
    news.innerHTML = `<p class="meta">게시물을 불러오지 못했습니다: ${esc(e.message)}<br>지도를 <b>실행.bat</b>으로 열었는지 확인하세요.</p>`;
  }
}

async function joinPost(id, btn) {
  btn.disabled = true;
  try {
    await api('/api/portfolio', { body: { post_id: id } });
    joined.add(id);
    const a = document.createElement('a');
    a.className = 'join done';
    a.href = `portfolio.html#p${id}`;
    a.textContent = '✓ 참여함 · 포트폴리오';
    btn.replaceWith(a);
  } catch (e) {
    btn.disabled = false;
    alert(e.message);
  }
}
async function loadJoined() {
  joined = new Set();
  if (!getUser()) return;
  try { joined = new Set((await api('/api/portfolio')).items.map((x) => x.post_id).filter(Boolean)); } catch (e) {}
}

function floorOrder(floor) {
  const fi = floorIndex(floor);
  if (fi === 'roof') return 1000;
  if (fi == null) return -1000;
  return fi;
}

function openBuilding(ids, focusFloor = null, activeFac = null) {
  setSelected(ids);
  focusBuildings(ids);

  const bs = ids.map((id) => buildings.get(id));
  const main = bs[0];
  const title = bs.length > 1 && bs.every((b) => b.name.startsWith('글로벌빌리지'))
    ? '글로벌빌리지 (동관 · 서관)' : bs.map((b) => displayName(b) || '이름 정보 없는 건물').join(' · ');
  const facs = [...new Map(bs.flatMap((b) => b.facilities).map((f) => [f.idx, f])).values()];
  const dir = main.dir;

  // 층별: 홈페이지 층 안내 + 그 층의 편의시설
  const rows = {};
  for (const f of dir?.floors || []) (rows[f.floor] ||= { rooms: [], facs: [] }).rooms.push(...f.rooms);
  for (const f of facs) (rows[f.floor || ''] ||= { rooms: [], facs: [] }).facs.push(f);
  if (main.campus) for (const fl of floorsOf(main)) rows[fl] ||= { rooms: [], facs: [] };
  const order = Object.keys(rows).sort((a, b) => floorOrder(b) - floorOrder(a));
  const floorHTML = order.length ? order.map((fl) => {
    const r = rows[fl];
    const empty = !r.rooms.length && !r.facs.length;
    const label = !fl ? '층<br>미상' : fl === '옥상' ? 'RF' : esc(fl.replace('지하', 'B').replace('층', fl.startsWith('지하') ? '' : 'F'));
    return `<div class="frow${empty ? ' empty-floor' : ''}" data-floor="${esc(fl)}">
      <div class="frow-label">${label}</div>
      <div class="frow-body">
        ${r.rooms.length ? `<div class="rooms">${r.rooms.map((x) => `<span class="room">${esc(x)}</span>`).join('')}</div>` : ''}
        ${r.facs.map((f) => facHTML(f, activeFac && f.idx === activeFac.idx)).join('')}
        ${empty ? '<span class="nodata">안내 정보 없음</span>' : ''}
      </div>
    </div>`;
  }).join('') : '<p class="meta">이 건물은 층 정보가 없습니다.</p>';

  const keys = [...new Set(bs.map(bkey).filter(Boolean))];
  const levelText = main.estimated ? '층수 정보 없음 (높이 추정)' : `지상 ${main.levelsShown}층`;
  const basements = (dir?.floors || []).map((f) => floorIndex(f.floor)).filter((n) => typeof n === 'number' && n < 0);
  showDetail(`
    ${dir?.photo ? `<img class="bphoto" src="${esc(dir.photo)}" alt="${esc(dir.official)} 사진" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    <h2>${esc(title)}</h2>
    <p class="meta">${dir?.en ? `${esc(dir.en)}<br>` : ''}${levelText}${basements.length ? ` · 지하 ${-Math.min(...basements)}층` : ''}${facs.length ? ` · 편의시설 ${facs.length}곳` : ''}</p>
    <div class="acad">
      <div class="acad-tabs" role="tablist">
        <button type="button" data-tab="floor" aria-selected="true">층별 안내</button>
        <button type="button" data-tab="news" aria-selected="false">소식 <b data-count="news"></b></button>
        <button type="button" data-tab="sched" aria-selected="false">일정 <b data-count="sched"></b></button>
      </div>
      <div class="acad-pane" data-pane="floor">
        <p class="meta tip">층을 누르면 3D에서 그 층이 표시돼요. 3D 건물의 층을 직접 눌러도 돼요.</p>
        ${floorHTML}
        ${dir ? `<p class="meta src">층 안내 출처: <a href="${FLOOR_SOURCE}" target="_blank" rel="noopener">동서대 캠퍼스맵</a> (${esc(dir.official)})</p>` : ''}
      </div>
      <div class="acad-pane" data-pane="news" hidden><p class="meta">불러오는 중…</p></div>
      <div class="acad-pane" data-pane="sched" hidden></div>
    </div>
  `);
  currentKeys = keys;
  loadPosts(keys);
  if (focusFloor) setActiveFloor(focusFloor);
}

function openFacility(f) {
  history.replaceState(null, '', `#f=${f.idx}`);
  if (f.ids.length) { openBuilding(f.ids, floorIndex(f.floor) != null ? f.floor : null, f); return; }
  setSelected([]);
  const reason = f.cat === 'centum'
    ? '센텀캠퍼스는 해운대구 센텀시티에 있는 별도 캠퍼스라 이 3D 지도(주례캠퍼스) 범위 밖입니다.'
    : f.building
      ? `'${esc(f.building)}' 건물은 지도 데이터(OpenStreetMap)에 위치가 등록되어 있지 않아 3D 지도에 표시하지 못했습니다.`
      : '공식 페이지에 위치 정보가 없습니다.';
  showDetail(`
    <h2>${esc(f.name)}</h2>
    <p class="meta">${CATEGORIES[f.cat].label} · ${esc(whereText(f))}</p>
    <div class="note-box">${reason}</div>
    ${facHTML(f, false)}
  `);
}

function switchTab(tab) {
  for (const b of $('detail').querySelectorAll('.acad-tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of $('detail').querySelectorAll('.acad-pane')) p.hidden = p.dataset.pane !== tab;
}
$('detail').addEventListener('click', (e) => {
  if (e.target.closest('a')) return;
  const ab = e.target.closest('[data-auth]');
  if (ab) { openAuth(ab.dataset.auth); return; }
  const jb = e.target.closest('[data-join]');
  if (jb) { joinPost(Number(jb.dataset.join), jb); return; }
  const tb = e.target.closest('.acad-tabs button');
  if (tb) { switchTab(tb.dataset.tab); return; }
  const row = e.target.closest('.frow');
  if (row && row.dataset.floor) setActiveFloor(row.dataset.floor === activeFloor ? null : row.dataset.floor, { scroll: false });
});
$('detail').addEventListener('mouseover', (e) => {
  const row = e.target.closest('.frow');
  paintFloors(row ? row.dataset.floor : null);
});
$('detail').addEventListener('mouseleave', () => paintFloors());
$('backBtn').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname);
  $('detailView').hidden = true;
  $('listView').hidden = false;
  currentKeys = null;
  setSelected([]);
});

// ---------- 툴바 ----------
$('resetView').addEventListener('click', () => flyHome(false));
$('topView').addEventListener('click', () => flyHome(true));
$('toggleLabels').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', String(on));
  labelRenderer.domElement.classList.toggle('labels-off', !on);
});
$('sourceNote').innerHTML = `층 안내: <a href="${FLOOR_SOURCE}" target="_blank" rel="noopener">동서대 캠퍼스맵</a> · 편의시설: <a href="${SOURCE.url}" target="_blank" rel="noopener">동서대 편의복지시설</a> (${SOURCE.checked} 확인). ${SOURCE.note}`;

// ---------- 마우스 ----------
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
const tooltip = $('tooltip');
let downAt = null;
function setRay(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
}
// 선택한 건물이 있으면 그 건물의 층을 먼저 고름
function pickFloor() {
  const hit = ray.intersectObjects(floorSlabs, false)[0];
  return hit ? hit.object.userData : null;
}
function pickBuilding() {
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? buildings.get(hit.object.userData.bid) : null;
}
function setHovered(b) {
  if (hovered === b) return;
  const prev = hovered;
  hovered = b;
  if (prev) paintBuilding(prev);
  if (b) paintBuilding(b);
}
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; fly = null; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  setRay(e);
  const f = pickFloor();
  if (f) { switchTab('floor'); setActiveFloor(f.floor === activeFloor ? null : f.floor); return; }
  const b = pickBuilding();
  if (b) openBuilding(groupOf(b));
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) { tooltip.hidden = true; return; }
  setRay(e);
  const r = renderer.domElement.getBoundingClientRect();
  const place = () => { tooltip.style.left = `${e.clientX - r.left}px`; tooltip.style.top = `${e.clientY - r.top}px`; tooltip.hidden = false; };
  const f = pickFloor();
  if (f) {
    setHovered(null);
    paintFloors(f.floor);
    const b = buildings.get(f.bid);
    const rooms = b.dir?.floors.find((x) => x.floor === f.floor)?.rooms || [];
    tooltip.textContent = `${f.floor}${rooms.length ? ` · ${rooms.slice(0, 3).join(', ')}${rooms.length > 3 ? ' …' : ''}` : ''}`;
    renderer.domElement.style.cursor = 'pointer';
    place();
    return;
  }
  paintFloors();
  const b = pickBuilding();
  setHovered(b && b.campus ? b : null);
  renderer.domElement.style.cursor = b ? 'pointer' : '';
  if (b && (b.name || b.campus)) {
    tooltip.textContent = `${displayName(b) || '이름 정보 없는 건물'}${b.dir ? ` · ${b.levelsShown}층` : ''}`;
    place();
  } else tooltip.hidden = true;
});
renderer.domElement.addEventListener('pointerleave', () => { tooltip.hidden = true; setHovered(null); paintFloors(); });

// ---------- 루프 ----------
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(wrap);
resize();

const compass = document.querySelector('#compass span');
renderer.setAnimationLoop(() => {
  if (fly) {
    const t = Math.min(1, (performance.now() - fly.start) / 900);
    const k = ease(t);
    camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
    controls.target.lerpVectors(fly.fromTarget, fly.toTarget, k);
    if (t >= 1) fly = null;
  }
  controls.update();
  compass.style.transform = `rotate(${controls.getAzimuthalAngle()}rad)`;
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
});

renderChips();
renderList();
$('loading').classList.add('done');

// ---------- 회원 ----------
onUser((u) => {
  const box = $('userBox');
  box.innerHTML = u
    ? `<span class="who">${esc(u.name)}님</span><a class="btn-primary sm" href="portfolio.html">포트폴리오</a>${u.role === 'admin' ? '<a class="btn-ghost sm" href="admin.html">관리자</a>' : ''}<button type="button" class="btn-ghost sm" data-act="logout">로그아웃</button>`
    : '<a class="btn-ghost sm" href="admin.html">관리자</a><button type="button" class="btn-ghost sm" data-act="login">로그인</button><button type="button" class="btn-primary sm" data-act="signup">회원가입</button>';
  loadJoined().then(() => { if (currentKeys) loadPosts(currentKeys); });
});
$('userBox').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'logout') logout(); else openAuth(b.dataset.act);
});
loadUser();

// 링크로 특정 시설 열기 (#f=번호), 특정 건물 층 열기 (#b=건물id&fl=3층)
const linked = location.hash.match(/^#f=(\d+)$/);
if (linked && FACILITIES[Number(linked[1])]) openFacility(FACILITIES[Number(linked[1])]);
const linkedB = location.hash.match(/^#b=(\d+)(?:&fl=(.+))?$/);
if (linkedB && buildings.get(Number(linkedB[1]))) openBuilding(groupOf(buildings.get(Number(linkedB[1]))), linkedB[2] ? decodeURIComponent(linkedB[2]) : null);
