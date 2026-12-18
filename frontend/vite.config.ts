import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const BACKEND_TARGET = "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/send_message": {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      "/openapi.json": {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      "/runs": {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
    },
  },
});
