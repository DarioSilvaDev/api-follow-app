import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CreatePermissionCommand } from './create-permission.command';

@Injectable()
export class CreatePermissionHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: CreatePermissionCommand) {
    const { module, resource, action, description } = command.dto;
    const code = `${module}.${resource}.${action}`;

    if (code.length > 150) {
      throw new BadRequestException(
        'Permission code cannot exceed 150 characters',
      );
    }

    const existing = await this.prisma.permission.findFirst({
      where: {
        OR: [{ code }, { module, resource, action }],
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(`Permission '${code}' already exists`);
    }

    return this.prisma.permission.create({
      data: {
        module,
        resource,
        action,
        code,
        description: description ?? null,
      },
    });
  }
}
