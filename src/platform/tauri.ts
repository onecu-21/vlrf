/** 데스크톱판: 네이티브 파일 대화상자와 Rust 디코더. */
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { element } from "../dom";
import type { Replay } from "../types";

/** 불러올 파일. 데스크톱판에서는 경로다. */
export type Source = string;

export async function choose(): Promise<Source | null> {
  return open({ filters: [{ name: "VALORANT replay", extensions: ["vrf"] }] });
}

export function onDrop(handler: (source: Source) => void) {
  void getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type !== "drop") return;
    const path = payload.paths.find((p) => p.toLowerCase().endsWith(".vrf"));
    if (path) handler(path);
  });
}

export const load = (source: Source) => invoke<Replay>("load_replay", { path: source });

/** 외부 링크는 웹뷰를 벗어나게 하므로 글자로만 보여 준다. */
export function about(): Node[] {
  return [
    element("p", "", "Apache-2.0 · github.com/onecu-21/vlrf"),
    element("p", "", "디코더: vrfkit (github.com/yakisoba0728/vrfkit)"),
    element("p", "", "Riot Games 와 무관한 비공식 도구입니다."),
  ];
}
