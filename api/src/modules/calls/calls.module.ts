import { Module } from '@nestjs/common';
import { PrismaModule } from '@/core/databases/prisma/prisma.module';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';

@Module({
    imports: [PrismaModule],
    controllers: [CallsController],
    providers: [CallsService],
})
export class CallsModule {}
