# dream-unified-test · 드림통합 1~5 한 톤 (별도 테스트 사본)

2026-12-31 · 지원님 승인 시안(한 톤 민트-틸/화이트)으로 만든 **별도 테스트 웹앱**입니다.

- 실서비스 앱(`dream-sales`, `dream-delivery`)과 **Firestore에는 아무것도 쓰지 않습니다.**
- `seed.js` 는 `shops/dream-sales` · `shops/dream-delivery` 를 읽기 전용(GET)으로 떠 둔 스냅샷 사본입니다.
- 저장은 이 브라우저의 `localStorage` (`dream_unified_test_v1_*`) 에만 이뤄지고, ⚙️ 설정 → `🧪 사본 초기화` 로 언제든 스냅샷 상태로 되돌릴 수 있습니다.

## 구성 (1~5 · ≡ 메뉴 허브)
1. **드림정산** — 요약 / 고객표 / 판매 입력 / 최근 내역 / A4 / 포장표 (dream-sales 화면을 한 톤으로)
2. **아침포장** — 포장완료 토글 · 입금확인 · 고객 검색 (1번 고객표와 같은 저장소를 즉시 공유)
3. **택배입력** — 택배 정보 붙이기 · 보드에 추가 · 오늘 송장 등록 완료 · AI 엑셀 미리보기
4. **CS 보드** — 오늘 중요 CS · 유형 필터 · 지난 CS 보관함
5. **매출·셀러** — 사장님 모드 전용 (기본 비밀번호 3535) · 달력 · 기간 매출 · 월 매출 · 셀러 정산 보드

## 로컬에서 보기
```
python3 -m http.server 8931
# http://127.0.0.1:8931/index.html
```

## 다시 만들기
- `fetch_snapshot.py` — Firestore 읽기 전용 스냅샷(GET만) → `seed/_raw_snapshot.json`
- `build_seed.py` — 스냅샷 → `seed.js` (공개 저장소에 주소·전화가 올라가지 않게 택배 주소는 최근 4일 추가분만 포함)
