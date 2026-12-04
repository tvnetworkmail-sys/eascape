-- EASCape: banned devices. A login from a device id in here is refused with the account-ban
-- response (server/login/LoginServer.ts). Staff add rows from the staff panel.

-- CreateTable
CREATE TABLE "device_ban" (
    "device_id" TEXT NOT NULL PRIMARY KEY,
    "reason" TEXT,
    "staff_id" INTEGER,
    "created" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
