// 서버 없이 돌아가는 모드 (GitHub Pages 등 정적 호스팅용)
// server.py 와 같은 주소(/api/...)를 브라우저 안에서 흉내 냄.
//  - 게시물: data/posts.json (서버 DB를 내보낸 것) + 이 브라우저에서 관리자가 올린 글
//  - 회원 · 포트폴리오: 이 브라우저(localStorage)에만 저장
const K = { users: 'dsu.users', posts: 'dsu.posts.extra', deleted: 'dsu.posts.deleted', pf: 'dsu.pf.' };
const TYPES = ['공지', '공모전', '활동', '광고', '일정'];

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { throw new Error('브라우저 저장 공간이 부족합니다 (이미지를 줄여보세요)'); }
};
const now = () => Math.floor(Date.now() / 1000);
const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };

async function hash(pw, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pw}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function users() {
  const u = load(K.users, {});
  if (!u.admin) { // 관리자 계정 (서버판과 같은 admin / 1234)
    u.admin = { id: 'admin', name: '관리자', dept: '', role: 'admin', salt: 'dsu', pw: await hash('1234', 'dsu') };
    save(K.users, u);
  }
  return u;
}
const pub = (u) => ({ id: u.id, name: u.name, dept: u.dept, role: u.role });

let basePosts = null;
async function allPosts() {
  if (!basePosts) {
    try { basePosts = (await (await fetch('data/posts.json')).json()).posts; } catch (e) { basePosts = []; }
  }
  const del = new Set(load(K.deleted, []));
  return [...load(K.posts, []), ...basePosts].filter((p) => !del.has(p.id));
}

export async function localApi(path, { method, body, token } = {}) {
  method ||= body ? 'POST' : 'GET';
  const url = new URL(path, location.href);
  const p = url.pathname.replace(/^.*\/api\//, '/api/');
  const us = await users();
  const me = token && token.startsWith('local:') && us[token.slice(6)] ? pub(us[token.slice(6)]) : null;
  const d = body || {};

  if (p === '/api/me') return { user: me };
  if (p === '/api/posts' && method === 'GET') {
    const b = url.searchParams.get('building');
    const ps = (await allPosts()).filter((x) => !b || x.building === b || x.building === '전체');
    return { posts: ps.sort((a, c) => c.created - a.created) };
  }
  if (p === '/api/counts') {
    const c = {};
    for (const x of await allPosts()) c[x.building] = (c[x.building] || 0) + 1;
    return c;
  }
  if (p === '/api/signup') {
    const id = (d.id || '').trim(), name = (d.name || '').trim();
    if (!/^[A-Za-z0-9_]{4,20}$/.test(id)) fail('아이디는 영문/숫자 4~20자로 입력하세요');
    if ((d.password || '').length < 6) fail('비밀번호는 6자 이상이어야 합니다');
    if (!name) fail('이름을 입력하세요');
    if (us[id]) fail('이미 있는 아이디입니다');
    const salt = Math.random().toString(36).slice(2);
    us[id] = { id, name: name.slice(0, 20), dept: (d.dept || '').trim().slice(0, 30), role: 'student', salt, pw: await hash(d.password, salt) };
    save(K.users, us);
    return { token: `local:${id}`, user: pub(us[id]) };
  }
  if (p === '/api/login') {
    const u = us[(d.id || '').trim()];
    if (!u || u.pw !== await hash(d.password || '', u.salt)) fail('아이디 또는 비밀번호가 틀렸습니다', 401);
    return { token: `local:${u.id}`, user: pub(u) };
  }
  if (p === '/api/logout') return { ok: true };

  if (p === '/api/posts' && method === 'POST') {
    if (!me || me.role !== 'admin') fail('관리자만 올릴 수 있습니다', 403);
    if (!d.title || !TYPES.includes(d.type) || !d.building) fail('건물, 종류, 제목은 꼭 입력하세요');
    let link = (d.link || '').trim();
    if (link && !/^https?:\/\//.test(link)) link = `https://${link}`;
    const extra = load(K.posts, []);
    const post = { id: -(Date.now()), building: d.building, type: d.type, title: d.title.slice(0, 100), body: (d.body || '').slice(0, 2000),
      start: d.start || '', end: d.end || '', link, image: d.image || null, author: me.id, created: now() };
    save(K.posts, [post, ...extra]);
    return { ok: true, id: post.id };
  }
  let m = p.match(/^\/api\/posts\/(-?\d+)$/);
  if (m && method === 'DELETE') {
    if (!me || me.role !== 'admin') fail('관리자만 지울 수 있습니다', 403);
    const id = Number(m[1]);
    save(K.posts, load(K.posts, []).filter((x) => x.id !== id));
    save(K.deleted, [...new Set([...load(K.deleted, []), id])]);
    return { ok: true };
  }

  // ---------- 포트폴리오 ----------
  if (p.startsWith('/api/portfolio') && !me) fail('로그인이 필요합니다', 401);
  const pfKey = me ? K.pf + me.id : '';
  if (p === '/api/portfolio' && method === 'GET') {
    const items = load(pfKey, []).sort((a, b) => (b.start || '').localeCompare(a.start || '') || b.id - a.id);
    return { items, user: me };
  }
  if (p === '/api/portfolio' && method === 'POST') {
    const items = load(pfKey, []);
    let item;
    if (d.post_id) {
      const old = items.find((x) => x.post_id === d.post_id);
      if (old) return { ok: true, id: old.id };
      const post = (await allPosts()).find((x) => x.id === d.post_id);
      if (!post) fail('없는 게시물입니다', 404);
      item = { post_id: post.id, title: post.title, type: post.type, building: post.building, start: post.start, end: post.end, link: post.link };
    } else {
      if (!(d.title || '').trim()) fail('활동 이름을 입력하세요');
      let link = (d.link || '').trim();
      if (link && !/^https?:\/\//.test(link)) link = `https://${link}`;
      item = { post_id: null, title: d.title.trim().slice(0, 100), type: d.type || '활동', building: d.building || '', start: d.start || '', end: d.end || '', link };
    }
    item = { id: Date.now(), note: d.note || '', result: '', created: now(), updated: now(), ...item };
    save(pfKey, [...items, item]);
    return { ok: true, id: item.id };
  }
  m = p.match(/^\/api\/portfolio\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    const items = load(pfKey, []);
    if (method === 'DELETE') { save(pfKey, items.filter((x) => x.id !== id)); return { ok: true }; }
    const it = items.find((x) => x.id === id);
    if (!it) fail('없는 항목입니다', 404);
    Object.assign(it, { note: (d.note || '').slice(0, 3000), result: (d.result || '').slice(0, 200), updated: now() });
    save(pfKey, items);
    return { ok: true };
  }
  fail('not found', 404);
}
