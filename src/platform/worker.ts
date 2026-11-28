import init, { parse } from "virtual:replay-wasm";

export type WorkerReply = { json: string } | { error: string };

const reply = (message: WorkerReply) => postMessage(message);

onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    await init();
    reply({ json: parse(new Uint8Array(await data.arrayBuffer())) });
  } catch (error) {
    // wasm 이 중단되면(panic) RuntimeError 가 온다.
    reply({ error: String(error) });
  }
};
