# 동서대 캠퍼스 3D 안내 서버 (파이썬 기본 기능만 사용, 설치할 것 없음)
#  - 정적 파일(index.html, admin.html ...) 제공
#  - 회원가입 / 로그인 (비밀번호는 PBKDF2 해시로 저장)
#  - 건물별 게시물(공지 · 공모전 · 광고 · 일정) 올리기/보기/지우기 — 올리기/지우기는 관리자만
# 실행: python server.py  →  http://localhost:8123/  (관리자: /admin.html)
import base64, hashlib, hmac, json, os, re, secrets, sqlite3, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parent
DB_DIR = ROOT / 'db'
UPLOADS = ROOT / 'uploads'
PORT = 8123
TYPES = ('공지', '공모전', '활동', '광고', '일정')
ALL = '전체'  # 모든 건물에 보이는 게시물
MAX_IMAGE = 3 * 1024 * 1024

DB_DIR.mkdir(exist_ok=True)
UPLOADS.mkdir(exist_ok=True)


def db():
    c = sqlite3.connect(DB_DIR / 'app.db')
    c.row_factory = sqlite3.Row
    return c


def hash_pw(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt, hashlib.pbkdf2_hmac('sha256', pw.encode(), salt.encode(), 200_000).hex()


def init():
    with db() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, dept TEXT, salt TEXT NOT NULL,
            pw TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student', created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, building TEXT NOT NULL, type TEXT NOT NULL,
            title TEXT NOT NULL, body TEXT, start TEXT, end TEXT, link TEXT, image TEXT, author TEXT, created INTEGER NOT NULL);
        -- 포트폴리오: 참여한 게시물(제목·링크 등은 글이 지워져도 남도록 복사해 둠) + 내가 한 일
        CREATE TABLE IF NOT EXISTS portfolio (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, post_id INTEGER,
            title TEXT NOT NULL, type TEXT, building TEXT, start TEXT, end TEXT, link TEXT,
            note TEXT DEFAULT '', result TEXT DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL,
            UNIQUE(user_id, post_id));
        ''')
        if not c.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            salt, pw = hash_pw('1234')
            c.execute("INSERT INTO users VALUES ('admin','관리자','',?,?,'admin',?)", (salt, pw, int(time.time())))
            print('  관리자 계정 생성: admin / 1234')
        if not c.execute('SELECT 1 FROM posts').fetchone():
            now = int(time.time())
            seed = [  # 동서대 학사일정 (홈페이지 캠퍼스일정, 2026-12 확인)
                (ALL, '일정', '보강주간', '', '2026-12-08', '2026-12-14'),
                (ALL, '일정', '2026-2학기 기말고사', '', '2026-12-15', '2026-12-21'),
                (ALL, '일정', '2026-2학기 성적입력기간', '', '2026-12-15', '2026-12-24'),
                (ALL, '일정', '2026-2학기 종강', '', '2026-12-21', '2026-12-21'),
                (ALL, '일정', '동계 계절학기 개강', '', '2026-12-22', '2026-12-22'),
                (ALL, '일정', '2026-2학기 성적정정기간', '', '2026-12-28', '2026-12-29'),
                (ALL, '일정', '전과신청기간', '', '2027-01-11', '2027-01-12'),
                (ALL, '일정', '부/복수전공 신청기간', '', '2027-01-11', '2027-01-15'),
                (ALL, '일정', '2027-1학기 예비수강신청기간', '', '2027-02-04', '2027-02-05'),
                (ALL, '일정', '제32회 학위수여식', '', '2027-02-12', '2027-02-12'),
                (ALL, '일정', '2027-1학기 수강신청기간', '', '2027-02-17', '2027-02-19'),
                (ALL, '일정', '2027-1학기 등록금 납부', '', '2027-02-19', '2027-02-24'),
                (ALL, '일정', '제36회 입학식', '', '2027-02-24', '2027-02-24'),
            ]
            c.executemany('INSERT INTO posts (building,type,title,body,start,end,author,created) VALUES (?,?,?,?,?,?,?,?)',
                          [(*s, 'admin', now - i) for i, s in enumerate(seed)])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, fmt, *args):
        if '/api/' in (args[0] if args else ''):
            super().log_message(fmt, *args)

    # ---------- 공통 ----------
    def send_json(self, data, status=200):
        b = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(b)

    def err(self, msg, status=400):
        self.send_json({'error': msg}, status)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_IMAGE * 2:
            raise ValueError('요청이 너무 큽니다')
        return json.loads(self.rfile.read(n) or b'{}')

    def user(self):
        h = self.headers.get('Authorization', '')
        if not h.startswith('Bearer '):
            return None
        with db() as c:
            r = c.execute('SELECT u.id,u.name,u.dept,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?',
                          (h[7:],)).fetchone()
        return dict(r) if r else None

    # ---------- 라우팅 ----------
    def do_GET(self):
        u = urlparse(self.path)
        p = u.path
        # db 폴더와 파이썬 파일은 밖으로 내보내지 않음
        if p.startswith('/db') or p.endswith('.py'):
            return self.err('not found', 404)
        if p == '/api/me':
            return self.send_json({'user': self.user()})
        if p == '/api/posts':
            q = parse_qs(u.query)
            b = (q.get('building') or [''])[0]
            with db() as c:
                if b:
                    rows = c.execute('SELECT * FROM posts WHERE building IN (?,?) ORDER BY created DESC', (b, ALL)).fetchall()
                else:
                    rows = c.execute('SELECT * FROM posts ORDER BY created DESC').fetchall()
            return self.send_json({'posts': [dict(r) for r in rows]})
        if p == '/api/portfolio':
            me = self.user()
            if not me:
                return self.err('로그인이 필요합니다', 401)
            with db() as c:
                rows = c.execute("SELECT * FROM portfolio WHERE user_id=? ORDER BY COALESCE(NULLIF(start,''), date(created,'unixepoch')) DESC, id DESC",
                                 (me['id'],)).fetchall()
            return self.send_json({'items': [dict(r) for r in rows], 'user': me})
        if p == '/api/counts':
            with db() as c:
                rows = c.execute('SELECT building, COUNT(*) n FROM posts GROUP BY building').fetchall()
            return self.send_json({r['building']: r['n'] for r in rows})
        if p.startswith('/api/'):
            return self.err('not found', 404)
        return super().do_GET()

    def do_POST(self):
        p = urlparse(self.path).path
        try:
            d = self.body()
        except Exception as e:
            return self.err(str(e) or '잘못된 요청')
        if p == '/api/signup':
            uid, pw, name = (d.get('id') or '').strip(), d.get('password') or '', (d.get('name') or '').strip()
            if not re.fullmatch(r'[A-Za-z0-9_]{4,20}', uid):
                return self.err('아이디는 영문/숫자 4~20자로 입력하세요')
            if len(pw) < 6:
                return self.err('비밀번호는 6자 이상이어야 합니다')
            if not name:
                return self.err('이름을 입력하세요')
            salt, h = hash_pw(pw)
            try:
                with db() as c:
                    c.execute("INSERT INTO users VALUES (?,?,?,?,?,'student',?)",
                              (uid, name[:20], (d.get('dept') or '').strip()[:30], salt, h, int(time.time())))
            except sqlite3.IntegrityError:
                return self.err('이미 있는 아이디입니다')
            return self.login(uid, pw)
        if p == '/api/login':
            return self.login((d.get('id') or '').strip(), d.get('password') or '')
        if p == '/api/logout':
            h = self.headers.get('Authorization', '')
            with db() as c:
                c.execute('DELETE FROM sessions WHERE token=?', (h[7:],))
            return self.send_json({'ok': True})
        if p == '/api/password':
            me = self.user()
            if not me:
                return self.err('로그인이 필요합니다', 401)
            with db() as c:
                r = c.execute('SELECT salt,pw FROM users WHERE id=?', (me['id'],)).fetchone()
                if not hmac.compare_digest(hash_pw(d.get('old') or '', r['salt'])[1], r['pw']):
                    return self.err('현재 비밀번호가 틀렸습니다')
                if len(d.get('new') or '') < 6:
                    return self.err('새 비밀번호는 6자 이상이어야 합니다')
                salt, h = hash_pw(d['new'])
                c.execute('UPDATE users SET salt=?, pw=? WHERE id=?', (salt, h, me['id']))
            return self.send_json({'ok': True})
        if p == '/api/portfolio':
            me = self.user()
            if not me:
                return self.err('로그인이 필요합니다', 401)
            now = int(time.time())
            with db() as c:
                if d.get('post_id'):  # 게시물에서 '참여' 누름
                    post = c.execute('SELECT * FROM posts WHERE id=?', (d['post_id'],)).fetchone()
                    if not post:
                        return self.err('없는 게시물입니다', 404)
                    old = c.execute('SELECT id FROM portfolio WHERE user_id=? AND post_id=?', (me['id'], post['id'])).fetchone()
                    if old:
                        return self.send_json({'ok': True, 'id': old['id']})
                    cur = c.execute('INSERT INTO portfolio (user_id,post_id,title,type,building,start,end,link,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?)',
                                    (me['id'], post['id'], post['title'], post['type'], post['building'], post['start'], post['end'], post['link'], now, now))
                else:  # 직접 추가 (게시판에 없던 활동)
                    title = (d.get('title') or '').strip()
                    if not title:
                        return self.err('활동 이름을 입력하세요')
                    link = (d.get('link') or '').strip()
                    if link and not re.match(r'https?://', link):
                        link = 'https://' + link
                    cur = c.execute('INSERT INTO portfolio (user_id,title,type,building,start,end,link,note,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?)',
                                    (me['id'], title[:100], (d.get('type') or '활동')[:10], (d.get('building') or '')[:30], d.get('start') or '', d.get('end') or '',
                                     link[:300], (d.get('note') or '')[:3000], now, now))
            return self.send_json({'ok': True, 'id': cur.lastrowid})
        m = re.fullmatch(r'/api/portfolio/(\d+)', p)
        if m:  # 내가 한 일 / 결과 저장
            me = self.user()
            if not me:
                return self.err('로그인이 필요합니다', 401)
            with db() as c:
                n = c.execute('UPDATE portfolio SET note=?, result=?, updated=? WHERE id=? AND user_id=?',
                              ((d.get('note') or '')[:3000], (d.get('result') or '')[:200], int(time.time()), m.group(1), me['id'])).rowcount
            return self.send_json({'ok': True}) if n else self.err('없는 항목입니다', 404)
        if p == '/api/posts':
            me = self.user()
            if not me or me['role'] != 'admin':
                return self.err('관리자만 올릴 수 있습니다', 403)
            title, typ, building = (d.get('title') or '').strip(), d.get('type'), (d.get('building') or '').strip()
            if not title or typ not in TYPES or not building:
                return self.err('건물, 종류, 제목은 꼭 입력하세요')
            image = None
            if d.get('image'):
                m = re.match(r'data:image/(png|jpeg|gif|webp);base64,(.+)', d['image'])
                if not m:
                    return self.err('이미지는 png/jpg/gif/webp만 됩니다')
                raw = base64.b64decode(m.group(2))
                if len(raw) > MAX_IMAGE:
                    return self.err('이미지는 3MB 이하만 됩니다')
                name = f'{int(time.time())}_{secrets.token_hex(4)}.{"jpg" if m.group(1) == "jpeg" else m.group(1)}'
                (UPLOADS / name).write_bytes(raw)
                image = f'uploads/{name}'
            link = (d.get('link') or '').strip()
            if link and not re.match(r'https?://', link):
                link = 'https://' + link
            with db() as c:
                cur = c.execute('INSERT INTO posts (building,type,title,body,start,end,link,image,author,created) VALUES (?,?,?,?,?,?,?,?,?,?)',
                                (building, typ, title[:100], (d.get('body') or '')[:2000], d.get('start') or '', d.get('end') or '',
                                 link[:300], image, me['id'], int(time.time())))
            return self.send_json({'ok': True, 'id': cur.lastrowid})
        return self.err('not found', 404)

    def do_DELETE(self):
        pm = re.fullmatch(r'/api/portfolio/(\d+)', urlparse(self.path).path)
        if pm:
            me = self.user()
            if not me:
                return self.err('로그인이 필요합니다', 401)
            with db() as c:
                c.execute('DELETE FROM portfolio WHERE id=? AND user_id=?', (pm.group(1), me['id']))
            return self.send_json({'ok': True})
        m = re.fullmatch(r'/api/posts/(\d+)', urlparse(self.path).path)
        if not m:
            return self.err('not found', 404)
        me = self.user()
        if not me or me['role'] != 'admin':
            return self.err('관리자만 지울 수 있습니다', 403)
        with db() as c:
            r = c.execute('SELECT image FROM posts WHERE id=?', (m.group(1),)).fetchone()
            c.execute('DELETE FROM posts WHERE id=?', (m.group(1),))
        if r and r['image']:
            (ROOT / r['image']).unlink(missing_ok=True)
        return self.send_json({'ok': True})

    def login(self, uid, pw):
        with db() as c:
            r = c.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone()
            if not r or not hmac.compare_digest(hash_pw(pw, r['salt'])[1], r['pw']):
                return self.err('아이디 또는 비밀번호가 틀렸습니다', 401)
            token = secrets.token_urlsafe(32)
            c.execute('INSERT INTO sessions VALUES (?,?,?)', (token, uid, int(time.time())))
        return self.send_json({'token': token, 'user': {'id': r['id'], 'name': r['name'], 'dept': r['dept'], 'role': r['role']}})


if __name__ == '__main__':
    init()
    print(f'  캠퍼스 지도:  http://localhost:{PORT}/')
    print(f'  관리자 페이지: http://localhost:{PORT}/admin.html')
    # 브라우저에 따라 localhost 가 IPv4(127.0.0.1) 또는 IPv6(::1)로 연결되므로 둘 다 엶 (내 PC에서만 접속 가능)
    import socket, threading

    class V6(ThreadingHTTPServer):
        address_family = socket.AF_INET6
    try:
        v6 = V6(('::1', PORT), Handler)
        threading.Thread(target=v6.serve_forever, daemon=True).start()
    except OSError:
        pass
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
