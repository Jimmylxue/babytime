import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassportModule } from '@nestjs/passport';
import { ServeStaticModule } from '@nestjs/serve-static';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { WechatModule } from './common/wechat/wechat.module';
import { UserModule } from './modules/user/user.module';
import { BabyModule } from './modules/baby/baby.module';
import { RecordModule } from './modules/record/record.module';
import { PhotoModule } from './modules/photo/photo.module';
import { UploadModule } from './modules/upload/upload.module';
import { FamilyModule } from './modules/family/family.module';
import { MilestoneModule } from './modules/milestone/milestone.module';
import { AnnouncementModule } from './modules/announcement/announcement.module';
import { AdminModule } from './modules/admin/admin.module';
import { NotificationModule } from './modules/notification/notification.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { CommunityModule } from './modules/community/community.module';
import { ExpenseModule } from './modules/expense/expense.module';
import { FeatureRequestModule } from './modules/feature-request/feature-request.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: join(__dirname, '..', '..', '..', '.env'),
    }),
    // 静态文件服务 - uploads 目录
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
    }),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    WechatModule,
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'mysql',
        host: configService.get('DB_HOST', 'localhost'),
        port: configService.get<number>('DB_PORT', 3306),
        username: configService.get('DB_USERNAME', 'root'),
        password: configService.get('DB_PASSWORD', ''),
        database: configService.get('DB_DATABASE', 'baby_time'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        // 生产默认关闭自动同步：改字段名/删字段时自动 ALTER 会直接丢数据。
        // 表结构变更需手写 SQL（见 docs/db-backup-and-migration.md）。
        // DB_SYNCHRONIZE=true 可显式开启（非生产环境默认开启）。
        synchronize:
          configService.get(
            'DB_SYNCHRONIZE',
            process.env.NODE_ENV === 'production' ? 'false' : 'true',
          ) === 'true',
        charset: 'utf8mb4',
        // 生产上没有 APM，这是唯一免费的可观测手段：超过 1s 的语句由 TypeORM 打成
        // "query is slow" 警告（走 warn 通道，所以下面必须带上 warn），SQL 报错也一并留下。
        // 只开这两个级别——'query' 会把每条 SQL 都灌进 pm2 日志。
        logging: ['error', 'warn'],
        maxQueryExecutionTime: 1000,
      }),
    }),
    UserModule,
    BabyModule,
    RecordModule,
    PhotoModule,
    UploadModule,
    FamilyModule,
    MilestoneModule,
    AnnouncementModule,
    AdminModule,
    NotificationModule,
    SystemSettingsModule,
    CommunityModule,
    ExpenseModule,
    FeatureRequestModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // 全局信封 + 全局异常形状，控制器不再手写 {code, message, data}
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
