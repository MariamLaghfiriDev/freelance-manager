import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  Max,
} from 'class-validator';

/** The largest value a decimal(10,2) column holds. */
export const MAX_DECIMAL_10_2 = 99_999_999.99;

export class CreateInvoiceItemDto {
  @IsString()
  @IsNotEmpty()
  description: string;

  // decimal(10,2) since roadmap 5.3: 1.5 hours is a quantity.
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_DECIMAL_10_2)
  quantity: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  unitPrice: number;
}
