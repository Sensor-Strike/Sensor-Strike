import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/screen-ws": {
        target: "wss://localhost:8443",
        ws: true,
        secure: false,
      },
      "/ws": {
        target: "wss://localhost:8443",
        ws: true,
        secure: false,
      },
      "/controller": {
        target: "https://localhost:8443",
        secure: false,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
