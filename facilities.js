// 출처: 동서대학교 홈페이지 > 대학생활 > 교육시설 > 편의복지시설 (2026-11-26 확인)
// https://www.dongseo.ac.kr/kr/index.php?pCode=facility01 ~ facility06, MN2000208
// 페이지에 적힌 내용 그대로 옮김. 비어 있는 항목은 페이지에 없던 정보.

export const SOURCE = {
  checked: '2026-11-26',
  url: 'https://www.dongseo.ac.kr/kr/index.php?pCode=facility01',
  note: '일부 페이지의 최종수정일이 2017-08-23이라 실제와 다를 수 있습니다. 방문 전 연락처로 확인하세요.',
};

export const CATEGORIES = {
  food:    { label: '식당',     color: '#e8603c', url: 'facility01' },
  store:   { label: '매점',     color: '#d9a21b', url: 'facility02' },
  cafe:    { label: '카페',     color: '#8b5a3c', url: 'facility03' },
  welfare: { label: '복지시설', color: '#2e9d6a', url: 'facility04' },
  stage:   { label: '공연장',   color: '#8a5cd6', url: 'facility05' },
  etc:     { label: '기타',     color: '#3b7dd8', url: 'MN2000208' },
  centum:  { label: '센텀캠퍼스', color: '#d6487e', url: 'facility06' },
};

// building: 페이지에 적힌 건물명, floor: 페이지에 적힌 층
export const FACILITIES = [
  // 식당
  { cat: 'food', name: '경영관 식당', building: '경영관', floor: '1층', tel: '051-312-3033' },
  { cat: 'food', name: '글로벌빌리지 학생식당', building: '글로벌빌리지', floor: '', tel: '051-316-7621',
    hours: '11:00 ~ 14:00', note: '조식 07:30 ~ 09:00 (신청한 학생만) / 석식 17:30 ~ 19:30' },
  { cat: 'food', name: 'NM관 교직원 식당', building: 'NM관', floor: '15층', tel: '051-320-1990' },

  // 매점
  { cat: 'store', name: '모닝글로리', building: '스튜던트플라자', floor: '2층', tel: '051-317-9058', note: '문구류 판매' },
  { cat: 'store', name: '북카페 (서점&문구)', building: '스튜던트플라자', floor: '3층', tel: '051-317-9058', hours: '09:00 ~ 18:00' },

  // 카페
  { cat: 'cafe', name: '이디야 커피 IC빌딩점', building: 'IC빌딩', floor: '1층', tel: '051-313-8981' },
  { cat: 'cafe', name: '이디야 커피 민석도서관점', building: '민석도서관', floor: '1층', tel: '051-313-8982' },
  { cat: 'cafe', name: 'Buzz Café', building: '전자정보관', floor: '1층' },
  { cat: 'cafe', name: 'Cafe Meal', building: '글로벌빌리지', floor: '7층', tel: '051-321-1337', hours: '08:30 ~ 22:00', note: '샌드위치 / 복사' },
  { cat: 'cafe', name: 'Plaza Café', building: '스튜던트플라자', floor: '3층', hours: '08:30 ~ 18:30' },
  { cat: 'cafe', name: 'Herrys Café', building: '스튜던트플라자', floor: '1층', tel: '051-316-3690', hours: '08:30 ~ 19:30' },
  { cat: 'cafe', name: 'Evergreen Cafe', building: '디자인홀', floor: '1층' },
  { cat: 'cafe', name: 'Japanese Cafe', building: '국제협력관', floor: '3층' },
  { cat: 'cafe', name: 'Chinese Café', building: '국제관', floor: '1층', tel: '051-311-8489' },

  // 복지시설
  { cat: 'welfare', name: '여학생 휴게실', building: '스튜던트플라자', floor: '3층' },
  { cat: 'welfare', name: '체육관', building: '민석스포츠센터', floor: '', tel: '051-320-1882 / 051-320-2099' },
  { cat: 'welfare', name: '종합운동장', building: '스튜던트플라자', floor: '옥상' },
  { cat: 'welfare', name: '글로벌스포츠센터 (실내수영장)', building: '글로벌빌리지', floor: '', tel: '051-320-2180' },
  { cat: 'welfare', name: '보건실', building: '스튜던트플라자', floor: '3층', tel: '051-320-2966' },
  { cat: 'welfare', name: '대학여행사', building: '산학협력관', floor: '', tel: '051-320-2149 ~ 051-311-8200' },
  { cat: 'welfare', name: '농협 은행', building: '국제생활관II', floor: '1층', tel: '051-320-2148' },
  { cat: 'welfare', name: '우체국', building: '경남정보대 학생회관', floor: '1층', tel: '051-317-4192' },

  // 공연장
  { cat: 'stage', name: '소향아트홀', building: '뉴밀레니엄관', floor: '2층', tel: '051-320-2165' },
  { cat: 'stage', name: '국제생활관I 소극장', building: '국제생활관I', floor: '1층', tel: '051-320-2169' },
  { cat: 'stage', name: '콘서트홀', building: '문화센터', floor: '지하1층' },
  { cat: 'stage', name: '소향갤러리', building: '문화센터', floor: '1층', tel: '051-320-2180' },
  { cat: 'stage', name: '야외공연장', building: '', floor: '', note: '공식 페이지에 위치 정보 없음' },

  // 기타
  { cat: 'etc', name: '자동증명발급기', building: '국제협력관', floor: '1층' },
  { cat: 'etc', name: '자동증명발급기', building: '뉴밀레니엄관', floor: '4층' },
  { cat: 'etc', name: 'ATM', building: '글로벌빌리지', floor: '4층' },
  { cat: 'etc', name: 'ATM', building: '뉴밀레니엄관', floor: '4층' },
  { cat: 'etc', name: '물품보관실', building: '민석도서관', floor: '1층', note: '자유열람실 부근' },
  { cat: 'etc', name: '민석도서관 복사실', building: '민석도서관', floor: '1층', hours: '07:30 ~ 21:00' },
  { cat: 'etc', name: 'Cafe Meal 복사실', building: '글로벌빌리지', floor: '7층', note: 'Cafe Meal 안' },
  { cat: 'etc', name: '스튜던트플라자 복사실', building: '스튜던트플라자', floor: '3층', tel: '051-320-2156', hours: '09:00 ~ 19:00' },
  { cat: 'etc', name: '출력서비스', building: '스튜던트플라자', floor: '3층' },
  { cat: 'etc', name: '글로벌하우스 사감실 (서관)', building: '글로벌빌리지', floor: '', tel: '051-320-2192' },
  { cat: 'etc', name: '글로벌하우스 사감실 (동관)', building: '글로벌빌리지', floor: '', tel: '051-320-2984' },
  { cat: 'etc', name: '국제생활관I 경비실', building: '국제생활관I', floor: '', tel: '051-320-2744' },
  { cat: 'etc', name: '학생생활아파트 경비실', building: '학생생활아파트', floor: '', tel: '051-320-1530' },
  { cat: 'etc', name: '국제생활관II 경비실', building: '국제생활관II', floor: '', tel: '051-320-2677' },

  // 센텀캠퍼스 (해운대구 센텀, 3D 지도 범위 밖)
  { cat: 'centum', name: '소향뮤지컬 씨어터', building: '센텀캠퍼스', floor: '1층', tel: '051-950-6503' },
  { cat: 'centum', name: '임권택영화박물관', building: '센텀캠퍼스', floor: '2층', tel: '051-950-6550' },
  { cat: 'centum', name: '멀티미디어 도서관', building: '센텀캠퍼스', floor: '3층', tel: '051-950-6581' },
  { cat: 'centum', name: '휴게실', building: '센텀캠퍼스', floor: '3층' },
  { cat: 'centum', name: '킨코스복사실', building: '센텀캠퍼스', floor: '1층', tel: '051-950-7931' },
  { cat: 'centum', name: '뚜레쥬르', building: '센텀캠퍼스', floor: '1층', tel: '051-747-6100' },
  { cat: 'centum', name: '씨유 편의점', building: '센텀캠퍼스', floor: '1층', tel: '051-741-4999' },
  { cat: 'centum', name: '커피숍 커피스미스', building: '센텀캠퍼스', floor: '1층', tel: '051-941-3141' },
  { cat: 'centum', name: '커피숍 피노키오', building: '센텀캠퍼스', floor: '1층', tel: '051-741-4999' },
];

// 시설 건물명 → OpenStreetMap 건물 id (3D 모델 연결)
// 지도 데이터에 없는 건물(IC빌딩, 국제생활관I·II, 학생생활아파트, 경남정보대 학생회관)은 연결하지 않음
export const BUILDING_LINKS = {
  '경영관': [742661084],
  '글로벌빌리지': [742661076, 742661077],
  'NM관': [469080345],
  '뉴밀레니엄관': [469080345],
  '스튜던트플라자': [469947482],
  '민석도서관': [742661086],
  '전자정보관': [742661079],
  '디자인홀': [469080346],
  '국제협력관': [742661083],
  '국제관': [742661085],
  '민석스포츠센터': [742661078],
  '산학협력관': [469947484],
  '문화센터': [744531513],
};
