import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsNumber,
  IsPositive,
  IsUUID,
} from 'class-validator';
import { ProjectStatus } from '../project.entity';
import { IsCurrency } from '../../common/currency/currency';

export class CreateProjectDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsOptional()
  description: string;

  @IsEnum(ProjectStatus)
  @IsOptional()
  status: ProjectStatus;

  @IsDateString()
  @IsOptional()
  startDate: string;

  @IsDateString()
  @IsOptional()
  endDate: string;

  @IsNumber()
  @IsPositive()
  @IsOptional()
  budget: number;

  @IsUUID()
  clientId: string;

  /** Defaults to the account's currency. */
  @IsCurrency()
  @IsOptional()
  currency?: string;
}
