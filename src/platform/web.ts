/** 브라우저판: 파일은 기기 밖으로 나가지 않고 Web Worker 의 wasm 디코더가 읽는다. */
import { element } from "../dom";
import type { Replay } from "../types";
import type { WorkerReply } from "./worker";

export type Source = File;

const REPOSITORY = "https://github.com/onecu-21/vlrf";

export function choose(): Promise<Source | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".vrf";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function onDrop(handler: (source: Source) => void) {
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = [...(e.dataTransfer?.files ?? [])].find((f) =>
      f.name.toLowerCase().endsWith(".vrf"),
    );
    if (file) handler(file);
  });
}

/** 해석마다 새 워커를 만들어, 끝나면 wasm 메모리까지 돌려준다. */
export function load(file: Source): Promise<Replay> {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  return new Promise<Replay>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ("error" in data) reject(new Error(data.error));
      else resolve(JSON.parse(data.json) as Replay);
    };
    worker.onerror = (e) => reject(new Error(`디코더를 실행하지 못했습니다. ${e.message ?? ""}`));
    worker.postMessage(file);
  }).finally(() => worker.terminate());
}

function link(href: string, text: string): HTMLAnchorElement {
  const anchor = element("a", "cds--link", text) as HTMLAnchorElement;
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

export function about(): Node[] {
  const paragraph = (...parts: (Node | string)[]) => {
    const node = element("p", "");
    node.append(...parts);
    return node;
  };
  return [
    paragraph("리플레이 파일은 브라우저 안에서만 처리되며 업로드되지 않습니다."),
    paragraph(
      link(`${REPOSITORY}/releases/latest`, "Windows 앱 내려받기"),
      " · ",
      link(REPOSITORY, "소스 코드"),
      " · Apache-2.0",
    ),
    paragraph("디코더: ", link("https://github.com/yakisoba0728/vrfkit", "vrfkit")),
    paragraph("Riot Games 와 무관한 비공식 도구입니다."),
  ];
}
