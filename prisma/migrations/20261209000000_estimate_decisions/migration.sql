-- D-9 completo: historial append-only de decisiones (gates) de presupuestos.
-- Aditiva: no modifica "estimates" ni datos existentes. El estado actual de
-- cada gate se deriva de la fila más reciente por gate.
--
-- Sin backfill en esta migración (política de datos legacy pendiente).

-- CreateEnum
CREATE TYPE "EstimateDecisionGate" AS ENUM ('technical_validation', 'commercial_authorization', 'client_acceptance', 'client_rejection');

-- CreateEnum
CREATE TYPE "EstimateClientDecisionSource" AS ENUM ('email', 'phone', 'in_person', 'portal');

-- CreateTable
CREATE TABLE "estimate_decisions" (
    "id" UUID NOT NULL,
    "estimate_id" UUID NOT NULL,
    "gate" "EstimateDecisionGate" NOT NULL,
    "actor_user_id" UUID,
    "actor_member_id" UUID,
    "source" "EstimateClientDecisionSource",
    "reason" VARCHAR(500),
    "notes" TEXT,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "estimate_decisions_estimate_id_decided_at_idx" ON "estimate_decisions"("estimate_id", "decided_at" DESC);

-- CreateIndex
CREATE INDEX "estimate_decisions_estimate_id_gate_decided_at_idx" ON "estimate_decisions"("estimate_id", "gate", "decided_at" DESC);

-- CreateIndex
CREATE INDEX "estimate_decisions_actor_user_id_idx" ON "estimate_decisions"("actor_user_id");

-- CreateIndex
CREATE INDEX "estimate_decisions_actor_member_id_idx" ON "estimate_decisions"("actor_member_id");

-- AddForeignKey
ALTER TABLE "estimate_decisions" ADD CONSTRAINT "estimate_decisions_actor_member_id_fkey" FOREIGN KEY ("actor_member_id") REFERENCES "workshop_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_decisions" ADD CONSTRAINT "estimate_decisions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estimate_decisions" ADD CONSTRAINT "estimate_decisions_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
