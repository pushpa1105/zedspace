import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PagesModule } from '../pages/index.js';
import { CollabService } from './application/collab.service.js';
import { DocRepository } from './domain/doc.repository.js';
import { KyselyDocRepository } from './infrastructure/kysely-doc.repository.js';
import { CollabController } from './presentation/collab.controller.js';
import { CollabGateway } from './presentation/collab.gateway.js';

@Module({
  imports: [PagesModule, JwtModule.register({})],
  controllers: [CollabController],
  providers: [
    CollabService,
    CollabGateway,
    { provide: DocRepository, useClass: KyselyDocRepository },
  ],
  exports: [CollabService],
})
export class CollabModule {}
