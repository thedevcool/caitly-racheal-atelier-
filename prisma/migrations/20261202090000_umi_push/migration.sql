-- CreateTable
CREATE TABLE "UmiPush" (
    "endpoint" TEXT NOT NULL,
    "keys" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UmiPush_pkey" PRIMARY KEY ("endpoint")
);
