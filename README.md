# VRF Replay 2D

English · [한국어](README.ko-KR.md)

Plays VALORANT `.vrf` replays as a top-down view.

- **Browser:** <https://vlrf.onecu.dev> (files are not uploaded; they are processed inside the browser)
- **Windows x64 app:** [Releases](https://github.com/onecu-21/vlrf/releases/latest)

It shows positions, view directions, movement trails and shot lines on the minimap, a per-round timeline, a scoreboard (K/D/A, HS% the VALORANT and CS2 ways),
weapons, ammo, credits, ACS, ADR and more.

> Parsing is done by [**vrfkit**](https://github.com/yakisoba0728/vrfkit) (by yakisoba0728, Apache-2.0).

## Development

```bash
npm install
npm run tauri dev      # desktop
npm run tauri build

# Browser build (needs the wasm32 target and wasm-bindgen-cli at the same version as in Cargo.lock)
rustup target add wasm32-unknown-unknown
npm run build:wasm
npm run build:web      # output: dist-web/
```

```bash
cargo test -p replay-core
cargo run --release -p replay-core --example summary -- <file.vrf>
```

## Layout

| Path | Role |
|---|---|
| `crates/replay-core` | VRF → 2D playback model |
| `crates/replay-wasm` | Entry point for the browser |
| `src-tauri` | Desktop app (`load_replay` command) |
| `src` | Canvas playback screen. The UI is IBM Carbon (Gray 100). `src/platform` holds the desktop/web differences |
| `vendor/vrfkit` | Pinned decoder source. [Changes](vendor/README.md) |

The minimap and the agent and weapon icons are fetched from [valorant-api.com](https://valorant-api.com).
When it can't be reached, a dot plot of the movement positions is used as the background.

## Releases

- Pushing to `main` makes the `web` workflow deploy the browser build to GitHub Pages.
- Pushing a `v*` tag makes the `windows-release` workflow upload the installer to Releases.

## Limitations

- Checked with replays from game build 13.10. Newer builds need a vrfkit update.
- Teams (colors) are inferred from round start positions.
- Revivals are reflected only when the server sends a revival notice.
- Shot lines show only the firing direction. The impact point is unknown, so they have a fixed length and pass through walls.
- Abilities, smokes and health are not shown.
- Stats are cumulative up to the current playback time and exclude friendly damage.
  HS%: VALORANT counts the share of gun hits on the head; CS2 counts the share of kills that were headshots.

## License

[Apache-2.0](LICENSE). See [NOTICE](NOTICE) for third-party notices.

This is an unofficial tool not affiliated with Riot Games. VALORANT and related trademarks and assets belong to Riot Games, Inc.
