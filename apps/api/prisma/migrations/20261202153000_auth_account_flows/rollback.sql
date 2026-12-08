-- Rollback para 20261202153000_auth_account_flows
DROP TABLE IF EXISTS "AuthToken" CASCADE;

ALTER TABLE "User"
  DROP COLUMN IF EXISTS "emailVerified",
  DROP COLUMN IF EXISTS "emailVerifiedAt";

DROP TYPE IF EXISTS "AuthTokenPurpose";
