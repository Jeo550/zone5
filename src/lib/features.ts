// 기능 스위치. 보류한 기능은 코드는 남겨 두고 여기서 끈다.
// 2026-12-01 Jay: 레벨·미션 보류, 하이록스 전체 보류(크로스핏 특화). 다시 켜려면 true.
// 2026-12-01 Jay: 내 정보의 다른 사람 평균 비교 삭제 요청 → averages 끔(코드·데이터는 남김).
// 2026-12-01 Jay: 수식어 보류 확정 → titles 끔(코드·목록은 남김).
// 2026-12-01 Jay: 안 쓴 근육 알려주는 기능 보류 → unusedMuscles 끔("OO을 N일째 안 썼어요" 피드백, 코드는 남김).
// 2026-12-02 Jay: 능력치는 STRENGTH·OLYMPIC·GYMNASTICS·심폐지구력 4개 → splitGym 끔(PULL+PUSH를 GYMNASTICS로 합침),
//   splitCardio 끔(SPRINT를 ENDURANCE에 합쳐 심폐지구력 한 축으로). 다시 6축으로 하려면 둘 다 true.
// 2026-12-07 Jay: 타이머 "일단 빼자" → timer 끔(타이머 화면·코드는 남김, 들어가는 버튼만 숨김).
export const FEATURES = { timer: false, levels: false, missions: false, hyrox: false, averages: false, titles: false, unusedMuscles: false, splitGym: false, splitCardio: false };
