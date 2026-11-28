import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../common/database/prisma.service';
import { UserResponseDto } from '../../dto/user-response.dto';
import { UpdateTourCompletionCommand } from './update-tour-completion.command';

/**
 * PATCH /users/me/tour-complete — marca un tour específico como visto.
 *
 * Recibe `tourId` y setea el flag correspondiente en la BD:
 * - 'onboarding' → hasSeenOnboarding
 * - 'branch' → hasSeenBranchTour
 * - 'profile' → hasSeenProfileTour
 * - 'specialty' → hasSeenSpecialtyTour
 * - 'careEpisode' → hasSeenCareEpisodeTour
 *
 * Devuelve el UserResponseDto actualizado para que el frontend pueda
 * consumirlo directamente.
 */
@Injectable()
export class UpdateTourCompletionHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateTourCompletionCommand): Promise<UserResponseDto> {
    const { userId, tourId } = command;

    const data: Record<string, boolean> = {};
    switch (tourId) {
      case 'onboarding':
        data.hasSeenOnboarding = true;
        break;
      case 'branch':
        data.hasSeenBranchTour = true;
        break;
      case 'profile':
        data.hasSeenProfileTour = true;
        break;
      case 'specialty':
        data.hasSeenSpecialtyTour = true;
        break;
      case 'careEpisode':
        data.hasSeenCareEpisodeTour = true;
        break;
      default:
        throw new BadRequestException(`Tour desconocido: ${tourId}`);
    }

    let updated;
    try {
      updated = await this.prisma.user.update({
        where: { id: userId },
        data,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }
      throw error;
    }

    return UserResponseDto.from(updated);
  }
}
