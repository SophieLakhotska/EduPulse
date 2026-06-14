-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "ai_text" TEXT;

-- CreateTable
CREATE TABLE "daily_questions" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "date_key" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "question" JSONB NOT NULL,
    "selected_option_idx" INTEGER,
    "is_correct" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMP(3),

    CONSTRAINT "daily_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_questions_student_id_created_at_idx" ON "daily_questions"("student_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_questions_student_id_date_key_key" ON "daily_questions"("student_id", "date_key");

-- AddForeignKey
ALTER TABLE "daily_questions" ADD CONSTRAINT "daily_questions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
