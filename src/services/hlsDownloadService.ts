import { YtDlp } from "ytdlp-nodejs";
import { VideoQuality } from "../@types/index.js";
import path from "node:path";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
import { enqueueEncodingJob, runNextJob } from "./encodingService.js";

/**
 * Builds a robust yt-dlp format selection chain.
 *
 * Why the fallback chain is needed:
 * In HLS (.m3u8) streams, the manifest format often lacks explicit height or separate audio metadata (yielding format 'pl' with height: undefined).
 * A rigid `bv*[height<=1080]+ba/b[height<=1080]` fails with "Requested format is not available".
 * The fallback chain guarantees success across all HLS stream types:
 * 1. bv*[height<=X]+ba  (best video under max height + best separate audio)
 * 2. b[height<=X]       (best pre-muxed audio/video stream under max height)
 * 3. bv*[height<=X]     (best video stream under max height if audio metadata is absent)
 * 4. b                  (best combined stream of any resolution)
 * 5. best               (any available stream including single playlist 'pl')
 */
let IS_DOWNLOADING = false;

export const getFormatSelector = (quality?: VideoQuality): string => {
    if (typeof quality === "string" && (quality.includes("[") || quality.includes("+") || quality.includes("/"))) {
        return quality;
    }

    if (!quality || quality === "best" || quality === "highest") {
        return "bv*+ba/b/best";
    }

    const heightMatch = String(quality).match(/\d+/);
    const height = heightMatch ? parseInt(heightMatch[0], 10) : 1080;

    return `bv*[height<=${height}]+ba/b[height<=${height}]/bv*[height<=${height}]/b/best`;
};

const executeDownload = async (
    hlsDownloadId: number,
    quality: VideoQuality = "1080p",
    concurrentFragments = 8,
    referer?: string
) => {
    const download = await prisma.hLSDownload.findUnique({
        where: { id: hlsDownloadId },
    });

    if (!download) {
        throw new Error(`HLSDownload ${hlsDownloadId} not found`);
    }

    const name = path.basename(download.downloadPath, path.extname(download.downloadPath));

    try {
        const outputDir = path.dirname(download.downloadPath);
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }

        const ytdlp = new YtDlp();
        const format = getFormatSelector(quality);

        console.log(`[${name}] Starting download with format: ${format}`);

        const result = await ytdlp.downloadAsync(download.url, {
            format,
            referer,
            mergeOutputFormat: "mp4",
            remuxVideo: "mp4",
            concurrentFragments,
            noPlaylist: true,
            output: download.downloadPath,
            onProgress: (data) => {
                console.log(`[${name}] ${data.percentage_str || ""}`);
            },
        });

        console.log(`[${name}] Download completed successfully`);
        return result;
    } catch (error) {
        console.error(`[${name}] Download error:`, error);
        throw error;
    }
};

const isAccessiable = async (url: string, referer?: string) => {
    try {
        const result = await fetch(url, {
            headers: {
                referer,
            },
        });
        return result.ok;
    } catch (error) {
        return false;
    }
}

const sanitizeDownloadName = (rawName: string): string => {
    const base = path.basename(String(rawName ?? "").trim()).replace(/\.mp4$/i, "");
    const cleaned = base
        .normalize("NFKC")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[._-]+|[._-]+$/g, "");

    return cleaned || `download-${Date.now()}`;
};

const enqueueDownload = async (url: string, name: string, _referer?: string, srtPath?: string, _quality?: VideoQuality, _concurrentFragments?: number) => {
    const downloadsDir = path.join(process.cwd(), "downloads");
    if (!fs.existsSync(downloadsDir)) {
        fs.mkdirSync(downloadsDir, { recursive: true });
    }
    const safeName = sanitizeDownloadName(name);
    const downloadPath = path.join(downloadsDir, `${safeName}.mp4`);
    const download = await prisma.hLSDownload.create({
        data: {
            url,
            downloadPath,
            status: "pending",
            srtPath: srtPath ? path.join(process.cwd(), srtPath) : null,
        },
    });
    return download;
}

const processNextDownload = async () => {
    if (IS_DOWNLOADING) return;
    IS_DOWNLOADING = true;
    try {
        if (await isBusy()) return;
        const download = await prisma.hLSDownload.findFirst({
            where: {
                status: "pending",
            },
            orderBy: {
                createdAt: "asc",
            },
        });
        if (!download) return;

        const claimed = await prisma.hLSDownload.updateMany({
            where: {
                id: download.id,
                status: "pending",
            },
            data: {
                status: "downloading",
            },
        });
        if (claimed.count === 0) return;

        try {
            await executeDownload(download.id);
            await prisma.hLSDownload.update({
                where: { id: download.id },
                data: { status: "completed" },
            });
            await enqueueEncodingJob(download.id);
            runNextJob().catch((err) => {
                console.error(`Failed to trigger encoding for download ${download.id}:`, err);
            });

        } catch (error) {
            await prisma.hLSDownload.update({
                where: { id: download.id },
                data: { status: "failed" },
            });
            console.error(`Download job ${download.id} failed:`, error);
        }
    } catch (error) {
        console.error("Download error:", error);
    } finally {
        IS_DOWNLOADING = false;
    }
}

const isBusy = async () => {
    const in_progress = await prisma.hLSDownload.count({
        where: {
            status: "downloading",
        },
    });
    return in_progress > 0;
}

const setDownloadCheckInterval = async () => {
    await prisma.hLSDownload.updateMany({
        where: {
            status: "downloading",
        },
        data: {
            status: "failed",
        },
    });
    setInterval(async () => {
        try {
            if (IS_DOWNLOADING) return;
            await processNextDownload();
        } catch (error) {
            console.error("Download error:", error);
        }
    }, 5000);
}

export { executeDownload, isAccessiable, enqueueDownload, processNextDownload, isBusy, setDownloadCheckInterval, sanitizeDownloadName };
