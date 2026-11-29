-- CreateTable
CREATE TABLE "UmiNotice" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "UmiNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UmiKV" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UmiKV_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "UmiNotice_key_key" ON "UmiNotice"("key");

-- CreateIndex
CREATE INDEX "UmiNotice_seenAt_createdAt_idx" ON "UmiNotice"("seenAt", "createdAt");
