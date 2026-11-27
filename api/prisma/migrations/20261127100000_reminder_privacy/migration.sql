-- Private reminders: only the member who created one can see it.
ALTER TABLE "reminders" ADD COLUMN "is_private" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "created_by_user_uuid" TEXT;
