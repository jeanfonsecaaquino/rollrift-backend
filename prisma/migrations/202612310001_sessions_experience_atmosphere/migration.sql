ALTER TABLE "SystemRelease" ADD COLUMN "advancementConfig" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "Campaign" ADD COLUMN "atmosphere" JSONB NOT NULL DEFAULT '{"activeTheme":"classic","presets":{}}'::jsonb;

CREATE TYPE "ExperienceKind" AS ENUM ('AWARD', 'SPEND');

CREATE TABLE "PlaySession" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "PlaySession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlaySession_campaignId_number_key" ON "PlaySession"("campaignId", "number");
CREATE INDEX "PlaySession_campaignId_endedAt_idx" ON "PlaySession"("campaignId", "endedAt");
ALTER TABLE "PlaySession" ADD CONSTRAINT "PlaySession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ExperienceTransaction" (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "characterId" UUID NOT NULL,
  "sessionId" UUID,
  "actorId" UUID NOT NULL,
  "kind" "ExperienceKind" NOT NULL,
  "amount" INTEGER NOT NULL,
  "category" TEXT,
  "trait" TEXT,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExperienceTransaction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExperienceTransaction_characterId_createdAt_idx" ON "ExperienceTransaction"("characterId", "createdAt");
CREATE INDEX "ExperienceTransaction_campaignId_sessionId_idx" ON "ExperienceTransaction"("campaignId", "sessionId");
ALTER TABLE "ExperienceTransaction" ADD CONSTRAINT "ExperienceTransaction_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExperienceTransaction" ADD CONSTRAINT "ExperienceTransaction_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExperienceTransaction" ADD CONSTRAINT "ExperienceTransaction_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PlaySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ExperienceTransaction" ADD CONSTRAINT "ExperienceTransaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Roll" ADD COLUMN "sessionId" UUID;
ALTER TABLE "ChatMessage" ADD COLUMN "sessionId" UUID;
ALTER TABLE "Roll" ADD CONSTRAINT "Roll_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PlaySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PlaySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "PlaySession" ("id", "campaignId", "number", "startedAt")
SELECT gen_random_uuid(), c."id", 1, c."createdAt" FROM "Campaign" c;
UPDATE "Roll" r SET "sessionId" = s."id" FROM "PlaySession" s WHERE s."campaignId" = r."campaignId" AND s."number" = 1;
UPDATE "ChatMessage" m SET "sessionId" = s."id" FROM "PlaySession" s WHERE s."campaignId" = m."campaignId" AND s."number" = 1;

UPDATE "SystemRelease"
SET "advancementConfig" = '{"version":1,"enabled":true,"categories":[{"id":"attributes","label":"Atributos","collection":"traits","fields":["Força","Destreza","Vigor","Carisma","Manipulação","Aparência","Percepção","Inteligência","Raciocínio"],"maximum":5,"newCost":0,"multiplier":4},{"id":"abilities","label":"Habilidades","collection":"traits","fields":["Prontidão","Esportes","Briga","Empatia","Expressão","Intimidação","Liderança","Manha","Persuasão","Subterfúgio","Empatia com Animais","Ofícios","Condução","Etiqueta","Armas de Fogo","Armas Brancas","Performance","Segurança","Furtividade","Sobrevivência","Acadêmicos","Computador","Finanças","Investigação","Direito","Linguística","Medicina","Ocultismo","Política","Ciência"],"maximum":5,"newCost":3,"multiplier":2},{"id":"backgrounds","label":"Antecedentes","collection":"backgrounds","fields":["Aliados","Contatos","Recursos","Refúgio"],"maximum":5,"newCost":3,"multiplier":3},{"id":"disciplines","label":"Disciplinas","collection":"disciplines","fields":["Disciplina de clã I","Disciplina de clã II","Disciplina de clã III"],"maximum":5,"newCost":10,"multiplier":7},{"id":"virtues","label":"Virtudes","collection":"virtues","fields":["Consciência","Autocontrole","Coragem"],"maximum":5,"newCost":2,"multiplier":2},{"id":"resources","label":"Recursos","collection":"resources","fields":["Humanidade","Força de vontade"],"maximum":10,"newCost":2,"multiplier":1}]}'::jsonb
WHERE "id" = 'vampire-v20-1.0.0';
UPDATE "Campaign" c SET "config" = jsonb_set(c."config", '{advancement}', s."advancementConfig", true)
FROM "SystemRelease" s WHERE s."id" = c."systemReleaseId";
