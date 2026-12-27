import { OmitType, PartialType } from '@nestjs/mapped-types';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { CreateProjectDto } from './create-project.dto';
import { ProjectStatus } from '../project.entity';
import { whenSent } from '../../common/dto/patch';
import { IsCurrency } from '../../common/currency/currency';

/** description, startDate, endDate and budget can be cleared with `null`. */
export class UpdateProjectDto extends PartialType(
  OmitType(CreateProjectDto, [
    'title',
    'clientId',
    'status',
    'currency',
  ] as const),
) {
  @ValidateIf(whenSent)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(whenSent)
  @IsUUID()
  clientId?: string;

  // The column has a default and no null: a project is always in some state.
  @ValidateIf(whenSent)
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  // Can be corrected, never cleared: the budget has to be in something.
  @ValidateIf(whenSent)
  @IsCurrency()
  currency?: string;
}
