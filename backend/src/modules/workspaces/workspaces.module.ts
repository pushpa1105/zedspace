import { Module } from '@nestjs/common';
import { UsersModule } from '../users/index.js';
import { WorkspacesService } from './application/workspaces.service.js';
import { WorkspaceRepository } from './domain/workspace.repository.js';
import { KyselyWorkspaceRepository } from './infrastructure/kysely-workspace.repository.js';
import { WorkspacesController } from './presentation/workspaces.controller.js';

@Module({
  imports: [UsersModule],
  controllers: [WorkspacesController],
  providers: [
    WorkspacesService,
    { provide: WorkspaceRepository, useClass: KyselyWorkspaceRepository },
  ],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
