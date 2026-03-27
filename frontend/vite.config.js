import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import basicSsl from "@vitejs/plugin-basic-ssl";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  const backendPort = env.VITE_BACKEND_PUBLIC_PORT || env.BACKEND_PUBLIC_PORT || "5001";
  const defaultBackendUrl = `http://localhost:${backendPort}`;
  const backendTarget = env.VITE_DEV_BACKEND_URL || defaultBackendUrl;
  const devPort = Number(env.VITE_FRONTEND_DEV_PORT || env.FRONTEND_DEV_PORT || 5173);

  return {
    envDir: "..",
    plugins: [react(), basicSsl()],
    build: {
      sourcemap: true,
    },
    server: {
      host: "0.0.0.0",
      port: devPort,
      https: false,
      allowedHosts: [".trycloudflare.com"],
      proxy: {
        "/api": {
          target: backendTarget,
          changeOrigin: true,
        },
        "/uploads": {
          target: backendTarget,
          changeOrigin: true,
        },
      },
      // ใช้ origin นี้สำหรับ HMR/asset URL ตอนวิ่ง https ใน LAN
      // ถ้าไม่กำหนดจะใช้ host/port ปัจจุบัน (แก้เคส IP เปลี่ยนแล้ว asset/hmr ชี้ไปที่ IP เก่า)
      origin: env.VITE_DEV_ORIGIN || undefined,
    },
  };
});
