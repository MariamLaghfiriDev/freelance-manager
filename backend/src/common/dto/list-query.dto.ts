import { IsEnum, IsOptional } from 'class-validator';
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
}

export class InvoiceListQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;
}
