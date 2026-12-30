-- Initial Rollrift schema. Applied exclusively through Prisma Migrate.

CREATE TYPE "CampaignRole" AS ENUM ('GM', 'PLAYER');

CREATE TYPE "Access" AS ENUM ('READ', 'CONTROL');

CREATE TYPE "Audience" AS ENUM ('PUBLIC', 'GM', 'BLIND');

CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "subject" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SystemRelease" (
  "id" TEXT NOT NULL,
  "systemId" TEXT NOT NULL,
  "edition" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "schema" JSONB NOT NULL,
  "creationConfig" JSONB NOT NULL,
  "diceConfig" JSONB NOT NULL,
  "catalog" JSONB NOT NULL,
  CONSTRAINT "SystemRelease_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Campaign" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "ownerId" UUID NOT NULL,
  "systemReleaseId" TEXT NOT NULL,
  "config" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Membership" (
  "campaignId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "role" "CampaignRole" NOT NULL,
  CONSTRAINT "Membership_pkey" PRIMARY KEY ("campaignId", "userId")
);

CREATE TABLE "Character" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "gmNotes" TEXT NOT NULL DEFAULT '',
  "portraitAssetId" UUID,
  "creation" JSONB,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CharacterGrant" (
  "characterId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "access" "Access" NOT NULL,
  CONSTRAINT "CharacterGrant_pkey" PRIMARY KEY ("characterId", "userId")
);

CREATE TABLE "Draft" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "rulesSnapshot" JSONB NOT NULL,
  "completedCharacterId" UUID,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Draft_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Macro" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "characterId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "definition" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Macro_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Roll" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "characterId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "commandId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "audience" "Audience" NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Roll_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChatMessage" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "commandId" UUID NOT NULL,
  "text" TEXT NOT NULL,
  "audience" "Audience" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Scene" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "settings" JSONB NOT NULL,
  "objects" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Scene_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Token" (
  "id" UUID NOT NULL,
  "sceneId" UUID NOT NULL,
  "characterId" UUID NOT NULL,
  "col" DOUBLE PRECISION NOT NULL,
  "row" DOUBLE PRECISION NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "Token_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Asset" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "shared" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Handout" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "shared" BOOLEAN NOT NULL DEFAULT false,
  "assetId" UUID,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Handout_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ImportPreview" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "data" JSONB NOT NULL,
  "warnings" JSONB NOT NULL,
  "committedCharacterId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImportPreview_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Preference" (
  "userId" UUID NOT NULL,
  "data" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "Preference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "CommandReceipt" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "commandId" UUID NOT NULL,
  "scope" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommandReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditEvent" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "actorId" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_subject_key" ON "User" ("subject");

CREATE UNIQUE INDEX "SystemRelease_systemId_edition_version_key" ON "SystemRelease" ("systemId", "edition", "version");

CREATE INDEX "Character_campaignId_idx" ON "Character" ("campaignId");

CREATE INDEX "Draft_campaignId_authorId_idx" ON "Draft" ("campaignId", "authorId");

CREATE INDEX "Macro_campaignId_idx" ON "Macro" ("campaignId");

CREATE UNIQUE INDEX "Roll_authorId_commandId_key" ON "Roll" ("authorId", "commandId");

CREATE INDEX "Roll_campaignId_createdAt_idx" ON "Roll" ("campaignId", "createdAt");

CREATE UNIQUE INDEX "ChatMessage_authorId_commandId_key" ON "ChatMessage" ("authorId", "commandId");

CREATE INDEX "ChatMessage_campaignId_createdAt_idx" ON "ChatMessage" ("campaignId", "createdAt");

CREATE INDEX "Scene_campaignId_idx" ON "Scene" ("campaignId");

CREATE INDEX "Token_sceneId_idx" ON "Token" ("sceneId");

CREATE UNIQUE INDEX "Asset_key_key" ON "Asset" ("key");

CREATE INDEX "Asset_campaignId_idx" ON "Asset" ("campaignId");

CREATE INDEX "Handout_campaignId_idx" ON "Handout" ("campaignId");

CREATE UNIQUE INDEX "CommandReceipt_userId_commandId_key" ON "CommandReceipt" ("userId", "commandId");

CREATE INDEX "AuditEvent_campaignId_createdAt_idx" ON "AuditEvent" ("campaignId", "createdAt");

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_systemReleaseId_fkey" FOREIGN KEY ("systemReleaseId") REFERENCES "SystemRelease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Character" ADD CONSTRAINT "Character_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Character" ADD CONSTRAINT "Character_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CharacterGrant" ADD CONSTRAINT "CharacterGrant_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CharacterGrant" ADD CONSTRAINT "CharacterGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Draft" ADD CONSTRAINT "Draft_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Draft" ADD CONSTRAINT "Draft_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Macro" ADD CONSTRAINT "Macro_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Macro" ADD CONSTRAINT "Macro_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Macro" ADD CONSTRAINT "Macro_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Roll" ADD CONSTRAINT "Roll_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Roll" ADD CONSTRAINT "Roll_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Roll" ADD CONSTRAINT "Roll_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Scene" ADD CONSTRAINT "Scene_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Token" ADD CONSTRAINT "Token_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Token" ADD CONSTRAINT "Token_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Asset" ADD CONSTRAINT "Asset_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Handout" ADD CONSTRAINT "Handout_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ImportPreview" ADD CONSTRAINT "ImportPreview_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ImportPreview" ADD CONSTRAINT "ImportPreview_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Preference" ADD CONSTRAINT "Preference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Scene_one_active_per_campaign" ON "Scene" ("campaignId") WHERE "active" = true;

ALTER TABLE "Token" ADD CONSTRAINT "Token_position_nonnegative" CHECK (col >= 0 AND row >= 0);
