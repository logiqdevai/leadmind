import { PartialType } from '@nestjs/swagger';
import { CreateCallScriptDto } from './create-call-script.dto';

export class UpdateCallScriptDto extends PartialType(CreateCallScriptDto) {}
