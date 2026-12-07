import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/index.js';
import { PagesService } from './application/pages.service.js';
import { PageRepository } from './domain/page.repository.js';
import { KyselyPageRepository } from './infrastructure/kysely-page.repository.js';
import { PagesController } from './presentation/pages.controller.js';

@Module({
  imports: [WorkspacesModule],
  controllers: [PagesController],
  providers: [PagesService, { provide: PageRepository, useClass: KyselyPageRepository }],
  exports: [PagesService],
})
export class PagesModule {}
