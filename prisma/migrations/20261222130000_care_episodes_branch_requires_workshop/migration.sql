-- CHECK aprobado por el usuario (2026-12-22): si un care episode tiene sucursal,
-- debe tener taller. La FK compuesta (branch_id, workshop_id) ->
-- workshop_branches(id, workshop_id) no alcanza: con MATCH SIMPLE, si
-- workshop_id es NULL la FK no se valida, y quedaría un branch huérfano de tenant.
--
-- Constraint VALIDADA normal (sin NOT VALID). Pre-flight read-only en staging
-- (2026-12-22): SELECT count(*) FROM care_episodes
--   WHERE branch_id IS NOT NULL AND workshop_id IS NULL;  => 0
-- Si el conteo fuera > 0, limpiar/backfillear antes de aplicar esta migración.
--
-- Prisma no modela CHECK constraints: este SQL es manual y no aparece en
-- `prisma migrate diff`; se mantiene acá documentado a propósito.

ALTER TABLE "care_episodes"
  ADD CONSTRAINT "care_episodes_branch_requires_workshop_check"
  CHECK (branch_id IS NULL OR workshop_id IS NOT NULL);
