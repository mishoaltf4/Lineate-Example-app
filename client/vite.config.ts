import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The browser only ever talks to this origin; /api is proxied to the Express
// server, so the auth cookie is same-origin and no CORS is involved.
const apiTarget = process.env.API_PROXY_TARGET ?? "http://localhost:4000";
const proxy = { "/api": { target: apiTarget, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy },
  preview: { port: 5173, host: true, proxy },
});
