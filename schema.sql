-- =========================================
-- PTO TRACKER DATABASE SCHEMA
-- =========================================

-- =========================================
-- 1. USERS
-- =========================================

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('employee', 'hr'))
);


-- =========================================
-- 2. LEAVE TYPES
-- =========================================

CREATE TABLE leave_types (
    id SERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    annual_quota INT NOT NULL
);


-- =========================================
-- 3. COMPANY HOLIDAYS
-- =========================================

CREATE TABLE holidays (
    day DATE PRIMARY KEY,
    name TEXT NOT NULL
);


-- =========================================
-- 4. LEAVE REQUESTS
-- =========================================

CREATE TABLE leave_requests (
    id SERIAL PRIMARY KEY,

    user_id INT NOT NULL REFERENCES users(id),
    leave_type_id INT NOT NULL REFERENCES leave_types(id),

    from_date DATE NOT NULL,
    to_date DATE NOT NULL,

    days INT NOT NULL CHECK (days > 0),
    reason TEXT,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),

    decided_by INT REFERENCES users(id),
    decided_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    CHECK (to_date >= from_date),

    -- Decision details must be present only after a decision.
    CHECK (
        (status = 'pending' AND decided_by IS NULL AND decided_at IS NULL)
        OR
        (status IN ('approved', 'rejected')
            AND decided_by IS NOT NULL
            AND decided_at IS NOT NULL)
    )
);


-- =========================================
-- 5. REFRESH TOKENS
-- =========================================

CREATE TABLE refresh_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);


-- =========================================
-- 6. INDEXES
-- =========================================

-- Leave request indexes
CREATE INDEX idx_leave_requests_user_id
ON leave_requests(user_id);

CREATE INDEX idx_leave_requests_status
ON leave_requests(status);

CREATE INDEX idx_leave_requests_dates
ON leave_requests(from_date, to_date);

-- Refresh token expiry index
CREATE INDEX idx_refresh_tokens_expires_at
ON refresh_tokens(expires_at);


-- =========================================
-- 7. INITIAL LEAVE TYPES
-- =========================================

INSERT INTO leave_types (name, annual_quota)
VALUES
    ('Annual', 18),
    ('Sick', 10),
    ('Casual', 8);


-- =========================================
-- 8. INITIAL COMPANY HOLIDAYS
-- =========================================

INSERT INTO holidays (day, name)
VALUES
    ('2027-01-26', 'Republic Day'),
    ('2027-08-15', 'Independence Day'),
    ('2027-10-02', 'Gandhi Jayanti');


CREATE TABLE IF NOT EXISTS daily_hr_email_logs (
    summary_date DATE PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);