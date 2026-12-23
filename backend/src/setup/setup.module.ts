import { Module } from '@nestjs/common';
import { SetupController } from './setup.controller';
import { SetupService } from './setup.service';

@Module({
  providers: [SetupService],
  controllers: [SetupController],
})
export class SetupModule {}
