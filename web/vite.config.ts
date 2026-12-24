import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Builds straight into the admin worker's static assets folder.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: {
    outDir: "../admin/public",
    emptyOutDir: true,
    // Libraries change less often than the app, so after a release the browser still has them.
    rollupOptions: { output: { manualChunks: { vendor: ["react", "react-dom", "react-dom/client", "react-router", "@tanstack/react-query", "sonner"] } } },
  },
  server: { proxy: { "/api": "http://localhost:8787" } },
});
