import { Router, Request, Response } from "express";
import { prompt, proceed, startProceedJob, getAgyJob } from "../services/agyService.js";

const agyRouter = Router();

// Run quick prompt
agyRouter.post("/prompt", async (req: Request, res: Response) => {
    const promptText = req.body.prompt;
    const result = await prompt(promptText);
    return res.status(200).json({
        success: true,
        result
    });
});

// Asynchronous background job endpoint (Guaranteed NO 504 Gateway Timeout)
// Returns HTTP 202 Accepted immediately with jobId.
agyRouter.post("/proceed/async", (req: Request, res: Response) => {
    const { reference, source, prompt } = req.body;
    if (!reference || !source || !prompt) {
        return res.status(400).json({ error: "reference, source, and prompt are required" });
    }

    const jobId = startProceedJob(reference, source, prompt);

    return res.status(202).json({
        success: true,
        jobId,
        status: "processing",
        statusUrl: `/api/agy/jobs/${jobId}`,
        message: "Task started in background. Poll statusUrl to retrieve result."
    });
});

// Check background job status & get result
agyRouter.get("/jobs/:jobId", (req: Request, res: Response) => {
    const jobId = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
    const job = getAgyJob(jobId);

    if (!job) {
        return res.status(404).json({ error: "Job not found" });
    }

    return res.status(200).json({
        success: true,
        job
    });
});

// Synchronous endpoint with extended timeout (or auto-async if requested via ?async=true)
agyRouter.post("/proceed", async (req: Request, res: Response) => {
    // Extend socket timeout for this request to 10 minutes
    req.setTimeout(600000);
    res.setTimeout(600000);

    const { reference, source, prompt, async: isAsync } = req.body;
    const queryAsync = req.query.async === "true";

    // If client requested async processing
    if (isAsync || queryAsync) {
        const jobId = startProceedJob(reference, source, prompt);
        return res.status(202).json({
            success: true,
            jobId,
            status: "processing",
            statusUrl: `/api/agy/jobs/${jobId}`,
            message: "Task started in background. Poll statusUrl to retrieve result."
        });
    }

    try {
        const result = await proceed(reference, source, prompt);
        console.log(result)
        return res.status(200).json({
            success: true,
            result
        });
    } catch (error: any) {
        return res.status(500).json({
            success: false,
            error: error?.message || "Failed to process subtitle suggestions"
        });
    }
});

export { agyRouter };
