import { ApiPropertyOptional } from '@nestjs/swagger';
import { CallNoteStatus } from '@/generated/prisma';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { CallDirection, CallOutcome } from '@/modules/contacts/dto/log-call.dto';

/** Sentinel for the note-status filter: calls logged without a Quick note. */
export const NO_NOTE_STATUS = 'NONE';

export class ListCallsDto {
    @ApiPropertyOptional({ default: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @ApiPropertyOptional({ default: 25, maximum: 10000 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    limit?: number = 25;

    @ApiPropertyOptional({ description: 'Contact name, email or phone' })
    @IsOptional()
    @IsString()
    search?: string;

    @ApiPropertyOptional({ description: 'Only calls logged by this user' })
    @IsOptional()
    @IsUUID()
    user_uuid?: string;

    @ApiPropertyOptional({ enum: CallOutcome })
    @IsOptional()
    @IsEnum(CallOutcome)
    outcome?: CallOutcome;

    @ApiPropertyOptional({ enum: CallDirection })
    @IsOptional()
    @IsEnum(CallDirection)
    direction?: CallDirection;

    @ApiPropertyOptional({
        enum: [...Object.values(CallNoteStatus), NO_NOTE_STATUS],
        description: `Quick-note status; "${NO_NOTE_STATUS}" for calls without one`,
    })
    @IsOptional()
    @IsIn([...Object.values(CallNoteStatus), NO_NOTE_STATUS])
    note_status?: CallNoteStatus | typeof NO_NOTE_STATUS;

    @ApiPropertyOptional({ description: 'Whether the owner was reached' })
    @IsOptional()
    @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
    @IsBoolean()
    reached_owner?: boolean;

    @ApiPropertyOptional({ description: 'Logged on/after (ISO datetime)' })
    @IsOptional()
    @IsDateString()
    date_from?: string;

    @ApiPropertyOptional({ description: 'Logged on/before (ISO datetime)' })
    @IsOptional()
    @IsDateString()
    date_to?: string;

    @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
    @IsOptional()
    @IsIn(['asc', 'desc'])
    sort_dir?: 'asc' | 'desc';
}
