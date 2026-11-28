-- Tours temáticos del taller (sucursales, perfil, especialidades, atención).
--
-- Agrega 4 flags booleanos a `users` para rastrear qué tours específicos ya
-- vio el usuario, independientemente del tour de bienvenida general
-- (`has_seen_onboarding`). Así cada tour se puede disparar bajo demanda sin
-- depender del flag maestro.
--
-- Migración ADITIVA (sin drops ni renombres). Default `false` para filas
-- existentes y futuras.

-- AlterTable
ALTER TABLE "users"
  ADD COLUMN "has_seen_branch_tour" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "has_seen_profile_tour" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "has_seen_specialty_tour" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "has_seen_care_episode_tour" BOOLEAN NOT NULL DEFAULT false;
