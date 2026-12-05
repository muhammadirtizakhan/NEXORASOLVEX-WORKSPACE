BEGIN;

CREATE TABLE "nexora"."Attendance" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "markedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("userId", "day"),
    CONSTRAINT "Attendance_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "nexora"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "nexora"."Attendance" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE nexora."Attendance" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
