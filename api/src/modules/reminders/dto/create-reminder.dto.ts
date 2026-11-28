import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    ArrayMaxSize,
    ArrayUnique,
    IsArray,
    IsBoolean,
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength,
} from 'class-validator';
import { ReminderQuickOption, ReminderStatus } from '@/generated/prisma';

export class CreateReminderDto {
    @ApiProperty({ format: 'uuid' })
    @IsUUID()
    contact_uuid: string;

    @ApiPropertyOptional({ maxLength: 200 })
    @IsOptional()
    @IsString()
    @MaxLength(200)
    title?: string;

    @ApiPropertyOptional({
        enum: ReminderQuickOption,
        nullable: true,
        description: 'Ready-made reason from the Quick options list, used for filtering.',
    })
    @IsOptional()
    @IsEnum(ReminderQuickOption)
    quick_option?: ReminderQuickOption | null;

    @ApiPropertyOptional({ maxLength: 5000 })
    @IsOptional()
    @IsString()
    @MaxLength(5000)
    notes?: string;

    @ApiProperty({ description: 'ISO 8601 datetime string' })
    @IsDateString()
    remind_at: string;

    @ApiPropertyOptional({ enum: ReminderStatus })
    @IsOptional()
    @IsEnum(ReminderStatus)
    status?: ReminderStatus;

    @ApiPropertyOptional({
        type: [String],
        format: 'uuid',
        description:
            'Organisation members who get this reminder; only they are notified. ' +
            'Omitted: the member creating it. Empty array: every member of the organisation.',
    })
    @IsOptional()
    @IsArray()
    @ArrayUnique()
    @ArrayMaxSize(100)
    @IsUUID('4', { each: true })
    assignee_user_uuids?: string[];

    @ApiPropertyOptional({
        description: "Also add the reminder to the creating member's connected Google Calendar.",
    })
    @IsOptional()
    @IsBoolean()
    add_to_google_calendar?: boolean;

    @ApiPropertyOptional({
        format: 'uuid',
        description:
            'Member whose Google Calendar gets the event when add_to_google_calendar is on. ' +
            'Omitted: the member making the request. Must have a connected calendar.',
    })
    @IsOptional()
    @IsUUID('4')
    calendar_user_uuid?: string;

    @ApiPropertyOptional({
        description:
            'Private reminders are only visible to, and notified to, the member who created them. ' +
            'They cannot be assigned to anyone else. Default false.',
    })
    @IsOptional()
    @IsBoolean()
    is_private?: boolean;
}
