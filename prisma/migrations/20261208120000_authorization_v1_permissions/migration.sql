-- Authorization v1.1 — permission catalog + conservative re-sync of system roles.
-- No schema change. Only workshop roles with is_system=true and known system codes
-- are touched. Custom roles and customizations are preserved; only obsolete
-- v1.1 assignments are removed and required new assignments are added.
--
-- Invalidate in-process PermissionCache entries after `migrate deploy`:
-- `permissionCache.clear()`, `invalidateUser(...)` for affected users, or
-- restart/recycle application instances. This SQL migration cannot call Node.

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
    (gen_random_uuid(), 'member', 'member', 'list', 'member.list', 'List workshop members', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'member', 'invitation', 'list', 'member.invitation.list', 'List workshop invitations', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'workshop', 'roles', 'list', 'workshop.roles.list', 'List workshop roles', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'workshop', 'specialties', 'list', 'workshop.specialties.list', 'List workshop specialties', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'appointment', 'appointment', 'list', 'appointment.list', 'List appointments', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'appointment', 'appointment', 'read', 'appointment.read', 'Read appointment details', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'workorder', 'workorder', 'list', 'workorder.list', 'List work orders', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'workorder', 'workorder', 'read', 'workorder.read', 'Read work order details', CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'care-episode', 'care-episode', 'detail.read', 'care-episode.detail.read', 'Read care episode details', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Conservative removals requested for authorization v1.1.
DELETE FROM "workshop_role_permissions" AS link
USING "workshop_roles" AS role, "permissions" AS permission
WHERE link."role_id" = role."id"
  AND link."permission_id" = permission."id"
  AND role."is_system" = true
  AND (
      (role."code" = 'owner' AND permission."code" = 'history.share')
      OR (role."code" = 'mechanic' AND permission."code" = 'appointment.create')
      OR (role."code" = 'employee' AND permission."code" = 'care-episode.close')
  );

-- Conservative additions; existing links are left untouched. Custom roles are not modified.
WITH grants("roleCode", "permissionCode") AS (
    VALUES
        ('owner', 'member.list'),
        ('owner', 'member.invitation.list'),
        ('owner', 'workshop.roles.list'),
        ('owner', 'workshop.specialties.list'),
        ('owner', 'appointment.list'),
        ('owner', 'appointment.read'),
        ('owner', 'workorder.list'),
        ('owner', 'workorder.read'),
        ('owner', 'care-episode.detail.read'),
        ('mechanic', 'appointment.list'),
        ('mechanic', 'appointment.read'),
        ('mechanic', 'workorder.list'),
        ('mechanic', 'workorder.read'),
        ('mechanic', 'care-episode.detail.read'),
        ('employee', 'appointment.list'),
        ('employee', 'appointment.read'),
        ('employee', 'care-episode.create'),
        ('employee', 'care-episode.list'),
        ('employee', 'care-episode.detail.read')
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
