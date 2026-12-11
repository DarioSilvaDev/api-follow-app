-- PR E / D-9 (reparto de permisos sobre transiciones existentes):
-- reemplaza la asignación de `estimate.approve` por `estimate.validate`
-- (owner, mechanic) + `estimate.authorize` (owner).
--
-- NO se borra la fila `estimate.approve` de "permissions": roles
-- personalizados podrían seguir usándola. Solo se quita de roles sistémicos.
-- No hay cambio de schema.
--
-- Invalidate PermissionCache después de `migrate deploy`
-- (`invalidateUser(...)` de los usuarios afectados, o restart).

INSERT INTO "permissions" (
    "id",
    "module",
    "resource",
    "action",
    "code",
    "description",
    "createdAt"
)
VALUES
    (gen_random_uuid(), 'estimate', 'estimate', 'validate', 'estimate.validate', 'Validate and send estimates', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'estimate', 'estimate', 'authorize', 'estimate.authorize', 'Authorize the commercial outcome of an estimate', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Remoción de la asignación obsoleta SOLO en roles sistémicos conocidos.
DELETE FROM "workshop_role_permissions" AS link
USING "workshop_roles" AS role, "permissions" AS permission
WHERE link."role_id" = role."id"
  AND link."permission_id" = permission."id"
  AND role."is_system" = true
  AND role."code" IN ('owner', 'mechanic', 'employee')
  AND permission."code" = 'estimate.approve';

-- Adiciones idempotentes; no toca roles personalizados ni otras asignaciones.
WITH grants("roleCode", "permissionCode") AS (
    VALUES
        ('owner', 'estimate.validate'),
        ('owner', 'estimate.authorize'),
        ('mechanic', 'estimate.validate')
)
INSERT INTO "workshop_role_permissions" ("id", "role_id", "permission_id")
SELECT
    gen_random_uuid(),
    role."id",
    permission."id"
FROM grants
JOIN "workshop_roles" AS role
    ON role."code" = grants."roleCode"
   AND role."is_system" = true
JOIN "permissions" AS permission
    ON permission."code" = grants."permissionCode"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
