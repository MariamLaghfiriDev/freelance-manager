import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from './pagination.dto';
import { ProjectStatus } from '../../projects/project.entity';
import { InvoiceStatus } from '../../invoices/invoice.entity';

/**
 * Pagination plus a status filter, in one query object.
 *
 * Two separate pipes (`@Query() pagination` + `@Query('status')`) used to clash:
 * with `whitelist`/`forbidNonWhitelisted` on, validating the pagination DTO
 * rejected `status` as an unknown property ("status should not exist").
 * Each list endpoint now takes a single DTO that knows its own statuses.
 */
export class ProjectListQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  /** One client's projects. Ownership is checked before anything is read. */
  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class InvoiceListQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  /** One client's invoices. Ownership is checked before anything is read. */
  @IsOptional()
  @IsUUID()
  clientId?: string;

  /** One project's invoices, for the project page (roadmap 4.6). */
  @IsOptional()
  @IsUUID()
  projectId?: string;
}

/**
 * Pagination plus a free-text search, for the clients list (roadmap 4.4).
 *
 * The clients page searches as you type; `search` matches the full name,
 * company or email, case-insensitively. Trimming and lower-casing happen in
 * the service, which owns the LIKE.
 */
export class ClientListQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
