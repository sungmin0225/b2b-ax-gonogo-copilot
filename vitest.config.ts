import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * 엔진 순수 함수 단위 테스트 설정입니다.
 * 필요한 환경변수: 없음
 */

export default defineConfig({
  server: { host: "127.0.0.1", hmr: false },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
