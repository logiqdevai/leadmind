import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCallScriptDto {
    @ApiProperty({ minLength: 1, maxLength: 200 })
    @IsString()
    @MinLength(1)
    @MaxLength(200)
    name!: string;

    @ApiProperty({
        description:
            'Rich-text HTML. Placeholders: {{contact.first_name}}, {{contact.last_name}}, {{contact.company}}',
        maxLength: 100000,
    })
    @IsString()
    @MaxLength(100000)
    content!: string;

    @ApiPropertyOptional({ description: 'Make this the organisation default (unsets the previous one)' })
    @IsOptional()
    @IsBoolean()
    is_default?: boolean;
}
