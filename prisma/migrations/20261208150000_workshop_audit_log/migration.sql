-- Fase D / R4: auditoría durable de cambios administrativos del taller.
-- Aditiva: no toca tablas existentes ni datos históricos.
--
-- Retención: pendiente de decisión de producto/seguridad; no se define aquí
-- ningún purge automático. `actor_user_id` es SET NULL para que la auditoría
-- sobreviva al borrado físico de la cuenta; el taller es CASCADE (si el taller
-- se elimina, su auditoría no tiene sentido).

-- CreateTable
CREATE TABLE "workshop_audit_logs" (
    "id" UUID NOT NULL,
    "workshop_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "context_type" VARCHAR(20) NOT NULL DEFAULT 'WORKSHOP',
    "event" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" UUID,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workshop_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workshop_audit_logs_workshop_id_created_at_idx" ON "workshop_audit_logs"("workshop_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "workshop_audit_logs_entity_type_entity_id_idx" ON "workshop_audit_logs"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "workshop_audit_logs" ADD CONSTRAINT "workshop_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop_audit_logs" ADD CONSTRAINT "workshop_audit_logs_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
