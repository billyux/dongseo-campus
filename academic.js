// 건물별 공지사항 · 수강 강의 + 학사일정 (예시 데이터, 실제 정보 아님)
// 건물 키는 data/campus.json 의 건물 이름. 내용은 자유롭게 고치면 됨.

export const CALENDAR = [
  { date: '12.08 ~ 12.14', title: '보강주간' },
  { date: '12.15 ~ 12.21', title: '2학기 기말고사' },
  { date: '12.21', title: '2학기 종강' },
  { date: '12.22', title: '동계 계절학기 개강' },
  { date: '02.17 ~ 02.19', title: '1학기 수강신청' },
];

export const ACADEMIC = {
  '뉴밀레니엄관': {
    notices: [
      { date: '12.02', tag: '학사', title: '기말고사 시험장 배정 안내 (NM관 4~8층)' },
      { date: '11.28', tag: '행사', title: '소향아트홀 연말 공연 안내' },
    ],
    courses: [
      { name: '경영학원론', room: 'NM502', time: '월 1-2' },
      { name: '회계원리', room: 'NM608', time: '수 3-4' },
    ],
  },
  'UIT관': {
    notices: [{ date: '12.01', tag: '공지', title: 'UIT관 실습실 PC 점검 (12.06)' }],
    courses: [
      { name: '자료구조', room: 'UIT301', time: '화 2-3' },
      { name: '웹프로그래밍', room: 'UIT404', time: '목 5-6' },
    ],
  },
  '전자정보관': {
    notices: [{ date: '11.30', tag: '학사', title: '캡스톤디자인 최종 발표회 장소 안내' }],
    courses: [
      { name: '컴퓨터구조', room: '전자 201', time: '월 3-4' },
      { name: '인공지능개론', room: '전자 305', time: '금 1-2' },
    ],
  },
  '디자인홀': {
    notices: [{ date: '11.27', tag: '행사', title: '디자인 졸업전시회 개최' }],
    courses: [{ name: '시각디자인 스튜디오', room: '디자인 402', time: '화 5-8' }],
  },
  '민석도서관': {
    notices: [
      { date: '12.03', tag: '공지', title: '시험기간 열람실 24시간 개방' },
      { date: '11.25', tag: '공지', title: '도서 반납 연체료 면제 기간 안내' },
    ],
    courses: [],
  },
  '스튜던트 플라자': {
    notices: [
      { date: '12.01', tag: '복지', title: '보건실 독감 예방접종 안내' },
      { date: '11.29', tag: '장학', title: '근로장학생 모집 (학생복지팀)' },
    ],
    courses: [],
  },
  '경영관': {
    notices: [{ date: '11.26', tag: '학사', title: '경영관 강의실 이전 안내' }],
    courses: [{ name: '마케팅원론', room: '경영 210', time: '수 1-2' }],
  },
  '글로벌빌리지': {
    notices: [
      { date: '12.02', tag: '생활관', title: '동계방학 기숙사 잔류 신청' },
      { date: '11.30', tag: '생활관', title: '엘리베이터 점검 안내' },
    ],
    courses: [],
  },
  '민석 스포츠센터': {
    notices: [{ date: '11.24', tag: '행사', title: '총장배 체육대회 일정' }],
    courses: [{ name: '생활체육(배드민턴)', room: '체육관', time: '목 7-8' }],
  },
  '국제협력관': {
    notices: [{ date: '11.20', tag: '모집', title: '해외 교환학생 모집' }],
    courses: [{ name: '비즈니스 영어', room: '국협 303', time: '화 1-2' }],
  },
};

// 건물에 따로 적힌 게 없을 때 보여줄 공통 공지
export const COMMON_NOTICES = [
  { date: '12.01', tag: '학사', title: '2학기 강의평가 실시 안내' },
];
