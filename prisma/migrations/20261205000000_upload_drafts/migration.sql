ALTER TABLE nexora."UploadBatch"
  ADD COLUMN "ownerId" TEXT,
  ADD COLUMN "scope" TEXT,
  ADD COLUMN "manifest" JSONB;
