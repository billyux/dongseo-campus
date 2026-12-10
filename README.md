# 동서대 캠퍼스 3D 안내 (비공식)

> 자세한 사용법(지도 · 층별 안내 · 포트폴리오 · 관리자 페이지)은 **[사용법.md](사용법.md)** 를 보세요.

검은 바탕 + 주황 외곽선 3D 캠퍼스 지도, 건물 클릭 시 층별 안내 + 건물별 소식(공지 · 공모전 · 광고 · 일정) + 회원가입 / 관리자 페이지.

## 온라인 (서버 없이)
Vercel · GitHub Pages 같은 정적 호스팅에 올리면 서버 없이 돌아감.
- 지도 · 층 안내 · 공모전/활동 게시물: 그대로 보임 (게시물은 `data/posts.json`)
- 회원가입 · 로그인 · 포트폴리오 · 관리자 글쓰기: 각자 **브라우저에만** 저장 (사람끼리 공유 안 됨)
- 게시물 갱신: `python import_notices.py` → `python export_static.py` → commit · push

## 실행 (내 PC, 서버 모드)
`실행.bat` 더블클릭 (또는 `python server.py`) → http://localhost:8123/

- 관리자 페이지: 지도 왼쪽 위 **관리자** 버튼 또는 http://localhost:8123/admin.html
- 처음 실행하면 관리자 계정 `admin` / `1234` 가 만들어짐 (예시 게시물 12개 포함)
- 필요한 것: Python 3 (추가 설치 없음)

## 파일
| 파일 | 내용 |
|---|---|
| `server.py` | 서버 (정적 파일, 회원가입/로그인, 게시물 API, SQLite) |
| `index.html`, `app.js` | 3D 지도 (Three.js) · 건물 클릭 시 소식/일정/강의/편의시설 |
| `admin.html`, `admin.js` | 관리자: 건물 클릭 → 게시물 올리기/삭제 |
| `portfolio.html`, `portfolio.js` | 내 포트폴리오: 참여한 공모전·활동 + 내가 한 일 + 공모 링크, PDF 저장 |
| `auth.js` | 로그인 · 회원가입 창 |
| `import_notices.py` | 동서대 홈페이지 게시판에서 공모전·활동 글을 가져와 건물별로 넣기 (`python import_notices.py`) |
| `facilities.js` | 편의시설 (학교 홈페이지 기준) |
| `floors.js` | 건물별 층 안내 (학교 홈페이지 캠퍼스맵 기준) |
| `academic.js` | 강의 예시 데이터 (현재 화면에서는 안 씀) |
| `data/campus.json` | 건물 모양 (© OpenStreetMap contributors) |

`db/`(회원·게시물), `uploads/`(포스터 이미지)는 실행 중 생기며 저장소에 올리지 않음.
