-- Indexes on foreign-key columns that had none (Dec 2026). Additive only.
CREATE INDEX "GroupWaitlistEntry_studentId_idx" ON "GroupWaitlistEntry"("studentId");
CREATE INDEX "DemoBooking_courseId_idx" ON "DemoBooking"("courseId");
CREATE INDEX "DemoBooking_demoCouponId_idx" ON "DemoBooking"("demoCouponId");
CREATE INDEX "DemoBooking_studentId_idx" ON "DemoBooking"("studentId");
CREATE INDEX "RescheduleRequest_enrollmentId_idx" ON "RescheduleRequest"("enrollmentId");
CREATE INDEX "Certificate_parentId_idx" ON "Certificate"("parentId");
CREATE INDEX "ClassRequest_studentId_idx" ON "ClassRequest"("studentId");
