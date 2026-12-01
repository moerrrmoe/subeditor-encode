import { prisma } from "../lib/prisma.js";
import { spawn } from "node:child_process"
import path from "node:path";

let IS_ENCODING: boolean = false;
let encodingInterval: NodeJS.Timeout | null = null;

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
            await encodeVideo(job.hlsDownloadId);
            await prisma.encodingJob.update({
                where: {
                    id: job.id
                },
                data: {
                    status: "completed",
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
    const outputPath = path.join(process.cwd(), "encoded", `${fileNameWithoutExtension}.mp4`);

    const ffmpegArgs = [
        "-i", inputPath,
        "-vf", `subtitles='${srtPath}':force_style='FontName=Pyidaungsu,Fontsize=20'`,
        "-c:v", "libx264",
        "-c:a", "copy",
        "-preset", "fast",
        "-crf", "22"]

    const ffmpegProcess = spawn("ffmpeg", [...ffmpegArgs, outputPath]);
    return new Promise<void>((resolve, reject) => {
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
                resolve();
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

export { enqueueEncodingJob, runNextJob, isBusy, setEncodingCheckInterval };
