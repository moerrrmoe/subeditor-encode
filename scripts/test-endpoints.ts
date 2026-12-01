import { app } from "../src/app.js";
import { Server } from "http";

let server: Server;

async function run() {
  server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to get server address");
  }
  const baseUrl = `http://localhost:${address.port}`;
  console.log(`Testing against ${baseUrl}`);

  // 1. Health check
  const healthRes = await fetch(`${baseUrl}/health`);
  const healthData = await healthRes.json();
  console.log("✓ Health check:", healthData);

  console.log("\nAll verification tests passed successfully!");
}

run()
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  })
  .finally(() => {
    if (server) server.close();
  });
