import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FeatureRequestController } from './feature-request.controller';
import { FeatureRequestService } from './feature-request.service';
import { FeatureRequest } from './entities/feature-request.entity';
import { FeatureRequestVote } from './entities/feature-request-vote.entity';
import { SystemSettingsModule } from '../system-settings/system-settings.module';
import { ContentSecurityModule } from '../content-security/content-security.module';
import { RateLimitService } from '../../common/rate-limit.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([FeatureRequest, FeatureRequestVote]),
    SystemSettingsModule,
    ContentSecurityModule,
  ],
  controllers: [FeatureRequestController],
  providers: [FeatureRequestService, RateLimitService],
  exports: [FeatureRequestService],
})
export class FeatureRequestModule {}
