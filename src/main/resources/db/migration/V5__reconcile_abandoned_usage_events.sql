-- An abandoned PENDING event means the process stopped before it could
-- durably record the upstream outcome. Do not invent an HTTP status code.
ALTER TABLE usage_events
    DROP CONSTRAINT usage_events_state_check;

ALTER TABLE usage_events
    ADD CONSTRAINT chk_usage_events_state
    CHECK (state IN ('PENDING', 'COMPLETED', 'INTERRUPTED', 'UNKNOWN'));

-- UNKNOWN is terminal like COMPLETED/INTERRUPTED and must carry a completion time.
-- The existing completion check already accepts non-PENDING states with completed_at.
