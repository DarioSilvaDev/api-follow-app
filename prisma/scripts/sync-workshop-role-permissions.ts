/**
 * Script dirigido (one-off, idempotente) para alinear los roles SISTÉMICOS de
 * taller con `WORKSHOP_ROLE_PERMISSIONS`.
 *
 * A diferencia de `npm run db:seed` (que también hace upsert de usuarios,
 * talleres demo y catálogo), este script SOLO agrega vínculos rol-permiso
 * faltantes. No borra vínculos, no toca roles personalizados ni otras tablas.
 *
 * Uso:
 *   npx ts-node -P tsconfig.prisma.json prisma/scripts/sync-workshop-role-permissions.ts
 *
 * Requiere DATABASE_URL en el entorno (el CLI de Prisma no lee .env.staging).
 */
import { PrismaClient } from '@prisma/client';
import { WORKSHOP_ROLE_PERMISSIONS } from '../../src/modules/workshops/workshops.constants';

const prisma = new PrismaClient();

async function main() {
  const roleCodes = Object.keys(WORKSHOP_ROLE_PERMISSIONS);

  const roles = await prisma.workshopRole.findMany({
    where: { isSystem: true, code: { in: roleCodes } },
    select: { id: true, workshopId: true, code: true },
  });

  const allCodes = [...new Set(Object.values(WORKSHOP_ROLE_PERMISSIONS).flat())];
  const permissions = await prisma.permission.findMany({
    where: { code: { in: allCodes } },
    select: { id: true, code: true },
  });
  const permissionByCode = new Map(permissions.map((p) => [p.code, p.id]));

  const missingPermissionCodes = new Set<string>();
  const rows: Array<{ roleId: string; permissionId: string }> = [];

  for (const role of roles) {
    for (const code of WORKSHOP_ROLE_PERMISSIONS[role.code] ?? []) {
      const permissionId = permissionByCode.get(code);
      if (!permissionId) {
        missingPermissionCodes.add(code);
        continue;
      }
      rows.push({ roleId: role.id, permissionId });
    }
  }

  const created =
    rows.length > 0
      ? await prisma.workshopRolePermission.createMany({
          data: rows,
          skipDuplicates: true,
        })
      : { count: 0 };

  const links = await prisma.workshopRolePermission.count({
    where: { role: { isSystem: true, code: { in: roleCodes } } },
  });

  console.log(
    JSON.stringify({
      systemRoles: roles.length,
      candidateLinks: rows.length,
      created: created.count,
      alreadyPresent: rows.length - created.count,
      totalSystemRoleLinks: links,
      missingPermissionCodes: [...missingPermissionCodes].sort(),
    }),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
