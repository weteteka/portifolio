-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "classDays" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "classEndTime" TEXT,
ADD COLUMN     "classStartTime" TEXT,
ADD COLUMN     "hoursPerDay" DOUBLE PRECISION,
ADD COLUMN     "totalHours" DOUBLE PRECISION;
