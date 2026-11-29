CREATE TABLE plans (
    id UUID PRIMARY KEY,
    code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(80) NOT NULL,
    monthly_request_limit BIGINT NOT NULL CHECK (monthly_request_limit > 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_plans_code CHECK (code ~ '^[A-Z][A-Z0-9_]{1,23}$')
);

INSERT INTO plans (id, code, name, monthly_request_limit)
VALUES
    ('10000000-0000-0000-0000-000000000001', 'FREE', 'Free', 10000),
    ('10000000-0000-0000-0000-000000000002', 'PRO', 'Pro', 100000),
    ('10000000-0000-0000-0000-000000000003', 'ENTERPRISE', 'Enterprise', 1000000);

CREATE TABLE subscriptions (
    id UUID PRIMARY KEY,
    application_id UUID NOT NULL REFERENCES applications(id),
    plan_id UUID NOT NULL REFERENCES plans(id),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'CANCELED', 'EXPIRED')),
    current_period_start DATE NOT NULL,
    current_period_end DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_subscriptions_period
        CHECK (current_period_end > current_period_start),
    CONSTRAINT chk_subscriptions_period_start
        CHECK (EXTRACT(DAY FROM current_period_start) = 1),
    CONSTRAINT chk_subscriptions_calendar_month
        CHECK (current_period_end = (current_period_start + INTERVAL '1 month')::date)
);

-- Existing applications receive the Free plan when this migration is applied.
INSERT INTO subscriptions (
    id, application_id, plan_id, status, current_period_start, current_period_end
)
SELECT
    gen_random_uuid(),
    a.id,
    p.id,
    'ACTIVE',
    date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
    (date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 month')::date
FROM applications a
CROSS JOIN plans p
WHERE p.code = 'FREE';

CREATE UNIQUE INDEX uq_subscriptions_one_active_per_application
    ON subscriptions(application_id) WHERE status = 'ACTIVE';

CREATE INDEX idx_subscriptions_plan_status
    ON subscriptions(plan_id, status);

ALTER TABLE api_keys
    ADD CONSTRAINT uq_api_keys_id_application UNIQUE (id, application_id);

ALTER TABLE api_routes
    ADD CONSTRAINT uq_api_routes_id_application UNIQUE (id, application_id);

CREATE TABLE monthly_usage (
    id UUID PRIMARY KEY,
    application_id UUID NOT NULL REFERENCES applications(id),
    period_start DATE NOT NULL,
    request_count BIGINT NOT NULL DEFAULT 0 CHECK (request_count >= 0),
    quota_limit BIGINT NOT NULL CHECK (quota_limit > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_monthly_usage_application_period
        UNIQUE (application_id, period_start),
    CONSTRAINT chk_monthly_usage_period_start
        CHECK (EXTRACT(DAY FROM period_start) = 1),
    CONSTRAINT chk_monthly_usage_not_over_quota
        CHECK (request_count <= quota_limit)
);

CREATE INDEX idx_monthly_usage_period
    ON monthly_usage(period_start DESC);

CREATE TABLE usage_events (
    id UUID PRIMARY KEY,
    application_id UUID NOT NULL REFERENCES applications(id),
    api_key_id UUID NOT NULL,
    route_id UUID NOT NULL,
    period_start DATE NOT NULL,
    request_method VARCHAR(10) NOT NULL,
    route_key VARCHAR(63) NOT NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    state VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (state IN ('PENDING', 'COMPLETED', 'INTERRUPTED')),
    response_status INTEGER,
    duration_ms BIGINT,
    completed_at TIMESTAMPTZ,
    CONSTRAINT fk_usage_events_api_key_application
        FOREIGN KEY (api_key_id, application_id)
        REFERENCES api_keys(id, application_id),
    CONSTRAINT fk_usage_events_route_application
        FOREIGN KEY (route_id, application_id)
        REFERENCES api_routes(id, application_id),
    CONSTRAINT fk_usage_events_application_period
        FOREIGN KEY (application_id, period_start)
        REFERENCES monthly_usage(application_id, period_start),
    CONSTRAINT chk_usage_events_response_status
        CHECK (response_status IS NULL OR response_status BETWEEN 100 AND 599),
    CONSTRAINT chk_usage_events_duration
        CHECK (duration_ms IS NULL OR duration_ms >= 0),
    CONSTRAINT chk_usage_events_completion
        CHECK (
            (state = 'PENDING' AND completed_at IS NULL)
            OR (state IN ('COMPLETED', 'INTERRUPTED') AND completed_at IS NOT NULL)
        )
);

CREATE INDEX idx_usage_events_application_requested
    ON usage_events(application_id, requested_at DESC, id DESC);

CREATE INDEX idx_usage_events_application_period
    ON usage_events(application_id, period_start, requested_at DESC);

CREATE INDEX idx_usage_events_api_key_requested
    ON usage_events(api_key_id, requested_at DESC);

CREATE INDEX idx_usage_events_pending
    ON usage_events(requested_at)
    WHERE state = 'PENDING';
