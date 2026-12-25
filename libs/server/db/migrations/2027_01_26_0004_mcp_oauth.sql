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
