import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { UpdatePermissionCommand } from './update-permission.command';

@Injectable()
export class UpdatePermissionHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdatePermissionCommand) {
    const permission = await this.prisma.permission.findUnique({
      where: { id: command.permissionId },
    });

    if (!permission) {
      throw new NotFoundException('Permission', command.permissionId);
    }

    const { module, resource, action, description } = command.dto;

    // Recalcular `code` solo si se proporcionan los tres componentes.
    let code: string | undefined;
    const hasComponent =
      module !== undefined || resource !== undefined || action !== undefined;

    if (hasComponent) {
      const newModule = module ?? permission.module;
      const newResource = resource ?? permission.resource;
      const newAction = action ?? permission.action;
      code = `${newModule}.${newResource}.${newAction}`;

      // Validar unicidad de la nueva tupla (module, resource, action) y del
      // nuevo `code` contra otros permisos existentes.
      const existing = await this.prisma.permission.findFirst({
        where: {
          id: { not: command.permissionId },
          OR: [{ code }, { module: newModule, resource: newResource, action: newAction }],
        },
        select: { id: true },
      });

      if (existing) {
        throw new ConflictException(
          `Permission '${code}' already exists`,
        );
      }
    }

    const data: { module?: string; resource?: string; action?: string; code?: string; description?: string | null } = {};
    if (module !== undefined) data.module = module;
    if (resource !== undefined) data.resource = resource;
    if (action !== undefined) data.action = action;
    if (code !== undefined) data.code = code;
    if (description !== undefined) data.description = description;

    return this.prisma.permission.update({
      where: { id: command.permissionId },
      data,
    });
  }
}
