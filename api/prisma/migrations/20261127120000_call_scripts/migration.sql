-- Call scripts: rich-text scripts with contact placeholders, one optional default per organisation.
CREATE TABLE "call_scripts" (
    "id" SERIAL NOT NULL,
    "uuid" TEXT NOT NULL,
    "organisation_uuid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_uuid" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "call_scripts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "call_scripts_uuid_key" ON "call_scripts"("uuid");

-- CreateIndex
CREATE INDEX "call_scripts_organisation_uuid_idx" ON "call_scripts"("organisation_uuid");

-- AddForeignKey
ALTER TABLE "call_scripts" ADD CONSTRAINT "call_scripts_organisation_uuid_fkey" FOREIGN KEY ("organisation_uuid") REFERENCES "organisations"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;
