# 동서대 홈페이지 게시판(공지/행사 · 모집 · 학사 · 장학)에서 공모전·활동 글을 가져와 건물별 게시물로 넣음.
# 글 본문에 나온 건물 이름(장소)으로 건물을 정하고, 없으면 '전체'에 넣음. 원문 링크 포함.
# 실행: python import_notices.py   (이미 가져온 글은 건너뜀)
import html, re, sqlite3, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

BASE = 'https://www.dongseo.ac.kr/kr/index.php'
BOARDS = ['MN2000191', 'MN2000197', 'MN2000194', 'MN2000195']  # 공지/행사, 모집, 학사, 장학
PAGES = 3
SINCE = '2026-10-15'
DB = Path(__file__).resolve().parent / 'db' / 'app.db'

# 3D 지도 건물 이름 ← 본문에서 찾을 이름 (긴 이름 먼저)
PLACES = [
    ('뉴밀레니엄관', ['뉴밀레니엄관', 'NM관', '소향아트홀']),
    ('UIT관', ['UIT관', 'U-IT관']),
    ('스튜던트 플라자', ['스튜던트플라자', '스튜던트 플라자', '종합운동장']),
    ('글로벌빌리지', ['글로벌빌리지', '글로벌하우스']),
    ('민석도서관', ['민석도서관']),
    ('민석 스포츠센터', ['민석스포츠센터', '민석 스포츠센터']),
    ('산학협력관', ['산학협력관']),
    ('전자정보관', ['전자정보관']),
    ('디자인홀', ['디자인홀']),
    ('국제협력관', ['국제협력관']),
    ('어문관', ['어문관']),
    ('경영관', ['경영관']),
    ('국제관', ['국제관']),
    ('문화센터', ['문화센터', '콘서트홀', '소향갤러리']),
    ('대학교회', ['대학교회']),
    ('외국어교육원', ['외국어교육원', '한국어교육원']),
    ('미래관', ['미래관']),
]
CONTEST = r'공모전|경진대회|챌린지|해커톤|대회|콘테스트|페스티벌|아이디어'
ACTIVITY = r'모집|선발|참가|프로그램|특강|캠프|멘토링|봉사|토크쇼|박람회|페어|FAIR|설명회|교육|체험|행사|개최|강연|워크숍|발표회|서포터즈|앰버서더'
SKIP = r'합격|명단|결과|식단|채용|정전|입찰|중단|변경 안내|주간|화재 사례|P2P|현역병|보강일|DAGACHI|면접일정|수료식|MindFit|졸업시험'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (campus-map)'})
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode('utf-8', 'replace')


def text(s):
    s = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', s, flags=re.S)
    s = re.sub(r'<br\s*/?>|</p>|</li>|</tr>', '\n', s)
    s = html.unescape(re.sub(r'<[^>]+>', ' ', s)).replace('\xa0', ' ')
    return '\n'.join(re.sub(r'[ \t]+', ' ', l).strip() for l in s.split('\n') if l.strip())


def board(code, page):
    t = get(f'{BASE}?pCode={code}&pg={page}')
    rows = []
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', t, flags=re.S):
        m = re.search(r"href='([^']*mode=view&idx=(\d+))'[^>]*>\s*<span>(.*?)</span>", tr, flags=re.S)
        d = re.search(r'f-date[^>]*><p>([\d-]+)</p>', tr)
        if m and d:
            rows.append({'idx': m.group(2), 'title': text(m.group(3)).replace('\n', ' '), 'date': d.group(1),
                         'url': 'https://www.dongseo.ac.kr' + html.unescape(m.group(1))})
    return rows


def body(url):
    t = get(url)
    i = t.find('board-view-cont')
    if i < 0:
        return ''
    ends = [j for j in (t.find(k, i) for k in ('board-view-filelist', 'board-view-btns', 'board-view-more', 'cont-ctrl-btns')) if j > 0]
    return text(t[t.find('>', i) + 1:min(ends) if ends else i + 15000])


def place_of(title, txt):
    # 장소/위치 줄을 먼저 보고, 없으면 제목 → 본문 순
    lines = [l for l in txt.split('\n') if re.search(r'장소|위치|일시|장 소', l)]
    for src in (' '.join(lines), title, txt):
        for key, names in PLACES:
            if any(n in src for n in names):
                return key
    return '전체'


def dates_of(title, txt, posted):
    y = int(posted[:4])
    src = title + '\n' + txt[:1500]
    # '~ 12/09', '~12.9', '~ 12월 9일' 같은 마감일
    m = re.search(r'~\s*(?:(20\d\d)[.\-/년]\s*)?(\d{1,2})\s*[./월]\s*(\d{1,2})', src)
    end = ''
    if m:
        yy = int(m.group(1) or y)
        mo, dd = int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= dd <= 31:
            if not m.group(1) and mo < int(posted[5:7]) - 2:
                yy += 1  # 12월에 올린 1월 마감
            try:
                end = date(yy, mo, dd).isoformat()
            except ValueError:
                pass
    return posted, end


def summary(title, txt):
    lines = [l for l in txt.split('\n') if len(l) > 6 and l.replace(' ', '') not in title.replace(' ', '')]
    keep = [l for l in lines if re.search(r'일시|기간|장소|대상|내용|신청|접수|혜택|상금|시상|모집', l)][:5]
    s = '\n'.join(keep or lines[:3])
    return s[:400]


def main():
    con = sqlite3.connect(DB)
    have = {r[0] for r in con.execute("SELECT link FROM posts WHERE link LIKE 'https://www.dongseo.ac.kr%'")}
    rows, seen = [], set()
    for code in BOARDS:
        for p in range(1, PAGES + 1):
            try:
                for r in board(code, p):
                    if r['idx'] in seen or r['date'] < SINCE or r['url'] in have:
                        continue
                    seen.add(r['idx'])
                    t = r['title']
                    if re.search(SKIP, t):
                        continue
                    typ = '공모전' if re.search(CONTEST, t) else '활동' if re.search(ACTIVITY, t, re.I) else None
                    if typ:
                        r['type'] = typ
                        rows.append(r)
            except Exception as e:
                print('목록 실패', code, p, e, file=sys.stderr)
    print(f'공모전·활동 글 {len(rows)}개, 본문 읽는 중…')
    with ThreadPoolExecutor(6) as ex:
        bodies = list(ex.map(lambda r: (lambda: body(r['url']))() if True else '', rows))
    now = int(time.time())
    out = []
    for i, (r, txt) in enumerate(zip(rows, bodies)):
        start, end = dates_of(r['title'], txt, r['date'])
        b = place_of(r['title'], txt)
        out.append((b, r['type'], r['title'][:100], summary(r['title'], txt), start, end, r['url'], 'dongseo.ac.kr', now - i))
    con.executemany('INSERT INTO posts (building,type,title,body,start,end,link,author,created) VALUES (?,?,?,?,?,?,?,?,?)', out)
    con.commit()
    for o in out:
        print(f'  [{o[1]}] {o[0]:<8} {o[2][:40]}  ~{o[5]}')
    print(f'{len(out)}개 추가')


if __name__ == '__main__':
    main()
