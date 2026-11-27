import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { CallNoteStatus } from '@/generated/prisma';
import { QueryBooleanTransform } from '@/shared/transforms/query-boolean.transform';
import { CallOutcome } from './log-call.dto';
import { OpeningHoursFilterDto } from './opening-hours-filter.dto';

/**
 * Call-activity filters shared by every contact filter surface (contacts, lists, audience stats,
 * campaigns). Outcome, quick-note status and reached-owner must all hold on the same logged call.
 */
export class CallActivityFilterDto extends OpeningHoursFilterDto {
    @ApiPropertyOptional({ description: 'true: contacts with at least one logged call; false: never called' })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    has_calls?: boolean;

    @ApiPropertyOptional({ enum: CallOutcome, description: 'Contacts with a call that had this outcome' })
    @IsOptional()
    @IsEnum(CallOutcome)
    call_outcome?: CallOutcome;

    @ApiPropertyOptional({ enum: CallNoteStatus, description: 'Contacts with a call marked with this quick note' })
    @IsOptional()
    @IsEnum(CallNoteStatus)
    call_note_status?: CallNoteStatus;

    @ApiPropertyOptional({
        description:
            'true: a call reached the owner (past the gatekeeper); false: called, but no call ever reached the owner',
    })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    call_reached_owner?: boolean;
}
