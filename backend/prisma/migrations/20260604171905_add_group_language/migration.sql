-- CreateEnum
CREATE TYPE "Language" AS ENUM ('EN', 'UK');

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "language" "Language" NOT NULL DEFAULT 'EN';
