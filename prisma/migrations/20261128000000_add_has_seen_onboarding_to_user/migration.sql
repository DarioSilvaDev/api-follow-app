-- Product Tour de bienvenida (Driver.js) para usuarios con contexto WORKSHOP.
--
-- Agrega `has_seen_onboarding` a `users` para persistir si el usuario ya vio
-- el tour de bienvenida. Así el tour NO reaparece si el usuario abre la app en
-- otro dispositivo ni si borra el localStorage del navegador (el estado no
-- vive solo en el navegador).
--
-- Migración ADITIVA (sin drops ni renombres). Default `false` para filas
-- existentes y futuras: los usuarios ya activos dan `false` (tour pendiente).

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "has_seen_onboarding" BOOLEAN NOT NULL DEFAULT false;
