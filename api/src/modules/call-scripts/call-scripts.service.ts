import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { CreateCallScriptDto } from './dto/create-call-script.dto';
import { UpdateCallScriptDto } from './dto/update-call-script.dto';

@Injectable()
export class CallScriptsService {
    constructor(private readonly prisma: PrismaService) {}

    /** Default first, then alphabetical. */
    findAll(organisation_uuid: string) {
        return this.prisma.callScript.findMany({
            where: { organisation_uuid },
            orderBy: [{ is_default: 'desc' }, { name: 'asc' }],
        });
    }

    async findOne(organisation_uuid: string, uuid: string) {
        const script = await this.prisma.callScript.findFirst({ where: { uuid, organisation_uuid } });
        if (!script) throw new NotFoundException(`Call script ${uuid} not found`);
        return script;
    }

    /** The organisation's first script becomes the default automatically. */
    async create(organisation_uuid: string, dto: CreateCallScriptDto, user_uuid?: string) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.callScript.count({ where: { organisation_uuid } });
            const is_default = dto.is_default === true || existing === 0;
            if (is_default) await this.clearDefault(tx, organisation_uuid);
            return tx.callScript.create({
                data: {
                    organisation_uuid,
                    name: dto.name.trim(),
                    content: dto.content,
                    is_default,
                    created_by_user_uuid: user_uuid ?? null,
                },
            });
        });
    }

    async update(organisation_uuid: string, uuid: string, dto: UpdateCallScriptDto) {
        await this.findOne(organisation_uuid, uuid);
        return this.prisma.$transaction(async (tx) => {
            if (dto.is_default === true) await this.clearDefault(tx, organisation_uuid);
            return tx.callScript.update({
                where: { uuid },
                data: {
                    ...(dto.name !== undefined && { name: dto.name.trim() }),
                    ...(dto.content !== undefined && { content: dto.content }),
                    ...(dto.is_default !== undefined && { is_default: dto.is_default }),
                },
            });
        });
    }

    async setDefault(organisation_uuid: string, uuid: string) {
        return this.update(organisation_uuid, uuid, { is_default: true });
    }

    /** Deleting the default promotes the oldest remaining script, so there's always one when any exist. */
    async remove(organisation_uuid: string, uuid: string) {
        const script = await this.findOne(organisation_uuid, uuid);
        await this.prisma.$transaction(async (tx) => {
            await tx.callScript.delete({ where: { uuid } });
            if (!script.is_default) return;
            const next = await tx.callScript.findFirst({
                where: { organisation_uuid },
                orderBy: { created_at: 'asc' },
            });
            if (next) await tx.callScript.update({ where: { uuid: next.uuid }, data: { is_default: true } });
        });
        return { uuid };
    }

    private clearDefault(tx: Prisma.TransactionClient, organisation_uuid: string) {
        return tx.callScript.updateMany({
            where: { organisation_uuid, is_default: true },
            data: { is_default: false },
        });
    }
}
