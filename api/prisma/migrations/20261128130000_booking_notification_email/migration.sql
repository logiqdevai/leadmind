-- AlterTable
ALTER TABLE "organisations" ADD COLUMN "booking_notification_email" TEXT;

-- AlterTable
ALTER TABLE "booking_notifications" ADD COLUMN "provider_message_id" TEXT;

-- CreateIndex
CREATE INDEX "booking_notifications_provider_message_id_idx" ON "booking_notifications"("provider_message_id");

-- Backfill: each organisation's booking alerts go to the sending address of its default email integration;
-- without one, the first Resend address available. No address found: stays empty (no organiser emails).
UPDATE "organisations" o
SET "booking_notification_email" = picked.from_email
FROM (
    SELECT DISTINCT ON (i.organisation_uuid) i.organisation_uuid, lower(trim(d.from_email)) AS from_email
    FROM "integrations" i
    JOIN "integration_accounts" a ON a.integration_uuid = i.uuid
    JOIN "integration_account_domains" d ON d.integration_account_uuid = a.uuid
    WHERE i.provider = 'RESEND' AND position('@' in d.from_email) > 0
    ORDER BY i.organisation_uuid,
             (a.account = i.default_account) DESC,
             d.is_default DESC,
             i.id ASC, a.id ASC, d.id ASC
) picked
WHERE o.uuid = picked.organisation_uuid;

-- logiqdev: petros@logiqdev.com is on Resend's suppression list, so alerts go to the shared inbox.
UPDATE "organisations" SET "booking_notification_email" = 'info@logiqdev.com' WHERE slug = 'logiqdev';
