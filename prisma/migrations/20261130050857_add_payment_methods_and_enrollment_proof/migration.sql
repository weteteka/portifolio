-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('EXPRESS', 'UNITEL_MONEY', 'IBAN');

-- AlterTable
ALTER TABLE "CourseEnrollment" ADD COLUMN     "proofUrl" TEXT,
ADD COLUMN     "reviewMessage" TEXT;

-- CreateTable
CREATE TABLE "PaymentMethod" (
    "id" TEXT NOT NULL,
    "type" "PaymentMethodType" NOT NULL,
    "label" TEXT NOT NULL,
    "phone" TEXT,
    "iban" TEXT,
    "holderName" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_type_key" ON "PaymentMethod"("type");
