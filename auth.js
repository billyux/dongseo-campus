// 로그인 · 회원가입 (지도와 관리자 페이지가 같이 씀)
const KEY = 'dsuToken';
let token = null;
try { token = localStorage.getItem(KEY); } catch (e) {}
let user = null;
const listeners = [];

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) throw new Error(data.error || `서버 오류 (${res.status})`);
  return data;
}

export const getUser = () => user;
export function onUser(fn) { listeners.push(fn); fn(user); }
function setUser(u, t) {
  user = u;
  if (t !== undefined) { token = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch (e) {} }
  listeners.forEach((fn) => fn(user));
}

export async function loadUser() {
  if (!token) return setUser(null);
  try { setUser((await api('/api/me')).user); } catch (e) { setUser(null); }
  if (!user) setUser(null, null);
}
export async function logout() {
  try { await api('/api/logout', { body: {} }); } catch (e) {}
  setUser(null, null);
}

// ---------- 로그인/회원가입 창 ----------
const modal = document.createElement('div');
modal.className = 'auth-modal';
modal.hidden = true;
modal.innerHTML = `
  <form class="auth-box" novalidate>
    <button type="button" class="auth-x" aria-label="닫기">×</button>
    <div class="auth-tabs">
      <button type="button" data-mode="login">로그인</button>
      <button type="button" data-mode="signup">회원가입</button>
    </div>
    <label>아이디<input name="id" autocomplete="username" required></label>
    <label>비밀번호<input name="password" type="password" autocomplete="current-password" required></label>
    <div class="signup-only">
      <label>비밀번호 확인<input name="password2" type="password" autocomplete="new-password"></label>
      <label>이름<input name="name" autocomplete="name"></label>
      <label>학과 <span class="opt">(선택)</span><input name="dept" placeholder="예: 컴퓨터공학과"></label>
    </div>
    <p class="auth-err" role="alert"></p>
    <button type="submit" class="auth-submit">로그인</button>
  </form>`;
document.body.appendChild(modal);
const form = modal.querySelector('form');
let mode = 'login';
function setMode(m) {
  mode = m;
  modal.querySelectorAll('.auth-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  modal.querySelector('.signup-only').hidden = m !== 'signup';
  form.querySelector('.auth-submit').textContent = m === 'signup' ? '가입하기' : '로그인';
  form.password.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  form.querySelector('.auth-err').textContent = '';
}
export function openAuth(m = 'login') {
  setMode(m);
  modal.hidden = false;
  form.id.focus();
}
const close = () => { modal.hidden = true; form.reset(); };
modal.querySelector('.auth-x').onclick = close;
modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });
modal.querySelector('.auth-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); };
form.onsubmit = async (e) => {
  e.preventDefault();
  const err = form.querySelector('.auth-err');
  const f = Object.fromEntries(new FormData(form));
  if (mode === 'signup' && f.password !== f.password2) { err.textContent = '비밀번호 확인이 일치하지 않습니다'; return; }
  const btn = form.querySelector('.auth-submit');
  btn.disabled = true;
  try {
    const r = await api(mode === 'signup' ? '/api/signup' : '/api/login', { body: f });
    setUser(r.user, r.token);
    close();
  } catch (ex) {
    err.textContent = ex.message;
  } finally { btn.disabled = false; }
};
