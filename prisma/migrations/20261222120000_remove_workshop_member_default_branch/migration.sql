-- P1-10 / F-12: eliminar `WorkshopMember.defaultBranchId` (columna sin write path).
--
-- DECISIÓN (evidencia):
--   - La autorización es workshop-wide: no hay branch scope en el contexto ni en
--     los guards (`src/common/context`, `src/common/guards`, JWT). `defaultBranchId`
--     nunca se consultó para autorizar.
--   - No existía write path: el único write era `defaultBranchId: null` al
--     reactivar una membresía (`add-member.handler.ts`); invite/accept/update-role
--     no lo setean. Todo alta nueva queda con NULL por el default de la columna.
--   - Solo se leía para exponerlo en respuestas (`member-response.dto.ts`,
--     `user-detail-response.dto.ts`, `get-user.handler.ts`), donde siempre valía
--     null. La documentación de dominio lo describe como default operativo de UI,
--     no de seguridad (`docs/appointments/02-DOMAIN-DESIGN.md:42,319,368`).
--   - Si en el futuro la UX necesita una sucursal por defecto o asignación
--     multi-sucursal, corresponde un modelo explícito (`WorkshopMemberBranch`,
--     ver ADR-002) con su write path, no una columna pasiva.
--
-- PRE-FLIGHT (read-only, ejecutar en staging antes de aplicar):
--   SELECT count(*) FROM workshop_members WHERE default_branch_id IS NOT NULL;
--   Si > 0, exportar/decidir esos valores antes de dropear (la columna se pierde).
--
-- SQL generado con:
--   npx prisma migrate diff \
--     --from-schema-datamodel <schema previo> \
--     --to-schema-datamodel prisma/schema.prisma --script

-- DropForeignKey
ALTER TABLE "workshop_members" DROP CONSTRAINT "workshop_members_default_branch_id_fkey";

-- AlterTable
ALTER TABLE "workshop_members" DROP COLUMN "default_branch_id";
