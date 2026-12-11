import {
  IsString,
  MaxLength,
  IsOptional,
  IsInt,
  IsArray,
  IsIn,
} from 'class-validator';

export const ROLE_PRIORITY_VALUES = [100, 80, 50, 30] as const;

export class CreateRoleDto {
  @IsString()
  @MaxLength(50)
  code!: string;

  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsIn(ROLE_PRIORITY_VALUES)
  priority!: number;

  @IsArray()
  @IsString({ each: true })
  permissionCodes!: string[];
}
