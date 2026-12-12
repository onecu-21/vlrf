# vendor

[English](README.md) · 한국어

## vrfkit

- 출처: <https://github.com/yakisoba0728/vrfkit>
- 커밋: `868dcda75f0fe0213edfff2d356d4a22e99ad98e`
- 라이선스: Apache-2.0 (`vrfkit/LICENSE`, `vrfkit/NOTICE.md`)
- 가져온 범위: `Cargo.toml`, `LICENSE`, `NOTICE.md`, `crates/`, `dev/vrf-testkit`
- 수정: `crates/vrfkit/src/pass.rs` 한 파일. wasm 에는 스레드가 없어
  `for_each_chunk` 가 압축을 순서대로 풀도록 대상별 구현을 추가했다.
  네이티브 빌드의 동작은 같다.

새 게임 빌드를 지원하려면 위 범위를 새 커밋으로 덮어쓰고 같은 수정을 다시 적용한다.
