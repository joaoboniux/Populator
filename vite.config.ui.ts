import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { resolve } from "path";

// Build da UI -> dist/ui.html com todo CSS/JS inline.
export default defineConfig({
  root: resolve(__dirname, "src"),
  plugins: [viteSingleFile()],
  build: {
    emptyOutDir: false,
    outDir: resolve(__dirname, "dist"),
    rollupOptions: {
      input: resolve(__dirname, "src/ui.html"),
    },
    target: "es2017",
    minify: false,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
