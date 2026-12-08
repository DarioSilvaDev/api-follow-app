import { PrismaClient } from '@prisma/client';
import {
  WORKSHOP_DEFAULT_ROLES,
  WORKSHOP_ROLE_PERMISSIONS,
} from './modules/workshops/workshops.constants';

const prisma = new PrismaClient();

async function main() {
  const workshops = await prisma.workshop.findMany({ select: { id: true } });
  const codes = [...new Set(Object.values(WORKSHOP_ROLE_PERMISSIONS).flat())];
  const perms = await prisma.permission.findMany({
    where: { code: { in: codes } },
  });
  const byCode = new Map(perms.map((p) => [p.code, p]));

  const missing = codes.filter((c) => !byCode.has(c));
  if (missing.length) {
    throw new Error(`Faltan filas en permissions: ${missing.join(', ')}`);
  }

  let links = 0;
  for (const workshop of workshops) {
    for (const def of WORKSHOP_DEFAULT_ROLES) {
      // Crea el rol sistémico si no existe; NO toca roles custom.
      const role = await prisma.workshopRole.upsert({
        where: { workshopId_code: { workshopId: workshop.id, code: def.code } },
        update: {},
        create: {
          workshopId: workshop.id,
          code: def.code,
          name: def.name,
          priority: def.priority,
          isSystem: true,
        },
      });
      for (const code of WORKSHOP_ROLE_PERMISSIONS[def.code] ?? []) {
        await prisma.workshopRolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: byCode.get(code)!.id,
            },
          },
          update: {},
          create: { roleId: role.id, permissionId: byCode.get(code)!.id },
        });
        links += 1;
      }
    }
  }
  console.log(`OK: ${workshops.length} talleres, ${links} links upsertados`);
}

main()
  .then(() => console.log('Backfill completed successfully.'))
  .catch((error) => {
    console.error('Error during backfill:', error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
