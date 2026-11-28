import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { CreateOrganisationDto } from './create-organisation.dto';

export class UpdateOrganisationDto extends PartialType(CreateOrganisationDto) {
    @ApiPropertyOptional({ example: 'acme', description: 'URL slug used in public booking links' })
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsString()
    @MinLength(2)
    @MaxLength(48)
    @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'slug may contain lowercase letters, digits and dashes' })
    slug?: string;

    @ApiPropertyOptional({
        example: 'info@acme.com',
        description:
            'Where booking alerts for the organiser are sent (usually one of the organisation\'s email integration addresses). ' +
            'Null or empty: no booking email is sent to the organiser.',
        nullable: true,
    })
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value))
    @ValidateIf((_, value) => value !== null && value !== undefined)
    @IsEmail()
    @MaxLength(320)
    booking_notification_email?: string | null;
}
