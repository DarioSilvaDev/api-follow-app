import { SUPER_ADMIN_ROLE_TYPE } from '../../../common/authorization/super-admin.service';

export class RoleDto {
  id!: string;
  type!: string;
  name!: string;
  permissions?: string[];

  static from(
    assignment: {
      role: {
        id: string;
        type: string;
        name: string;
        permissions?: { permission: { code: string } }[];
      };
    },
    includePermissions = false,
  ): RoleDto {
    const base = {
      id: assignment.role.id,
      type: assignment.role.type,
      name: assignment.role.name,
    };

    if (!includePermissions) return base;

    return {
      ...base,
      permissions:
        assignment.role.type === SUPER_ADMIN_ROLE_TYPE
          ? ['*']
          : (assignment.role.permissions?.map((rp) => rp.permission.code) ??
            []),
    };
  }
}
