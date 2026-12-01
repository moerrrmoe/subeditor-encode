-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EncodingJob" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hlsDownloadId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "outputPath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EncodingJob_hlsDownloadId_fkey" FOREIGN KEY ("hlsDownloadId") REFERENCES "HLSDownload" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EncodingJob" ("createdAt", "hlsDownloadId", "id", "outputPath", "status", "updatedAt") SELECT "createdAt", "hlsDownloadId", "id", "outputPath", "status", "updatedAt" FROM "EncodingJob";
DROP TABLE "EncodingJob";
ALTER TABLE "new_EncodingJob" RENAME TO "EncodingJob";
CREATE TABLE "new_HLSDownload" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "url" TEXT NOT NULL,
    "downloadPath" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "quality" TEXT NOT NULL DEFAULT '1080p',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_HLSDownload" ("createdAt", "downloadPath", "id", "status", "updatedAt", "url") SELECT "createdAt", "downloadPath", "id", "status", "updatedAt", "url" FROM "HLSDownload";
DROP TABLE "HLSDownload";
ALTER TABLE "new_HLSDownload" RENAME TO "HLSDownload";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
