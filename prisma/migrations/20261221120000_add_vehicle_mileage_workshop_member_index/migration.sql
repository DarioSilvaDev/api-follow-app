-- P1-05 / F-17: índice sobre la FK `vehicle_mileages.recorded_by_workshop_member_id`.
--
-- Motivo: PostgreSQL no indexa las FKs automáticamente. Sin este índice:
--   - el ON DELETE SET NULL de la FK recorre toda la tabla al borrar un
--     WorkshopMember;
--   - cualquier consulta por "kilometrajes registrados por este miembro"
--     hace un seq scan.
-- Hoy las lecturas de historial filtran por vehicle_id (índices existentes),
-- por lo que el beneficio inmediato es el mantenimiento de la FK; el índice
-- queda listo para consultas de atribución por taller/miembro.
--
-- Migración ADITIVA: solo crea un índice, no toca datos ni columnas.
-- Sin CONCURRENTLY: `prisma migrate deploy` ejecuta cada migración en una
-- transacción y CREATE INDEX CONCURRENTLY no es transaccional (mismo criterio
-- que 20261210130000_add_missing_fk_indexes). El lock es un SHARE lock breve
-- sobre vehicle_mileages (bloquea escrituras, permite lecturas) mientras dura
-- la construcción del índice.

CREATE INDEX IF NOT EXISTS "vehicle_mileages_recorded_by_workshop_member_id_idx" ON "vehicle_mileages"("recorded_by_workshop_member_id");
