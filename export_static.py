# 서버 DB의 게시물을 data/posts.json 으로 내보냄 → 정적 호스팅(Vercel·GitHub Pages)에서 그대로 보임
# 게시물을 바꾼 뒤: python export_static.py → git commit → push
import json, sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent
con = sqlite3.connect(ROOT / 'db' / 'app.db')
con.row_factory = sqlite3.Row
posts = [dict(r) for r in con.execute('SELECT id,building,type,title,body,start,end,link,image,author,created FROM posts ORDER BY created DESC')]
(ROOT / 'data' / 'posts.json').write_text(json.dumps({'posts': posts}, ensure_ascii=False, indent=0), encoding='utf-8')
print(f'게시물 {len(posts)}개 → data/posts.json')
