import { execFile } from "node:child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface AgyJob {
    id: string;
    status: "pending" | "processing" | "completed" | "failed";
    result?: any;
    error?: string;
    createdAt: Date;
    completedAt?: Date;
}

const jobs = new Map<string, AgyJob>();

const createTempFolder = () => {
    const folderName = randomUUID();
    const folderPath = path.join(process.cwd(), `temp/${folderName}`);
    fs.mkdirSync(folderPath, { recursive: true });
    return folderPath;
};

const getSchemaPath = () => {
    const candidates = [
        path.join(process.cwd(), "src/services/agyschema/sub-suggestion.json"),
        path.join(process.cwd(), "services/agy-schema/sub-suggestion.json"),
        path.join(process.cwd(), "dist/services/agyschema/sub-suggestion.json")
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return candidates[0];
};

const proceed = async (reference: any, source: any, prompt: string) => {
    const temp_folder = createTempFolder();
    fs.writeFileSync(path.join(temp_folder, 'reference_file.json'), JSON.stringify(reference, null, 2));
    fs.writeFileSync(path.join(temp_folder, 'source_file.json'), JSON.stringify(source, null, 2));
    try {
        const schemaPath = getSchemaPath();
        const { stdout } = await execFileAsync(
            'agy',
            ['-p', prompt, '--output-format', 'json', '--json-schema', schemaPath, '--effort', 'medium'],
            {
                cwd: temp_folder,
                maxBuffer: 50 * 1024 * 1024, // 50MB buffer for large subtitle lists
                timeout: 1200000 // 20 minutes execution timeout
            }
        );
        const parsed = JSON.parse(stdout);
        console.log("agy finished successfully for temp folder:", temp_folder);
        return parsed?.response;
    } catch (error: any) {
        console.error("agy proceed error:", error);
        throw error;
    }
};

const startProceedJob = (reference: any, source: any, promptText: string): string => {
    const jobId = randomUUID();
    const job: AgyJob = {
        id: jobId,
        status: "processing",
        createdAt: new Date(),
    };
    jobs.set(jobId, job);

    // Run in background without holding HTTP connection
    proceed(reference, source, promptText)
        .then((result) => {
            job.status = "completed";
            job.result = result;
            job.completedAt = new Date();
        })
        .catch((err) => {
            job.status = "failed";
            job.error = err?.message || String(err);
            job.completedAt = new Date();
        });

    return jobId;
};

const getAgyJob = (jobId: string): AgyJob | undefined => {
    return jobs.get(jobId);
};

const prompt = async (prompt: string) => {
    try {
        const { stdout } = await execFileAsync('agy', ['-p', prompt], {
            maxBuffer: 50 * 1024 * 1024,
            timeout: 600000
        });
        return stdout;
    } catch (error) {
        console.error("agy prompt error:", error);
        return null;
    }
};

export { proceed, startProceedJob, getAgyJob, prompt };
