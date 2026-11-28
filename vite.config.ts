import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// `--mode web` 은 Tauri 대신 WebAssembly 디코더를 쓰는 브라우저판을 만든다.
export default defineConfig(({ mode }) => ({
  clearScreen: false,
  resolve: {
    alias: {
      "@platform": file(mode === "web" ? "./src/platform/web.ts" : "./src/platform/tauri.ts"),
      "virtual:replay-wasm": file("./src/wasm-pkg/replay_wasm.js"),
    },
  },
  build: { outDir: mode === "web" ? "dist-web" : "dist" },
  worker: { format: "es" },
  css: {
    preprocessorOptions: {
      // Carbon 내부의 패키지 경로를 해석하고, 의존성의 Sass 경고는 숨긴다.
      scss: { loadPaths: ["node_modules"], quietDeps: true },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/crates/**", "**/target/**"] },
  },
}));
