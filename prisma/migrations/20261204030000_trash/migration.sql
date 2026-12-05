BEGIN;
ALTER TABLE nexora."Project" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE nexora."Task" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE nexora."Submission" ADD COLUMN "withdrawnAt" TIMESTAMP(3);
CREATE INDEX "Project_deletedAt_idx" ON nexora."Project" ("deletedAt");
CREATE INDEX "Task_deletedAt_idx" ON nexora."Task" ("deletedAt");
COMMIT;
