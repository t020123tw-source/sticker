import dotenv from "dotenv";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import analyzeOrder from "./api/analyze-order.js";

dotenv.config();

function localAnalyzeApi() {
  return {
    name: "local-analyze-api",
    configureServer(server) {
      server.middlewares.use("/api/analyze-order", (req, res, next) => {
        if (req.method === "GET") {
          analyzeOrder(req, res).catch(next);
          return;
        }
        if (req.method !== "POST") {
          next();
          return;
        }
        const chunks = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", () => {
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            req.body = raw ? JSON.parse(raw) : {};
            Promise.resolve(analyzeOrder(req, res)).catch((error) => {
              if (!res.headersSent) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(JSON.stringify({ error: error.message || "辨識服務發生錯誤" }));
              }
            });
          } catch (error) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ error: "請求內容不是有效的 JSON" }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localAnalyzeApi()],
  server: {
    port: 5173,
  },
});
