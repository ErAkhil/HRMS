import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { PlanTrialService } from './plan-trial.service';

// Kept out of the global PlanModule: the events gateway itself depends on PlanService.
@Module({
  imports: [EventsModule],
  providers: [PlanTrialService],
})
export class PlanTrialsModule {}
