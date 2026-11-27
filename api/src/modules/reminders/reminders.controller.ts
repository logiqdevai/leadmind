import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Post,
    Put,
    Query,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiOperation,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';
import { OrganisationRole } from '@/generated/prisma';
import { CurrentUser } from '@/shared/decorators/current-user.decorator';
import { JwtGuard } from '@/shared/guards/jwt.guard';
import { OrganisationRoles } from '@/shared/decorators/organisation-roles.decorator';
import { OrganisationRolesGuard } from '@/shared/guards/organisation-roles.guard';
import { RemindersService } from './reminders.service';
import { CreateReminderDto } from './dto/create-reminder.dto';
import { UpdateReminderDto } from './dto/update-reminder.dto';
import { ListRemindersDto } from './dto/list-reminders.dto';
import { ActivityLog } from '@/modules/activity-logs/decorators/activity-log.decorator';
import {
    ActivityAction,
    ActivityEntityType,
} from '@/modules/activity-logs/constants/activity-log.constants';

@ApiTags('reminders')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('reminders')
export class RemindersController {
    constructor(private readonly remindersService: RemindersService) {}

    @ActivityLog({ entityType: ActivityEntityType.REMINDER, action: ActivityAction.CREATED })
    @Post()
    @ApiOperation({
        summary: 'Create a reminder for a contact',
        description:
            'Only the assigned members are notified. Without assignee_user_uuids the creating member is the assignee; ' +
            'an empty array assigns every member of the organisation.',
    })
    @ApiResponse({ status: 201 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 404, description: 'Contact not found' })
    create(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Body() dto: CreateReminderDto,
    ) {
        // Without explicit assignees the creating member is the one who gets the reminder.
        return this.remindersService.create(organisation_uuid, dto, { created_by_user_uuid: user_uuid });
    }

    @Get()
    @ApiOperation({
        summary: 'List reminders with optional filters',
        description:
            'Paginated. Use for_user_uuid to see what a member receives (assigned to them or to everyone), ' +
            "range=overdue for missed ones, and sort=closest to put the next due reminder first.",
    })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    findAll(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Query() query: ListRemindersDto,
    ) {
        return this.remindersService.findAll(organisation_uuid, query, user_uuid);
    }

    @Get('calendar-members')
    @ApiOperation({ summary: 'Members with a connected Google Calendar, who can receive reminder events' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    getCalendarMembers(@CurrentUser('organisation_uuid') organisation_uuid: string) {
        return this.remindersService.calendarMembers(organisation_uuid);
    }

    @Get('stats')
    @ApiOperation({ summary: 'Reminder statistics: pending, due today, overdue, completed this week' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    getStats(@CurrentUser('organisation_uuid') organisation_uuid: string, @CurrentUser('uuid') user_uuid: string) {
        return this.remindersService.getUpcomingStats(organisation_uuid, user_uuid);
    }

    @Get(':uuid')
    @ApiOperation({ summary: 'Get a single reminder' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 404, description: 'Reminder not found' })
    findOne(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Param('uuid') uuid: string,
    ) {
        return this.remindersService.findOne(organisation_uuid, uuid, user_uuid);
    }

    @ActivityLog({ entityType: ActivityEntityType.REMINDER, action: ActivityAction.UPDATED, entityUuidFrom: 'params.uuid' })
    @Put(':uuid')
    @ApiOperation({ summary: 'Update a reminder (reschedule, edit title/notes, change status)' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 404, description: 'Reminder not found' })
    update(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Param('uuid') uuid: string,
        @Body() dto: UpdateReminderDto,
    ) {
        return this.remindersService.update(organisation_uuid, uuid, dto, user_uuid);
    }

    @ActivityLog({ entityType: ActivityEntityType.REMINDER, action: ActivityAction.COMPLETED, entityUuidFrom: 'params.uuid' })
    @Put(':uuid/complete')
    @ApiOperation({ summary: 'Mark a reminder as completed' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 404, description: 'Reminder not found' })
    complete(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Param('uuid') uuid: string,
    ) {
        return this.remindersService.complete(organisation_uuid, uuid, user_uuid);
    }

    @ActivityLog({ entityType: ActivityEntityType.REMINDER, action: ActivityAction.DELETED, entityUuidFrom: 'params.uuid' })
    @Delete(':uuid')
    @UseGuards(OrganisationRolesGuard)
    @OrganisationRoles(OrganisationRole.ADMIN)
    @ApiOperation({
        summary: 'Delete a reminder and cancel its scheduled job',
        description: 'Requires the organisation admin role. To close a reminder without deleting it, complete it instead.',
    })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 403, description: 'Forbidden — organisation admin role required' })
    @ApiResponse({ status: 404, description: 'Reminder not found' })
    remove(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Param('uuid') uuid: string,
    ) {
        return this.remindersService.remove(organisation_uuid, uuid, user_uuid);
    }
}
