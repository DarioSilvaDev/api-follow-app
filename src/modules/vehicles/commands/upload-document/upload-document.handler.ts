import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { StorageR2Service } from '../../../../common/storage/storage-r2.service';
import { UploadDocumentCommand } from './upload-document.command';

@Injectable()
export class UploadDocumentHandler {
  private readonly logger = new Logger(UploadDocumentHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageR2Service,
  ) {}

  async execute(command: UploadDocumentCommand) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: command.vehicleId },
    });
    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    const { key } = await this.storage.upload(
      command.file,
      `vehicles/${command.vehicleId}/documents`,
    );

    try {
      return await this.prisma.vehicleDocument.create({
        data: {
          vehicleId: command.vehicleId,
          key,
          name: command.dto.name,
          documentType: command.dto.documentType,
          expiresAt: command.dto.expiresAt
            ? new Date(command.dto.expiresAt)
            : null,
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
