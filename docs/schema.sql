-- Initial SQLite schema generated from backend.models.
PRAGMA foreign_keys=ON;

CREATE TABLE login_attempts (
	id INTEGER NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	address VARCHAR(100) NOT NULL, 
	timestamp DATETIME NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_login_attempts_address ON login_attempts (address);

CREATE INDEX ix_login_attempts_email ON login_attempts (email);

CREATE INDEX ix_login_attempts_timestamp ON login_attempts (timestamp);

CREATE TABLE users (
	id INTEGER NOT NULL, 
	full_name VARCHAR(200) NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	role VARCHAR(8) NOT NULL, 
	department VARCHAR(120), 
	country VARCHAR(100), 
	timezone VARCHAR(100) NOT NULL, 
	preferred_language VARCHAR(2) NOT NULL, 
	manager_id INTEGER, 
	status VARCHAR(21) NOT NULL, 
	hardware_available BOOLEAN, 
	investment_ticket_ref VARCHAR(64), 
	start_date DATETIME, 
	departure_date DATETIME, 
	mailbox_retention_days INTEGER NOT NULL, 
	mailbox_end_date DATETIME, 
	it_closure_confirmed BOOLEAN NOT NULL, 
	manager_closure_confirmed BOOLEAN NOT NULL, 
	mailbox_archived_at DATETIME, 
	password_hash TEXT, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	version INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CHECK (mailbox_retention_days BETWEEN 0 AND 3650), 
	CHECK (preferred_language IN ('FR', 'EN')), 
	CHECK (manager_id IS NULL OR manager_id != id), 
	UNIQUE (email), 
	CONSTRAINT role CHECK (role IN ('HR', 'IT', 'MANAGER', 'EMPLOYEE')), 
	FOREIGN KEY(manager_id) REFERENCES users (id), 
	CONSTRAINT status CHECK (status IN ('REQUESTED', 'PENDING_IT_CHECK', 'ON_HOLD_HARDWARE', 'ACCOUNT_PROVISIONED', 'ACTIVE', 'REJECTED', 'OFFBOARDING_INITIATED', 'MAILBOX_MONITORING', 'REMINDER_SENT', 'CLOSED')),
	UNIQUE (investment_ticket_ref)
);

CREATE INDEX ix_users_manager_id ON users (manager_id);

CREATE INDEX ix_users_reminders ON users (status, mailbox_end_date);

CREATE TABLE audit_logs (
	id INTEGER NOT NULL, 
	target_user_id INTEGER NOT NULL, 
	actor_id INTEGER, 
	actor_role VARCHAR(20) NOT NULL, 
	action VARCHAR(80) NOT NULL, 
	previous_status VARCHAR(40), 
	new_status VARCHAR(40) NOT NULL, 
	comment TEXT, 
	timestamp DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(target_user_id) REFERENCES users (id), 
	FOREIGN KEY(actor_id) REFERENCES users (id)
);

CREATE INDEX ix_audit_logs_target_user_id ON audit_logs (target_user_id);

CREATE TABLE auth_sessions (
	token_hash VARCHAR(64) NOT NULL, 
	user_id INTEGER NOT NULL, 
	expires_at DATETIME NOT NULL, 
	PRIMARY KEY (token_hash), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_auth_sessions_expires_at ON auth_sessions (expires_at);

CREATE INDEX ix_auth_sessions_user_id ON auth_sessions (user_id);

CREATE TABLE notifications (
	id INTEGER NOT NULL, 
	recipient_id INTEGER NOT NULL, 
	target_user_id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	message TEXT NOT NULL, 
	type VARCHAR(15) NOT NULL, 
	is_read BOOLEAN NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(recipient_id) REFERENCES users (id), 
	FOREIGN KEY(target_user_id) REFERENCES users (id), 
	CONSTRAINT notificationtype CHECK (type IN ('INFO', 'ACTION_REQUIRED', 'WARNING_CLOSURE', 'SUMMARY'))
);

CREATE INDEX ix_notifications_inbox ON notifications (recipient_id, is_read, id);

CREATE INDEX ix_notifications_target_user_id ON notifications (target_user_id);

CREATE TRIGGER IF NOT EXISTS audit_logs_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit history is append-only'); END;

CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit history is append-only'); END;
