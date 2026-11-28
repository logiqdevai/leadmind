import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    IsArray,
    IsBoolean,
    IsDateString,
    IsEnum,
    IsIn,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    Min,
    ValidateNested,
} from 'class-validator';
import { LeadStatus, SourceType } from '@/generated/prisma';
import {
    ContactProfileField,
    CONTACT_PROFILE_FIELD_KEYS,
} from '../constants/contact-profile-fields.constants';
import {
    ContactScoreRuleItemDto,
    ScoreRulesQueryTransform,
} from '@/modules/scoring-instructions/dto/contact-score-rule.dto';
import { QueryBooleanTransform } from '@/shared/transforms/query-boolean.transform';
import {
    CONTACT_SORT_FIELD_KEYS,
    ContactSortField,
    SORT_ORDER_KEYS,
    SortOrder,
} from '../constants/contact-sort-fields.constants';

import { CallActivityFilterDto } from './call-activity-filter.dto';

export class ListContactsDto extends CallActivityFilterDto {
    @ApiPropertyOptional({ enum: LeadStatus })
    @IsOptional()
    @IsEnum(LeadStatus)
    status?: LeadStatus;

    @ApiPropertyOptional({
        type: [String],
        description: 'Filter by tag (repeat param or comma-separated)',
    })
    @IsOptional()
    @Transform(({ value }) => {
        if (Array.isArray(value)) return value;
        if (typeof value === 'string') return value.split(',').map((t) => t.trim()).filter(Boolean);
        return value;
    })
    @IsArray()
    @IsString({ each: true })
    tags?: string[];

    @ApiPropertyOptional({
        description: 'JSON array of { scoring_instruction_uuid, min } (AND)',
    })
    @IsOptional()
    @ScoreRulesQueryTransform
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ContactScoreRuleItemDto)
    score_rules?: ContactScoreRuleItemDto[];

    @ApiPropertyOptional({ description: 'Search across linked Lead name/email/company' })
    @IsOptional()
    @IsString()
    search?: string;

    @ApiPropertyOptional({
        description:
            'Restrict to contacts linked to this filter (via contact_filters join; includes primary and also-found-by)',
    })
    @IsOptional()
    @IsString()
    filter_uuid?: string;

    @ApiPropertyOptional({ description: 'Restrict to contacts pointing at this lead' })
    @IsOptional()
    @IsString()
    lead_uuid?: string;

    @ApiPropertyOptional({ description: 'Only contacts with this company type (case-insensitive exact match)' })
    @IsOptional()
    @IsString()
    company_type?: string;

    @ApiPropertyOptional({ enum: SourceType })
    @IsOptional()
    @IsEnum(SourceType)
    source_type?: SourceType;

    @ApiPropertyOptional({
        enum: CONTACT_PROFILE_FIELD_KEYS,
        description:
            'Contact profile field to filter by (email, phone, website, linkedin_url, google_maps_url)',
    })
    @IsOptional()
    @IsIn(CONTACT_PROFILE_FIELD_KEYS)
    profile_field?: ContactProfileField;

    @ApiPropertyOptional({
        description:
            'When profile_field is set: true = contact must have a value, false = contact must not',
    })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    has_profile_field?: boolean;

    @ApiPropertyOptional({ description: 'Exclude contacts already in this list' })
    @IsOptional()
    @IsString()
    exclude_list_uuid?: string;

    @ApiPropertyOptional({ description: 'Only contacts that belong to this list' })
    @IsOptional()
    @IsUUID()
    contact_list_uuid?: string;

    @ApiPropertyOptional({ description: 'With contact_list_uuid: also include members of nested sublists' })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    include_sublists?: boolean;

    @ApiPropertyOptional({ description: 'Only contacts that are recipients of this campaign' })
    @IsOptional()
    @IsUUID()
    campaign_uuid?: string;

    @ApiPropertyOptional({ description: 'ISO date — last_interaction_at after this' })
    @IsOptional()
    @IsDateString()
    last_interaction_after?: string;

    @ApiPropertyOptional({ description: 'ISO date — last_interaction_at before this' })
    @IsOptional()
    @IsDateString()
    last_interaction_before?: string;

    @ApiPropertyOptional({ description: 'Only contacts who have never been sent a campaign message' })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    never_contacted?: boolean;

    @ApiPropertyOptional({
        description:
            'Include contacts who have unsubscribed or whose email bounced (default false)',
    })
    @IsOptional()
    @QueryBooleanTransform
    @IsBoolean()
    include_unsubscribed?: boolean;

    @ApiPropertyOptional({
        enum: CONTACT_SORT_FIELD_KEYS,
        description: 'Column to sort by (default: created_at)',
    })
    @IsOptional()
    @IsIn(CONTACT_SORT_FIELD_KEYS)
    sort_by?: ContactSortField;

    @ApiPropertyOptional({ enum: SORT_ORDER_KEYS, default: SortOrder.ASC })
    @IsOptional()
    @IsIn(SORT_ORDER_KEYS)
    sort_order?: SortOrder;

    @ApiPropertyOptional({ default: 1, minimum: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 10000 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    limit?: number = 50;
}
