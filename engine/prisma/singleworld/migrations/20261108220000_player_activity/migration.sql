-- EASCape: what players do on the website that no other table records (Discord link, unlink and recovery). Kept 90 days. Never holds Discord names or addresses: staff level 2 can read this

-- CreateTable
CREATE TABLE "player_activity" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "account_id" INTEGER NOT NULL,
    "event" TEXT NOT NULL,
    "created" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "player_activity_created_idx" ON "player_activity"("created");
