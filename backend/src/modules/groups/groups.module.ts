import { Module } from '@nestjs/common';
import { PagesModule } from '../pages/index.js';
import { WorkspacesModule } from '../workspaces/index.js';
import { GroupsService } from './application/groups.service.js';
import { GroupRepository } from './domain/group.js';
import { KyselyGroupRepository } from './infrastructure/kysely-group.repository.js';
import { GroupsController } from './presentation/groups.controller.js';

@Module({
  imports: [WorkspacesModule, PagesModule],
  controllers: [GroupsController],
  providers: [GroupsService, { provide: GroupRepository, useClass: KyselyGroupRepository }],
})
export class GroupsModule {}
