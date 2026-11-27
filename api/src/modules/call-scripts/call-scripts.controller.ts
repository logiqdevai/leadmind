import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/shared/decorators/current-user.decorator';
import { JwtGuard } from '@/shared/guards/jwt.guard';
import { CallScriptsService } from './call-scripts.service';
import { CreateCallScriptDto } from './dto/create-call-script.dto';
import { UpdateCallScriptDto } from './dto/update-call-script.dto';

@ApiTags('call-scripts')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('call-scripts')
export class CallScriptsController {
    constructor(private readonly callScriptsService: CallScriptsService) {}

    @Get()
    @ApiOperation({ summary: 'List call scripts (default first)' })
    @ApiResponse({ status: 200 })
    findAll(@CurrentUser('organisation_uuid') organisation_uuid: string) {
        return this.callScriptsService.findAll(organisation_uuid);
    }

    @Get(':uuid')
    @ApiOperation({ summary: 'Get a call script' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 404, description: 'Call script not found' })
    findOne(@CurrentUser('organisation_uuid') organisation_uuid: string, @Param('uuid') uuid: string) {
        return this.callScriptsService.findOne(organisation_uuid, uuid);
    }

    @Post()
    @ApiOperation({ summary: 'Create a call script (the first one becomes the default)' })
    @ApiResponse({ status: 201 })
    create(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @CurrentUser('uuid') user_uuid: string,
        @Body() dto: CreateCallScriptDto,
    ) {
        return this.callScriptsService.create(organisation_uuid, dto, user_uuid);
    }

    @Put(':uuid')
    @ApiOperation({ summary: 'Update a call script' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 404, description: 'Call script not found' })
    update(
        @CurrentUser('organisation_uuid') organisation_uuid: string,
        @Param('uuid') uuid: string,
        @Body() dto: UpdateCallScriptDto,
    ) {
        return this.callScriptsService.update(organisation_uuid, uuid, dto);
    }

    @Post(':uuid/default')
    @ApiOperation({ summary: 'Make this the default call script' })
    @ApiResponse({ status: 201 })
    @ApiResponse({ status: 404, description: 'Call script not found' })
    setDefault(@CurrentUser('organisation_uuid') organisation_uuid: string, @Param('uuid') uuid: string) {
        return this.callScriptsService.setDefault(organisation_uuid, uuid);
    }

    @Delete(':uuid')
    @ApiOperation({ summary: 'Delete a call script (deleting the default promotes the oldest remaining one)' })
    @ApiResponse({ status: 200 })
    @ApiResponse({ status: 404, description: 'Call script not found' })
    remove(@CurrentUser('organisation_uuid') organisation_uuid: string, @Param('uuid') uuid: string) {
        return this.callScriptsService.remove(organisation_uuid, uuid);
    }
}
