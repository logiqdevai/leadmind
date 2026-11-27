import { Module } from '@nestjs/common';
import { PrismaModule } from '@/core/databases/prisma/prisma.module';
import { CallScriptsController } from './call-scripts.controller';
import { CallScriptsService } from './call-scripts.service';

@Module({
    imports: [PrismaModule],
    controllers: [CallScriptsController],
    providers: [CallScriptsService],
})
export class CallScriptsModule {}
