-- TL-4 / TL-6 / TL-9: observabilidad de entrega de emails.
-- Aditiva y no destructiva: dos tablas nuevas y dos enums nuevos. Hoy no existe
-- ninguna tabla de email, así que no hay datos que migrar ni backfill.
-- Sin PII: destinatario enmascarado, solo ids de contexto, sin payload crudo,
-- sin subject/body, sin IP ni user-agent.

-- CreateEnum
CREATE TYPE "EmailProvider" AS ENUM ('resend', 'nodemailer');

-- CreateEnum
CREATE TYPE "EmailMessageStatus" AS ENUM ('send_failed', 'accepted', 'delayed', 'delivered', 'bounced', 'complained', 'suppressed', 'provider_failed');

-- CreateTable
CREATE TABLE "email_messages" (
    "id" UUID NOT NULL,
    "provider" "EmailProvider" NOT NULL DEFAULT 'resend',
    "provider_message_id" TEXT,
    "template" TEXT NOT NULL,
    "recipient_masked" TEXT NOT NULL,
    "status" "EmailMessageStatus" NOT NULL DEFAULT 'accepted',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "error_code" TEXT,
    "permanent" BOOLEAN NOT NULL DEFAULT false,
    "last_event_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "user_id" UUID,
    "workshop_id" UUID,
    "dealership_id" UUID,
    "invitation_id" UUID,
    "vehicle_id" UUID,
    "claim_invite_id" UUID,
    "care_episode_id" UUID,

    CONSTRAINT "email_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_webhook_events" (
    "id" UUID NOT NULL,
    "svix_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "email_id" TEXT,
    "email_message_id" UUID,
    "outcome" TEXT NOT NULL,
    "bounce_type" TEXT,
    "bounce_sub_type" TEXT,
    "suppressed_reason" TEXT,
    "provider_created_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_messages_provider_message_id_key" ON "email_messages"("provider_message_id");

-- CreateIndex
CREATE INDEX "email_messages_status_created_at_idx" ON "email_messages"("status", "created_at");

-- CreateIndex
CREATE INDEX "email_messages_template_created_at_idx" ON "email_messages"("template", "created_at");

-- CreateIndex
CREATE INDEX "email_messages_workshop_id_created_at_idx" ON "email_messages"("workshop_id", "created_at");

-- CreateIndex
CREATE INDEX "email_messages_user_id_created_at_idx" ON "email_messages"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "email_webhook_events_svix_id_key" ON "email_webhook_events"("svix_id");

-- CreateIndex
CREATE INDEX "email_webhook_events_email_id_idx" ON "email_webhook_events"("email_id");

-- CreateIndex
CREATE INDEX "email_webhook_events_email_message_id_idx" ON "email_webhook_events"("email_message_id");

-- CreateIndex
CREATE INDEX "email_webhook_events_created_at_idx" ON "email_webhook_events"("created_at");

-- CreateIndex
CREATE INDEX "email_webhook_events_type_created_at_idx" ON "email_webhook_events"("type", "created_at");

-- AddForeignKey
ALTER TABLE "email_webhook_events" ADD CONSTRAINT "email_webhook_events_email_message_id_fkey" FOREIGN KEY ("email_message_id") REFERENCES "email_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
