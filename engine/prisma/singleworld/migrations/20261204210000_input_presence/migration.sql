-- EASCape: bot detection, input presence and quality. One row per player per 10 minutes (and at
-- logout) with the mouse, click, camera and focus packets their client sent against their in-game
-- actions, and how those clicks looked (engine/src/engine/entity/tracking/InputPresence.ts). The
-- website scores them; the game only records.

-- CreateTable
CREATE TABLE "bot_input_sample" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "session_uuid" TEXT NOT NULL,
    "timestamp" DATETIME NOT NULL,
    "coord" INTEGER NOT NULL,
    "ticks" INTEGER NOT NULL,
    "actions" INTEGER NOT NULL,
    "input_level" TEXT NOT NULL,
    "mouse_moves" INTEGER NOT NULL,
    "mouse_points" INTEGER NOT NULL,
    "mouse_travel" INTEGER NOT NULL,
    "clicks" INTEGER NOT NULL,
    "camera" INTEGER NOT NULL,
    "focus" INTEGER NOT NULL,
    "clicks_still" INTEGER NOT NULL,
    "clicks_jump" INTEGER NOT NULL,
    "top_pixel_clicks" INTEGER NOT NULL,
    "distinct_pixels" INTEGER NOT NULL,
    "click_gap_count" INTEGER NOT NULL,
    "click_gap_sum" INTEGER NOT NULL,
    "click_gap_sq_sum" INTEGER NOT NULL,
    "active_ticks" INTEGER NOT NULL,
    "breaks" INTEGER NOT NULL
);

-- CreateIndex
CREATE INDEX "bot_input_sample_timestamp_idx" ON "bot_input_sample"("timestamp");

-- CreateIndex
CREATE INDEX "bot_input_sample_session_uuid_idx" ON "bot_input_sample"("session_uuid");

-- EASCape: the client's own random device id, sent at login, so staff can link and ban devices.
-- Rows from before this have none.

-- AlterTable
ALTER TABLE "session" ADD COLUMN "device_id" TEXT;

-- CreateIndex
CREATE INDEX "session_device_id_idx" ON "session"("device_id");
