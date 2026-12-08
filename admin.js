import { api, onUser, loadUser, logout, openAuth, esc } from './auth.js?v=20261209';

const $ = (id) => document.getElementById(id);
const ALL = '전체';
const TYPE_COLOR = { 공지: '#4dabf7', 공모전: '#ff8a1f', 활동: '#ffd43b', 광고: '#51cf66', 일정: '#b197fc' };
const bkey = (name) => (name || '').replace(/ [동서]관$/, '');
const today = new Date().toISOString().slice(0, 10);
let selected = null;
let counts = {};

// ---------- 지도 (위에서 본 2D) ----------
const data = await (await fetch('data/campus.json')).json();
const blds = data.buildings.filter((b) => b.campus && b.name);
const svg = $('map');
{
  const xs = [], zs = [];
  for (const [x, z] of data.campus) { xs.push(x); zs.push(z); }
  for (const b of blds) for (const [x, z] of b.pts) { xs.push(x); zs.push(z); }
  const pad = 20, minX = Math.min(...xs) - pad, minZ = Math.min(...zs) - pad;
  svg.setAttribute('viewBox', `${minX} ${minZ} ${Math.max(...xs) + pad - minX} ${Math.max(...zs) + pad - minZ}`);
}
const poly = (pts) => pts.map(([x, z]) => `${x},${z}`).join(' ');
const center = (pts) => pts.reduce((a, [x, z]) => [a[0] + x / pts.length, a[1] + z / pts.length], [0, 0]);
svg.innerHTML = `<polygon class="campus" points="${poly(data.campus)}"/>` +
  blds.map((b) => `<polygon class="b" data-key="${esc(bkey(b.name))}" points="${poly(b.pts)}"><title>${esc(b.name)}</title></polygon>`).join('') +
  // 같은 이름(글로벌빌리지 동·서관)은 라벨 한 번만
  [...new Map(blds.map((b) => [bkey(b.name), b])).values()].map((b) => {
    const pts = blds.filter((o) => bkey(o.name) === bkey(b.name)).flatMap((o) => o.pts);
    const [cx, cz] = center(pts);
    return `<text class="bl" data-key="${esc(bkey(b.name))}" x="${cx}" y="${cz + 3}">${esc(bkey(b.name))}</text>`;
  }).join('');
svg.addEventListener('click', (e) => {
  const p = e.target.closest('.b');
  if (p) select(p.dataset.key);
});
$('allBtn').onclick = () => select(ALL);

function paintMap() {
  for (const p of svg.querySelectorAll('.b')) {
    p.classList.toggle('has', !!counts[p.dataset.key]);
    p.classList.toggle('sel', p.dataset.key === selected);
  }
  for (const t of svg.querySelectorAll('.bl')) {
    const n = counts[t.dataset.key];
    t.innerHTML = `${esc(t.dataset.key)}${n ? ` <tspan class="n">${n}</tspan>` : ''}`;
  }
  $('allBtn').className = selected === ALL ? 'btn-primary sm' : 'btn-ghost sm';
  $('allBtn').textContent = `캠퍼스 전체에 올리기${counts[ALL] ? ` (${counts[ALL]})` : ''}`;
}
async function loadCounts() {
  counts = await api('/api/counts');
  paintMap();
}

// ---------- 건물 선택 / 게시물 ----------
async function select(key) {
  selected = key;
  paintMap();
  $('bTitle').textContent = key === ALL ? '캠퍼스 전체 (모든 건물에 표시)' : key;
  $('postForm').hidden = false;
  $('listTitle').hidden = false;
  $('formErr').textContent = '';
  await renderPosts();
}
const period = (p) => p.start ? (p.end && p.end !== p.start ? `${p.start} ~ ${p.end}` : p.start) : '';
async function renderPosts() {
  const { posts } = await api(`/api/posts?building=${encodeURIComponent(selected)}`);
  const mine = posts.filter((p) => p.building === selected);
  $('posts').innerHTML = mine.length ? mine.map((p) => `
    <article class="post${p.end && p.end < today ? ' ended' : ''}">
      ${p.image ? `<img class="post-img" src="${esc(p.image)}" alt="">` : ''}
      <div class="post-top"><span class="post-tag" style="--c:${TYPE_COLOR[p.type]}">${esc(p.type)}</span>
        <span class="post-date">${period(p)}${p.end && p.end < today ? ' · 마감' : ''}</span></div>
      <h3 class="post-title">${esc(p.title)}</h3>
      ${p.body ? `<p class="post-body">${esc(p.body)}</p>` : ''}
      ${p.link ? `<a class="post-link" href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.link)}</a>` : ''}
      <div><button type="button" class="del" data-id="${p.id}">삭제</button></div>
    </article>`).join('') : '<p class="meta">아직 올린 게시물이 없습니다.</p>';
}
$('posts').addEventListener('click', async (e) => {
  const b = e.target.closest('.del');
  if (!b || !confirm('이 게시물을 삭제할까요?')) return;
  await api(`/api/posts/${b.dataset.id}`, { method: 'DELETE' });
  await Promise.all([renderPosts(), loadCounts()]);
});

// ---------- 올리기 ----------
const form = $('postForm');
let imageData = null;
form.image.onchange = () => {
  const f = form.image.files[0];
  imageData = null;
  $('preview').hidden = true;
  if (!f) return;
  if (f.size > 3 * 1024 * 1024) { $('formErr').textContent = '이미지는 3MB 이하만 됩니다'; form.image.value = ''; return; }
  const r = new FileReader();
  r.onload = () => { imageData = r.result; $('preview').src = imageData; $('preview').hidden = false; };
  r.readAsDataURL(f);
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form));
  delete f.image;
  if (f.start && f.end && f.end < f.start) { $('formErr').textContent = '종료일이 시작일보다 빠릅니다'; return; }
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  try {
    await api('/api/posts', { body: { ...f, building: selected, image: imageData } });
    form.reset(); imageData = null; $('preview').hidden = true; $('formErr').textContent = '';
    await Promise.all([renderPosts(), loadCounts()]);
  } catch (ex) {
    $('formErr').textContent = ex.message;
  } finally { btn.disabled = false; }
};

// ---------- 로그인 ----------
$('loginBtn').onclick = () => openAuth('login');
$('userBox').addEventListener('click', (e) => { if (e.target.closest('[data-act=logout]')) logout(); });
onUser((u) => {
  const ok = u && u.role === 'admin';
  $('adminMain').hidden = !ok;
  $('locked').hidden = ok;
  $('locked').style.display = ok ? 'none' : '';
  $('adminMain').style.display = ok ? '' : 'none';
  $('lockMsg').textContent = u ? `${u.name}님은 관리자가 아닙니다. 관리자 계정으로 로그인하세요.` : '관리자 계정으로 로그인하세요.';
  $('userBox').innerHTML = u ? `<span class="who">${esc(u.name)}님</span><button type="button" class="btn-ghost sm" data-act="logout">로그아웃</button>` : '';
  if (ok) loadCounts();
});
await loadUser();
