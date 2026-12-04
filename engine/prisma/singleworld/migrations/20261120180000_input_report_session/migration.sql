-- the staff panel's input recordings are looked up by session; an index only, so older versions are unaffected
CREATE INDEX "input_report_session_uuid_idx" ON "input_report"("session_uuid");
