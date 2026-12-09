ALTER TABLE "SisuCutoffOverride"
  ALTER COLUMN "referenceEdition" DROP DEFAULT,
  ADD COLUMN "sourceUrl" TEXT;
