-- UNKNOWN is a terminal state assigned when an abandoned request's
-- upstream outcome cannot be recovered. It must have a completion timestamp,
-- but response_status and duration_ms remain NULL because they are unknown.
ALTER TABLE usage_events
    DROP CONSTRAINT chk_usage_events_completion;

ALTER TABLE usage_events
    ADD CONSTRAINT chk_usage_events_completion
    CHECK (
        (state = 'PENDING' AND completed_at IS NULL)
        OR (state IN ('COMPLETED', 'INTERRUPTED', 'UNKNOWN')
            AND completed_at IS NOT NULL)
    );
