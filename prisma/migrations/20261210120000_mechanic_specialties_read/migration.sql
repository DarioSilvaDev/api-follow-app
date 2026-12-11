-- Authorization v1.1 follow-up: allow mechanics to READ workshop specialties.
-- Read-only: create/remove still require workshop.specialties.manage (owner).
-- Only is_system=true roles with code='mechanic' are touched; custom roles are
-- preserved. `workshop.specialties.list` already exists (PR A migration).
--
-- Invalidate in-process PermissionCache entries after `migrate deploy`:
-- `permissionCache.invalidateUser(...)` for affected users, or restart
-- application instances. This SQL migration cannot call Node.

INSERT INTO "workshop_role_permissions" ("id", "role_id", "permission_id")
SELECT gen_random_uuid(), role."id", permission."id"
FROM "workshop_roles" AS role
JOIN "permissions" AS permission
    ON permission."code" = 'workshop.specialties.list'
WHERE role."is_system" = true
  AND role."code" = 'mechanic'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
