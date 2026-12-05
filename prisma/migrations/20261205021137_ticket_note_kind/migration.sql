-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('NOTE', 'SOLUTION', 'STEP');

-- AlterTable
ALTER TABLE "TicketNote" ADD COLUMN     "kind" "NoteKind" NOT NULL DEFAULT 'NOTE';
