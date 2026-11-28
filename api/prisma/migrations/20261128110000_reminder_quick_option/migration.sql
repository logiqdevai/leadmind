-- CreateEnum
CREATE TYPE "ReminderQuickOption" AS ENUM ('CALL_LATER', 'SEND_EMAIL', 'SEND_INFO', 'SEND_PROPOSAL', 'BOOK_MEETING', 'FOLLOW_UP', 'CHECK_IN', 'THEY_WILL_CALL');

-- AlterTable
ALTER TABLE "reminders" ADD COLUMN "quick_option" "ReminderQuickOption";

-- CreateIndex
CREATE INDEX "reminders_organisation_uuid_quick_option_idx" ON "reminders"("organisation_uuid", "quick_option");
