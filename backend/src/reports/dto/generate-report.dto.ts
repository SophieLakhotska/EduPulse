import { IsOptional, IsString } from 'class-validator';

export class GenerateGroupReportDto {
  @IsOptional()
  @IsString()
  filterTopic?: string;
}

export class GenerateStudentReportDto {
  @IsOptional()
  @IsString()
  groupId?: string;
}
