import { OmitType, PartialType } from '@nestjs/mapped-types';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  ValidateIf,
} from 'class-validator';
import { CreateExpenseDto } from './create-expense.dto';
import { whenSent } from '../../common/dto/patch';

/** Only category can be cleared: an expense needs a description, an amount
 *  and a date to mean anything. */
export class UpdateExpenseDto extends PartialType(
  OmitType(CreateExpenseDto, ['description', 'amount', 'date'] as const),
) {
  @ValidateIf(whenSent)
  @IsString()
  @IsNotEmpty()
  description?: string;

  @ValidateIf(whenSent)
  @IsNumber()
  @IsPositive()
  amount?: number;

  @ValidateIf(whenSent)
  @IsDateString()
  date?: string;
}
