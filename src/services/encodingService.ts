import { prisma } from "../lib/prisma.js";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { Bot, InputFile } from "grammy";

const execFileAsync = promisify(execFile);

let IS_ENCODING: boolean = false;
let encodingInterval: NodeJS.Timeout | null = null;
let bot: Bot | null = null;

const getBot = () => {
    const token = process.env.TELEGRAM_BOT_API;
    if (!token) {
        throw new Error("TELEGRAM_BOT_API is not set");
    }
    if (!bot) {
        bot = new Bot(token, {
            client: {
                apiRoot: "http://localhost:8081",
            },
        });
    }
    return bot;
};

const enqueueEncodingJob = async (hlsDownloadId: number) => {
    return prisma.encodingJob.create({
        data: {
            hlsDownloadId,
            status: "pending",
        }
    });
};

const isBusy = async () => {
    const running = await prisma.encodingJob.findFirst({
        where: {
            status: "processing"
        }
    });
    return !!running;
};

const runNextJob = async () => {
    if (IS_ENCODING) return;
    IS_ENCODING = true;

    try {
        if (await isBusy()) return;

        const job = await prisma.encodingJob.findFirst({
            where: {
                status: "pending"
            },
            orderBy: {
                createdAt: "asc"
            }
        });

        if (!job) return;

        const claimed = await prisma.encodingJob.updateMany({
            where: {
                id: job.id,
                status: "pending"
            },
            data: {
                status: "processing"
            }
        });
        if (claimed.count === 0) return;

        try {
            const outputPath = await encodeVideo(job.hlsDownloadId);
            if (!outputPath) {
                throw new Error(`Encoding produced no output path for job ${job.id}`);
            }
            await uploadToTelegram(outputPath);
            await prisma.encodingJob.update({
                where: {
                    id: job.id
                },
                data: {
                    status: "completed",
                    outputPath,
                }
            });
        } catch (e) {
            await prisma.encodingJob.update({
                where: {
                    id: job.id
                },
                data: {
                    status: "failed"
                }
            });
            console.error(`Encoding job ${job.id} failed:`, e);
        } finally {
            await removeEveryThingRelatedToDownload(job?.hlsDownloadId);
        }
    } catch (error) {
        console.error("Error processing encoding queue:", error);
    } finally {

        IS_ENCODING = false;
    }
};

const encodeVideo = async (hlsDownloadId: number) => {
    const hlsDownload = await prisma.hLSDownload.findUnique({
        where: {
            id: hlsDownloadId
        }
    });

    if (!hlsDownload) {
        throw new Error(`HLS download with ID ${hlsDownloadId} not found`);
    }

    const inputPath = hlsDownload.downloadPath;
    const srtPath = hlsDownload.srtPath;
    const fileNameWithoutExtension = inputPath.split('/').pop()?.split('.').slice(0, -1).join('.');
    if (!fileNameWithoutExtension) {
        throw new Error(`Invalid input path: ${inputPath}`);
    }
    const encodedDir = path.join(process.cwd(), "encoded");
    fs.mkdirSync(encodedDir, { recursive: true });
    const outputPath = path.join(encodedDir, `${fileNameWithoutExtension}.mp4`);

    const fontFile = `${process.env.FONT}/Pyidaungsu-2.5.3_Bold.ttf`;

    const videoFilter = [
        `subtitles='${srtPath}':fontsdir='${process.env.FONT}':force_style='FontName=Pyidaungsu,Fontsize=24'`,
        `drawtext=fontfile='${fontFile}':text='ChannelNay.com':x=w-tw-24:y=24:fontsize=25:fontcolor=white@0.85:shadowcolor=black@0.7:shadowx=2:shadowy=2`
    ].join(",");

    const ffmpegArgs = [
        "-y",
        "-nostdin",
        "-i", inputPath,
        "-vf", videoFilter,
        "-c:v", "libx264",
        "-c:a", "copy",
        "-preset", "fast",
        "-crf", "22",
    ];

    const ffmpegProcess = spawn("ffmpeg", [...ffmpegArgs, outputPath]);
    return new Promise<string | undefined>((resolve, reject) => {
        ffmpegProcess.stdout.on("data", (data) => {
            console.log(`FFmpeg stdout: ${data}`);
        });

        ffmpegProcess.stderr.on("data", (data) => {
            console.error(`FFmpeg stderr: ${data}`);
        });

        ffmpegProcess.on("error", (error) => {
            console.error(`FFmpeg process error: ${error}`);
            reject(error);
        });

        ffmpegProcess.on("close", (code) => {
            if (code === 0) {
                console.log(`Encoding completed successfully for download ID ${hlsDownloadId}`);
                resolve(outputPath);
            } else {
                reject(new Error(`FFmpeg process exited with code ${code}`));
            }
        });
    })
};

const setEncodingCheckInterval = async () => {
    if (encodingInterval) return;

    await prisma.encodingJob.updateMany({
        where: {
            status: "processing",
        },
        data: {
            status: "failed",
        },
    });

    encodingInterval = setInterval(async () => {
        try {
            if (IS_ENCODING) return;
            await runNextJob();
        } catch (error) {
            console.error("Error processing encoding queue:", error);
        }
    }, 5000);
};

const uploadToTelegram = async (filePath: string) => {
    const channelId = process.env.TELEGRAM_CHANNEL_ID;
    const fileNameWithoutExtension = filePath.split('/').pop()?.split('.').slice(0, -1).join('.');
    if (!channelId) {
        throw new Error("TELEGRAM_CHANNEL_ID is not set");
    }

    const telegramBot = getBot();
    const { duration, width, height } = await getMetadataOfVideo(filePath);
    const thumbnailPath = await extractThumbnail(filePath, duration);
    try {
        await telegramBot.api.sendVideo(channelId, new InputFile(filePath), {
            supports_streaming: true,
            ...(duration !== undefined ? { duration } : {}),
            ...(width !== undefined ? { width } : {}),
            ...(height !== undefined ? { height } : {}),
            ...(thumbnailPath ? { thumbnail: new InputFile(thumbnailPath) } : {}),
            caption: fileNameWithoutExtension
        });
    } catch (err) {
        console.error("Error uploading to Telegram:", err);
        try {
            await telegramBot.api.sendMessage(channelId, "Something went wrong while uploading");
        } catch (notifyErr) {
            console.error("Error sending failure notification to Telegram:", notifyErr);
        }
        throw err;
    } finally {
        if (thumbnailPath && fs.existsSync(thumbnailPath)) {
            fs.unlinkSync(thumbnailPath);
        }
    }
};

export const testSendMessage = async () => {
    const telegramBot = getBot();
    const channelId = process.env.TELEGRAM_CHANNEL_ID;
    if (!channelId) {
        throw new Error("TELEGRAM_CHANNEL_ID is not set");
    }
    try {
        await telegramBot.api.sendMessage(channelId, "Test message");
    } catch (err) {
        console.error("Error sending test message:", err);
        throw err;
    }
};

interface VideoMetadata {
    duration?: number;
    width?: number;
    height?: number;
}

const getMetadataOfVideo = async (videoPath: string): Promise<VideoMetadata> => {
    const { stdout } = await execFileAsync("ffprobe", [
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        videoPath,
    ]);

    const parsed = JSON.parse(stdout) as {
        format?: { duration?: string };
        streams?: Array<{
            codec_type?: string;
            width?: number;
            height?: number;
            duration?: string;
        }>;
    };

    const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
    const rawDuration = Number(parsed.format?.duration ?? videoStream?.duration);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.round(rawDuration)
        : undefined;

    return {
        duration,
        width: videoStream?.width,
        height: videoStream?.height,
    };
};

const extractThumbnail = async (videoPath: string, duration?: number): Promise<string | undefined> => {
    const baseName = path.basename(videoPath, path.extname(videoPath));
    const thumbnailPath = path.join(path.dirname(videoPath), `${baseName}-thumb.jpg`);
    const seekSeconds = duration && duration > 2 ? Math.min(Math.floor(duration * 0.1), 10) : 0;

    try {
        await execFileAsync("ffmpeg", [
            "-y",
            "-nostdin",
            "-ss", String(seekSeconds),
            "-i", videoPath,
            "-vframes", "1",
            "-vf", "scale=320:320:force_original_aspect_ratio=decrease",
            "-q:v", "4",
            thumbnailPath,
        ]);

        return fs.existsSync(thumbnailPath) ? thumbnailPath : undefined;
    } catch (err) {
        console.error("Error extracting thumbnail:", err);
        return undefined;
    }
};

const removeEveryThingRelatedToDownload = async (downloadId: number) => {
    const hlsDownload = await prisma.hLSDownload.findUnique({
        where: { id: downloadId }
    });
    const fileNameWithoutExtension = hlsDownload?.downloadPath?.split('/').pop()?.split('.').slice(0, -1).join('.');
    if (!hlsDownload) return;

    if (hlsDownload.downloadPath) {
        fs.unlinkSync(hlsDownload.downloadPath);
    }
    if (hlsDownload.srtPath) {
        fs.unlinkSync(hlsDownload.srtPath);
    }
    if (fileNameWithoutExtension) {
        const encodedDir = path.join(process.cwd(), "encoded");
        const outputPath = path.join(encodedDir, `${fileNameWithoutExtension}.mp4`);
        if (fs.existsSync(outputPath)) {
            fs.unlinkSync(outputPath);
        }
    }

    await prisma.hLSDownload.delete({
        where: { id: downloadId }
    });
};

export { enqueueEncodingJob, runNextJob, isBusy, setEncodingCheckInterval };
