import { Router } from "express";
import { executeDownload, isAccessiable } from "../services/hlsDownloadService.js";
import multer from "multer";
import { enqueueDownload } from "../services/hlsDownloadService.js";

const hlsRouter = Router();
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, "uploads/");
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const extension = file.originalname.split('.').pop();
        cb(null, uniqueSuffix+"." + extension);
    },
})
const upload = multer({ storage: storage });

hlsRouter.post("/download", upload.single("subtitle"), async (req, res) => {
    try {
        if (!req.file) return;

        const subPath = req?.file?.path;
        const { url, name, referer } = req.body;
        const download = await enqueueDownload(url, name, referer, subPath);
        res.status(200).json({ message: "Download initiated", downloadId: download.id });

    } catch (err: any) {
        res.status(500).json({ message: "Failed to initiate download", error: err.message });
    }
});

hlsRouter.get("/is-accessiable", async (req, res) => {
    try {
        const { url, referer } = req.query;
        const accessiable = await isAccessiable(url as string, referer as string);
        res.status(200).json({ accessiable });
    } catch (err: any) {
        res.status(500).json({ message: "Failed to check accessiability", error: err.message });
    }
});

export { hlsRouter };
