import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/shared/decorators/current-user.decorator';
import { JwtGuard } from '@/shared/guards/jwt.guard';
import { CallsService } from './calls.service';
import { ListCallsDto } from './dto/list-calls.dto';

@ApiTags('calls')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('calls')
export class CallsController {
    constructor(private readonly callsService: CallsService) {}

    @Get()
    @ApiOperation({
        summary:
            'List logged calls across the organisation (edit/delete via PUT/DELETE /contacts/:uuid/interactions/:interactionUuid)',
    })
    @ApiResponse({ status: 200 })
    list(@CurrentUser('organisation_uuid') organisation_uuid: string, @Query() query: ListCallsDto) {
        return this.callsService.list(organisation_uuid, query);
    }

    @Get('stats')
    @ApiOperation({
        summary: 'Call totals and breakdowns (outcome, status, user) for the same filters as the list',
    })
    @ApiResponse({ status: 200 })
    stats(@CurrentUser('organisation_uuid') organisation_uuid: string, @Query() query: ListCallsDto) {
        // Pagination and sort are ignored; stats cover every matching call.
        return this.callsService.stats(organisation_uuid, query);
    }
}
