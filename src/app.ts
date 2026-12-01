import express from "express";
import cors from "cors";
import { agyRouter } from "./routes/agy.routes.js";
import { hlsRouter } from "./routes/hls.routes.js";
import {setEncodingCheckInterval} from "./services/encodingService.js";
import { setDownloadCheckInterval } from "./services/hlsDownloadService.js";

// Start the encoding check interval
setEncodingCheckInterval().catch((err) => {
    console.error("Failed to set encoding check interval:", err);
});

// Start the download check interval
setDownloadCheckInterval().catch((err) => {
    console.error("Failed to set download check interval:", err);
});

export const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Health check endpoint
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// API Routes
app.use("/api/agy", agyRouter);
app.use("/api/hls", hlsRouter);
