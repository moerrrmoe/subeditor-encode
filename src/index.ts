import "dotenv/config";
import { app } from "./app.js";

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`🚀 Express server running at http://localhost:${PORT}`);
  console.log(`📡 Health check: http://localhost:${PORT}/health`);
  console.log(`🤖 AGY API: http://localhost:${PORT}/api/agy`);
  console.log(`📹 HLS API: http://localhost:${PORT}/api/hls`);
});

// Extend HTTP server timeouts to 10 minutes for long AI workflows
server.setTimeout(600000);       // 10 minutes request socket timeout
server.keepAliveTimeout = 610000; // 10 minutes + 10s keep-alive
server.headersTimeout = 620000;   // 10 minutes + 20s headers timeout
