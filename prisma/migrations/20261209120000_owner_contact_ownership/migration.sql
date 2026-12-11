-- D-215 — Contacto del propietario asociado al PERÍODO de propiedad.
--
-- Migración ADITIVA: dos columnas nullable, un índice simple y una FK. No
-- modifica filas existentes, no toca el índice único parcial
-- `vehicle_owner_contacts_active_unique` ni ninguna restricción previa.
-- Los contactos ya persistidos quedan con `ownership_id = NULL` (equivalente
-- a "se registró sin titular conocida"), coherente con D-171.
--
-- `last_confirmed_at` es la última confirmación EXPLÍCITA del dato por el
-- taller; no se confunde con `created_at`/`updated_at` (auditoría de fila).
-- Se usa TIMESTAMP(3) para alinear con el resto de la tabla.

-- AlterTable
ALTER TABLE "vehicle_owner_contacts"
  ADD COLUMN "ownership_id" UUID,
  ADD COLUMN "last_confirmed_at" TIMESTAMP(3);

-- CreateIndex — consultas por período de propiedad (historial del titular).
-- Índice simple: NO unique compuesto (ownership_id, phone_e164), porque
-- impediría volver a un número anterior del mismo propietario (D-215).
CREATE INDEX "vehicle_owner_contacts_ownership_id_idx"
  ON "vehicle_owner_contacts" ("ownership_id");

-- AddForeignKey — SET NULL preserva el contacto histórico si se borra el
-- período; nunca CASCADE (D-161/D-173: el historial de correcciones importa).
ALTER TABLE "vehicle_owner_contacts"
  ADD CONSTRAINT "vehicle_owner_contacts_ownership_id_fkey"
  FOREIGN KEY ("ownership_id") REFERENCES "vehicle_ownerships" ("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
