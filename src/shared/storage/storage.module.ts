import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { STORAGE_PROVIDER } from './interfaces/storage-provider.interface';
import { LocalStorageProvider } from './providers/local-storage.provider';
import { S3Settings, S3StorageProvider } from './providers/s3-storage.provider';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';

@Module({
  imports: [
    // The upload stops at the limit, before the file fills the memory
    MulterModule.registerAsync({
      useFactory: (config: ConfigService) => ({
        limits: { fileSize: config.getOrThrow<number>('storage.maxFileSize') },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [StorageController],
  providers: [
    {
      provide: STORAGE_PROVIDER,
      useFactory: (config: ConfigService) => {
        const provider = config.getOrThrow<string>('storage.provider');
        if (provider === 's3') {
          return new S3StorageProvider(
            config.getOrThrow<S3Settings>('storage.s3'),
          );
        }
        if (provider !== 'local') {
          throw new Error('STORAGE_PROVIDER must be local or s3');
        }
        return new LocalStorageProvider(
          config.getOrThrow<string>('storage.localPath'),
        );
      },
      inject: [ConfigService],
    },
    StorageService,
  ],
})
export class StorageModule {}
