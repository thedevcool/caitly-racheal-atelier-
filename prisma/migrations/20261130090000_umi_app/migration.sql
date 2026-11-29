-- AlterTable
ALTER TABLE "UmiMemory" ADD COLUMN "doing" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "UmiChat" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UmiChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UmiMessage" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UmiMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UmiChat_updatedAt_idx" ON "UmiChat"("updatedAt");

-- CreateIndex
CREATE INDEX "UmiMessage_chatId_createdAt_idx" ON "UmiMessage"("chatId", "createdAt");

-- AddForeignKey
ALTER TABLE "UmiMessage" ADD CONSTRAINT "UmiMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "UmiChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
