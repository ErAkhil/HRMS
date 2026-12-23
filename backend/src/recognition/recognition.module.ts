import { Module } from '@nestjs/common';
import { RecognitionController } from './recognition.controller';
import { SurveysController } from './surveys.controller';
import { KudosService } from './kudos.service';
import { PulseService } from './pulse.service';

@Module({
  providers: [KudosService, PulseService],
  controllers: [RecognitionController, SurveysController],
})
export class RecognitionModule {}
