-- =============================================================================
-- Template Database Schema
-- =============================================================================
-- The whole schema as the migrations build it; tests/integration/schema-snapshot.integration.test.ts
-- compares the two. Enums start at 1
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS plpgsql;
CREATE EXTENSION IF NOT EXISTS btree_gin SCHEMA public;

-- In a migrated database the runner of @spy4x/server/db creates its own history table, with
-- checksums; the snapshot test leaves this table out of the comparison.
CREATE TABLE migrations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Sign-in tables: AUTH_POSTGRES_SCHEMA of @spy4x/server 1.0.0 (auth/postgres).
CREATE TABLE auth_users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- One row per proven address: the user who owns it. The primary key is the one-owner rule.
CREATE TABLE auth_email_owners (
  email text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES auth_users (id) ON DELETE CASCADE,
  CONSTRAINT auth_email_owners_email_user_key UNIQUE (email, user_id)
);

CREATE INDEX auth_email_owners_user_id_idx ON auth_email_owners (user_id);

CREATE TABLE auth_keys (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES auth_users (id) ON DELETE CASCADE,
  method text NOT NULL,
  subject text NOT NULL,
  email text,
  secret text,
  proven_at timestamptz,
  -- The address, only while the key is proven. Referenced below, so a proven key's address is
  -- always owned by the key's own user.
  proven_email text GENERATED ALWAYS AS (CASE WHEN proven_at IS NULL THEN NULL ELSE email END) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_keys_method_subject_key UNIQUE (method, subject),
  CONSTRAINT auth_keys_id_user_key UNIQUE (id, user_id),
  CONSTRAINT auth_keys_proven_email_owner_fkey FOREIGN KEY (proven_email, user_id)
    REFERENCES auth_email_owners (email, user_id),
  CONSTRAINT auth_keys_method_check CHECK (length(method) BETWEEN 1 AND 64),
  CONSTRAINT auth_keys_subject_check CHECK (length(subject) BETWEEN 1 AND 255),
  CONSTRAINT auth_keys_email_check CHECK (email = lower(btrim(email)) AND length(email) <= 254),
  CONSTRAINT auth_keys_secret_check CHECK (length(secret) BETWEEN 1 AND 1024),
  CONSTRAINT auth_keys_proven_email_check CHECK (proven_at IS NULL OR email IS NOT NULL)
);

CREATE INDEX auth_keys_user_id_idx ON auth_keys (user_id);
CREATE INDEX auth_keys_email_idx ON auth_keys (email) WHERE email IS NOT NULL;

-- #222: what only a passkey key has. See migration 2026_11_25_0001_auth_passkeys.sql.
CREATE TABLE auth_passkeys (
    key_id INT4 PRIMARY KEY,
    user_id INT4 NOT NULL,
    public_key BYTEA NOT NULL,
    counter INT8 DEFAULT 0 NOT NULL,
    transports TEXT[] DEFAULT '{}' NOT NULL,
    backed_up BOOLEAN DEFAULT false NOT NULL,
    name TEXT NOT NULL,
    last_used_at TIMESTAMPTZ,
    -- See migration 2026_12_25_0001_passkey_backup_eligible.sql. NULL: unknown, not checked.
    backup_eligible BOOLEAN,
    CONSTRAINT auth_passkeys_key_fkey FOREIGN KEY (key_id, user_id)
        REFERENCES auth_keys (id, user_id) ON DELETE CASCADE,
    CONSTRAINT auth_passkeys_public_key_check CHECK (octet_length(public_key) BETWEEN 1 AND 2048),
    CONSTRAINT auth_passkeys_counter_check CHECK (counter BETWEEN 0 AND 4294967295),
    CONSTRAINT auth_passkeys_name_check CHECK (length(name) BETWEEN 1 AND 64)
);

CREATE INDEX auth_passkeys_user_id_idx ON auth_passkeys (user_id);

-- Status: 1 = active, 2 = expired, 3 = signed out. Second factor: 1 = not required, 2 = pending,
-- 3 = completed. The values of SessionStatus and SecondFactorStatus in @spy4x/server/sign-in.
CREATE TABLE auth_sessions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL,
  key_id integer NOT NULL,
  token_hash text NOT NULL,
  status smallint NOT NULL,
  second_factor smallint NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- #151: "Firefox on Linux", the address with its last part hidden, the last time it was used.
  device_name text NOT NULL DEFAULT '',
  ip_hint text,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_sessions_device_name_check CHECK (length(device_name) <= 100),
  CONSTRAINT auth_sessions_ip_hint_check CHECK (length(ip_hint) <= 45),
  CONSTRAINT auth_sessions_key_fkey FOREIGN KEY (key_id, user_id)
    REFERENCES auth_keys (id, user_id) ON DELETE CASCADE,
  CONSTRAINT auth_sessions_status_check CHECK (status IN (1, 2, 3)),
  CONSTRAINT auth_sessions_second_factor_check CHECK (second_factor IN (1, 2, 3))
);

CREATE INDEX auth_sessions_user_id_idx ON auth_sessions (user_id);
CREATE INDEX auth_sessions_key_id_idx ON auth_sessions (key_id);
CREATE INDEX auth_sessions_active_expires_at_idx ON auth_sessions (expires_at) WHERE status = 1;

-- Guess-counted challenges. Expired rows are harmless and may be deleted at any time:
-- DELETE FROM auth_challenges WHERE expires_at <= now()
CREATE TABLE auth_challenges (
  purpose text NOT NULL,
  subject text NOT NULL,
  secret_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (purpose, subject),
  CONSTRAINT auth_challenges_purpose_check CHECK (length(purpose) BETWEEN 1 AND 64),
  CONSTRAINT auth_challenges_subject_check CHECK (length(subject) BETWEEN 1 AND 255),
  CONSTRAINT auth_challenges_secret_hash_check CHECK (length(secret_hash) BETWEEN 1 AND 1024),
  CONSTRAINT auth_challenges_attempts_check CHECK (attempts >= 0)
);

CREATE INDEX auth_challenges_expires_at_idx ON auth_challenges (expires_at);

CREATE TABLE users (
    id INT4 PRIMARY KEY,
    first_name VARCHAR(50),
    last_name VARCHAR(50),
    role INT2 DEFAULT 1 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_login_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    mfa INT2 DEFAULT 1 NOT NULL,
    -- #152: last signed-in activity, written at most every five minutes.
    last_seen_at TIMESTAMPTZ,
    -- #298: when the person closed the first-steps checklist, and when they finished or skipped
    -- the tour. `NULL` while each is still shown.
    onboarding_dismissed_at TIMESTAMPTZ,
    onboarding_tour_seen_at TIMESTAMPTZ,
    -- #146: when an operator blocked the person. `NULL` while they are not blocked.
    blocked_at TIMESTAMPTZ,
    -- #205: when the person's one billing trial was used, and the group it went to. Both `NULL`
    -- while unused; a trial of a personal plan leaves the group `NULL`.
    trial_group_id UUID,
    trial_used_at TIMESTAMPTZ,
    -- #224: when the guest account was made; NULL for an account with a sign-in method, and again
    -- once a guest keeps the account. `guest_visit_days` counts the days the guest used the app.
    guest_since TIMESTAMPTZ,
    guest_visit_days INT2 DEFAULT 0 NOT NULL,
    -- #228: the person's profile picture, kept in the file store as `pictures/<picture_id>`.
    -- `NULL` while they have none. `picture_type` is the type the store confirmed.
    picture_id UUID,
    picture_type VARCHAR(20),
    -- #464: where the picture stands (`PictureState`): 1 preparing, 2 ready, 3 refused.
    picture_state SMALLINT,
    -- #2718: when the password was last reset, until the person has reviewed the passkeys and
    -- linked accounts added up to then. `NULL` when there is nothing to review.
    sign_in_review_since TIMESTAMPTZ,
    CONSTRAINT users_role_check CHECK (role >= 1 AND role <= 4),
    CONSTRAINT users_mfa_check CHECK (mfa = ANY (ARRAY[1, 2, 3])),
    CONSTRAINT users_id_auth_users_fkey FOREIGN KEY (id) REFERENCES auth_users (id)
        ON DELETE CASCADE,
    CONSTRAINT users_picture_id_unique UNIQUE (picture_id),
    CONSTRAINT users_picture_check CHECK ((picture_id IS NULL) = (picture_type IS NULL)),
    CONSTRAINT users_picture_state_check CHECK (
        (picture_id IS NULL) = (picture_state IS NULL) AND picture_state BETWEEN 1 AND 3
    )
);

COMMENT ON COLUMN users.role IS '1=viewer, 2=operator, 3=supervisor, 4=administrator';
COMMENT ON COLUMN users.mfa IS '1=not_configured, 2=confuration_not_finished, 3=configured';
-- #462: the dashboard's counts of sign-ups, active people and blocked people.
CREATE INDEX idx_users_created_at ON users (created_at);
CREATE INDEX idx_users_last_seen_at ON users (last_seen_at);
CREATE INDEX idx_users_blocked_at ON users (blocked_at) WHERE blocked_at IS NOT NULL;
CREATE INDEX idx_users_guest_since ON users (guest_since) WHERE guest_since IS NOT NULL;

CREATE TABLE groups (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    owner_user_id INT4 NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    authorization_revision BIGINT DEFAULT 1 NOT NULL,
    next_change_sequence BIGINT DEFAULT 1 NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at TIMESTAMPTZ,
    description VARCHAR(2000) DEFAULT '' NOT NULL,
    color VARCHAR(16),
    emoji VARCHAR(32),
    imported_at TIMESTAMPTZ,
    changes_oldest_sequence BIGINT DEFAULT 0 NOT NULL,
    time_zone VARCHAR(64) DEFAULT 'UTC' NOT NULL,
    deleted_actor_active TSTZMULTIRANGE DEFAULT '{}' NOT NULL,
    deleted_actors_together TSTZMULTIRANGE DEFAULT '{}' NOT NULL,
    CONSTRAINT groups_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    CONSTRAINT groups_description_check CHECK (char_length(description) <= 500),
    CONSTRAINT groups_color_check CHECK (color ~ '^#[0-9a-f]{6}$'),
    CONSTRAINT groups_authorization_revision_check CHECK (authorization_revision >= 1),
    CONSTRAINT groups_next_change_sequence_check CHECK (next_change_sequence >= 1),
    CONSTRAINT groups_changes_oldest_sequence_check CHECK (changes_oldest_sequence >= 0)
);
CREATE INDEX idx_groups_owner_user_id ON groups (owner_user_id);

CREATE INDEX idx_groups_updated_id_active
    ON groups (updated_at DESC, id)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_groups_deleted_at ON groups (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_groups_created_by ON groups (created_by_user_id);
CREATE INDEX idx_groups_deleted_actor_active ON groups (id) WHERE deleted_actor_active <> '{}';

CREATE TABLE group_members (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role INT2 NOT NULL,
    added_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (group_id, user_id),
    CONSTRAINT group_members_role_check CHECK (role BETWEEN 1 AND 4)
);

COMMENT ON COLUMN group_members.role IS '1=viewer, 2=editor, 3=admin, 4=owner';

CREATE INDEX idx_group_members_user_group_role
    ON group_members (user_id, group_id) INCLUDE (role);
CREATE INDEX idx_group_members_group_role ON group_members (group_id, role);
CREATE INDEX idx_group_members_added_by ON group_members (added_by_user_id);
CREATE UNIQUE INDEX group_members_one_owner_key ON group_members (group_id) WHERE role = 4;

CREATE TABLE user_totp (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret TEXT NOT NULL,
    confirmed_at TIMESTAMPTZ,
    last_accepted_step INT4,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    failed_attempts INT4 DEFAULT 0 NOT NULL,
    locked_until TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    recovery_code_hashes TEXT[] DEFAULT '{}' NOT NULL,
    CONSTRAINT user_totp_secret_check CHECK (length(secret) BETWEEN 1 AND 256),
    CONSTRAINT user_totp_last_accepted_step_check CHECK (last_accepted_step >= 0),
    CONSTRAINT user_totp_failed_attempts_check CHECK (failed_attempts >= 0)
);

CREATE TABLE user_push_tokens (
    id SERIAL PRIMARY KEY,
    user_id INT4 REFERENCES users(id) ON DELETE CASCADE,
    device_id VARCHAR(256) NOT NULL,
    endpoint TEXT NOT NULL,
    auth VARCHAR(256) NOT NULL,
    p256dh VARCHAR(256) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at TIMESTAMPTZ,
    -- #181: the session that stored the row, so ending that session removes it. No foreign key:
    -- some steps delete the session before they remove its rows.
    session_id INT4,
    -- #1097: "Firefox on Linux", copied from the session that stored the row; '' when unknown.
    device_name text NOT NULL DEFAULT '',
    CONSTRAINT user_push_tokens_device_name_check CHECK (length(device_name) <= 100),
    -- The limits of `PUSH_SUBSCRIPTION_LIMITS` (`@spy4x/platform/model`). `endpoint` has no index,
    -- and must never get a btree one: 2048 characters can be 8192 bytes, past what an index row
    -- holds.
    CONSTRAINT user_push_tokens_endpoint_check CHECK (length(endpoint) <= 2048)
);

CREATE INDEX idx_user_push_tokens_by_deleted_at ON user_push_tokens (deleted_at);
CREATE INDEX idx_user_push_tokens_by_user_id_deleted_at ON user_push_tokens (user_id, deleted_at);
CREATE INDEX idx_user_push_tokens_by_device_user ON user_push_tokens (device_id, user_id);
CREATE UNIQUE INDEX idx_user_push_tokens_live_by_user_device
    ON user_push_tokens (user_id, device_id)
    WHERE deleted_at IS NULL;

-- Every removal sets deleted_at. Keep the history row without its push address or keys.
CREATE OR REPLACE FUNCTION erase_deleted_push_credentials() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.endpoint := '';
    NEW.auth := '';
    NEW.p256dh := '';
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER erase_deleted_push_credentials
    BEFORE UPDATE OF deleted_at ON user_push_tokens
    FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_deleted_push_credentials();

CREATE TABLE audit_events (
    id BIGSERIAL PRIMARY KEY,
    event_kind VARCHAR(64) NOT NULL,
    actor_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    request_id VARCHAR(128),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    target_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    entity_type VARCHAR(32),
    entity_id UUID,
    details JSONB DEFAULT '{}' NOT NULL,
    CONSTRAINT audit_events_kind_check CHECK (length(btrim(event_kind)) BETWEEN 1 AND 64)
);
CREATE INDEX idx_audit_events_target_user_id ON audit_events (target_user_id);

-- Deliberately not unique: an audit log must be able to record the same kind of
-- event for a group more than once.
CREATE INDEX idx_audit_events_group_kind_created
    ON audit_events (group_id, event_kind, created_at DESC);
CREATE INDEX idx_audit_events_actor_created
    ON audit_events (actor_user_id, created_at DESC, id DESC);
CREATE INDEX idx_audit_events_group_id_desc ON audit_events (group_id, id DESC);
CREATE INDEX idx_audit_events_created ON audit_events (created_at);
-- An operator's read of one file under one request id is one row, however often it arrives.
CREATE UNIQUE INDEX idx_audit_events_file_access_once
    ON audit_events (event_kind, actor_user_id, group_id, entity_id, (details->>'fileId'), request_id)
    WHERE event_kind IN ('operator.file_opened', 'operator.file_downloaded')
        AND request_id IS NOT NULL;

-- Group file reads and removals can quote content even when an operator acted.
-- Keep the operator marker and administrative facts such as the role changed.
CREATE OR REPLACE FUNCTION erased_group_details(kind TEXT, facts JSONB) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN facts ? 'operator' OR kind IN ('operator.file_opened', 'operator.file_downloaded')
            THEN facts - 'name' - 'title'
        ELSE '{}'::jsonb
    END
$$;

-- The foreign key clears group_id in the deleting transaction. Scrub that same row version.
CREATE OR REPLACE FUNCTION erase_group_audit_details() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.details := erased_group_details(NEW.event_kind, NEW.details);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER erase_group_audit_details
    BEFORE UPDATE OF group_id ON audit_events
    FOR EACH ROW WHEN (OLD.group_id IS NOT NULL AND NEW.group_id IS NULL)
    EXECUTE FUNCTION erase_group_audit_details();

-- An older API can still write a destination name during rollout or after rollback.
CREATE OR REPLACE FUNCTION omit_move_destination() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.details := NEW.details - 'groupName';
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER omit_move_destination
    BEFORE INSERT ON audit_events
    FOR EACH ROW WHEN (NEW.event_kind IN ('note.moved_out', 'group.data_moved_out')
        AND NEW.details ? 'groupName')
    EXECUTE FUNCTION omit_move_destination();

CREATE TABLE outbox_events (
    id UUID PRIMARY KEY,
    event_kind VARCHAR(64) NOT NULL,
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id UUID NOT NULL,
    aggregate_version BIGINT NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    actor_user_id INT4 REFERENCES users(id) ON DELETE RESTRICT,
    attempt_count INT4 DEFAULT 0 NOT NULL,
    available_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    claimed_at TIMESTAMPTZ,
    processed_at TIMESTAMPTZ,
    last_error_code VARCHAR(64),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    cancelled_at TIMESTAMPTZ,
    request_id TEXT,
    client_ip TEXT,
    CONSTRAINT outbox_events_kind_check CHECK (length(btrim(event_kind)) BETWEEN 1 AND 64),
    CONSTRAINT outbox_events_aggregate_type_check CHECK (
        length(btrim(aggregate_type)) BETWEEN 1 AND 64
    ),
    CONSTRAINT outbox_events_aggregate_version_check CHECK (aggregate_version >= 1),
    CONSTRAINT outbox_events_attempt_count_check CHECK (attempt_count >= 0),
    CONSTRAINT outbox_events_group_actor_check CHECK ((group_id IS NULL) = (actor_user_id IS NULL))
);
CREATE INDEX idx_outbox_events_group_id ON outbox_events (group_id);

CREATE UNIQUE INDEX idx_outbox_events_aggregate_version_kind
    ON outbox_events (aggregate_type, aggregate_id, aggregate_version, event_kind);
CREATE INDEX idx_outbox_events_available
    ON outbox_events (available_at, created_at)
    WHERE processed_at IS NULL;
CREATE INDEX idx_outbox_events_actor_user_id ON outbox_events (actor_user_id);

-- One row per command a client sent with an idempotency key (ADR 002, "Idempotency"). A retry
-- with the same key returns `result` instead of running the command again.
--
-- `status` is 1 while the first run is in flight and 2 once its result is stored. `updated_at`
-- is when the row was claimed or finished; a claim that stays at 1 past its lease belongs to a
-- run that died, and the next retry takes it over under a new `claim_token`; `complete` and
-- `release` change only the row whose token they hold. The store makes the token, a version 7
-- UUID; the column has no default. Rows older than seven days are removed by the worker's sweep
-- and are ignored by readers before that.
--
-- The key is scoped to the user, so one user cannot replay or block another user's key.
-- `request_hash` fingerprints the command's input: the same key with different input is refused
-- instead of answered with the first command's result.
CREATE TABLE idempotency_keys (
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key VARCHAR(128) NOT NULL,
    command_name VARCHAR(100) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    status INT2 NOT NULL,
    result JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    claim_token UUID NOT NULL,
    PRIMARY KEY (user_id, key),
    CONSTRAINT idempotency_keys_key_check CHECK (length(key) BETWEEN 1 AND 128),
    CONSTRAINT idempotency_keys_status_check CHECK (status = ANY (ARRAY[1, 2])),
    CONSTRAINT idempotency_keys_done_has_result_check CHECK (status = 1 OR result IS NOT NULL)
);

COMMENT ON COLUMN idempotency_keys.status IS '1=started, 2=done';

CREATE INDEX idx_idempotency_keys_created ON idempotency_keys (created_at);

-- Notes: the reference aggregate (docs/aggregates.md). See migration 2026_10_02_0001_notes.sql.
CREATE TABLE notes (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    body TEXT DEFAULT '' NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    change_sequence BIGINT NOT NULL,
    created_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    updated_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at TIMESTAMPTZ(3),
    search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple'::regconfig, title), 'A')
        || setweight(to_tsvector('simple'::regconfig, body), 'B')
    ) STORED,
    CONSTRAINT notes_title_check CHECK (length(btrim(title)) BETWEEN 1 AND 200),
    CONSTRAINT notes_body_check CHECK (length(body) <= 10000),
    CONSTRAINT notes_version_check CHECK (version >= 1),
    CONSTRAINT notes_change_sequence_check CHECK (change_sequence >= 1)
);

-- The list: a group's live notes, newest first, paged by (updated_at, id).
CREATE INDEX idx_notes_group_updated_id_active
    ON notes (group_id, updated_at DESC, id)
    WHERE deleted_at IS NULL;
-- The weekly digest counts new notes by creation time, independent of later edits.
CREATE INDEX idx_notes_group_created_active
    ON notes (group_id, created_at)
    WHERE deleted_at IS NULL;
-- The "Show deleted" list and the nightly purge. See migration 2026_10_23_0001.
CREATE INDEX idx_notes_group_updated_id_deleted
    ON notes (group_id, updated_at DESC, id)
    WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_notes_deleted_at ON notes (deleted_at) WHERE deleted_at IS NOT NULL;
-- Search over one group's live notes. See migrations 2026_11_22_0001 and 2027_01_22_0001.
CREATE INDEX idx_notes_group_search_vector_active ON notes USING GIN (group_id, search_vector)
    WHERE deleted_at IS NULL;

-- A future pull by cursor: a group's notes changed after a sequence, deleted ones included.
CREATE INDEX idx_notes_group_change_sequence ON notes (group_id, change_sequence);
CREATE INDEX idx_notes_created_by ON notes (created_by_user_id);
CREATE INDEX idx_notes_updated_by ON notes (updated_by_user_id);

-- Per-user settings. See migration 2026_10_05_0001_user_settings.sql.
-- `version` grows by one with every change of the selection. It is not the sequence of a hint: the
-- selection's hint is sent by `GroupSelectedEvent`, from the handler.
CREATE TABLE user_settings (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    selected_group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    version INT4 DEFAULT 1 NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT user_settings_version_check CHECK (version >= 1)
);

CREATE INDEX idx_user_settings_selected_group
    ON user_settings (selected_group_id)
    WHERE selected_group_id IS NOT NULL;

-- Password reset by e-mail. See migrations 2026_10_06_0001_password_reset.sql,
-- 2026_12_14_0002_email_codes.sql (a code, waited for in the browser that asked) and
-- 2027_02_10_0030_reset_finished.sql (a finished reset, kept so its last step can be sent again).
CREATE TABLE password_reset_requests (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    by_operator BOOLEAN DEFAULT false NOT NULL,
    finished_token_hash TEXT,
    CONSTRAINT password_reset_requests_email_check CHECK (length(email) BETWEEN 3 AND 254)
);

-- Development only: the worker copies every mail here with ENV=dev, for the e2e specs.
CREATE TABLE dev_mail (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    to_address TEXT NOT NULL,
    subject TEXT NOT NULL,
    text_body TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX dev_mail_to_address_idx ON dev_mail (to_address, id);

-- A new address waiting for its code; the old one stays until it is proven.
CREATE TABLE email_changes (
    user_id INT4 PRIMARY KEY REFERENCES auth_users (id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT email_changes_email_check CHECK (length(email) BETWEEN 3 AND 254)
);

-- Code mails the worker has not sent yet; the code itself is made at send time.
CREATE TABLE email_code_requests (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES auth_users (id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT email_code_requests_email_check CHECK (length(email) BETWEEN 3 AND 254)
);

CREATE INDEX email_code_requests_user_id_idx ON email_code_requests (user_id);

-- Wrong e-mail codes per user, with a lock that grows per failure.
CREATE TABLE email_code_failures (
    user_id INT4 PRIMARY KEY REFERENCES auth_users (id) ON DELETE CASCADE,
    failed_attempts INT4 DEFAULT 0 NOT NULL,
    locked_until TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    CONSTRAINT email_code_failures_failed_attempts_check CHECK (failed_attempts >= 0)
);

-- Wrong passwords per sign-in name (the SHA-256 of what was typed), with a short lock.
CREATE TABLE password_failures (
    subject CHAR(64) PRIMARY KEY,
    failed_attempts INT4 DEFAULT 0 NOT NULL,
    locked_until TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    CONSTRAINT password_failures_failed_attempts_check CHECK (failed_attempts >= 0)
);

-- Wrong passwords a signed-in account types at the steps that ask for it again.
CREATE TABLE password_check_failures (
    user_id INT4 PRIMARY KEY REFERENCES auth_users (id) ON DELETE CASCADE,
    failed_attempts INT4 DEFAULT 0 NOT NULL,
    locked_until TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    CONSTRAINT password_check_failures_failed_attempts_check CHECK (failed_attempts >= 0)
);

-- One subscription per group, paid through a provider. See the migration for the why.
CREATE TABLE billing_customers (
    group_id UUID PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    provider_customer_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX idx_billing_customers_provider_customer_id
    ON billing_customers (provider_customer_id);

-- Customers handed over by a transfer of ownership, for good. See the migration for the why.
CREATE TABLE billing_handed_over_customers (
    provider_customer_id VARCHAR(255) PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    -- The owner who paid with this customer; `NULL` once their account is deleted.
    previous_owner_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    handed_over_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- #2639: this customer's subscription that the group held at the transfer: it runs out and is
    -- never refunded. `NULL` when the group held none of this customer's.
    provider_subscription_id VARCHAR(255)
);
CREATE INDEX idx_billing_handed_over_customers_group_id ON billing_handed_over_customers (group_id);
CREATE INDEX idx_billing_handed_over_customers_previous_owner_user_id ON billing_handed_over_customers (previous_owner_user_id);

-- A group's subscription as the newest applied event left it. `provider_event_at` and
-- `provider_event_rank` (1 created, 2 updated, 3 canceled) order the events: one that sorts before
-- them is older and changes nothing, so a late delivery never rolls the plan back.
CREATE TABLE subscriptions (
    group_id UUID PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    provider_subscription_id VARCHAR(255) NOT NULL,
    plan_id VARCHAR(64),
    status INT2 NOT NULL,
    current_period_end TIMESTAMPTZ,
    cancel_at_period_end BOOLEAN DEFAULT FALSE NOT NULL,
    provider_event_at TIMESTAMPTZ NOT NULL,
    provider_event_rank INT2 NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- When the provider first reported it past due: the grace period counts from here. A
    -- later past-due event keeps it; any other status clears it.
    past_due_since TIMESTAMPTZ,
    -- When the trial ends, as the provider last reported it; `NULL` without a trial.
    trial_end TIMESTAMPTZ,
    -- The seats the provider last reported the subscription bills. A per-member plan bills
    -- one per member; the worker changes the subscription when the member count differs.
    quantity INTEGER,
    -- Whether this subscription was ever active, so it has paid at least once. Only then
    -- does a failed payment get the grace period; a trial whose first charge fails gets none.
    ever_active BOOLEAN DEFAULT FALSE NOT NULL,
    -- The customer this subscription bills, so a handed-over customer's subscription is
    -- known by its own customer and not by the group's current one.
    provider_customer_id VARCHAR(255),
    -- How often the price the provider last reported bills; `NULL` when that price is in no
    -- plan.
    billing_period INT2,
    -- When this subscription first became active (the provider's event time), written when
    -- `ever_active` turns true; `NULL` for one that paid before this was recorded.
    active_since TIMESTAMPTZ,
    -- When the provider first reported this subscription canceled; any other status clears it.
    canceled_at TIMESTAMPTZ,
    -- Whether the provider reports this subscription on the founding rate. Added by
    -- migration 2027_02_10_0006_billing_founding_places.sql.
    founding BOOLEAN DEFAULT FALSE NOT NULL,
    -- A late failure can correct grace only after the last known non-overdue state.
    grace_after TIMESTAMPTZ,
    -- The date the provider ends it on, with or without `cancel_at_period_end`; `NULL` without one.
    cancel_at TIMESTAMPTZ,
    CONSTRAINT subscriptions_status_check CHECK (status BETWEEN 1 AND 6),
    CONSTRAINT subscriptions_provider_event_rank_check CHECK (provider_event_rank BETWEEN 1 AND 3),
    CONSTRAINT subscriptions_past_due_since_check
        CHECK ((status = 3) = (past_due_since IS NOT NULL)),
    CONSTRAINT subscriptions_billing_period_check CHECK (billing_period IN (1, 2))
);

COMMENT ON COLUMN subscriptions.status IS
    '1=trialing, 2=active, 3=past_due, 4=canceled, 5=incomplete, 6=paused';

COMMENT ON COLUMN subscriptions.billing_period IS '1=month, 2=year';

CREATE INDEX idx_subscriptions_provider_subscription_id
    ON subscriptions (provider_subscription_id);

-- #2244: a plan a person pays for, apart from any group's. See migration
-- 2027_02_03_0001_user_subscriptions.sql.
CREATE TABLE user_billing_customers (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider_customer_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX idx_user_billing_customers_provider_customer_id
    ON user_billing_customers (provider_customer_id);

-- A person's subscription as the newest applied event left it. The columns mean what they mean in
-- `subscriptions`, and the same code writes both.
CREATE TABLE user_subscriptions (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider_subscription_id VARCHAR(255) NOT NULL,
    plan_id VARCHAR(64),
    status INT2 NOT NULL,
    current_period_end TIMESTAMPTZ,
    cancel_at_period_end BOOLEAN DEFAULT FALSE NOT NULL,
    provider_event_at TIMESTAMPTZ NOT NULL,
    provider_event_rank INT2 NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    past_due_since TIMESTAMPTZ,
    trial_end TIMESTAMPTZ,
    quantity INTEGER,
    ever_active BOOLEAN DEFAULT FALSE NOT NULL,
    provider_customer_id VARCHAR(255),
    billing_period INT2,
    active_since TIMESTAMPTZ,
    canceled_at TIMESTAMPTZ,
    grace_after TIMESTAMPTZ,
    cancel_at TIMESTAMPTZ,
    CONSTRAINT user_subscriptions_status_check CHECK (status BETWEEN 1 AND 6),
    CONSTRAINT user_subscriptions_provider_event_rank_check
        CHECK (provider_event_rank BETWEEN 1 AND 3),
    CONSTRAINT user_subscriptions_past_due_since_check
        CHECK ((status = 3) = (past_due_since IS NOT NULL)),
    CONSTRAINT user_subscriptions_billing_period_check CHECK (billing_period IN (1, 2))
);

COMMENT ON COLUMN user_subscriptions.status IS
    '1=trialing, 2=active, 3=past_due, 4=canceled, 5=incomplete, 6=paused';

COMMENT ON COLUMN user_subscriptions.billing_period IS '1=month, 2=year';

-- Every webhook event already handled, by the provider's event id. It is written in the transaction
-- that applies the event, so a second delivery finds it and changes nothing.
CREATE TABLE billing_events (
    id VARCHAR(255) PRIMARY KEY,
    event_type INT2 NOT NULL,
    received_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT billing_events_event_type_check CHECK (event_type BETWEEN 1 AND 7)
);

-- A provider can retry a delivery or issue another event for the same transition.
CREATE TABLE billing_dispute_events (
    event_id TEXT PRIMARY KEY,
    dispute_id TEXT NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('created', 'closed')),
    occurred_at TIMESTAMPTZ NOT NULL,
    charge_id TEXT NOT NULL,
    payment_intent_id TEXT,
    status TEXT NOT NULL,
    evidence_due_by TIMESTAMPTZ,
    -- The id its operator alert is queued under; null asks for no alert.
    alert_id UUID UNIQUE,
    disputed_amount BIGINT,
    disputed_currency TEXT,
    disputed_decimals SMALLINT,
    customer_id TEXT,
    charged_at TIMESTAMPTZ,
    UNIQUE (dispute_id, phase)
);

-- A close wins regardless of delivery order. Either event can supply the payment intent, the
-- customer and the payment date. The amount, its currency and its decimals come from one event.
CREATE VIEW billing_disputes AS
SELECT dispute_id, COALESCE(c.charge_id, o.charge_id) AS charge_id,
       COALESCE(c.payment_intent_id, o.payment_intent_id) AS payment_intent_id,
       COALESCE(c.phase, o.phase) AS phase, COALESCE(c.status, o.status) AS status,
       COALESCE(c.occurred_at, o.occurred_at) AS occurred_at,
       CASE WHEN c.event_id IS NULL THEN o.evidence_due_by END AS evidence_due_by,
       COALESCE(c.disputed_amount, o.disputed_amount) AS disputed_amount,
       CASE WHEN c.disputed_amount IS NULL THEN o.disputed_currency ELSE c.disputed_currency END
           AS disputed_currency,
       CASE WHEN c.disputed_amount IS NULL THEN o.disputed_decimals ELSE c.disputed_decimals END
           AS disputed_decimals,
       COALESCE(c.customer_id, o.customer_id) AS customer_id,
       COALESCE(c.charged_at, o.charged_at) AS charged_at
FROM (SELECT * FROM billing_dispute_events WHERE phase = 'created') o
FULL JOIN (SELECT * FROM billing_dispute_events WHERE phase = 'closed') c USING (dispute_id);

CREATE TABLE billing_invoices (
    invoice_id TEXT PRIMARY KEY,
    event_id VARCHAR(255) NOT NULL UNIQUE REFERENCES billing_events(id),
    occurred_at TIMESTAMPTZ NOT NULL,
    customer_id TEXT,
    subscription_id TEXT,
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    decimals SMALLINT NOT NULL
);

-- Invitations to a group. See the migration for the why.
CREATE TABLE group_invitations (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL,
    role INT2 NOT NULL,
    email TEXT,
    max_uses INT4 DEFAULT 1 NOT NULL,
    uses INT4 DEFAULT 0 NOT NULL,
    created_by_user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT group_invitations_role_check CHECK (role BETWEEN 1 AND 3),
    CONSTRAINT group_invitations_max_uses_check CHECK (max_uses BETWEEN 1 AND 100),
    CONSTRAINT group_invitations_uses_check CHECK (uses BETWEEN 0 AND max_uses),
    CONSTRAINT group_invitations_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT group_invitations_email_check
        CHECK (email IS NULL OR length(email) BETWEEN 3 AND 254)
);

COMMENT ON COLUMN group_invitations.role IS '1=viewer, 2=editor, 3=admin';

-- A link finds its invitation by the token's hash.
CREATE UNIQUE INDEX idx_group_invitations_token_hash ON group_invitations (token_hash);
-- The group's Invitations section, newest first.
CREATE INDEX idx_group_invitations_group_created ON group_invitations (group_id, created_at DESC);
-- The invitations a person sees for the addresses they proved.
CREATE INDEX idx_group_invitations_email ON group_invitations (email) WHERE email IS NOT NULL;
-- Whether a person ever made an invitation (the first-steps checklist), and the cascade when a
-- user is deleted.
CREATE INDEX idx_group_invitations_created_by ON group_invitations (created_by_user_id);

-- Who accepted each invitation. A person accepts one invitation once: a member removed from the
-- group cannot come back through the invitation link they joined with.
CREATE TABLE group_invitation_acceptances (
    invitation_id UUID NOT NULL REFERENCES group_invitations(id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    accepted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (invitation_id, user_id)
);
CREATE INDEX idx_group_invitation_acceptances_user_id ON group_invitation_acceptances (user_id);

-- Mail subscriptions for visitors. See migration 2026_10_17_0001_subscribers.sql.
CREATE TABLE subscribers (
  list_id text NOT NULL,
  email text NOT NULL,
  key text NOT NULL,
  subscribed_at timestamptz NOT NULL,
  -- #527: the language of the page the address confirmed on, for its mails.
  language TEXT,
  PRIMARY KEY (list_id, email),
  CONSTRAINT subscribers_list_key_unique UNIQUE (list_id, key),
  CONSTRAINT subscribers_language_check CHECK (length(language) BETWEEN 2 AND 35)
);

CREATE INDEX idx_subscribers_list_subscribed ON subscribers (list_id, subscribed_at);

CREATE TABLE subscriber_unsubscribes (
  list_id text NOT NULL,
  mark text NOT NULL,
  unsubscribed_at timestamptz NOT NULL,
  PRIMARY KEY (list_id, mark)
);

CREATE INDEX idx_subscriber_unsubscribes_at ON subscriber_unsubscribes (list_id, unsubscribed_at);

CREATE TABLE subscriber_sends (
  list_id text NOT NULL,
  issue text NOT NULL,
  subject text NOT NULL,
  started_at timestamptz NOT NULL,
  audience text[],
  recipients text[],
  sent integer,
  failed integer,
  completed_at timestamptz,
  PRIMARY KEY (list_id, issue)
);

CREATE TABLE subscriber_send_recipients (
  list_id text NOT NULL,
  issue text NOT NULL,
  mark text NOT NULL,
  PRIMARY KEY (list_id, issue, mark),
  FOREIGN KEY (list_id, issue) REFERENCES subscriber_sends (list_id, issue) ON DELETE CASCADE
);

CREATE TABLE subscriber_send_failures (
  list_id text NOT NULL,
  issue text NOT NULL,
  mark text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('permanent', 'temporary')),
  attempt bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (list_id, issue, mark),
  FOREIGN KEY (list_id, issue) REFERENCES subscriber_sends (list_id, issue) ON DELETE CASCADE
);

CREATE TABLE subscriber_send_locks (
  list_id text NOT NULL,
  issue text NOT NULL,
  owner text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (list_id, issue)
);

-- One row per mail the worker has not sent yet: a confirm link after POST /api/subscribers, or a
-- welcome mail after a confirm. A job in outbox_events carries no payload, so the job points at
-- this row by id. The API writes the row and the job the same way for a known and a new address,
-- and only the worker signs a token. The worker deletes the row once it has handled it; the nightly
-- cleanup removes rows it never reached.
CREATE TABLE subscription_requests (
  id UUID PRIMARY KEY,
  list_id TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
  -- #527: the language of the page that asked, for the mail.
  language TEXT,
  CONSTRAINT subscription_requests_email_check CHECK (length(email) BETWEEN 3 AND 254),
  CONSTRAINT subscription_requests_language_check CHECK (length(language) BETWEEN 2 AND 35)
);

CREATE INDEX idx_subscription_requests_created ON subscription_requests (created_at);

-- The rendered issue `deno task subscribers:send` stores for the send-issue job, which points at it
-- by id. `html` and `text` hold the unsubscribe placeholder that sendIssue fills per recipient.
-- Kept after the send, so a rerun of the same issue mails only the addresses the first run missed.
CREATE TABLE subscriber_issue_content (
  id UUID PRIMARY KEY,
  list_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
  -- #527: the issue's language, whose subscribers alone get it; NULL for the whole list.
  language TEXT,
  CONSTRAINT subscriber_issue_content_list_issue_unique UNIQUE (list_id, issue_id),
  CONSTRAINT subscriber_issue_content_language_check CHECK (length(language) BETWEEN 2 AND 35)
);

-- A person's request to delete their account. See migration 2026_10_20_0001.
CREATE TABLE account_deletions (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
    requested_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    delete_after TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_account_deletions_delete_after ON account_deletions (delete_after);

-- A restore whose mail is not sent yet. See migration 2026_10_20_0001.
CREATE TABLE account_restorations (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    restored_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_account_restorations_user_id ON account_restorations (user_id);

-- A sign-in method linked or unlinked whose mail is not sent yet. See migration
-- 2026_11_07_0001.
CREATE TABLE sign_in_method_changes (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    event_type INT2 NOT NULL CHECK (event_type IN (13, 14)),
    method VARCHAR(64) NOT NULL,
    changed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_sign_in_method_changes_user_id ON sign_in_method_changes (user_id);

-- Previous proven address of a changed sign-in email until its notice mail is sent. See migration
-- 2027_02_10_0031_email_changed.sql.
CREATE TABLE email_change_notices (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    old_email VARCHAR(320) NOT NULL,
    changed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_email_change_notices_user_id ON email_change_notices (user_id);

-- #147: the in-app inbox. One row is one thing the app tells a person: an invitation, a role
-- change, a removal, a group handed to them. The row is written in the transaction of the change it
-- tells about, so it exists exactly when the change does. `payload` holds the few facts the
-- sentence needs, never a note body or an address. `link` is the in-app page the notification is
-- about. A row of a deleted account goes with the account; a read row is deleted by the worker's
-- nightly cleanup 90 days after `read_at`.
CREATE TABLE notifications (
    id BIGSERIAL PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(64) NOT NULL,
    payload JSONB DEFAULT '{}' NOT NULL,
    link TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT notifications_kind_check CHECK (length(btrim(kind)) BETWEEN 1 AND 64),
    CONSTRAINT notifications_link_check CHECK (
        length(link) BETWEEN 1 AND 500
        AND link LIKE '/%'
        AND link NOT LIKE '//%'
        AND position('\' IN link) = 0
        AND link !~ '[[:space:][:cntrl:]]'
    )
);

-- A person's inbox: their notifications, newest first, paged by id.
CREATE INDEX idx_notifications_user_id_desc ON notifications (user_id, id DESC);
-- The rolling invitation alert limit looks up one recipient's recent invitations.
CREATE INDEX idx_notifications_user_kind_created ON notifications (user_id, kind, created_at);
-- The bell's number: only unread rows, so it stays cheap in a long inbox.
CREATE INDEX idx_notifications_unread ON notifications (user_id) WHERE read_at IS NULL;
-- The retention job: read rows past their 90 days, across every user.
CREATE INDEX idx_notifications_read_at ON notifications (read_at) WHERE read_at IS NOT NULL;
-- The retention job: unread rows past their year. See migration 2026_11_06_0001.
CREATE INDEX idx_notifications_unread_created_at ON notifications (created_at) WHERE read_at IS NULL;

-- #167: personal API tokens. See migration 2026_10_25_0001_api_tokens.sql. A person lets a script use the API in one of their groups. Only a
-- keyed SHA-256 of the token is kept (`token_hash`): the token itself is shown once and never
-- stored. `access` is 1 for read-only, 2 for read-write. `expires_at` is NULL for a token that
-- never expires. `last_used_at` is written at most every few minutes. Revoking sets `revoked_at`
-- (migration 2026_10_30_0001_api_token_hardening.sql), so the next request with the token is refused
-- and can still be audited; the worker deletes the row 30 days later. The row goes with its owner
-- and with its group. A row with `oauth_client_id` instead of a hash is the person's approval of an
-- OAuth client (migration 2027_01_28_0001_api_token_oauth_client.sql). `oauth_loopback` says whether
-- that client receives its code on the person's own device, so that nothing replaces the approval
-- (migration 2027_01_28_0002_api_token_oauth_loopback.sql). `oauth_client_name` is the
-- unchecked name the client gives itself (migration
-- 2027_01_28_0004_api_token_oauth_client_name.sql).
CREATE TABLE api_tokens (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64),
    access INT2 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    oauth_client_id TEXT,
    oauth_loopback BOOLEAN,
    oauth_client_name VARCHAR(100),
    CONSTRAINT api_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT api_tokens_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT api_tokens_access_check CHECK (access IN (1, 2)),
    CONSTRAINT api_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT api_tokens_oauth_client_id_check
        CHECK (length(oauth_client_id) BETWEEN 1 AND 2048),
    CONSTRAINT api_tokens_credential_check
        CHECK (num_nonnulls(token_hash, oauth_client_id) = 1),
    CONSTRAINT api_tokens_oauth_expiry_check
        CHECK (oauth_client_id IS NULL OR expires_at IS NOT NULL),
    CONSTRAINT api_tokens_oauth_loopback_check
        CHECK ((oauth_client_id IS NULL) = (oauth_loopback IS NULL)),
    CONSTRAINT api_tokens_oauth_client_name_check
        CHECK (oauth_client_name IS NULL OR oauth_client_id IS NOT NULL)
);

-- A person's list of tokens, newest first.
CREATE INDEX idx_api_tokens_user_id ON api_tokens (user_id, created_at DESC);
-- The cascade from a deleted group.
CREATE INDEX idx_api_tokens_group_id ON api_tokens (group_id);

-- How many requests each group's API tokens sent to the token API, per UTC day. Counts only: no
-- path, body or token. The token API adds one per request with an upsert on the key; the worker's
-- nightly cleanup deletes the days past the overview's longest range and the period before it.
-- See migration 2027_02_10_0002_api_calls_daily.sql.
CREATE TABLE api_calls_daily (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    calls INT4 NOT NULL,
    PRIMARY KEY (group_id, day)
);

-- #2570: credentials a person makes for an app that asks for a Client ID (`id`) and a Client secret,
-- of which only the SHA-256 is kept. See migration 2027_01_28_0003_app_credentials.sql. They let the app ask
-- for access; `api_tokens` holds what the person approved, naming the client in `oauth_client_id`.
CREATE TABLE app_credentials (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(60) NOT NULL,
    redirect_uri VARCHAR(2000) NOT NULL,
    secret_hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT app_credentials_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT app_credentials_redirect_uri_check CHECK (redirect_uri ~* '^https:'),
    CONSTRAINT app_credentials_secret_hash_check CHECK (secret_hash ~ '^[0-9a-f]{64}$')
);

-- A person's list of credentials, newest first.
CREATE INDEX idx_app_credentials_user_id ON app_credentials (user_id, created_at DESC);

-- The audit rows of an account: sign-in, sign-out, profile, sessions and personal API tokens. See
-- migration 2026_01_26_0002_auth_profiles_audit.sql and, for the event types, the migrations that
-- widen the check (the last is 2027_02_10_0028_product_audit_events.sql). Event types from 1000 up
-- are for products built on Seed. `identifier` is
-- plain text with no foreign key, so a row outlives what it names.
CREATE TABLE auth_audits (
    id SERIAL PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type INT2 NOT NULL,
    identifier VARCHAR(320),
    ip VARCHAR(45),
    user_agent VARCHAR(300),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at TIMESTAMPTZ,
    CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58]) OR event_type >= 1000)
);

CREATE INDEX idx_auth_audits_user_created_at ON auth_audits (user_id, created_at DESC);
CREATE INDEX idx_auth_audits_event_type ON auth_audits (event_type);
-- #424: the dashboard's active people per day read the trail by time alone.
CREATE INDEX idx_auth_audits_created_at ON auth_audits (created_at);
-- #462: the audit log's filters by IP prefix and by operator (`operator:<id>` rows only).
CREATE INDEX idx_auth_audits_ip ON auth_audits (ip text_pattern_ops);
CREATE INDEX idx_auth_audits_operator ON auth_audits (identifier text_pattern_ops)
    WHERE identifier LIKE 'operator:%';

-- #165: starter data on sign-up. See migration 2026_10_26_0001_starter_data.sql. Sign-up writes one
-- row here and queues a worker job that names it. The job creates the welcome note in the person's
-- first group, then sets `done_at` in a second write. The note's id is the request's id, so a job
-- that runs again, even after a crash between the two writes, finds the note and adds none. One
-- row per user: the unique key also stops a second request. The row goes with
-- the auth user.
CREATE TABLE starter_data_requests (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    done_at TIMESTAMPTZ,
    language TEXT
);

-- Tags: the second offline-writable aggregate and the parent of notes (docs/aggregates.md,
-- "Relations between aggregates"). A tag belongs to one group and has a name and a colour. Every
-- member reads a group's tags and an editor or above writes them; the handlers check that.
--
-- `version` and `change_sequence` work as on notes. A tag is deleted for good, so there is no
-- `deleted_at`: the delete still records one change on the group, which announces it.
--
-- Names are unique in a group without regard to case, so "Work" and "work" cannot both exist.
CREATE TABLE tags (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    name VARCHAR(40) NOT NULL,
    color VARCHAR(10) DEFAULT '#4b5563' NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    change_sequence BIGINT NOT NULL,
    created_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    updated_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tags_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 40),
    CONSTRAINT tags_color_check CHECK (color ~ '^#[0-9a-f]{6}$'),
    CONSTRAINT tags_version_check CHECK (version >= 1),
    CONSTRAINT tags_change_sequence_check CHECK (change_sequence >= 1)
);

CREATE UNIQUE INDEX idx_tags_group_name ON tags (group_id, lower(name));
CREATE INDEX idx_tags_group_change_sequence ON tags (group_id, change_sequence);
CREATE INDEX idx_tags_created_by ON tags (created_by_user_id);
CREATE INDEX idx_tags_updated_by ON tags (updated_by_user_id);

-- The link between a note and a tag. Deleting a tag removes its links and never touches the notes
-- (ADR 003, section 5, rule 3), so a tag's delete does not change any note's version. The tag
-- being in the note's group is kept by the repository, not by the database.
CREATE TABLE note_tags (
    note_id UUID NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, tag_id)
);

CREATE INDEX idx_note_tags_tag ON note_tags (tag_id);

-- #429: when the backup service last finished a backup well, per target (`database` today). See
-- migration 2026_11_14_0001_backup_status.sql. `infra/backup/backup.sh` writes it; the API reads it.
CREATE TABLE backup_status (
    target VARCHAR(32) PRIMARY KEY,
    succeeded_at TIMESTAMPTZ NOT NULL
);

-- #254: the public demo's reset writes one row, for the day's data seed, as its last step; the
-- worker seeds again unless it exists. See migration 2027_01_29_0002_demo_seeds.sql.
CREATE TABLE demo_seeds (
    data_seed INTEGER PRIMARY KEY,
    seeded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- #196: one row per billing action an operator asked for, by the idempotency key the page made.
-- The key is claimed before the provider is called; the audit row is written once (`audited_at`).
-- See migration 2026_11_16_0001_admin_billing.sql.
CREATE TABLE admin_billing_actions (
    idempotency_key UUID PRIMARY KEY,
    action VARCHAR(32) NOT NULL,
    group_id UUID NOT NULL,
    operator_id INT4 NOT NULL,
    -- The new trial end the first try computed for time at no charge, so a retry sends the provider
    -- the same request; `NULL` for the other actions.
    until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    audited_at TIMESTAMPTZ,
    -- The request that holds the claim: only it gives the key back, and a duplicate while it runs
    -- is refused. A claim older than the lease, or one its request ended without an audit
    -- (`claimed_at = '-infinity'`), is taken over with a new token.
    -- See migration 2027_01_03_0001_admin_billing_claim_token.sql.
    claim_token UUID,
    claimed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- #142: a sign-up waits here for the code mailed to its address; the account is created only
-- once the code is entered. See migration 2026_11_17_0001_sign_up_requests.sql.
CREATE TABLE sign_up_requests (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    secret TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- #224: set when a guest keeps their own account with this address and password.
    guest_user_id INT4 REFERENCES users(id) ON DELETE CASCADE,
    -- #277: the language of the page that asked, for the code mail.
    language TEXT,
    CONSTRAINT sign_up_requests_email_check CHECK (length(email) BETWEEN 3 AND 254),
    CONSTRAINT sign_up_requests_language_check CHECK (length(language) BETWEEN 2 AND 35)
);
CREATE INDEX idx_sign_up_requests_guest_user_id ON sign_up_requests (guest_user_id);

CREATE INDEX sign_up_requests_expires_at_idx ON sign_up_requests (expires_at);

-- One code mail of a waiting sign-up that the worker has not sent yet.
CREATE TABLE sign_up_code_requests (
    id UUID PRIMARY KEY,
    sign_up_id UUID NOT NULL REFERENCES sign_up_requests (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX sign_up_code_requests_sign_up_id_idx ON sign_up_code_requests (sign_up_id);

-- #163: a person's display preferences, one versioned row per person. See migration
-- 2026_11_20_0001_user_preferences.sql.
CREATE TABLE user_preferences (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    value JSONB DEFAULT '{}'::jsonb NOT NULL,
    version INT4 DEFAULT 0 NOT NULL,
    first_time_zone VARCHAR(64),
    first_locale VARCHAR(64),
    updated_at TIMESTAMPTZ(3),
    CONSTRAINT user_preferences_version_check CHECK (version >= 0)
);

-- #224: guest accounts. See migration 2026_11_26_0001_guest_accounts.sql.
CREATE TABLE guest_events (
    id UUID PRIMARY KEY,
    kind INT2 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT guest_events_kind_check CHECK (kind BETWEEN 1 AND 3)
);

CREATE INDEX idx_guest_events_kind_created_at ON guest_events (kind, created_at);

CREATE TABLE guest_switches (
    guest_user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    target_user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_key_id INT4 NOT NULL,
    method TEXT NOT NULL,
    needs_password BOOLEAN NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT guest_switches_key_fkey FOREIGN KEY (target_key_id, target_user_id)
        REFERENCES auth_keys (id, user_id) ON DELETE CASCADE,
    CONSTRAINT guest_switches_other_user_check CHECK (target_user_id <> guest_user_id)
);
CREATE INDEX idx_guest_switches_target_user_id ON guest_switches (target_user_id);
CREATE INDEX idx_guest_switches_target_key_id ON guest_switches (target_key_id);

CREATE TABLE guest_reminders (
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind INT2 NOT NULL,
    sent_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (user_id, kind),
    CONSTRAINT guest_reminders_kind_check CHECK (kind BETWEEN 1 AND 3)
);

-- #391: sign-in by e-mail (a link until #752, now a code). See migrations
-- 2026_11_29_0001_sign_in_links.sql and 2026_12_14_0002_email_codes.sql.
CREATE TABLE sign_in_code_requests (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    next TEXT,
    requested_by_user_id INT4 REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- #277: the language of the page that asked, for the code mail.
    language TEXT,
    -- #752: the request, and its code, work until then; a new code moves it on.
    expires_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT sign_in_code_requests_email_check CHECK (length(email) BETWEEN 3 AND 254),
    CONSTRAINT sign_in_code_requests_next_check CHECK (length(next) BETWEEN 1 AND 2048),
    CONSTRAINT sign_in_code_requests_language_check CHECK (length(language) BETWEEN 2 AND 35)
);
CREATE INDEX idx_sign_in_code_requests_requested_by_user_id ON sign_in_code_requests (requested_by_user_id);

CREATE INDEX idx_sign_in_code_requests_email ON sign_in_code_requests (email);

-- #806: a post body's reading minutes, for `blog_posts.reading_minutes`. See migration
-- 2026_12_18_0002_blog_reading_minutes_cjk.sql.
CREATE FUNCTION blog_reading_minutes(body TEXT) RETURNS INT4
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN (
    WITH cjk(pattern) AS (VALUES (
        '[·̣̅⺀-⺙⺛-⻳⼀-⿕⿰-⿿、-〃'
        '々-】〓-〟〡-〭〰-〵〷-〿ぁ-ゖ'
        '゙-ヿ㆐-㆟㇀-㇥㇯-ㇿ㈠-㉇㊀-㊰'
        '㋀-㋋㋐-㍰㍻-㍿㏠-㏾㐀-䶿一-鿿'
        '꜀-꜇豈-舘並-龎﹅-﹆｡-ﾟ'
        '\U00016fe2-\U00016fe3\U00016ff0-\U00016ff1\U0001aff0-\U0001aff3\U0001aff5-\U0001affb'
        '\U0001affd-\U0001affe\U0001b000-\U0001b122\U0001b132\U0001b150-\U0001b152\U0001b155'
        '\U0001b164-\U0001b167\U0001d360-\U0001d371\U0001f200\U0001f250-\U0001f251'
        '\U00020000-\U0002a6df\U0002a700-\U0002b739\U0002b740-\U0002b81d\U0002b820-\U0002cea1'
        '\U0002ceb0-\U0002ebe0\U0002ebf0-\U0002ee5d\U0002f800-\U0002fa1d\U00030000-\U0003134a\U00031350-\U000323af]'
    ))
    SELECT GREATEST(1, round((
        regexp_count(
            regexp_replace(body, pattern, ' ', 'g'),
            '[^\t\n\v\f\r    -     　﻿]+'
        )
        + regexp_count(body, pattern) * 230.0 / CASE
            WHEN body ~ ('[ぁ-ゖゝ-ゟァ-ヺヽ-ヿㇰ-ㇿ'
                '㋐-㋾㌀-㍗ｦ-ｯｱ-ﾝ\U0001aff0-\U0001aff3'
                '\U0001aff5-\U0001affb\U0001affd-\U0001affe\U0001b000-\U0001b122\U0001b132'
                '\U0001b150-\U0001b152\U0001b155\U0001b164-\U0001b167\U0001f200]')
            THEN 650 ELSE 450 END
    ) / 230.0))::int4
    FROM cjk
);

-- #395: the blog's posts. See migration 2026_11_30_0001_blog_posts.sql.
CREATE TABLE blog_posts (
    id UUID PRIMARY KEY,
    slug VARCHAR(100) NOT NULL,
    title VARCHAR(200) NOT NULL,
    seo_title VARCHAR(70),
    description VARCHAR(300) NOT NULL,
    tldr TEXT[] DEFAULT '{}' NOT NULL,
    topic VARCHAR(50),
    cover_url VARCHAR(2000),
    cover_alt VARCHAR(300),
    body_md TEXT DEFAULT '' NOT NULL,
    status VARCHAR(16) DEFAULT 'draft' NOT NULL,
    publish_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    content_updated_at TIMESTAMPTZ,
    author_id INT4,
    author_name VARCHAR(101),
    newsletter_list VARCHAR(64),
    newsletter_sent_at TIMESTAMPTZ,
    newsletter_recipients INT4,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    -- #527: the post's language, and the post it translates. See 2026_12_10_0001_blog_language.sql.
    language TEXT NOT NULL,
    translation_of UUID REFERENCES blog_posts(id) ON DELETE SET NULL,
    -- #416: the reading minutes of `body_md`. See 2026_12_12_0001_blog_reading_minutes.sql.
    -- #806: Chinese and Japanese counted by characters. See 2026_12_18_0002_blog_reading_minutes_cjk.sql.
    reading_minutes INT4 GENERATED ALWAYS AS (blog_reading_minutes(body_md)) STORED,
    -- #730: the page the author's name links to. See 2026_12_13_0001_blog_author_url.sql.
    author_url VARCHAR(2000),
    -- #733: intro, related feature, a cover file, the Dev.to cross-post. See
    -- 2026_12_14_0004_blog_publishing.sql.
    intro VARCHAR(600),
    related_feature VARCHAR(100),
    cover_file VARCHAR(120),
    crossposted_at TIMESTAMPTZ,
    devto_url VARCHAR(2000),
    newsletter_skipped BOOLEAN DEFAULT FALSE NOT NULL,
    CONSTRAINT blog_posts_slug_unique UNIQUE (slug),
    CONSTRAINT blog_posts_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT blog_posts_status_check CHECK (status IN ('draft', 'scheduled', 'published')),
    CONSTRAINT blog_posts_tldr_check CHECK (cardinality(tldr) <= 5),
    CONSTRAINT blog_posts_body_check CHECK (length(body_md) <= 200000),
    CONSTRAINT blog_posts_cover_check
        CHECK (cover_url IS NULL OR (cover_url LIKE 'https://%' AND cover_alt IS NOT NULL)),
    CONSTRAINT blog_posts_scheduled_check CHECK (status <> 'scheduled' OR publish_at IS NOT NULL),
    CONSTRAINT blog_posts_published_check
        CHECK (status <> 'published' OR (publish_at IS NOT NULL AND published_at IS NOT NULL)),
    CONSTRAINT blog_posts_version_check CHECK (version >= 1),
    CONSTRAINT blog_posts_language_check CHECK (length(language) BETWEEN 2 AND 35),
    CONSTRAINT blog_posts_translation_check CHECK (translation_of <> id),
    CONSTRAINT blog_posts_author_url_check
        CHECK (author_url IS NULL OR author_url LIKE 'https://%'),
    CONSTRAINT blog_posts_related_feature_check
        CHECK (related_feature IS NULL OR related_feature ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT blog_posts_cover_file_check
        CHECK (cover_file IS NULL OR
            (cover_file ~ '^[a-z0-9]+(-[a-z0-9]+)*\.(svg|webp)$' AND cover_alt IS NOT NULL)),
    CONSTRAINT blog_posts_devto_url_check
        CHECK (devto_url IS NULL OR (devto_url LIKE 'https://%' AND crossposted_at IS NOT NULL))
);

CREATE UNIQUE INDEX blog_posts_translation_language_unique
    ON blog_posts (translation_of, language) WHERE translation_of IS NOT NULL;

-- The public website's reads: newest published first, and the same per topic.
CREATE INDEX idx_blog_posts_published ON blog_posts (published_at DESC) WHERE status = 'published';
CREATE INDEX idx_blog_posts_topic_published
    ON blog_posts (topic, published_at DESC) WHERE status = 'published';
CREATE INDEX idx_blog_posts_language_published
    ON blog_posts (language, published_at DESC) WHERE status = 'published';
-- The admin list, most recently changed first.
CREATE INDEX idx_blog_posts_updated ON blog_posts (updated_at DESC, id DESC);

-- #418: the old addresses of posts that moved. See migration 2026_12_13_0002_blog_slug_redirects.sql.
CREATE TABLE blog_slug_redirects (
    slug VARCHAR(100) PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_blog_slug_redirects_post ON blog_slug_redirects (post_id);

CREATE FUNCTION keep_blog_slug_redirect() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM blog_slug_redirects WHERE slug = NEW.slug;
    IF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL THEN
        INSERT INTO blog_slug_redirects (slug, post_id) VALUES (OLD.slug, NEW.id)
        ON CONFLICT (slug) DO UPDATE SET post_id = EXCLUDED.post_id, created_at = now();
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER blog_posts_slug_insert
    AFTER INSERT ON blog_posts
    FOR EACH ROW EXECUTE FUNCTION keep_blog_slug_redirect();

CREATE TRIGGER blog_posts_slug_update
    AFTER UPDATE OF slug ON blog_posts
    FOR EACH ROW WHEN (OLD.slug IS DISTINCT FROM NEW.slug)
    EXECUTE FUNCTION keep_blog_slug_redirect();

-- #3026: the slugs of deleted mailed posts. See migration 2027_02_10_0013_blog_mailed_slugs.sql.
CREATE TABLE blog_mailed_slugs (
    slug VARCHAR(100) PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL
);

-- #418: a post's earlier versions. See migration 2026_12_14_0001_blog_post_revisions.sql.
CREATE TABLE blog_post_revisions (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    slug VARCHAR(100) NOT NULL,
    title VARCHAR(200) NOT NULL,
    seo_title VARCHAR(70),
    description VARCHAR(300) NOT NULL,
    tldr TEXT[] DEFAULT '{}' NOT NULL,
    topic VARCHAR(50),
    cover_url VARCHAR(2000),
    cover_alt VARCHAR(300),
    author_url VARCHAR(2000),
    body_md TEXT NOT NULL,
    language TEXT NOT NULL,
    translation_of UUID,
    saved_by_id INT4,
    saved_by_name VARCHAR(320),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- 2026_12_14_0004_blog_publishing.sql.
    intro VARCHAR(600),
    related_feature VARCHAR(100)
);

CREATE INDEX idx_blog_post_revisions_post
    ON blog_post_revisions (post_id, created_at DESC, id DESC);

-- #229: a person's data exports. See migration 2026_12_01_0001_data_exports.sql.
CREATE TABLE data_exports (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    requested_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ready_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,
    size_bytes INT8,
    CONSTRAINT data_exports_ready_check
        CHECK ((ready_at IS NULL) = (expires_at IS NULL) AND (ready_at IS NULL) = (size_bytes IS NULL)),
    CONSTRAINT data_exports_size_check CHECK (size_bytes >= 0)
);

CREATE INDEX idx_data_exports_user_requested ON data_exports (user_id, requested_at DESC);

-- #269: a notification on its way to the person's Telegram chat. See migration
-- 2026_12_04_0001_telegram.sql. The worker's job names this row, reads the notification and the
-- link when it runs, and deletes the row once the message is sent.
CREATE TABLE telegram_messages (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_id BIGINT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_telegram_messages_user_id ON telegram_messages (user_id);
CREATE INDEX idx_telegram_messages_notification_id ON telegram_messages (notification_id);

-- #1807: a notification on its way to the person's devices as a web push. See migration
-- 2027_01_10_0001_push_messages.sql. The worker's job names this row, reads the notification when
-- it runs, and deletes the row once it is done.
CREATE TABLE push_messages (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_id BIGINT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_push_messages_user_id ON push_messages (user_id);
CREATE INDEX idx_push_messages_notification_id ON push_messages (notification_id);

-- Note attachments (docs/files.md). A file is kept in the file store under `object_key`;
-- this table says which note it belongs to. A note's group is the file's group, so a file moves
-- with its note and needs no group column of its own. Deleting the note (its purge, its group's,
-- its owner's account) deletes the row through the foreign key, and the trigger below queues the
-- stored object for the worker to delete.
CREATE TABLE note_attachments (
    id UUID PRIMARY KEY,
    note_id UUID NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    object_key VARCHAR(200) NOT NULL,
    name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes INT4 NOT NULL,
    created_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT note_attachments_object_key_unique UNIQUE (object_key),
    CONSTRAINT note_attachments_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 255),
    CONSTRAINT note_attachments_size_check CHECK (size_bytes >= 1)
);

CREATE INDEX idx_note_attachments_note ON note_attachments (note_id, created_at, id);
CREATE INDEX idx_note_attachments_created_by ON note_attachments (created_by_user_id);

-- An upload that was signed, by any feature: an attachment's names its record by kind and id
-- (`note`), a profile picture's has neither. No foreign key, since the kinds' records live in
-- tables of their own: the confirm checks the record is still live under the group's lock. The
-- browser PUTs to `staging_key`; the confirm settles this row first (`settled_at`), so one upload
-- is confirmed at most once, only by `user_id` and only through its own kind. The id is the
-- file's id once confirmed. The worker deletes rows a day after they were signed or settled, and
-- queues the file of a settled one that no row uses. A deleted account's rows stay until then, with
-- `user_id` emptied: they are the only record of a file that never got its own row.
CREATE TABLE file_uploads (
    id UUID PRIMARY KEY,
    user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    staging_key VARCHAR(200) NOT NULL,
    name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes INT4 NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- When the upload was confirmed or cancelled; NULL while it waits. A settled row stays until
    -- the clean-up, so the hourly upload budget still counts it.
    settled_at TIMESTAMPTZ(3),
    record_kind VARCHAR(40),
    record_id UUID,
    cancelled_at TIMESTAMPTZ(3),
    put_attempts INT2 NOT NULL DEFAULT 0,
    CONSTRAINT file_uploads_staging_key_unique UNIQUE (staging_key),
    CONSTRAINT file_uploads_size_check CHECK (size_bytes >= 1),
    CONSTRAINT file_uploads_record_check CHECK ((record_kind IS NULL) = (record_id IS NULL)),
    CONSTRAINT file_uploads_put_attempts_check CHECK (put_attempts >= 0)
);

CREATE INDEX idx_file_uploads_record ON file_uploads (record_kind, record_id);
CREATE INDEX idx_file_uploads_user ON file_uploads (user_id);
CREATE INDEX idx_file_uploads_created ON file_uploads (created_at);

-- Stored objects to delete. No foreign key, so the demo's nightly wipe keeps it (KEPT_TABLES) and
-- a deleted row's object is still found. The worker deletes the object, then the row.
CREATE TABLE file_deletions (
    object_key VARCHAR(200) PRIMARY KEY,
    queued_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Every kind's attachment table queues its deleted rows' objects through this one function.
CREATE FUNCTION queue_attachment_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO file_deletions (object_key) VALUES (OLD.object_key) ON CONFLICT DO NOTHING;
    RETURN OLD;
END;
$$;

CREATE TRIGGER note_attachments_queue_deletion
    AFTER DELETE ON note_attachments
    FOR EACH ROW EXECUTE FUNCTION queue_attachment_deletion();

-- #464: an uploaded photo, keyed by its original's object, and the AVIF and WebP widths the
-- worker made of it. `refused` is the processor's reason when it made none. A deleted row queues
-- its object for deletion; a replaced or removed picture takes its image along.
CREATE TABLE images (
    id UUID PRIMARY KEY,
    object_key VARCHAR(200) NOT NULL,
    processed_at TIMESTAMPTZ(3),
    refused SMALLINT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT images_object_key_unique UNIQUE (object_key)
);

CREATE TABLE image_variants (
    object_key VARCHAR(200) PRIMARY KEY,
    image_id UUID NOT NULL REFERENCES images (id) ON DELETE CASCADE,
    content_type VARCHAR(20) NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    CONSTRAINT image_variants_size_check CHECK (width > 0 AND height > 0)
);

CREATE INDEX idx_image_variants_image ON image_variants (image_id);

CREATE FUNCTION queue_image_object_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO file_deletions (object_key) VALUES (OLD.object_key) ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;

CREATE TRIGGER images_queue_deletion
    AFTER DELETE ON images
    FOR EACH ROW EXECUTE FUNCTION queue_image_object_deletion();

CREATE TRIGGER image_variants_queue_deletion
    AFTER DELETE ON image_variants
    FOR EACH ROW EXECUTE FUNCTION queue_image_object_deletion();

CREATE FUNCTION queue_user_picture_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.picture_id IS NOT NULL
        AND (TG_OP = 'DELETE' OR NEW.picture_id IS DISTINCT FROM OLD.picture_id) THEN
        INSERT INTO file_deletions (object_key) VALUES ('pictures/' || OLD.picture_id)
        ON CONFLICT DO NOTHING;
        DELETE FROM images WHERE id = OLD.picture_id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER users_queue_picture_deletion
    AFTER UPDATE OF picture_id OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION queue_user_picture_deletion();

-- #465: the website's contact links. See migration 2026_12_06_0001_contact_links.sql.
CREATE TABLE contact_links (
    id UUID PRIMARY KEY,
    kind VARCHAR(16) NOT NULL,
    value VARCHAR(2000) NOT NULL,
    label VARCHAR(60),
    position INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    CONSTRAINT contact_links_kind_check CHECK (
        kind IN ('telegram', 'zalo', 'whatsapp', 'instagram', 'facebook', 'phone', 'email', 'url')
    ),
    CONSTRAINT contact_links_position_check CHECK (position >= 0),
    CONSTRAINT contact_links_position_unique UNIQUE (position) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT contact_links_version_check CHECK (version >= 1)
);

-- #466: the catalog. See migration 2026_12_07_0001_catalog.sql.
CREATE TABLE catalog_categories (
    id UUID PRIMARY KEY,
    slug VARCHAR(100) NOT NULL,
    name JSONB NOT NULL,
    position INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    CONSTRAINT catalog_categories_slug_unique UNIQUE (slug),
    CONSTRAINT catalog_categories_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT catalog_categories_name_check CHECK (jsonb_typeof(name) = 'object'),
    CONSTRAINT catalog_categories_position_check CHECK (position >= 0),
    CONSTRAINT catalog_categories_position_unique UNIQUE (position) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT catalog_categories_version_check CHECK (version >= 1)
);

CREATE TABLE catalog_items (
    id UUID PRIMARY KEY,
    slug VARCHAR(100) NOT NULL,
    category_id UUID REFERENCES catalog_categories (id),
    name JSONB NOT NULL,
    description JSONB DEFAULT '{}' NOT NULL,
    material JSONB DEFAULT '{}' NOT NULL,
    fit JSONB DEFAULT '{}' NOT NULL,
    care JSONB DEFAULT '{}' NOT NULL,
    price INT8 NOT NULL,
    status VARCHAR(16) DEFAULT 'draft' NOT NULL,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    CONSTRAINT catalog_items_slug_unique UNIQUE (slug),
    CONSTRAINT catalog_items_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT catalog_items_texts_check CHECK (
        jsonb_typeof(name) = 'object' AND jsonb_typeof(description) = 'object'
        AND jsonb_typeof(material) = 'object' AND jsonb_typeof(fit) = 'object'
        AND jsonb_typeof(care) = 'object'
    ),
    CONSTRAINT catalog_items_price_check CHECK (price BETWEEN 0 AND 1000000000000),
    CONSTRAINT catalog_items_status_check CHECK (status IN ('draft', 'published', 'hidden')),
    CONSTRAINT catalog_items_published_check
        CHECK (status = 'draft' OR published_at IS NOT NULL),
    CONSTRAINT catalog_items_category_check
        CHECK (status <> 'published' OR category_id IS NOT NULL),
    CONSTRAINT catalog_items_version_check CHECK (version >= 1)
);

CREATE INDEX idx_catalog_items_category ON catalog_items (category_id);

CREATE TABLE catalog_item_colours (
    id UUID PRIMARY KEY,
    item_id UUID NOT NULL REFERENCES catalog_items (id) ON DELETE CASCADE,
    name JSONB NOT NULL,
    swatch VARCHAR(7) NOT NULL,
    position INT4 NOT NULL,
    CONSTRAINT catalog_item_colours_name_check CHECK (jsonb_typeof(name) = 'object'),
    CONSTRAINT catalog_item_colours_swatch_check CHECK (swatch ~ '^#[0-9a-f]{6}$'),
    CONSTRAINT catalog_item_colours_position_unique
        UNIQUE (item_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE catalog_item_sizes (
    id UUID PRIMARY KEY,
    item_id UUID NOT NULL REFERENCES catalog_items (id) ON DELETE CASCADE,
    label VARCHAR(40) NOT NULL,
    position INT4 NOT NULL,
    -- The size chart (docs/catalog.md): the heights and weights the size fits, both ends kept.
    height_min_cm INT2,
    height_max_cm INT2,
    weight_min_kg INT2,
    weight_max_kg INT2,
    CONSTRAINT catalog_item_sizes_height_check CHECK (
        (height_min_cm IS NULL) = (height_max_cm IS NULL) AND height_min_cm <= height_max_cm
    ),
    CONSTRAINT catalog_item_sizes_weight_check CHECK (
        (weight_min_kg IS NULL) = (weight_max_kg IS NULL) AND weight_min_kg <= weight_max_kg
    ),
    CONSTRAINT catalog_item_sizes_position_unique
        UNIQUE (item_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE catalog_sold_out (
    item_id UUID NOT NULL REFERENCES catalog_items (id) ON DELETE CASCADE,
    colour_id UUID REFERENCES catalog_item_colours (id) ON DELETE CASCADE,
    size_id UUID REFERENCES catalog_item_sizes (id) ON DELETE CASCADE,
    CONSTRAINT catalog_sold_out_unique UNIQUE NULLS NOT DISTINCT (item_id, colour_id, size_id)
);
CREATE INDEX idx_catalog_sold_out_colour_id ON catalog_sold_out (colour_id);
CREATE INDEX idx_catalog_sold_out_size_id ON catalog_sold_out (size_id);

CREATE TABLE catalog_photos (
    id UUID PRIMARY KEY REFERENCES images (id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES catalog_items (id) ON DELETE CASCADE,
    colour_id UUID REFERENCES catalog_item_colours (id) ON DELETE SET NULL,
    alt JSONB DEFAULT '{}' NOT NULL,
    position INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT catalog_photos_alt_check CHECK (jsonb_typeof(alt) = 'object'),
    CONSTRAINT catalog_photos_position_unique
        UNIQUE (item_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX idx_catalog_photos_colour ON catalog_photos (colour_id);

-- A removed photo, and every photo of a deleted item, takes its image along: the image's trigger
-- queues its original and its widths for the worker to delete from the store.
CREATE FUNCTION delete_catalog_photo_image() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM images WHERE id = OLD.id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_photos_delete_image
    AFTER DELETE ON catalog_photos
    FOR EACH ROW EXECUTE FUNCTION delete_catalog_photo_image();

-- #483: tracking links. An operator keeps the places they share catalog items in (a Facebook
-- group, a Zalo group, Instagram, friends) as sources; an item's admin page makes one short link
-- per source the first time "Copy link" is pressed. `/s/<code>` on the website sends the visitor
-- through Umami, which counts the click, to the item's page tagged with the source
-- (docs/catalog.md).
--
-- - A source's `slug` is the `utm_source` of its links. `position` orders the sources, 0 first;
--   the constraint is checked at commit, since a reorder moves every position in one statement.
-- - A link is unique per item and source, so a second press, or two at once, finds the first.
--   `code` is the short address part, random and public. `umami_link_id` is set once Umami holds
--   the link; until then the link sends visitors straight to the item.
-- - Deleting an item or a source deletes its links: their addresses then answer 404.
-- - The public demo's nightly wipe empties these tables and its seed writes sample sources
--   (docs/demo.md).
CREATE TABLE catalog_link_sources (
    id UUID PRIMARY KEY,
    slug VARCHAR(100) NOT NULL,
    name VARCHAR(60) NOT NULL,
    position INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    -- #484: how a written post for this source sounds; '' for no note.
    tone TEXT DEFAULT '' NOT NULL,
    CONSTRAINT catalog_link_sources_tone_check CHECK (char_length(tone) <= 1000),
    CONSTRAINT catalog_link_sources_slug_unique UNIQUE (slug),
    CONSTRAINT catalog_link_sources_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT catalog_link_sources_position_check CHECK (position >= 0),
    CONSTRAINT catalog_link_sources_position_unique UNIQUE (position) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT catalog_link_sources_version_check CHECK (version >= 1)
);

CREATE TABLE catalog_tracking_links (
    id UUID PRIMARY KEY,
    item_id UUID NOT NULL REFERENCES catalog_items (id) ON DELETE CASCADE,
    source_id UUID NOT NULL REFERENCES catalog_link_sources (id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    umami_link_id UUID,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT catalog_tracking_links_item_source_unique UNIQUE (item_id, source_id),
    CONSTRAINT catalog_tracking_links_code_unique UNIQUE (code),
    CONSTRAINT catalog_tracking_links_code_check CHECK (code ~ '^[A-Za-z0-9_-]{8,32}$')
);

CREATE INDEX idx_catalog_tracking_links_source ON catalog_tracking_links (source_id);

-- The rows gone from a group (deleted, or moved to another group), so a device pulling the group's
-- changes after its cursor learns to remove them. Kind and id only, never the content.
CREATE TABLE group_change_tombstones (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    entity_id UUID NOT NULL,
    change_sequence BIGINT NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (group_id, kind, entity_id),
    CONSTRAINT group_change_tombstones_kind_check CHECK (length(kind) BETWEEN 1 AND 40),
    CONSTRAINT group_change_tombstones_change_sequence_check CHECK (change_sequence >= 1)
);

CREATE INDEX idx_group_change_tombstones_group_sequence
    ON group_change_tombstones (group_id, change_sequence);
CREATE INDEX idx_group_change_tombstones_created_at ON group_change_tombstones (created_at);

-- See migration 2026_12_15_0002_blog_sharing_channels.sql.
-- The places posts are shared in: a subreddit, a Telegram channel, a newsletter. Every live post
-- in one of `languages` that went live on or after `starts_at` (any, when NULL) lists the channel
-- on its sharing checklist, until the channel is archived. `utm_source` tags the links to the post.
CREATE TABLE blog_channels (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    address VARCHAR(2000) NOT NULL,
    utm_source VARCHAR(60) NOT NULL,
    add_utm BOOLEAN DEFAULT true NOT NULL,
    languages TEXT[] NOT NULL,
    starts_at TIMESTAMPTZ,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INT4 DEFAULT 1 NOT NULL,
    auto_post BOOLEAN DEFAULT false NOT NULL,
    copy_delay_days INTEGER DEFAULT 0 NOT NULL,
    CONSTRAINT blog_channels_copy_delay_check CHECK (
        copy_delay_days BETWEEN 0 AND 365 AND (copy_delay_days = 0 OR kind IN ('devto', 'hashnode'))
    ),
    CONSTRAINT blog_channels_utm_source_unique UNIQUE (utm_source),
    CONSTRAINT blog_channels_kind_check CHECK (kind IN (
        'devto', 'telegram', 'mastodon', 'bluesky', 'hashnode', 'linkedin', 'youtube', 'x',
        'reddit', 'hackernews', 'newsletter', 'other'
    )),
    CONSTRAINT blog_channels_name_check CHECK (length(btrim(name)) >= 1),
    CONSTRAINT blog_channels_address_check CHECK (length(btrim(address)) >= 1),
    CONSTRAINT blog_channels_utm_source_check CHECK (utm_source ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT blog_channels_languages_check CHECK (cardinality(languages) BETWEEN 1 AND 20),
    CONSTRAINT blog_channels_version_check CHECK (version >= 1)
);

CREATE UNIQUE INDEX blog_channels_name_unique ON blog_channels (lower(name));

-- What happened to one post on one channel. No row means "to do", the same as a `todo` row.
CREATE TABLE blog_post_shares (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES blog_channels(id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL,
    url VARCHAR(2000),
    shared_at TIMESTAMPTZ,
    skip_reason VARCHAR(200),
    automatic BOOLEAN DEFAULT false NOT NULL,
    error VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- Why the results job's last read failed, and when; both NULL after a good read.
    read_error VARCHAR(500),
    read_failed_at TIMESTAMPTZ,
    post_attempted_at TIMESTAMPTZ,
    CONSTRAINT blog_post_shares_post_channel_unique UNIQUE (post_id, channel_id),
    CONSTRAINT blog_post_shares_status_check
        CHECK (status IN ('todo', 'suggested', 'posted', 'skipped')),
    CONSTRAINT blog_post_shares_url_check CHECK (url IS NULL OR url LIKE 'https://%'),
    CONSTRAINT blog_post_shares_skip_reason_check CHECK (skip_reason IS NULL OR status = 'skipped'),
    CONSTRAINT blog_post_shares_read_error_check
        CHECK ((read_error IS NULL) = (read_failed_at IS NULL))
);

CREATE INDEX idx_blog_post_shares_channel ON blog_post_shares (channel_id);

-- The numbers one shared copy got, as read at `read_at`: by the results job or typed by hand.
-- Counts only; NULL is a number the channel does not show.
CREATE TABLE blog_share_results (
    id UUID PRIMARY KEY,
    share_id UUID NOT NULL REFERENCES blog_post_shares(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    source VARCHAR(8) NOT NULL,
    views INT4,
    reactions INT4,
    comments INT4,
    score INT4,
    minutes_watched INT4,
    average_view_duration_seconds INT4,
    subscribers_gained INT4,
    traffic_sources JSONB,
    CONSTRAINT blog_share_results_source_check CHECK (source IN ('job', 'hand')),
    CONSTRAINT blog_share_results_counts_check CHECK (
        (views IS NULL OR views >= 0) AND (reactions IS NULL OR reactions >= 0) AND
        (comments IS NULL OR comments >= 0) AND (score IS NULL OR score >= 0) AND
        (minutes_watched IS NULL OR minutes_watched >= 0) AND
        (average_view_duration_seconds IS NULL OR average_view_duration_seconds >= 0) AND
        (subscribers_gained IS NULL OR subscribers_gained >= 0)
    ),
    CONSTRAINT blog_share_results_traffic_sources_check CHECK (
        traffic_sources IS NULL OR jsonb_typeof(traffic_sources) = 'array'
    ),
    CONSTRAINT blog_share_results_any_check CHECK (
        num_nonnulls(
            views, reactions, comments, score,
            minutes_watched, average_view_duration_seconds, subscribers_gained
        ) >= 1
    )
);

CREATE INDEX idx_blog_share_results_share
    ON blog_share_results (share_id, read_at DESC);

-- #696: records brought in from a file (docs/imports.md); see the migration for the columns.
CREATE TABLE imports (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(64) NOT NULL,
    status INT2 NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size BIGINT NOT NULL,
    file BYTEA,
    columns JSONB,
    sample JSONB,
    mapping JSONB,
    row_count INT4,
    saved_count INT4,
    error_count INT4,
    failure VARCHAR(500),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    read_at TIMESTAMPTZ(3),
    failed_at TIMESTAMPTZ(3),
    commit_requested_at TIMESTAMPTZ(3),
    committed_at TIMESTAMPTZ(3),
    undone_at TIMESTAMPTZ(3),
    options JSONB,
    choices JSONB,
    skipped_count INT4,
    keep JSONB,
    input_reason VARCHAR(64),
    input_payload JSONB,
    refusal JSONB,
    column_count INT4,
    CONSTRAINT imports_status_check CHECK (status BETWEEN 1 AND 7),
    CONSTRAINT imports_file_size_check CHECK (file_size >= 0),
    CONSTRAINT imports_failure_check CHECK ((failure IS NULL) = (failed_at IS NULL)),
    CONSTRAINT imports_input_check CHECK ((input_reason IS NOT NULL) = (status = 7))
);

-- A person's imports in a group, newest first; the cleanup's scan by age.
CREATE INDEX idx_imports_group_user_created ON imports (group_id, user_id, created_at DESC);
CREATE INDEX idx_imports_created ON imports (created_at) WHERE committed_at IS NULL;
CREATE INDEX idx_imports_user ON imports (user_id);

-- The records one saved import made, so undo removes that batch and nothing else. A join table
-- rather than a column on each aggregate: a kind adds no column to its own table, and the
-- records keep no trace of the import once its row is gone.
CREATE TABLE import_records (
    import_id UUID NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
    record_id UUID NOT NULL,
    PRIMARY KEY (import_id, record_id)
);

-- #1130: a blog post's video and Short, their uploads in progress, and the upload tokens. See
-- migration 2026_12_18_0001_post_videos.sql.
CREATE TABLE post_videos (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    kind INT2 NOT NULL,
    file_key VARCHAR(200) NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    size INT8 NOT NULL,
    status INT2 DEFAULT 1 NOT NULL,
    title VARCHAR(100),
    description VARCHAR(5000),
    chapters JSONB,
    captions_key VARCHAR(200),
    thumbnail_key VARCHAR(200),
    approved_at TIMESTAMPTZ,
    approved_by_id INT4,
    approved_by_name VARCHAR(101),
    cut_version INT4 DEFAULT 1 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    publish_at TIMESTAMPTZ,
    -- #1195: what `video:cut` knows about the long video's cut; see migration
    -- 2027_01_07_0001_post_video_review.sql.
    review JSONB,
    -- #1809: the long video's thumbnail candidates, name to object key; see migration
    -- 2027_01_22_0002_post_video_thumbnail_candidates.sql.
    thumbnail_candidates JSONB,
    -- #1811: the edit list an operator asked for instead of the long video's cut; see migration
    -- 2027_01_31_0001_post_video_changes.sql.
    changes_requested JSONB,
    CONSTRAINT post_videos_post_kind_key UNIQUE (post_id, kind),
    CONSTRAINT post_videos_kind_check CHECK (kind IN (1, 2)),
    CONSTRAINT post_videos_status_check CHECK (status IN (1, 2, 3)),
    CONSTRAINT post_videos_content_type_check CHECK (content_type IN ('video/mp4', 'video/webm')),
    CONSTRAINT post_videos_size_check CHECK (size > 0),
    CONSTRAINT post_videos_cut_version_check CHECK (cut_version >= 1),
    CONSTRAINT post_videos_review_check CHECK (review IS NULL OR kind = 1),
    CONSTRAINT post_videos_thumbnail_candidates_check
        CHECK (thumbnail_candidates IS NULL OR kind = 1),
    CONSTRAINT post_videos_changes_requested_check
        CHECK (changes_requested IS NULL OR (kind = 1 AND status = 1)),
    -- A draft has no approval; an approved or published cut has one.
    CONSTRAINT post_videos_approval_check CHECK ((status = 1) = (approved_at IS NULL))
);

-- A deleted row's objects, and an object no column of its row holds any more, are queued for the
-- worker's clean-up in the same transaction (`file_deletions`), so no stored file outlives its row.
-- A chosen thumbnail candidate is held by two columns; see migration
-- 2027_02_01_0002_post_video_chosen_thumbnail.sql.
CREATE FUNCTION queue_post_video_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    kept TEXT[] := '{}';
BEGIN
    IF TG_OP = 'UPDATE' THEN
        kept := ARRAY(
            SELECT key FROM unnest(ARRAY[NEW.file_key, NEW.captions_key, NEW.thumbnail_key]) AS key
            WHERE key IS NOT NULL
            UNION ALL
            SELECT value FROM jsonb_each_text(NEW.thumbnail_candidates)
        );
    END IF;
    INSERT INTO file_deletions (object_key)
    SELECT held.key FROM (
        SELECT unnest(ARRAY[OLD.file_key, OLD.captions_key, OLD.thumbnail_key]) AS key
        UNION
        SELECT value FROM jsonb_each_text(OLD.thumbnail_candidates)
    ) AS held
    WHERE held.key IS NOT NULL AND held.key <> ALL (kept)
    ON CONFLICT DO NOTHING;
    -- An AFTER trigger's return value is ignored.
    RETURN NULL;
END;
$$;

CREATE TRIGGER post_videos_queue_deletion
    AFTER DELETE OR UPDATE OF file_key, captions_key, thumbnail_key, thumbnail_candidates
    ON post_videos
    FOR EACH ROW EXECUTE FUNCTION queue_post_video_deletion();

-- The multipart upload in progress for a post's video or Short, at most one per post and kind: a
-- new start replaces it and aborts the old one in the store. Its own table, so `post_videos` holds
-- only finished cuts. The server made `object_key`; `size`, `content_type` and `part_size` are
-- what the start declared and chose, and the finished object is checked against them. `token_id`
-- names the upload token that started it, without a foreign key, so the demo's wipe, which
-- empties `blog_upload_tokens`, keeps this table with the posts (KEPT_TABLES).
CREATE TABLE post_video_uploads (
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    kind INT2 NOT NULL,
    upload_id VARCHAR(1024) NOT NULL,
    object_key VARCHAR(200) NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    size INT8 NOT NULL,
    part_size INT4 NOT NULL,
    token_id UUID NOT NULL,
    started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (post_id, kind),
    CONSTRAINT post_video_uploads_kind_check CHECK (kind IN (1, 2)),
    CONSTRAINT post_video_uploads_content_type_check
        CHECK (content_type IN ('video/mp4', 'video/webm')),
    CONSTRAINT post_video_uploads_size_check CHECK (size > 0),
    CONSTRAINT post_video_uploads_part_size_check CHECK (part_size >= 5242880)
);

-- Upload tokens: an operator lets a script upload a post's video and Short, and nothing else.
-- Like `api_tokens`, only a keyed SHA-256 of the token is kept (`token_hash`); the token itself is
-- shown once. Every token expires. A revoked token keeps its row, so a later request with it is
-- still tied to its maker and audited. The row goes with the operator who made it.
CREATE TABLE blog_upload_tokens (
    id UUID PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    created_by INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT blog_upload_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT blog_upload_tokens_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT blog_upload_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

-- The cascade from a deleted operator, and a password change revoking that operator's tokens.
CREATE INDEX idx_blog_upload_tokens_created_by ON blog_upload_tokens (created_by, created_at DESC);

-- #1299: operator tokens, an agent's way into the operator area. See migration
-- 2026_12_29_0001_operator_tokens.sql.
CREATE TABLE operator_tokens (
    id UUID PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    created_by INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role INT2 NOT NULL,
    access INT2 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT operator_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT operator_tokens_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT operator_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT operator_tokens_role_check CHECK (role IN (2, 3, 4)),
    CONSTRAINT operator_tokens_access_check CHECK (access IN (1, 2))
);

-- The cascade from a deleted operator, and a password change revoking that operator's tokens.
CREATE INDEX idx_operator_tokens_created_by ON operator_tokens (created_by, created_at DESC);

-- #1194: where an approved video goes, one row per channel and cut. See migration
-- 2027_01_02_0001_post_video_sends.sql.
CREATE TABLE post_video_sends (
    id UUID PRIMARY KEY,
    video_id UUID NOT NULL REFERENCES post_videos(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES blog_channels(id) ON DELETE CASCADE,
    cut_version INT4 NOT NULL,
    status INT2 DEFAULT 1 NOT NULL,
    url VARCHAR(2000),
    error VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    attempted_at TIMESTAMPTZ,
    upload_url TEXT,
    external_video_id VARCHAR(100),
    captions_sent_at TIMESTAMPTZ,
    thumbnail_sent_at TIMESTAMPTZ,
    CONSTRAINT post_video_sends_video_channel_cut_key UNIQUE (video_id, channel_id, cut_version),
    CONSTRAINT post_video_sends_cut_version_check CHECK (cut_version >= 1),
    CONSTRAINT post_video_sends_status_check CHECK (status IN (1, 2, 3, 4))
);

-- The cascade from a deleted channel.
CREATE INDEX idx_post_video_sends_channel ON post_video_sends (channel_id);

-- #210: the opt-in weekly digest e-mail. See migration 2026_12_19_0001_weekly_digests.sql.
CREATE TABLE weekly_digests (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    id UUID NOT NULL UNIQUE,
    weekday INT2 NOT NULL,
    hour INT2 NOT NULL,
    time_zone VARCHAR(64) NOT NULL,
    next_at TIMESTAMPTZ(3) NOT NULL,
    window_from TIMESTAMPTZ(3) NOT NULL,
    last_sent_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT weekly_digests_weekday_check CHECK (weekday BETWEEN 1 AND 7),
    CONSTRAINT weekly_digests_hour_check CHECK (hour BETWEEN 0 AND 23)
);

CREATE INDEX idx_weekly_digests_next_at ON weekly_digests (next_at);

CREATE FUNCTION weekly_digest_next_at(after TIMESTAMPTZ, weekday INT2, hour INT2, zone TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN slot AT TIME ZONE zone > after THEN slot AT TIME ZONE zone
        ELSE (slot + INTERVAL '7 days') AT TIME ZONE zone END
    FROM (
        SELECT date_trunc('day', after AT TIME ZONE zone) + make_interval(
            days => (weekday - extract(isodow FROM after AT TIME ZONE zone)::int + 7) % 7,
            hours => hour
        ) AS slot
    ) AS local
$$;

-- A gift of a paid plan: an operator gives a group the plan free, with no provider and no card. It
-- gives its plan while `ended_at` is unset and `ends_at`, if any, has not come: the plan check
-- compares the end date with the clock. The daily `billing.gift-endings` job mails the owner
-- within seven days of the end (`end_warned_at`) and, once the end date passes, sets `ended_at` to
-- it with one audit row. The operator columns have no foreign key, so the row outlives the
-- operator. See migrations 2026_12_21_0001_billing_gifts.sql and
-- 2026_12_23_0001_billing_gift_endings.sql.
CREATE TABLE billing_gifts (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    plan_id VARCHAR(64) NOT NULL,
    reason TEXT NOT NULL,
    given_by INT4 NOT NULL,
    given_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    ended_by INT4,
    end_note TEXT,
    end_warned_at TIMESTAMPTZ,
    CONSTRAINT billing_gifts_reason_check CHECK (length(btrim(reason)) BETWEEN 1 AND 200),
    CONSTRAINT billing_gifts_end_note_check CHECK (end_note IS NULL OR length(end_note) <= 200),
    CONSTRAINT billing_gifts_ends_at_check CHECK (ends_at IS NULL OR ends_at > given_at)
);
CREATE INDEX idx_billing_gifts_group_id ON billing_gifts (group_id);

-- At most one gift per group that is not ended.
CREATE UNIQUE INDEX idx_billing_gifts_open ON billing_gifts (group_id) WHERE ended_at IS NULL;

-- A group's referral link, `/r/<code>` on the web app, made the first time someone who manages the
-- group's billing opens its Billing tab. The code only says which group a sign-up came through.
-- See migration 2027_01_26_0007_referrals.sql.
CREATE TABLE referral_links (
    group_id UUID PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    code UUID NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL
);

-- A sign-up through a referral link: the new account's first group (`referred_group_id`) was
-- referred by the link's group, at most once. `status` is `ReferralStatus` in libs/domain/billing:
-- 1 = pending, 2 = rewarded, 3 = refused, 4 = revoked. `first_paid_at` and `paid_customer_id` are
-- the referred group's first payment and the provider's customer that made it, written once. See
-- migrations 2027_01_26_0007_referrals.sql and 2027_02_01_0003_referral_credits.sql.
CREATE TABLE referrals (
    id UUID PRIMARY KEY,
    referrer_group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    referred_group_id UUID NOT NULL UNIQUE REFERENCES groups(id) ON DELETE CASCADE,
    status SMALLINT NOT NULL,
    status_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    first_paid_at TIMESTAMPTZ,
    paid_customer_id VARCHAR(255),
    CONSTRAINT referrals_not_self_check CHECK (referrer_group_id <> referred_group_id),
    CONSTRAINT referrals_status_check CHECK (status IN (1, 2, 3, 4))
);

-- The admin app lists a group's referrals by date.
CREATE INDEX idx_referrals_referrer ON referrals (referrer_group_id, created_at);

-- A referral's reward for one side: a credit on that customer's balance at the payment provider.
-- `side` is `ReferralSide` in libs/domain/billing: 1 = friend, 2 = referrer. Written before the
-- provider is called, with exactly what is sent. `credited_at` says the provider confirmed it,
-- `failed_at` that it never did in time, so an operator settles it. See migrations
-- 2027_02_01_0003_referral_credits.sql and 2027_02_11_0002_referral_credits_zero_amount.sql.
CREATE TABLE referral_credits (
    referral_id UUID NOT NULL REFERENCES referrals(id) ON DELETE CASCADE,
    side SMALLINT NOT NULL,
    customer_id VARCHAR(255) NOT NULL,
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    credited_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    provider_credit_id VARCHAR(255),
    PRIMARY KEY (referral_id, side),
    CONSTRAINT referral_credits_side_check CHECK (side IN (1, 2)),
    CONSTRAINT referral_credits_amount_check CHECK (amount >= 0)
);

-- #625: comments under blog posts; a comment waits for an operator before the public sees it. See
-- migration 2027_01_09_0001_blog_comments.sql.
CREATE TABLE blog_comments (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status VARCHAR(16) DEFAULT 'pending' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    moderated_at TIMESTAMPTZ,
    moderated_by INT4,
    CONSTRAINT blog_comments_body_check CHECK (length(btrim(body)) >= 1 AND length(body) <= 2000),
    CONSTRAINT blog_comments_status_check CHECK (status IN ('pending', 'approved', 'removed'))
);
CREATE INDEX idx_blog_comments_user_id ON blog_comments (user_id);

CREATE INDEX idx_blog_comments_post_status_created ON blog_comments (post_id, status, created_at);
CREATE INDEX idx_blog_comments_status_created ON blog_comments (status, created_at);

-- #484: the catalog's AI token cap, in the shape `@spy4x/server/quota/postgres` reads. See
-- migration 2027_01_11_0001_catalog_ai.sql.
CREATE TABLE catalog_ai_quota (
    principal TEXT NOT NULL,
    period TEXT NOT NULL,
    used BIGINT DEFAULT 0 NOT NULL,
    PRIMARY KEY (principal, period)
);

-- #1793: a second paying subscription of one group or person, which the worker cancels and refunds. See
-- migration 2027_01_14_0001_billing_duplicate_subscriptions.sql.
CREATE TABLE billing_duplicate_subscriptions (
    id UUID PRIMARY KEY,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    provider_subscription_id VARCHAR(255) NOT NULL UNIQUE,
    provider_customer_id VARCHAR(255) NOT NULL,
    detected_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    canceled_at TIMESTAMPTZ,
    refund_id VARCHAR(255),
    refunded_at TIMESTAMPTZ,
    -- #2244: the person whose personal subscription it duplicates; `NULL` for a group's.
    user_id INT4 REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_billing_duplicate_subscriptions_group_id ON billing_duplicate_subscriptions (group_id);
CREATE INDEX idx_billing_duplicate_subscriptions_user_id ON billing_duplicate_subscriptions (user_id);

-- Canceled subscriptions replaced by another. A late payment for one must never queue a refund, and
-- the dashboard still counts its start and its cancellation. Both dates are NULL in a row from before
-- migration 2027_02_10_0053_replaced_subscription_dates.sql.
CREATE TABLE billing_replaced_subscriptions (
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 REFERENCES users(id) ON DELETE CASCADE,
    provider_subscription_id VARCHAR(255) NOT NULL,
    ever_active BOOLEAN NOT NULL DEFAULT FALSE,
    active_since TIMESTAMPTZ,
    canceled_at TIMESTAMPTZ,
    CHECK (num_nonnulls(group_id, user_id) = 1),
    UNIQUE (group_id, provider_subscription_id),
    UNIQUE (user_id, provider_subscription_id)
);

-- #343: daily counts of what people search for in the palette, with no person in them. Rows older
-- than 90 days are deleted by the nightly cleanup. See migration 2027_01_16_0001_search_counts.sql.
CREATE TABLE search_counts (
    day DATE NOT NULL,
    query TEXT NOT NULL CHECK (char_length(query) BETWEEN 1 AND 64),
    sessions INT NOT NULL DEFAULT 0,
    empty INT NOT NULL DEFAULT 0,
    picked INT NOT NULL DEFAULT 0,
    picked_1 INT NOT NULL DEFAULT 0,
    picked_2 INT NOT NULL DEFAULT 0,
    picked_3 INT NOT NULL DEFAULT 0,
    picked_4_plus INT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, query)
);

-- An operator's read-only "view as" session of a person: an ordinary session of the person,
-- marked here. It never slides past its start's expiry, and every way it ends deletes this row
-- once, which writes the end row. See migration 2027_01_19_0001_view_as_sessions.sql.
CREATE TABLE view_as_sessions (
    session_id INT4 PRIMARY KEY REFERENCES auth_sessions (id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    operator_id INT4 NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX idx_view_as_sessions_user_id ON view_as_sessions (user_id);
CREATE INDEX idx_view_as_sessions_operator_id ON view_as_sessions (operator_id);

CREATE FUNCTION keep_view_as_expiry() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM view_as_sessions WHERE session_id = NEW.id) THEN
        NEW.expires_at := OLD.expires_at;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER auth_sessions_view_as_expiry
    BEFORE UPDATE OF expires_at ON auth_sessions
    FOR EACH ROW WHEN (NEW.expires_at > OLD.expires_at)
    EXECUTE FUNCTION keep_view_as_expiry();

CREATE FUNCTION end_view_as_of_session() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM view_as_sessions WHERE session_id = NEW.id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER auth_sessions_view_as_end
    AFTER UPDATE OF status ON auth_sessions
    FOR EACH ROW WHEN (OLD.status = 1 AND NEW.status <> 1)
    EXECUTE FUNCTION end_view_as_of_session();

CREATE FUNCTION write_view_as_ended() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE auth_sessions SET status = 3 WHERE id = OLD.session_id AND status = 1;
    INSERT INTO auth_audits (user_id, event_type, identifier)
    SELECT id, 50, 'operator:' || OLD.operator_id FROM users WHERE id = OLD.user_id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER view_as_sessions_ended
    AFTER DELETE ON view_as_sessions
    FOR EACH ROW EXECUTE FUNCTION write_view_as_ended();

-- #584: one row per paid one-time checkout, unique by its checkout id. See migration
-- 2027_01_23_0001_billing_purchases.sql.
CREATE TABLE billing_purchases (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    checkout_id TEXT NOT NULL UNIQUE,
    product_id TEXT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    customer_id TEXT,
    payment_id TEXT,
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    decimals SMALLINT NOT NULL,
    purchased_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_billing_purchases_group_id ON billing_purchases (group_id);

-- One-time payments the provider refunded in full. A purchase whose payment is here gives nothing
-- and stays listed as refunded. No foreign key: the refund can be delivered before the checkout it
-- refunds. See migration 2027_02_09_0001_billing_refunds.sql.
CREATE TABLE billing_refunds (
    payment_id TEXT PRIMARY KEY,
    refunded_at TIMESTAMPTZ NOT NULL
);

-- Statutory 14-day contract withdrawals submitted by group owners. One row per group and
-- contract, so repeat submissions stay idempotent and return the original receipt. See migration
-- 2027_02_11_0011_billing_withdrawals.sql.
CREATE TABLE billing_withdrawals (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    contract_kind TEXT NOT NULL CHECK (contract_kind IN ('subscription', 'purchase')),
    contract_id TEXT NOT NULL,
    buyer_name TEXT NOT NULL,
    buyer_email TEXT NOT NULL,
    statement TEXT NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (group_id, contract_kind, contract_id)
);

CREATE INDEX idx_billing_withdrawals_group_id ON billing_withdrawals (group_id);
CREATE INDEX idx_billing_withdrawals_user_id ON billing_withdrawals (user_id);

-- Feedback a signed-in person sends from the app ("Send feedback", the `f` key). `message`
-- is stored trimmed; `rating` (1 to 5) and the consent to quote it on the website are optional.
-- `page` is the app's path it was sent from, with no query or hash. An operator marks it done
-- (`done_at`, `done_by`) or new again in the admin app. Nothing here is shown publicly. The row
-- goes with the account; the operator column outlives the operator. See migration
-- 2027_01_26_0002_feedback.sql. `quote_name` and `quote_picture_id` are what a person who may be
-- quoted agreed to have shown, NULL for nothing; see 2027_02_05_0001_feedback_quote_consent.sql.
CREATE TABLE feedback (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    rating INT2,
    may_quote BOOLEAN NOT NULL DEFAULT false,
    page TEXT NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    done_at TIMESTAMPTZ(3),
    done_by INT4 REFERENCES users(id) ON DELETE SET NULL,
    seeded BOOLEAN NOT NULL DEFAULT false,
    quote_name TEXT,
    quote_picture_id UUID,
    testimonial_approved BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT feedback_testimonial_consent_check CHECK (NOT testimonial_approved OR may_quote),
    CONSTRAINT feedback_message_check CHECK (
        message = btrim(message) AND char_length(message) BETWEEN 1 AND 2000
    ),
    CONSTRAINT feedback_rating_check CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
    CONSTRAINT feedback_page_check CHECK (page ~ '^/[^?#]*$' AND char_length(page) <= 300),
    CONSTRAINT feedback_quote_name_check CHECK (
        quote_name IS NULL
        OR (quote_name = btrim(quote_name) AND char_length(quote_name) BETWEEN 1 AND 101)
    ),
    CONSTRAINT feedback_quote_consent_check CHECK (
        may_quote OR (quote_name IS NULL AND quote_picture_id IS NULL)
    )
);

-- The admin list: new or done, newest first.
CREATE INDEX idx_feedback_status_created ON feedback ((done_at IS NULL), created_at DESC, id DESC);

-- A person's own feedback: the data export, and the cascade when the account goes.
CREATE INDEX idx_feedback_user ON feedback (user_id);

-- Clear the operator reference when an account is deleted.
CREATE INDEX idx_feedback_done_by ON feedback (done_by) WHERE done_by IS NOT NULL;

-- Replies an operator sends by e-mail to feedback. `id` comes from the operator's browser, so a
-- request sent twice stores one reply. `message` is stored trimmed. `sent_at` is set by the mail job
-- once the mail went out; NULL while it has not. The row goes with the feedback, and so with the
-- account of the person who sent it; the operator column outlives the operator. See migration
-- 2027_02_01_0001_feedback_replies.sql.
CREATE TABLE feedback_replies (
    id UUID PRIMARY KEY,
    feedback_id UUID NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    sent_by INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sent_at TIMESTAMPTZ(3),
    CONSTRAINT feedback_replies_message_check CHECK (
        message = btrim(message) AND char_length(message) BETWEEN 1 AND 2000
    )
);

-- An item's replies, oldest first, and the cascade when the item goes.
CREATE INDEX idx_feedback_replies_feedback ON feedback_replies (feedback_id, created_at, id);

-- Clear the operator reference when an account is deleted.
CREATE INDEX idx_feedback_replies_sent_by ON feedback_replies (sent_by) WHERE sent_by IS NOT NULL;

-- MCP_OAUTH_POSTGRES_SCHEMA from @spy4x/server/mcp-oauth/postgres-store.
CREATE TABLE IF NOT EXISTS mcp_oauth (
    kind text NOT NULL,
    key text NOT NULL,
    payload text NOT NULL,
    expires_at bigint NOT NULL,
    grant_id text,
    PRIMARY KEY (kind, key)
);
CREATE INDEX IF NOT EXISTS mcp_oauth_expiry ON mcp_oauth (expires_at);
CREATE INDEX IF NOT EXISTS mcp_oauth_grant ON mcp_oauth (grant_id) WHERE grant_id IS NOT NULL;

-- #418: an image an operator uploads from the blog editor, tied to no post: a body names it by
-- address (`/blog/images/<id>/<file>`). Its id is its `images` row's. `created_by` has no foreign
-- key, so the image outlives the operator and the demo's nightly wipe. See migration
-- 2027_01_30_0001_blog_images.sql.
CREATE TABLE blog_images (
    id UUID PRIMARY KEY REFERENCES images (id) ON DELETE CASCADE,
    created_by INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Groups removed for good, counted by the UTC week they signed up in (`week_of`, its Monday), so the
-- dashboard's sign-up weeks keep them. `week` 0 counts all of them; week n those active in the seven
-- days that start 7 * n days after `week_of`. Counts only, no group or user id: the rows outlive an
-- account's deletion. See migration
-- 2027_02_04_0001_departed_group_cohorts.sql.
CREATE TABLE departed_group_cohorts (
    week_of DATE NOT NULL,
    week SMALLINT NOT NULL,
    groups INTEGER NOT NULL,
    PRIMARY KEY (week_of, week),
    CONSTRAINT departed_group_cohorts_week_check CHECK (week >= 0),
    CONSTRAINT departed_group_cohorts_groups_check CHECK (groups > 0)
);

-- A limited founding rate. One row is one place not available: held while its checkout is open,
-- kept for good once the subscription has been active (`settled_at`). `checked_at` is when the
-- release job last looked and kept it, so kept rows go to the back of its queue.
-- See migration 2027_02_10_0006_billing_founding_places.sql.
CREATE TABLE billing_founding_places (
    id UUID PRIMARY KEY,
    plan_id VARCHAR(64) NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    checkout_ids TEXT[] NOT NULL DEFAULT '{}',
    checkout_key TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    subscription_id TEXT UNIQUE,
    settled_at TIMESTAMPTZ,
    checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE (plan_id, group_id)
);
CREATE INDEX idx_billing_founding_places_group_id ON billing_founding_places (group_id);

-- #2056: the parts of a large group import, its preview and its result. See migration
-- 2027_02_10_0018_group_import_uploads.sql. An import claims its upload through `import_id`.
CREATE TABLE group_import_uploads (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    byte_size BIGINT NOT NULL,
    preview JSONB,
    result JSONB,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    purpose TEXT DEFAULT 'group' NOT NULL,
    import_id UUID UNIQUE REFERENCES imports(id) ON DELETE CASCADE,
    CONSTRAINT group_import_uploads_byte_size_check CHECK (byte_size > 0)
);

CREATE INDEX idx_group_import_uploads_user_id ON group_import_uploads (user_id);

CREATE TABLE group_import_upload_parts (
    upload_id UUID NOT NULL REFERENCES group_import_uploads(id) ON DELETE CASCADE,
    part BIGINT NOT NULL,
    data BYTEA NOT NULL,
    PRIMARY KEY (upload_id, part)
);

-- #1379: each website address the hourly `site.indexnow` job knows, with its sitemap `lastmod`.
-- See migration 2027_02_11_0007_site_indexnow_pages.sql.
CREATE TABLE site_indexnow_pages (
    url TEXT PRIMARY KEY,
    lastmod TEXT NOT NULL
);

-- A database belongs to one product. Never store raw events or operator prose.
CREATE TABLE strategy_reports (
    cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly')),
    first_day DATE NOT NULL,
    sign_ups INTEGER NOT NULL CHECK (sign_ups >= 0),
    started INTEGER CHECK (started >= 0),
    ended INTEGER CHECK (ended >= 0),
    CHECK ((started IS NULL) = (ended IS NULL)),
    action TEXT NOT NULL CHECK (action IN ('lost', 'drop', 'stalled', 'none')),
    issues INTEGER[] NOT NULL DEFAULT '{}' CHECK (cardinality(issues) <= 3 AND 0 < ALL(issues)),
    PRIMARY KEY (cadence, first_day),
    CHECK (cadence = 'daily' OR extract(isodow FROM first_day) = 1)
);
