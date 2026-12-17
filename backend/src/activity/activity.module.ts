import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ActivityLogService } from './activity-log.service';
import { ActivityLogMiddleware } from './activity-log.middleware';
import { ActivityController } from './activity.controller';

@Module({
  providers: [ActivityLogService],
  controllers: [ActivityController],
})
export class ActivityModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ActivityLogMiddleware).forRoutes('*');
  }
}
