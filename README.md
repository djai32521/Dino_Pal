# 🦖 다이노 펫 (Dino Pal)

> **Google AI Studio · Gemini API**로 만든 무료 픽셀아트 공룡 다마고치 웹 게임
> 알에서 깨어난 아기 공룡을 먹이고, 씻기고, 재우고, 옷을 입히며 어른 공룡으로 키우세요. 공룡의 대답·그림일기, 그리고 말로 설명한 옷의 **픽셀 스프라이트**를 Gemini가 만들어 줍니다.

**🔗 바로 플레이:** https://djai32521.github.io/Dino_Pal/
**🧪 데모 모드(API 키 없이 모든 기능):** https://djai32521.github.io/Dino_Pal/?demo

![다이노 펫 게임 화면](docs/room_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🥚 부화 → 성장 | 알을 5번 두드리면 부화. 돌봄으로 XP를 모아 아기 → 어린이 → 어른으로 진화 |
| 🍖 돌봄 4종 | 밥(딸기·고기·케이크), 목욕(응가 청소), 잠(불 끄기·기운 회복), 쓰다듬기 |
| 📊 상태 시스템 | 배부름·행복·기운·청결이 시간이 지나며 줄어듦(브라우저를 닫아도 천천히 감소), 상태에 따라 표정이 바뀜 |
| 🍓 미니게임 | 25초 '열매 받기' — 떨어지는 딸기·체리(+1), 별(+3)을 받아먹고 돌은 피하기 |
| 💬 AI 대화 | 공룡의 현재 상태를 함께 보내 Gemini가 대답 + 감정 + 몸짓(점프·춤·회전·낮잠)을 **JSON**으로 반환 |
| ✨ AI 옷 디자인 | "무지개 마법사 모자"처럼 말로 설명하면 Gemini가 **팔레트 + 픽셀 행** 스프라이트를 만들어 바로 입힘 |
| 📔 AI 그림일기 | 오늘의 기록(먹은 것, 놀이 점수, 목욕, 옷)을 바탕으로 공룡 1인칭 일기 작성 |
| 🎨 픽셀아트 렌더링 | 캔버스 도형 → 64×64 저해상도 → 팔레트 양자화 → 1px 외곽선. 이미지 파일 0개 |
| 🔊 효과음 | WebAudio 합성(음소거 버튼) |
| 📱 모바일 · 🌐 한/영 | 터치 조작, 반응형 레이아웃, `?lang=en` |
| 🔒 개인정보 | 서버 없음. 펫 데이터와 API 키는 브라우저 localStorage에만 저장 |

## 사용 방법

1. 이름과 알 색깔을 고르고 **🥚 알 받기** → 화면 속 알을 5번 두드려 부화시킵니다.
2. 아래 버튼(또는 단축키 F·P·B·S)으로 밥 주기, 열매 받기, 목욕, 재우기. 공룡을 클릭하면 쓰다듬어요.
3. AI 기능을 쓰려면 [Google AI Studio](https://aistudio.google.com/apikey)에서 **Get API key**로 무료 키를 발급합니다.
4. 오른쪽 위 **API 키** 버튼에 붙여넣고 저장합니다. 모델은 기본 `gemini-4-neon`(빠름), 필요하면 `gemini-4-carbon`(최고 성능) / `gemini-helium`(가벼움) / 직접 입력.
5. 💬 대화, 👗 옷장의 **✨ AI 디자인**, 📔 그림일기를 사용해 보세요.

## 핵심 코드 — Gemini가 픽셀 스프라이트를 JSON으로 그리기

```js
const SPRITE_SCHEMA = {
  type: "OBJECT",
  properties: {
    name:    { type: "STRING" },
    slot:    { type: "STRING", enum: ["head", "face", "neck"] },
    palette: { type: "ARRAY", items: { type: "STRING" } },   // "#rrggbb" 2~6개
    rows:    { type: "ARRAY", items: { type: "STRING" } },   // '.'=투명, '1'~'6'=팔레트 번호
    comment: { type: "STRING" }                               // 입고 하는 한마디
  },
  required: ["name", "slot", "palette", "rows", "comment"]
};
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: "요청: 무지개 마법사 모자. head는 너비 11~21, 높이 6~16…" }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SPRITE_SCHEMA }
  })
});
// 응답 rows를 검증(길이 맞추기·허용 문자만)한 뒤 공룡 머리 위치에 1픽셀씩 찍고, 외곽선을 자동으로 둘러 줍니다.
```

## 로컬 실행

빌드 과정이 없는 순수 HTML/CSS/JS 앱입니다.

```bash
git clone https://github.com/djai32521/Dino_Pal.git
cd Dino_Pal
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html   화면 구조 + SEO 메타태그 + JSON-LD
app.js       픽셀아트 렌더러(양자화·외곽선), 펫 상태·애니메이션, 미니게임, Gemini 호출(대화·옷 디자인·그림일기), 효과음
i18n.js      한국어/영어 문구 + 데모용 Gemini 응답
styles.css   스타일 (반응형)
```

## 시리즈: Google AI Studio 게임 31선

21번째 게임입니다. 전체 목록과 다른 게임은 블로그와 [GitHub 프로필](https://github.com/djai32521)에서 확인하세요.

## 라이선스

MIT

---

### English

**Dino Pal** — a free pixel-art dinosaur virtual pet built with Google AI Studio (Gemini API). Hatch an egg, then feed, bathe, tuck in and dress up your dino as it grows from baby to kid to adult. Play the 25-second Berry Catch mini-game for happiness. Gemini replies in character (with an emotion and a gesture as structured JSON), writes a picture diary from the day's events, and designs outfits you describe in words as pixel sprites (palette + pixel rows) that the game stamps onto the dino with an automatic outline. Playable without an API key (`?demo` shows every AI feature with pre-made responses). Default model `gemini-4-neon`. Korean by default, English via the top-right toggle.
