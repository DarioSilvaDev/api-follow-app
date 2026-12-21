-- P1-06 / F-04 (capa DB): constraints compuestos de tenant.
--
-- Objetivo: que PostgreSQL rechace una referencia cruzada entre talleres
-- (branch de otro taller, appointment de otro taller, work order de otro
-- taller) aunque la capa de aplicación la deje pasar. La app ya valida
-- (P0-04, `tenant-references.ts`); esto es la última línea de integridad.
--
-- Modelado en Prisma 6 (sí lo soporta): cada tabla padre expone un unique
-- redundante (id, workshop_id) que sirve de destino de FK compuestas. Los
-- `@relation(fields: [...])` compuestos reemplazan a las FKs simples.
--
-- Invariantes que quedan enforced por la DB:
--   appointments.branch_id    -> workshop_branches(id, workshop_id)
--   work_orders.branch_id     -> workshop_branches(id, workshop_id)
--   estimates.branch_id       -> workshop_branches(id, workshop_id)
--   care_episodes.branch_id   -> workshop_branches(id, workshop_id)
--   work_orders.appointment_id -> appointments(id, workshop_id)
--   care_episodes.appointment_id -> appointments(id, workshop_id)
--   estimates.work_order_id   -> work_orders(id, workshop_id)
--   service_records.work_order_id -> work_orders(id, workshop_id)
--
-- PRE-FLIGHT (read-only, ejecutar en staging ANTES de aplicar; las FKs
-- compuestas validan filas existentes y fallan si hay datos inconsistentes).
-- Las filas con workshop_id NULL no se validan (MATCH SIMPLE), por eso los
-- chequeos de care_episodes filtran workshop_id IS NOT NULL:
--
--   SELECT a.id FROM appointments a JOIN workshop_branches b ON b.id = a.branch_id
--    WHERE b.workshop_id <> a.workshop_id;
--   SELECT w.id FROM work_orders w JOIN workshop_branches b ON b.id = w.branch_id
--    WHERE b.workshop_id <> w.workshop_id;
--   SELECT e.id FROM estimates e JOIN workshop_branches b ON b.id = e.branch_id
--    WHERE b.workshop_id <> e.workshop_id;
--   SELECT c.id FROM care_episodes c JOIN workshop_branches b ON b.id = c.branch_id
--    WHERE c.workshop_id IS NOT NULL AND b.workshop_id <> c.workshop_id;
--   SELECT w.id FROM work_orders w JOIN appointments a ON a.id = w.appointment_id
--    WHERE w.appointment_id IS NOT NULL AND a.workshop_id <> w.workshop_id;
--   SELECT c.id FROM care_episodes c JOIN appointments a ON a.id = c.appointment_id
--    WHERE c.appointment_id IS NOT NULL AND c.workshop_id IS NOT NULL
--      AND a.workshop_id <> c.workshop_id;
--   SELECT e.id FROM estimates e JOIN work_orders w ON w.id = e.work_order_id
--    WHERE e.work_order_id IS NOT NULL AND w.workshop_id <> e.workshop_id;
--   SELECT s.id FROM service_records s JOIN work_orders w ON w.id = s.work_order_id
--    WHERE s.work_order_id IS NOT NULL AND w.workshop_id <> s.workshop_id;
--
-- CAMBIO DE COMPORTAMIENTO: las FKs appointment_id / work_order_id pasan de
-- ON DELETE SET NULL a ON DELETE NO ACTION (Postgres no permite SET NULL
-- selectivo sin tocar workshop_id, que es NOT NULL). Hoy no existe ningún
-- camino de código que borre appointments, work orders, estimates o service
-- records; si se agrega, deberá tratar estos vínculos históricos explícitamente.
--
-- LOCKS: CREATE UNIQUE INDEX y ADD FOREIGN KEY toman locks que bloquean
-- escrituras sobre las tablas involucradas durante su ejecución (los ADD FK
-- además validan las filas existentes). En el piloto el volumen es bajo. Si
-- staging/producción creciera, la alternativa es agregar las constraints como
-- NOT VALID y validarlas luego con VALIDATE CONSTRAINT, o crear los índices
-- CONCURRENTLY fuera de `prisma migrate deploy` (CONCURRENTLY no es
-- transaccional). No se usa CONCURRENTLY aquí por el mismo criterio que
-- 20261210130000_add_missing_fk_indexes.

-- 1) FKs simples reemplazadas por compuestas.
ALTER TABLE "appointments" DROP CONSTRAINT IF EXISTS "appointments_branch_id_fkey";

ALTER TABLE "care_episodes" DROP CONSTRAINT IF EXISTS "care_episodes_appointment_id_fkey";

ALTER TABLE "care_episodes" DROP CONSTRAINT IF EXISTS "care_episodes_branch_id_fkey";

ALTER TABLE "work_orders" DROP CONSTRAINT IF EXISTS "work_orders_appointment_id_fkey";

ALTER TABLE "work_orders" DROP CONSTRAINT IF EXISTS "work_orders_branch_id_fkey";

ALTER TABLE "service_records" DROP CONSTRAINT IF EXISTS "service_records_work_order_id_fkey";

ALTER TABLE "estimates" DROP CONSTRAINT IF EXISTS "estimates_branch_id_fkey";

ALTER TABLE "estimates" DROP CONSTRAINT IF EXISTS "estimates_work_order_id_fkey";

-- 2) Destinos de FK compuestas: unique redundante (id, workshop_id).
--    Es redundante a nivel lógico (id ya es PK) pero PostgreSQL exige un
--    unique constraint exacto sobre las columnas referenciadas.
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_branches_id_workshop_id_key" ON "workshop_branches"("id", "workshop_id");

CREATE UNIQUE INDEX IF NOT EXISTS "appointments_id_workshop_id_key" ON "appointments"("id", "workshop_id");

CREATE UNIQUE INDEX IF NOT EXISTS "care_episodes_id_workshop_id_key" ON "care_episodes"("id", "workshop_id");

CREATE UNIQUE INDEX IF NOT EXISTS "work_orders_id_workshop_id_key" ON "work_orders"("id", "workshop_id");

CREATE UNIQUE INDEX IF NOT EXISTS "service_records_id_workshop_id_key" ON "service_records"("id", "workshop_id");

CREATE UNIQUE INDEX IF NOT EXISTS "estimates_id_workshop_id_key" ON "estimates"("id", "workshop_id");

-- 3) FKs compuestas.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_branch_id_workshop_id_fkey" FOREIGN KEY ("branch_id", "workshop_id") REFERENCES "workshop_branches"("id", "workshop_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "care_episodes" ADD CONSTRAINT "care_episodes_appointment_id_workshop_id_fkey" FOREIGN KEY ("appointment_id", "workshop_id") REFERENCES "appointments"("id", "workshop_id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "care_episodes" ADD CONSTRAINT "care_episodes_branch_id_workshop_id_fkey" FOREIGN KEY ("branch_id", "workshop_id") REFERENCES "workshop_branches"("id", "workshop_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_appointment_id_workshop_id_fkey" FOREIGN KEY ("appointment_id", "workshop_id") REFERENCES "appointments"("id", "workshop_id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_branch_id_workshop_id_fkey" FOREIGN KEY ("branch_id", "workshop_id") REFERENCES "workshop_branches"("id", "workshop_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "service_records" ADD CONSTRAINT "service_records_work_order_id_workshop_id_fkey" FOREIGN KEY ("work_order_id", "workshop_id") REFERENCES "work_orders"("id", "workshop_id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "estimates" ADD CONSTRAINT "estimates_branch_id_workshop_id_fkey" FOREIGN KEY ("branch_id", "workshop_id") REFERENCES "workshop_branches"("id", "workshop_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "estimates" ADD CONSTRAINT "estimates_work_order_id_workshop_id_fkey" FOREIGN KEY ("work_order_id", "workshop_id") REFERENCES "work_orders"("id", "workshop_id") ON DELETE NO ACTION ON UPDATE CASCADE;
