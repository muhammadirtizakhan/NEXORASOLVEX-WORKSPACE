BEGIN;
SET LOCAL search_path = nexora, public;

ALTER TABLE "User" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Notification" ADD COLUMN "category" TEXT;
ALTER TABLE "Announcement" ADD COLUMN "authorId" TEXT;
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AnnouncementImage" (
    "id" TEXT PRIMARY KEY,
    "announcementId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "AnnouncementImage_announcementId_fkey" FOREIGN KEY ("announcementId")
        REFERENCES "Announcement"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AnnouncementImage_path_key" ON "AnnouncementImage"("path");
CREATE INDEX "AnnouncementImage_announcementId_position_idx" ON "AnnouncementImage"("announcementId", "position");

CREATE TABLE "CalendarReminder" (
    "id" TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "firedAt" TIMESTAMP(3),
    CONSTRAINT "CalendarReminder_projectId_fkey" FOREIGN KEY ("projectId")
        REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CalendarReminder_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CalendarReminder_userId_projectId_dueAt_idx" ON "CalendarReminder"("userId", "projectId", "dueAt");
CREATE INDEX "CalendarReminder_firedAt_dueAt_idx" ON "CalendarReminder"("firedAt", "dueAt");

DO $$
DECLARE table_name text;
DECLARE api_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['AnnouncementImage', 'CalendarReminder'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', table_name, api_role);
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
