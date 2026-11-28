/** `npm run build:wasm` 이 만드는 모듈. 시그니처는 `crates/replay-wasm` 과 같아야 한다. */
declare module "virtual:replay-wasm" {
  export default function init(): Promise<unknown>;
  /** `Replay` 모델의 JSON. 실패하면 예외를 던진다. */
  export function parse(data: Uint8Array): string;
}
