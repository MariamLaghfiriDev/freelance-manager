import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { CreateClientDto } from './create-client.dto';
import { whenSent } from '../../common/dto/patch';

/** email, phone, company, address and notes can be cleared with `null`. */
export class UpdateClientDto extends PartialType(
  OmitType(CreateClientDto, ['fullName'] as const),
) {
  @ValidateIf(whenSent)
  @IsString()
  @IsNotEmpty()
  fullName?: string;
}
