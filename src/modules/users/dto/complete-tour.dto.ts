import { IsString, IsIn } from 'class-validator';

/**
 * Body de PATCH /users/me/tour-complete.
 *
 * `tourId` identifica el tour completado. Valores permitidos:
 * - 'onboarding' → hasSeenOnboarding
 * - 'branch' → hasSeenBranchTour
 * - 'profile' → hasSeenProfileTour
 * - 'specialty' → hasSeenSpecialtyTour
 * - 'careEpisode' → hasSeenCareEpisodeTour
 */
export class CompleteTourDto {
  @IsString()
  @IsIn(['onboarding', 'branch', 'profile', 'specialty', 'careEpisode'])
  tourId!: string;
}
