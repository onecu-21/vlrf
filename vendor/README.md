# vendor

English · [한국어](README.ko-KR.md)

## vrfkit

- Source: <https://github.com/yakisoba0728/vrfkit>
- Commit: `868dcda75f0fe0213edfff2d356d4a22e99ad98e`
- License: Apache-2.0 (`vrfkit/LICENSE`, `vrfkit/NOTICE.md`)
- Imported: `Cargo.toml`, `LICENSE`, `NOTICE.md`, `crates/`, `dev/vrf-testkit`
- Modified: one file, `crates/vrfkit/src/pass.rs`. wasm has no threads, so a
  target-specific implementation was added that makes `for_each_chunk` decompress in order.
  Native builds behave the same.

To support a new game build, overwrite the paths above with a new commit and apply the same change again.
