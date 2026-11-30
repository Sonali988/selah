import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  base: "./",
  define: {
    // Transformers must use onnxruntime-web in the Electron renderer, not onnxruntime-node.
    "process.release": JSON.stringify({ name: "browser" }),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "shared"),
      "onnxruntime-node": path.resolve(__dirname, "src/shims/onnxruntime-node-stub.ts"),
    },
    dedupe: ["onnxruntime-web", "onnxruntime-common"],
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3847",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    target: "esnext",
  },
  optimizeDeps: {
    include: ["onnxruntime-web"],
    exclude: ["@xenova/transformers"],
  },
});