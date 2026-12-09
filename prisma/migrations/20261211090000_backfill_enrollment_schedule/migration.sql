-- Patch 3 (one-time data update, no schema change): older enrollments that
-- never stored their weekly slot get it from their class history, so they
-- hold their time like new bookings. Only enrollments that can hold a slot
-- are touched; ones that already have a time are left alone.
WITH target AS (
  SELECT id FROM "Enrollment"
  WHERE ("scheduleTime" IS NULL OR cardinality("scheduleDays") = 0)
    AND status::text IN (
      'PENDING_APPROVAL', 'APPROVED', 'ACTIVE',
      'PENDING_TEACHER_APPROVAL', 'PENDING_PARENT_RECONFIRMATION', 'PENDING_ADMIN_APPROVAL'
    )
),
usable AS (
  SELECT cs."enrollmentId", cs."scheduledTime", cs."scheduledDate"
  FROM "ClassSession" cs
  JOIN target ON target.id = cs."enrollmentId"
  WHERE cs."scheduledTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND cs."makeupForSessionId" IS NULL
    AND cs.status::text NOT IN ('CANCELLED', 'EXCUSED')
),
best AS (
  SELECT DISTINCT ON ("enrollmentId") "enrollmentId", "scheduledTime" AS t
  FROM (
    SELECT "enrollmentId", "scheduledTime", COUNT(*) AS n, MAX("scheduledDate") AS last_date
    FROM usable
    GROUP BY "enrollmentId", "scheduledTime"
  ) per_time
  ORDER BY "enrollmentId", n DESC, last_date DESC
),
per_day AS (
  SELECT u."enrollmentId", EXTRACT(DOW FROM u."scheduledDate")::int AS dow, COUNT(*) AS n
  FROM usable u
  JOIN best b ON b."enrollmentId" = u."enrollmentId" AND b.t = u."scheduledTime"
  GROUP BY u."enrollmentId", EXTRACT(DOW FROM u."scheduledDate")::int
),
days AS (
  -- Skip a weekday that shows up only a few times (a single moved class).
  SELECT "enrollmentId", array_agg(dow ORDER BY dow) AS d
  FROM (
    SELECT "enrollmentId", dow, n, MAX(n) OVER (PARTITION BY "enrollmentId") AS mx
    FROM per_day
  ) x
  WHERE n * 4 >= mx
  GROUP BY "enrollmentId"
)
UPDATE "Enrollment" e
SET "scheduleTime" = b.t,
    "scheduleDays" = d.d
FROM best b
JOIN days d ON d."enrollmentId" = b."enrollmentId"
WHERE e.id = b."enrollmentId";
