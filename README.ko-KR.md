# VRF Replay 2D

[English](README.md) · 한국어

VALORANT `.vrf` 리플레이를 위에서 내려다보며 재생합니다.

- **브라우저:** <https://vlrf.onecu.dev> (파일은 업로드되지 않고 브라우저 안에서 처리됩니다)
- **Windows x64 앱:** [Releases](https://github.com/onecu-21/vlrf/releases/latest)

미니맵 위의 위치·시선·이동 궤적·사격선, 라운드별 타임라인, 점수판(K/D/A, HS% 발로란트·CS2 방식),
무기·탄약·크레딧·ACS·ADR 등을 보여 줍니다.

> 해석은 [**vrfkit**](https://github.com/yakisoba0728/vrfkit) (by yakisoba0728, Apache-2.0)
> 을 사용합니다.

## 개발

```bash
npm install
npm run tauri dev      # 데스크톱
npm run tauri build

# 브라우저판 (wasm32 대상과 Cargo.lock 과 같은 버전의 wasm-bindgen-cli 필요)
rustup target add wasm32-unknown-unknown
npm run build:wasm
npm run build:web      # 결과: dist-web/
```

```bash
cargo test -p replay-core
cargo run --release -p replay-core --example summary -- <file.vrf>
```

## 구성

| 경로 | 역할 |
|---|---|
| `crates/replay-core` | VRF → 2D 재생 모델 |
| `crates/replay-wasm` | 브라우저용 진입점 |
| `src-tauri` | 데스크톱 앱 (`load_replay` 명령) |
| `src` | 캔버스 재생 화면. UI 는 IBM Carbon (Gray 100). `src/platform` 이 데스크톱/웹 차이를 담는다 |
| `vendor/vrfkit` | 고정한 디코더 소스. [수정 내역](vendor/README.md) |

미니맵과 에이전트·무기 아이콘은 [valorant-api.com](https://valorant-api.com) 에서 받습니다.
연결할 수 없으면 이동 위치의 점묘를 배경으로 씁니다.

## 배포

- `main` 에 올리면 `web` 워크플로가 브라우저판을 GitHub Pages 에 배포합니다.
- `v*` 태그를 올리면 `windows-release` 워크플로가 설치 파일을 Releases 에 올립니다.

## 한계

- 게임 빌드 13.10 리플레이로 확인했습니다. 새 빌드는 vrfkit 갱신이 필요합니다.
- 팀(색상)은 라운드 시작 위치로 추정합니다.
- 부활은 서버의 부활 알림이 있는 경우만 반영합니다.
- 사격선은 발사 방향만 나타냅니다. 탄착 지점을 모르므로 길이가 고정이고 벽을 통과합니다.
- 스킬, 연막, 체력은 표시하지 않습니다.
- 스탯은 현재 재생 시각까지의 누적값이며 아군 피해는 제외합니다.
  HS% — 발로란트: 총기 적중 중 머리 비율. CS2: 처치 중 헤드샷 처치 비율.

## 라이선스

[Apache-2.0](LICENSE). 제3자 고지는 [NOTICE](NOTICE) 를 보세요.

Riot Games 와 무관한 비공식 도구입니다. VALORANT 와 관련 상표·자산은 Riot Games, Inc. 의 것입니다.
