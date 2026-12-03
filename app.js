import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from './vendor/CSS2DRenderer.js';
import { FACILITIES, CATEGORIES, BUILDING_LINKS, SOURCE } from './facilities.js';
import { ACADEMIC } from './academic.js';
import { api, onUser, loadUser, logout, openAuth, getUser } from './auth.js';

const FLOOR_H = 3.4;          // 층 높이(m) 추정치
const DEFAULT_LEVELS = 5;     // 층수 정보가 없는 캠퍼스 건물
const DEFAULT_LEVELS_OUT = 3; // 캠퍼스 밖 건물

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- 데이터 ----------
const data = await (await fetch('data/campus.json')).json();
const buildings = new Map(data.buildings.map((b) => [b.id, b]));
for (const b of buildings.values()) {
  b.estimated = b.levels == null;
  b.levelsShown = b.levels ?? (b.campus ? DEFAULT_LEVELS : DEFAULT_LEVELS_OUT);
  b.height = b.levelsShown * FLOOR_H;
  let cx = 0, cz = 0;
  for (const [x, z] of b.pts) { cx += x; cz += z; }
  b.center = new THREE.Vector3(cx / b.pts.length, 0, cz / b.pts.length);
  b.facilities = [];
}
// 시설 → 건물 연결
FACILITIES.forEach((f, i) => {
  f.idx = i;
  f.ids = BUILDING_LINKS[f.building] || [];
  for (const id of f.ids) buildings.get(id)?.facilities.push(f);
});

// ---------- 3D 기본 ----------
const wrap = $('canvasWrap');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
wrap.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
wrap.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dfe8ec');
scene.fog = new THREE.Fog('#dfe8ec', 900, 2200);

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

scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa58a, 1.1));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
sun.position.set(-320, 520, 260);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 520, bottom: -520, near: 10, far: 1600 });
sun.shadow.bias = -0.0005;
scene.add(sun);

// ---------- 지형 / 길 ----------
function shapeOf(pts) {
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}
function flat(pts, color, y) {
  const g = new THREE.ShapeGeometry(shapeOf(pts));
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.position.y = y;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: '#e9e6de', roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

flat(data.campus, '#cfe2bf', 0.05);
const AREA_COLORS = { pitch: '#9fcf8a', park: '#b7dca1', garden: '#b7dca1', parking: '#d9d6cf', playground: '#c8e2b0' };
for (const a of data.areas) if (a.pts.length > 2) flat(a.pts, AREA_COLORS[a.type] || '#c9ddb9', 0.08);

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
  g.computeVertexNormals();
  return g;
}
const roadMat = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 1, side: THREE.DoubleSide });
const pathMat = new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 1, side: THREE.DoubleSide });
for (const r of data.roads) {
  if (r.pts.length < 2) continue;
  const w = ROAD_W[r.type] ?? 5;
  const m = new THREE.Mesh(ribbon(r.pts, w), w < 4 ? pathMat : roadMat);
  m.position.y = w < 4 ? 0.14 : 0.12;
  m.receiveShadow = true;
  scene.add(m);
}

// ---------- 건물 ----------
const COLORS = {
  campus: new THREE.Color('#f6f3ec'),
  campusFac: new THREE.Color('#fff4dc'),
  other: new THREE.Color('#cfccc5'),
  sel: new THREE.Color('#ffcf6b'),
};
const meshes = [];
const edgeMat = new THREE.LineBasicMaterial({ color: '#8b8a85', transparent: true, opacity: 0.55 });
for (const b of buildings.values()) {
  const g = new THREE.ExtrudeGeometry(shapeOf(b.pts), { depth: b.height, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const base = b.campus ? (b.facilities.length ? COLORS.campusFac : COLORS.campus) : COLORS.other;
  const mat = new THREE.MeshStandardMaterial({ color: base.clone(), roughness: 0.85, metalness: 0, transparent: true, opacity: b.campus ? 1 : 0.85 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.bid = b.id;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), edgeMat);
  mesh.add(edges);
  scene.add(mesh);
  b.mesh = mesh;
  b.baseColor = base;
  meshes.push(mesh);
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
for (const b of buildings.values()) {
  if (!b.campus || !b.name) continue;
  const el = document.createElement('div');
  el.className = 'blabel';
  el.innerHTML = `${esc(displayName(b))}${b.facilities.length ? ` ${catDots(b.facilities)}<span class="count">${b.facilities.length}</span>` : ''}`;
  el.addEventListener('click', (e) => { e.stopPropagation(); openBuilding([b.id]); });
  const obj = new CSS2DObject(el);
  obj.position.set(b.center.x, b.height + 6, b.center.z);
  scene.add(obj);
  b.label = el;
}

// 층 표시용 판
const floorGroup = new THREE.Group();
scene.add(floorGroup);
let floorLabelObj = null;

function floorIndex(floor) {
  if (!floor) return null;
  if (floor === '옥상') return 'roof';
  const m = floor.match(/^(지하)?(\d+)층$/);
  if (!m) return null;
  return m[1] ? -Number(m[2]) : Number(m[2]);
}

function showFloor(f) {
  floorGroup.clear();
  if (floorLabelObj) { scene.remove(floorLabelObj); floorLabelObj = null; }
  if (!f) return;
  const fi = floorIndex(f.floor);
  const color = CATEGORIES[f.cat].color;
  for (const id of f.ids) {
    const b = buildings.get(id);
    let y;
    if (fi === 'roof') y = b.height + 0.3;
    else if (fi == null) continue;
    else if (fi < 0) y = 0.4;
    else y = Math.min((fi - 1) * FLOOR_H, b.height - FLOOR_H) + 0.2;
    const g = new THREE.ExtrudeGeometry(shapeOf(b.pts), { depth: fi === 'roof' ? 0.8 : FLOOR_H - 0.4, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.75, emissive: color, emissiveIntensity: 0.35 }));
    slab.scale.set(1.015, 1, 1.015);
    slab.position.set(b.center.x * -0.015, y, b.center.z * -0.015);
    floorGroup.add(slab);
    if (!floorLabelObj) {
      const el = document.createElement('div');
      el.className = 'flabel';
      el.textContent = `${f.name} · ${f.floor}`;
      floorLabelObj = new CSS2DObject(el);
      floorLabelObj.position.set(b.center.x, y + FLOOR_H + 2, b.center.z);
      scene.add(floorLabelObj);
    }
  }
}

// ---------- 선택 & 카메라 ----------
let selected = [];
function setSelected(ids) {
  for (const id of selected) {
    const b = buildings.get(id);
    b.mesh.material.color.copy(b.baseColor);
    b.mesh.material.opacity = b.campus ? 1 : 0.85;
    b.label?.classList.remove('sel');
  }
  selected = ids;
  for (const id of selected) {
    const b = buildings.get(id);
    b.mesh.material.color.copy(COLORS.sel);
    b.label?.classList.add('sel');
  }
}
function setBuildingGhost(on) {
  for (const id of selected) buildings.get(id).mesh.material.opacity = on ? 0.35 : 1;
}

let fly = null;
function flyTo(target, distance) {
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (dir.y < 0.45) { dir.y = 0.45; dir.normalize(); }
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
  c.y = h * 0.4;
  flyTo(c, Math.max(110, r * 2.6 + h * 1.6));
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
function renderList() {
  const q = $('search').value.trim().toLowerCase();
  const items = FACILITIES.filter((f) =>
    (activeCat === 'all' || f.cat === activeCat) &&
    (!q || [f.name, f.building, f.floor, CATEGORIES[f.cat].label, f.note].join(' ').toLowerCase().includes(q))
  );
  if (!items.length) { $('list').innerHTML = '<p class="empty">검색 결과가 없습니다.</p>'; return; }
  const groups = {};
  for (const f of items) (groups[f.cat] ||= []).push(f);
  $('list').innerHTML = Object.entries(groups).map(([cat, fs]) => `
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
  if (it) openFacility(FACILITIES[Number(it.dataset.idx)]);
});

// ---------- 패널: 상세 ----------
function floorOrder(floor) {
  const fi = floorIndex(floor);
  if (fi === 'roof') return 1000;
  if (fi == null) return -1000;
  return fi;
}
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

// 게시물에서 쓰는 건물 이름 (글로벌빌리지 동관/서관은 하나로)
const bkey = (b) => (b.name || '').replace(/ [동서]관$/, '');
let currentKeys = null;
const TYPE_COLOR = { 공지: '#0b4ea2', 공모전: '#d9480f', 광고: '#2b8a3e', 일정: '#7048e8' };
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
    <h3 class="post-title">${esc(p.title)}</h3>
    ${p.body ? `<p class="post-body">${esc(p.body)}</p>` : ''}
    ${p.link ? `<a class="post-link" href="${esc(p.link)}" target="_blank" rel="noopener">자세히 보기 ↗</a>` : ''}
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
    if (currentKeys !== keys) return; // 그 사이 다른 건물을 눌렀으면 무시
    const all = [...new Map(lists.flatMap((l) => l.posts).map((p) => [p.id, p])).values()];
    const n = all.filter((p) => p.type !== '일정');
    const sc = all.filter((p) => p.type === '일정').sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
    news.innerHTML = n.length ? n.map(postHTML).join('') : '<p class="meta">아직 올라온 소식이 없습니다.</p>';
    sched.innerHTML = sc.length ? sc.map((p) => `<div class="cal${p.end && p.end < today ? ' ended' : ''}"><span class="cal-date">${period(p)}</span><span>${esc(p.title)}${p.building === '전체' ? '' : ` <span class="post-all">${esc(p.building)}</span>`}</span></div>`).join('') : '<p class="meta">등록된 일정이 없습니다.</p>';
    $('detail').querySelector('[data-count="news"]').textContent = n.length;
    $('detail').querySelector('[data-count="sched"]').textContent = sc.length;
  } catch (e) {
    news.innerHTML = `<p class="meta">게시물을 불러오지 못했습니다: ${esc(e.message)}<br>지도를 <b>실행.bat</b>으로 열었는지 확인하세요.</p>`;
  }
}

function openBuilding(ids, activeFac = null) {
  setSelected(ids);
  setBuildingGhost(!!activeFac && floorIndex(activeFac.floor) !== 'roof' && floorIndex(activeFac.floor) != null);
  showFloor(activeFac);
  focusBuildings(ids);

  const bs = ids.map((id) => buildings.get(id));
  const title = bs.length > 1 && bs.every((b) => b.name.startsWith('글로벌빌리지'))
    ? '글로벌빌리지 (동관 · 서관)' : bs.map((b) => displayName(b) || '이름 정보 없는 건물').join(' · ');
  const facs = [...new Map(bs.flatMap((b) => b.facilities).map((f) => [f.idx, f])).values()];
  const levelText = bs.map((b) => b.estimated ? '층수 정보 없음 (높이 추정)' : `${b.levels}층`).join(' / ');

  let body = '';
  if (!facs.length) {
    body = '<p class="meta">공식 편의시설 목록에 이 건물의 시설이 없습니다.</p>';
  } else {
    const byFloor = {};
    for (const f of facs) (byFloor[f.floor || ''] ||= []).push(f);
    body = Object.keys(byFloor).sort((a, b) => floorOrder(b) - floorOrder(a)).map((fl) => `
      <div class="floor">
        <div class="floor-label">${fl || '층 정보<br>없음'}</div>
        <div>${byFloor[fl].map((f) => facHTML(f, activeFac && f.idx === activeFac.idx)).join('')}</div>
      </div>`).join('');
  }
  // 학사 정보: 소식(공지·공모전·광고) · 일정 = 서버 게시물, 강의 = 예시 데이터
  const courses = [];
  for (const b of bs) { const a = ACADEMIC[b.name] || ACADEMIC[bkey(b)]; if (a && !courses.includes(a.courses[0])) courses.push(...a.courses); }
  const keys = [...new Set(bs.map(bkey).filter(Boolean))];
  const acadHTML = `
    <div class="acad">
      <div class="acad-tabs" role="tablist">
        <button type="button" data-tab="news" aria-selected="true">소식 <b data-count="news"></b></button>
        <button type="button" data-tab="sched" aria-selected="false">일정 <b data-count="sched"></b></button>
        <button type="button" data-tab="course" aria-selected="false">강의 <b>${courses.length}</b></button>
        <button type="button" data-tab="fac" aria-selected="false">편의시설 <b>${facs.length}</b></button>
      </div>
      <div class="acad-pane" data-pane="news"><p class="meta">불러오는 중…</p></div>
      <div class="acad-pane" data-pane="sched" hidden></div>
      <div class="acad-pane" data-pane="course" hidden>
        ${courses.length ? courses.map((c) => `<div class="crs"><div class="crs-name">${esc(c.name)}</div><div class="crs-info">${esc(c.room)} · ${esc(c.time)}교시</div></div>`).join('') : '<p class="meta">이 건물에서 열리는 강의가 없습니다.</p>'}
        <p class="meta sample">※ 강의는 예시 데이터입니다.</p>
      </div>
      <div class="acad-pane" data-pane="fac" hidden>${body}</div>
    </div>`;
  showDetail(`
    <h2>${esc(title)}</h2>
    <p class="meta">${levelText}${facs.length ? ` · 편의시설 ${facs.length}곳` : ''}</p>
    ${acadHTML}
  `);
  currentKeys = keys;
  loadPosts(keys);
  if (activeFac) switchTab('fac');
}

function openFacility(f) {
  history.replaceState(null, '', `#f=${f.idx}`);
  if (f.ids.length) { openBuilding(f.ids, f); return; }
  setSelected([]);
  showFloor(null);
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
  const ab = e.target.closest('[data-auth]');
  if (ab) { openAuth(ab.dataset.auth); return; }
  const tb = e.target.closest('.acad-tabs button');
  if (tb) { switchTab(tb.dataset.tab); return; }
  const el = e.target.closest('.fac');
  if (!el || e.target.closest('a')) return;
  const f = FACILITIES[Number(el.dataset.idx)];
  if (f.ids.length) openBuilding(f.ids, f);
});
$('backBtn').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname);
  $('detailView').hidden = true;
  $('listView').hidden = false;
  currentKeys = null;
  setSelected([]);
  showFloor(null);
});

// ---------- 툴바 ----------
$('resetView').addEventListener('click', () => flyHome(false));
$('topView').addEventListener('click', () => flyHome(true));
$('toggleLabels').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', String(on));
  labelRenderer.domElement.classList.toggle('labels-off', !on);
});
$('sourceNote').innerHTML = `편의시설: <a href="${SOURCE.url}" target="_blank" rel="noopener">동서대학교 홈페이지 편의복지시설</a> (${SOURCE.checked} 확인). ${SOURCE.note}`;

// ---------- 마우스 ----------
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
const tooltip = $('tooltip');
let downAt = null;
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? buildings.get(hit.object.userData.bid) : null;
}
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; fly = null; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const b = pick(e);
  if (b) {
    const gv = b.name.startsWith('글로벌빌리지') ? BUILDING_LINKS['글로벌빌리지'] : [b.id];
    openBuilding(gv);
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) { tooltip.hidden = true; return; }
  const b = pick(e);
  renderer.domElement.style.cursor = b ? 'pointer' : '';
  if (b && (b.name || b.campus)) {
    const r = renderer.domElement.getBoundingClientRect();
    tooltip.textContent = `${displayName(b) || '이름 정보 없는 건물'}${b.facilities.length ? ` · 시설 ${b.facilities.length}` : ''}`;
    tooltip.style.left = `${e.clientX - r.left}px`;
    tooltip.style.top = `${e.clientY - r.top}px`;
    tooltip.hidden = false;
  } else tooltip.hidden = true;
});
renderer.domElement.addEventListener('pointerleave', () => { tooltip.hidden = true; });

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

// ---------- 회원 ----------
onUser((u) => {
  const box = $('userBox');
  box.innerHTML = u
    ? `<span class="who">${esc(u.name)}님</span><a class="btn-ghost sm" href="admin.html">관리자</a><button type="button" class="btn-ghost sm" data-act="logout">로그아웃</button>`
    : '<a class="btn-ghost sm" href="admin.html">관리자</a><button type="button" class="btn-ghost sm" data-act="login">로그인</button><button type="button" class="btn-primary sm" data-act="signup">회원가입</button>';
  if (currentKeys) loadPosts(currentKeys);
});
$('userBox').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'logout') logout(); else openAuth(b.dataset.act);
});
loadUser();
$('loading').classList.add('done');

// 링크로 특정 시설 열기 (#f=번호)
const linked = location.hash.match(/^#f=(\d+)$/);
if (linked && FACILITIES[Number(linked[1])]) openFacility(FACILITIES[Number(linked[1])]);
