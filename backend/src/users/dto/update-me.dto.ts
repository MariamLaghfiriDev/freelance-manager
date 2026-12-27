import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { whenSent } from '../../common/dto/patch';
import { IsCurrency } from '../../common/currency/currency';

/** Either password field being sent means "change my password": both are then required. */
const changingPassword = (o: UpdateMeDto): boolean =>
  o.currentPassword !== undefined || o.newPassword !== undefined;

/**
 * PATCH /users/me. Every field is optional, but none can be cleared:
 * `null` is checked and rejected, like the required fields in 3.12.
 * The email is not here, so sending one is a 400 (forbidNonWhitelisted).
 */
export class UpdateMeDto {
  @ValidateIf(whenSent)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  // What new projects and invoices start in. Existing ones keep theirs.
  @ValidateIf(whenSent)
  @IsCurrency()
  currency?: string;

  @ValidateIf(changingPassword)
  @IsString()
  @IsNotEmpty()
  currentPassword?: string;

  // Same rules as RegisterDto.password.
  @ValidateIf(changingPassword)
  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt only uses the first 72 bytes
  newPassword?: string;
}
