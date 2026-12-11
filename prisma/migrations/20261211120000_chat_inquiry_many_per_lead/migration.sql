-- DropIndex
DROP INDEX "ChatInquiry_leadId_key";

-- CreateIndex
CREATE INDEX "ChatInquiry_leadId_idx" ON "ChatInquiry"("leadId");

