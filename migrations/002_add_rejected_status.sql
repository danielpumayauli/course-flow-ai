-- Ensure existing databases allow 'rejected' status on course_runs.
DO $$
BEGIN
    ALTER TABLE course_runs DROP CONSTRAINT IF EXISTS course_runs_status_check;
    ALTER TABLE course_runs
        ADD CONSTRAINT course_runs_status_check
        CHECK (status IN ('planning', 'awaiting_approval', 'generating', 'completed', 'failed', 'rejected'));
EXCEPTION
    WHEN undefined_table THEN
        NULL;
END $$;
