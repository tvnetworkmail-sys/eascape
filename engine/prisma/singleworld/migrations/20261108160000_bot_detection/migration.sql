-- EASCape: bot detection for the staff panel, and the indexes its background job and the panel use

-- CreateTable
CREATE TABLE "bot_activity_sample" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "session_uuid" TEXT NOT NULL,
    "timestamp" DATETIME NOT NULL,
    "coord" INTEGER NOT NULL,
    "actions" INTEGER NOT NULL,
    "gap_count" INTEGER NOT NULL,
    "gap_sum" INTEGER NOT NULL,
    "gap_sq_sum" INTEGER NOT NULL,
    "pauses" INTEGER NOT NULL,
    "hist" TEXT NOT NULL,
    "targets" TEXT NOT NULL,
    "xp" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "bot_suspect" (
    "account_id" INTEGER NOT NULL PRIMARY KEY,
    "score" INTEGER NOT NULL,
    "level" TEXT NOT NULL,
    "signals" TEXT NOT NULL,
    "signal_keys" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "status_note" TEXT,
    "status_by" INTEGER,
    "status_at" DATETIME,
    "cleared_score" INTEGER,
    "cleared_keys" TEXT,
    "reflagged" INTEGER NOT NULL DEFAULT 0,
    "first_flagged" DATETIME NOT NULL,
    "updated" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "bot_detect_state" (
    "id" INTEGER NOT NULL PRIMARY KEY,
    "last_run" DATETIME,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "accounts" INTEGER NOT NULL DEFAULT 0,
    "accounts_with_data" INTEGER NOT NULL DEFAULT 0,
    "samples" INTEGER NOT NULL DEFAULT 0,
    "baseline" TEXT
);

-- CreateIndex
CREATE INDEX "bot_activity_sample_timestamp_idx" ON "bot_activity_sample"("timestamp");

-- CreateIndex
CREATE INDEX "bot_activity_sample_session_uuid_idx" ON "bot_activity_sample"("session_uuid");

-- CreateIndex
CREATE INDEX "bot_suspect_status_score_idx" ON "bot_suspect"("status", "score");

-- CreateIndex
CREATE INDEX "session_account_id_idx" ON "session"("account_id");

-- CreateIndex
CREATE INDEX "session_ip_idx" ON "session"("ip");

-- CreateIndex
CREATE INDEX "session_timestamp_idx" ON "session"("timestamp");

-- CreateIndex
CREATE INDEX "session_log_session_uuid_timestamp_idx" ON "session_log"("session_uuid", "timestamp");

-- CreateIndex
CREATE INDEX "session_log_event_timestamp_idx" ON "session_log"("event", "timestamp");

-- CreateIndex
CREATE INDEX "session_wealth_timestamp_idx" ON "session_wealth"("timestamp");

-- CreateIndex
CREATE INDEX "session_wealth_session_uuid_idx" ON "session_wealth"("session_uuid");

-- CreateIndex
CREATE INDEX "report_offender_idx" ON "report"("offender");
