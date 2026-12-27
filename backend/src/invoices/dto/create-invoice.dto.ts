import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  IsArray,
  ArrayMinSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { InvoiceStatus } from '../invoice.entity';
import { CreateInvoiceItemDto } from './create-invoice-item.dto';
import { IsCurrency } from '../../common/currency/currency';

export class CreateInvoiceDto {
  @IsEnum(InvoiceStatus)
  @IsOptional()
  status: InvoiceStatus;

  @IsDateString()
  dueDate: string;

  @IsString()
  @IsOptional()
  notes: string;

  @IsUUID()
  clientId: string;

  @IsUUID()
  @IsOptional()
  projectId: string;

  /** Defaults to the project's currency, or else the account's. */
  @IsCurrency()
  @IsOptional()
  currency?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items: CreateInvoiceItemDto[];
}
