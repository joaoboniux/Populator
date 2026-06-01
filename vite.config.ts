import { defineConfig } from "vite";
import { resolve } from "path";

// Build do sandbox (code.ts) -> dist/code.js como IIFE single-file.
export default defineConfig({
  build: {
    emptyOutDir: false,
    outDir: "dist",
    lib: {
      entry: resolve(__dirname, "src/code.ts"),
      name: "code",
      formats: ["iife"],
      fileName: () => "code.js",
    },
    rollupOptions: {
      output: {
        extend: true,
        inlineDynamicImports: true,
      },
    },
    target: "es2017",
    minify: false,
  },
});
