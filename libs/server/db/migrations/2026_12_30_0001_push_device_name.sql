-- #1097: the profile listed each push device as "Device 0b48d514", the end of a random id, so a
-- person could not tell their phone from their laptop. `device_name` is the name of the browser that
-- stored the row ("Firefox on Linux"), copied from its session's `auth_sessions.device_name`, which
-- sign-in worked out from the browser's user agent. A row stored before this column has '', which
-- the profile and the admin panel show as "Unknown device" until the browser is added again.
--
-- Safe on a table with rows: a NOT NULL column with a constant default changes the catalogue only.
ALTER TABLE user_push_tokens ADD COLUMN IF NOT EXISTS device_name text NOT NULL DEFAULT '';
ALTER TABLE user_push_tokens DROP CONSTRAINT IF EXISTS user_push_tokens_device_name_check;
ALTER TABLE user_push_tokens
  ADD CONSTRAINT user_push_tokens_device_name_check CHECK (length(device_name) <= 100);
