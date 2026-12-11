import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { StorageR2Service } from '../../../../common/storage/storage-r2.service';
import { UploadPhotoCommand } from './upload-photo.command';

@Injectable()
export class UploadPhotoHandler {
  private readonly logger = new Logger(UploadPhotoHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageR2Service,
  ) {}

  async execute(command: UploadPhotoCommand) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: command.vehicleId },
    });
    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    const { key } = await this.storage.upload(
      command.file,
      `vehicles/${command.vehicleId}/photos`,
    );

    try {
      const existingCount = await this.prisma.vehiclePhoto.count({
        where: { vehicleId: command.vehicleId },
      });

      return await this.prisma.vehiclePhoto.create({
        data: {
          vehicleId: command.vehicleId,
          key,
          isPrimary: existingCount === 0,
        },
      });
    } catch (error) {
      // Compensación: si la persistencia falla, no dejar el blob huérfano.
      await this.deleteUploadedBlob(key);
      throw error;
    }
  }

  private async deleteUploadedBlob(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (cleanupErr) {
      this.logger.error(
        `Cleanup failed for blob ${key}: ${(cleanupErr as Error).message}`,
      );
    }
  }
}
