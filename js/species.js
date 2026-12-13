/* 아기 거북 모으기 — 플레이 거북 데이터
 *
 * 거북을 더 추가할 때는 이 배열에 항목을 하나 더 넣으면 된다.
 *
 * look : 캔버스에 그릴 생김새
 *   body     pond(민물, 납작한 등) | land(육지, 둥글게 솟은 등)
 *   head     normal | big (headScale 로 크기 조절)
 *   tail     short | long
 *   edge     smooth | spiky (등딱지 뒤 가장자리가 톱니)
 *   pattern  scutes | ridges | blotch | lines
 *   marks    머리 무늬 목록: red(빨간 귀) | yellow(노란 줄) | spots(점, markColor)
 *
 * play : 스펙과 필살기
 *   speed    이동 속도 배율
 *   armor    하트 1개가 깎이기까지 맞아야 하는 횟수
 *   puddle   물웅덩이 안에서의 속도 배율 (없으면 기본 0.44)
 *   eat      가재를 잡아먹는 쿨타임(초). 없으면 못 먹음
 *   gauge    필살기 게이지를 채우는 데 필요한 아기 수 (황금 아기는 2)
 *   skill    call | shell | dash | bite  (game.js 의 useSkill 참고)
 */
(function () {
  "use strict";

  window.TURTLE_SPECIES = [
    {
      id: "namsaengi",
      name: "남생이",
      sci: "Mauremys reevesii",
      habitat: "한국·중국·타이완의 연못과 하천",
      size: "등딱지 15~30cm",
      fact: "우리나라 토종 민물거북이야. 천연기념물로 지정되어 보호받고 있어.",
      look: {
        body: "pond",
        shell: "#7a6a45", dark: "#4e4128", light: "#97865a",
        skin: "#8a9a62", skinDark: "#6a7a48",
        pattern: "ridges", pat: "#4e4128",
        marks: ["yellow"]
      },
      play: {
        role: "기본형",
        speed: 1.0, armor: 1, puddle: 0.75, gauge: 7, skill: "call",
        passiveName: "연못 토박이",
        passiveDesc: "물웅덩이에서 덜 느려져",
        skillName: "연못의 부름",
        skillDesc: "4초 동안 들판의 아기들이 나한테 헤엄쳐 와"
      }
    },
    {
      id: "boxturtle",
      name: "동부상자거북",
      sci: "Terrapene carolina",
      habitat: "미국 동부의 숲과 풀밭",
      size: "등딱지 11~15cm",
      fact: "배딱지에 경첩이 있어서 앞뒤를 꽉 닫고 상자처럼 숨을 수 있어.",
      look: {
        body: "land",
        shell: "#5a3d1e", dark: "#3b2712", light: "#7a5528",
        skin: "#9a7442", skinDark: "#74552c",
        pattern: "blotch", pat: "#e8a33a",
        marks: ["spots"], markColor: "#f0a23a"
      },
      play: {
        role: "방어형",
        speed: 0.9, armor: 2, gauge: 8, skill: "shell",
        passiveName: "단단한 껍질",
        passiveDesc: "두 번 맞아야 하트가 1개 깎여",
        skillName: "껍질 닫기",
        skillDesc: "4초 동안 무적. 부딪힌 가재는 튕겨 나가며 기절해"
      }
    },
    {
      id: "slider",
      name: "붉은귀거북",
      sci: "Trachemys scripta elegans",
      habitat: "원산지는 미국 미시시피강 유역의 연못과 강",
      size: "등딱지 20~30cm",
      fact: "눈 뒤에 빨간 줄무늬가 있어. 우리나라에선 생태계교란 생물로 지정되어 있어.",
      look: {
        body: "pond",
        shell: "#5b7a3a", dark: "#3e5826", light: "#76984c",
        skin: "#6a9446", skinDark: "#4e7432",
        pattern: "lines", pat: "#d8d070",
        marks: ["red", "yellow"]
      },
      play: {
        role: "속도형",
        speed: 1.2, armor: 1, gauge: 7, skill: "dash",
        passiveName: "날쌘 발",
        passiveDesc: "다른 거북보다 1.2배 빨라",
        skillName: "미끄럼 질주",
        skillDesc: "1.6초 동안 2배 속도로 돌진. 부딪힌 가재는 기절해"
      }
    },
    {
      id: "snapper",
      name: "늑대거북",
      sci: "Chelydra serpentina",
      habitat: "북아메리카의 강과 늪",
      size: "등딱지 20~50cm",
      fact: "목을 번개처럼 뻗어서 물어. 물고기, 개구리, 가재까지 가리지 않고 먹어.",
      look: {
        body: "pond",
        shell: "#5b5136", dark: "#3d3622", light: "#716649",
        skin: "#7a7650", skinDark: "#5a573a",
        pattern: "ridges", pat: "#3d3622",
        head: "big", headScale: 1.3, tail: "long", edge: "spiky"
      },
      play: {
        role: "사냥형",
        speed: 0.9, armor: 1, eat: 12, gauge: 8, skill: "bite",
        passiveName: "가재 사냥꾼",
        passiveDesc: "12초마다 부딪힌 가재를 잡아먹어 (+300점)",
        skillName: "한입 물기",
        skillDesc: "앞쪽 가재를 한꺼번에 잡아먹어"
      }
    }
  ];
})();
