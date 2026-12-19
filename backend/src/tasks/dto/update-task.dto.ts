import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsEnum, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { CreateTaskDto } from './create-task.dto';
import { TaskStatus } from '../task.entity';
import { whenSent } from '../../common/dto/patch';

/** description and dueDate can be cleared with `null`. */
export class UpdateTaskDto extends PartialType(
  OmitType(CreateTaskDto, ['title', 'status'] as const),
) {
  @ValidateIf(whenSent)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(whenSent)
  @IsEnum(TaskStatus)
  status?: TaskStatus;
}
