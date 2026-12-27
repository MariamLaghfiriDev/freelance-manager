import { OmitType, PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CreateInvoiceDto } from './create-invoice.dto';
import { CreateInvoiceItemDto } from './create-invoice-item.dto';
import { InvoiceStatus } from '../invoice.entity';
import { whenSent } from '../../common/dto/patch';
import { IsCurrency } from '../../common/currency/currency';

/** notes and projectId can be cleared with `null`; clearing the project
 *  unlinks the invoice, which the ownership check already allows. */
export class UpdateInvoiceDto extends PartialType(
  OmitType(CreateInvoiceDto, [
    'clientId',
    'dueDate',
    'status',
    'items',
    'currency',
  ]),
) {
  @ValidateIf(whenSent)
  @IsUUID()
  clientId?: string;

  @ValidateIf(whenSent)
  @IsDateString()
  dueDate?: string;

  @ValidateIf(whenSent)
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  // Only while the invoice is a draft; InvoicesService.update checks that.
  @ValidateIf(whenSent)
  @IsCurrency()
  currency?: string;

  // An invoice with no lines is not an invoice: send them or leave them out.
  @ValidateIf(whenSent)
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items?: CreateInvoiceItemDto[];
}
