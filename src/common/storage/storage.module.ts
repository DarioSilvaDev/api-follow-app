import { Module, Global } from '@nestjs/common';
import { SignedUrlCache } from '../cache/signed-url-cache';
import { StorageR2Service } from './storage-r2.service';
// import { StorageB2Service } from './storage-b2.service';

@Global()
@Module({
  providers: [StorageR2Service, SignedUrlCache],
  exports: [StorageR2Service, SignedUrlCache],
})
export class StorageModule {}
