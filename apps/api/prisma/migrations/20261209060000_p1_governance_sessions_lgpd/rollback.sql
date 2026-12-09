-- Rollback para 20261209060000_p1_governance_sessions_lgpd
ALTER TABLE "User"
  DROP COLUMN IF EXISTS "tokenVersion",
  DROP COLUMN IF EXISTS "lgpdConsentAt",
  DROP COLUMN IF EXISTS "lgpdConsentPurpose",
  DROP COLUMN IF EXISTS "isMinor",
  DROP COLUMN IF EXISTS "guardianConsentAt",
  DROP COLUMN IF EXISTS "anonymizedAt";
