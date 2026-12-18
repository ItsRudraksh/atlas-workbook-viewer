-- Atlas Platform V4 initial OLTP schema
-- Compatible with PostgreSQL 16 and H2 (MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE)

CREATE TABLE users (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL,
    hierarchy_rank INTEGER NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    last_login_at TIMESTAMP
);

CREATE TABLE user_permissions (
    user_id VARCHAR(64) NOT NULL,
    permission VARCHAR(64) NOT NULL,
    PRIMARY KEY (user_id, permission),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE feature_flags (
    id INTEGER PRIMARY KEY,
    max_tier VARCHAR(16) NOT NULL,
    allow_uploads BOOLEAN NOT NULL DEFAULT TRUE,
    allow_exports BOOLEAN NOT NULL DEFAULT TRUE,
    allow_portfolio BOOLEAN NOT NULL DEFAULT TRUE,
    allow_competitors BOOLEAN NOT NULL DEFAULT TRUE,
    allow_pivot BOOLEAN NOT NULL DEFAULT TRUE,
    allow_audit BOOLEAN NOT NULL DEFAULT TRUE,
    allow_reconcile BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by VARCHAR(64),
    updated_at TIMESTAMP NOT NULL
);

CREATE TABLE workbooks (
    id VARCHAR(64) PRIMARY KEY,
    original_filename VARCHAR(512) NOT NULL,
    display_name VARCHAR(512) NOT NULL,
    parquet_path VARCHAR(1024) NOT NULL,
    file_hash VARCHAR(128) NOT NULL,
    size_bytes BIGINT NOT NULL,
    row_count BIGINT NOT NULL,
    sheet_count INTEGER NOT NULL,
    sheets_json TEXT NOT NULL,
    columns_json TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    uploaded_by_user_id VARCHAR(64) NOT NULL,
    uploaded_by_name VARCHAR(255) NOT NULL,
    uploaded_at TIMESTAMP NOT NULL
);

CREATE TABLE portfolio_catalog (
    id INTEGER PRIMARY KEY,
    catalog_json TEXT NOT NULL,
    updated_by VARCHAR(64),
    updated_at TIMESTAMP NOT NULL
);

CREATE TABLE saved_views (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    state_json TEXT NOT NULL,
    created_by_user_id VARCHAR(64) NOT NULL,
    created_by_name VARCHAR(255) NOT NULL,
    shared BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    actor_user_id VARCHAR(64),
    actor_name VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(64),
    target_id VARCHAR(128),
    details_json TEXT,
    ip_address VARCHAR(128),
    created_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_workbooks_active ON workbooks(active);
CREATE INDEX idx_workbooks_uploaded_at ON workbooks(uploaded_at);
CREATE INDEX idx_saved_views_creator ON saved_views(created_by_user_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);
