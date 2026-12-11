import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserDto } from '../dto/update-user.dto';
import { UserResponseDto } from '../dto/user-response.dto';
import { CreateUserCommand } from '../commands/create-user/create-user.command';
import { CreateUserHandler } from '../commands/create-user/create-user.handler';
import { UpdateUserCommand } from '../commands/update-user/update-user.command';
import { UpdateUserHandler } from '../commands/update-user/update-user.handler';
import { DeleteUserCommand } from '../commands/delete-user/delete-user.command';
import { DeleteUserHandler } from '../commands/delete-user/delete-user.handler';
import { GetUserHandler } from '../queries/get-user/get-user.handler';
import { ListUsersHandler } from '../queries/list-users/list-users.handler';
import { SearchUsersHandler } from '../queries/search-users/search-users.handler';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/types/auth.types';
import { GetMyAliasHandler } from '../queries/get-my-alias/get-my-alias.handler';
import { UpdateMyAliasHandler } from '../commands/update-my-alias/update-my-alias.handler';
import { UpdateMyAliasDto } from '../dto/update-my-alias.dto';
import { UpdateMyProfileDto } from '../dto/update-my-profile.dto';
import { UpdateMyProfileCommand } from '../commands/update-my-profile/update-my-profile.command';
import { UpdateMyProfileHandler } from '../commands/update-my-profile/update-my-profile.handler';
import { UpdateTourCompletionCommand } from '../commands/update-tour-completion/update-tour-completion.command';
import { UpdateTourCompletionHandler } from '../commands/update-tour-completion/update-tour-completion.handler';
import { CompleteTourDto } from '../dto/complete-tour.dto';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly createUserHandler: CreateUserHandler,
    private readonly updateUserHandler: UpdateUserHandler,
    private readonly deleteUserHandler: DeleteUserHandler,
    private readonly getUserHandler: GetUserHandler,
    private readonly listUsersHandler: ListUsersHandler,
    private readonly searchUsersHandler: SearchUsersHandler,
    private readonly getMyAliasHandler: GetMyAliasHandler,
    private readonly updateMyAliasHandler: UpdateMyAliasHandler,
    private readonly updateMyProfileHandler: UpdateMyProfileHandler,
    private readonly updateTourCompletionHandler: UpdateTourCompletionHandler,
  ) {}

  @Post()
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.manage')
  async create(@Body() dto: CreateUserDto) {
    const user = await this.createUserHandler.execute(
      new CreateUserCommand(dto),
    );
    return UserResponseDto.from(user);
  }

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.list')
  async findAll(@Query('page') page?: number, @Query('limit') limit?: number) {
    return this.listUsersHandler.execute({ page, limit });
  }

  @Get('search')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.list')
  async search(
    @Query('q') q: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.searchUsersHandler.execute({ q, page, limit });
  }

  // Fase 2 (D-077/D-091): alias del usuario autenticado. Ruta estática
  // "me" debe declararse ANTES de ':id' para no ser capturada por ésta.
  @Get('me/alias')
  async getMyAlias(@CurrentUser() user: AuthenticatedUser) {
    return this.getMyAliasHandler.execute(user.id);
  }

  // Self-service (PATCH /users/me): editar mis datos personales
  // (firstName, lastName, celular). Ruta estática "me" ANTES de ':id'.
  @Patch('me')
  async updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ) {
    return this.updateMyProfileHandler.execute(
      new UpdateMyProfileCommand(user.id, dto),
    );
  }

  @Patch('me/alias')
  async updateMyAlias(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyAliasDto,
  ) {
    return this.updateMyAliasHandler.execute(user.id, dto);
  }

  // Marca un tour específico como visto. El frontend llama a este endpoint
  // cuando el usuario termina o cierra un tour, para que el flag
  // correspondiente persista en BD y no reaparezca en otros dispositivos ni
  // tras borrar el localStorage del navegador.
  // Body: { tourId: 'onboarding' | 'branch' | 'profile' | 'specialty' | 'careEpisode' }
  @Patch('me/tour-complete')
  async completeTour(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CompleteTourDto,
  ) {
    return this.updateTourCompletionHandler.execute(
      new UpdateTourCompletionCommand(user.id, dto.tourId),
    );
  }

  @Get(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.read')
  async findOne(@Param('id') id: string) {
    const user = await this.getUserHandler.execute(id);
    return UserResponseDto.from(user);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.manage')
  async update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    const user = await this.updateUserHandler.execute(
      new UpdateUserCommand(id, dto),
    );
    return UserResponseDto.from(user);
  }

  @Delete(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.delete')
  async remove(@Param('id') id: string) {
    await this.deleteUserHandler.execute(new DeleteUserCommand(id));
  }
}
