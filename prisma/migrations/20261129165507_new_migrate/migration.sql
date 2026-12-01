-- CreateTable
CREATE TABLE "HLSDownload" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "url" TEXT NOT NULL,
    "downloadPath" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "EncodingJob" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hlsDownloadId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "outputPath" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EncodingJob_hlsDownloadId_fkey" FOREIGN KEY ("hlsDownloadId") REFERENCES "HLSDownload" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
