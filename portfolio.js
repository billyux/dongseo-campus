import { api, onUser, loadUser, logout, openAuth, esc } from './auth.js?v=20261209';

const $ = (id) => document.getElementById(id);
const TYPE_COLOR = { 공지: '#4dabf7', 공모전: '#ff8a1f', 활동: '#ffd43b', 광고: '#51cf66', 봉사: '#63e6be', 자격증: '#b197fc', 기타: '#adb5bd' };
const period = (x) => x.start ? (x.end && x.end !== x.start ? `${x.start} ~ ${x.end}` : x.start) : (x.end ? `~ ${x.end}` : '');
let items = [];

function itemHTML(x) {
  const where = [x.building && x.building !== '전체' ? x.building : x.building === '전체' ? '캠퍼스 전체' : '', period(x)].filter(Boolean).join(' · ');
  return `<article class="pf-item" id="${x.post_id ? `p${x.post_id}` : `i${x.id}`}" data-id="${x.id}">
    <div>
      <span class="post-tag" style="--c:${TYPE_COLOR[x.type] || '#adb5bd'}">${esc(x.type || '활동')}</span>
      <div class="pf-title">${esc(x.title)}</div>
      ${where ? `<div class="pf-where">${esc(where)}</div>` : ''}
    </div>
    <div class="pf-note">
      <textarea data-f="note" maxlength="3000" placeholder="내가 맡은 역할, 한 일, 배운 점을 적어보세요&#10;예: 팀장으로 기획·발표 담당, 앱 프로토타입 제작">${esc(x.note)}</textarea>
      <input data-f="result" maxlength="200" placeholder="결과 (예: 우수상, 수료, 본선 진출)" value="${esc(x.result)}">
      <div class="print-text">${esc(x.note)}${x.result ? `\n결과: ${esc(x.result)}` : ''}</div>
      <div class="saved"></div>
    </div>
    <div class="pf-link">
      ${x.link ? `<a class="btn-ghost sm" href="${esc(x.link)}" target="_blank" rel="noopener">공모 링크 ↗</a><span class="print-url">${esc(x.link)}</span>` : '<span class="nolink">링크 없음</span>'}
      <button type="button" class="pf-del" data-del="${x.id}">포트폴리오에서 빼기</button>
    </div>
  </article>`;
}

function render() {
  const count = (t) => items.filter((x) => x.type === t).length;
  $('pfStats').innerHTML = [
    ['전체', items.length], ['공모전', count('공모전')], ['활동', items.length - count('공모전')],
    ['수상·결과', items.filter((x) => x.result).length],
  ].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('');
  $('pfList').innerHTML = items.length ? items.map(itemHTML).join('')
    : `<div class="pf-empty">아직 담은 활동이 없어요.<br><br><a href="./">지도</a>에서 건물을 눌러 <b>소식</b> 탭의 공모전·활동에 <b>+ 참여</b>를 누르면 여기에 들어와요.</div>`;
  // 지도에서 '참여함'을 눌러 들어왔으면 그 항목으로 이동
  const target = location.hash && document.querySelector(location.hash.replace(/[^#\w]/g, ''));
  if (target) {
    target.scrollIntoView({ block: 'center' });
    target.classList.add('flash');
    target.querySelector('textarea')?.focus({ preventScroll: true });
  }
}

async function load() {
  const r = await api('/api/portfolio');
  items = r.items;
  $('pfName').textContent = `${r.user.name}의 포트폴리오`;
  $('pfDept').textContent = [r.user.dept, `@${r.user.id}`].filter(Boolean).join(' · ');
  render();
}

// 자동 저장 (입력을 멈추고 0.7초 뒤)
const timers = new Map();
$('pfList').addEventListener('input', (e) => {
  const card = e.target.closest('.pf-item');
  if (!card || !e.target.dataset.f) return;
  const id = Number(card.dataset.id);
  const s = card.querySelector('.saved');
  s.textContent = '저장 중…'; s.className = 'saved';
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(async () => {
    const note = card.querySelector('[data-f=note]').value, result = card.querySelector('[data-f=result]').value;
    try {
      await api(`/api/portfolio/${id}`, { body: { note, result } });
      Object.assign(items.find((x) => x.id === id), { note, result });
      card.querySelector('.print-text').textContent = note + (result ? `\n결과: ${result}` : '');
      s.textContent = '✓ 저장됨'; s.className = 'saved ok';
    } catch (ex) { s.textContent = `저장 실패: ${ex.message}`; }
  }, 700));
});
$('pfList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-del]');
  if (!b || !confirm('포트폴리오에서 뺄까요? 적어둔 내용도 지워집니다.')) return;
  await api(`/api/portfolio/${b.dataset.del}`, { method: 'DELETE' });
  items = items.filter((x) => x.id !== Number(b.dataset.del));
  render();
});

$('addForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try {
    await api('/api/portfolio', { body: f });
    e.target.reset();
    $('addErr').textContent = '';
    $('addBox').open = false;
    await load();
  } catch (ex) { $('addErr').textContent = ex.message; }
};
$('printBtn').onclick = () => window.print();
document.addEventListener('click', (e) => { const a = e.target.closest('[data-auth]'); if (a) openAuth(a.dataset.auth); });
$('userBox').addEventListener('click', (e) => { if (e.target.closest('[data-act=logout]')) logout(); });

onUser((u) => {
  $('pfMain').hidden = !u;
  $('locked').hidden = !!u;
  $('locked').style.display = u ? 'none' : '';   // 로그인하면 안내 상자 숨김 (CSS 캐시와 상관없이)
  $('pfMain').style.display = u ? '' : 'none';
  $('userBox').innerHTML = u ? `<span class="who">${esc(u.name)}님</span><button type="button" class="btn-ghost sm" data-act="logout">로그아웃</button>` : '';
  if (u) load();
});
await loadUser();
