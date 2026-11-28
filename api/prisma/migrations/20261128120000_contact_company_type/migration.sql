-- AlterTable
ALTER TABLE "Contact" ADD COLUMN "company_type" TEXT;

-- CreateIndex
CREATE INDEX "Contact_organisation_uuid_company_type_idx" ON "Contact"("organisation_uuid", "company_type");
