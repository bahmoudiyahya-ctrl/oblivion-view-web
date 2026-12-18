-- OBLIVION VIEW WEB — private (hidden) sessions
-- A hidden session is visible only to the ADMIN account that created it.
-- Other admins, checkers and duplicate-fingerprint detection ignore it.

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
