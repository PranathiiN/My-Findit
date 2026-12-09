import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The dev server proxies /api to the backend so the session cookie is first-party (same origin).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { "/api": { target: process.env.VITE_API_PROXY ?? "http://localhost:4000", changeOrigin: false } } },
  preview: { port: 4173, proxy: { "/api": { target: process.env.VITE_API_PROXY ?? "http://localhost:4000" } } },
  build: { rollupOptions: { output: { manualChunks: { react: ["react", "react-dom", "react-router-dom"], query: ["@tanstack/react-query"], charts: ["recharts"], forms: ["react-hook-form", "@hookform/resolvers", "zod"] } } } },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test/setup.ts"], css: false },
});
