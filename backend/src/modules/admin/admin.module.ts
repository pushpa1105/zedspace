import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/index.js';
import { UsersModule } from '../users/index.js';
import { AdminService } from './application/admin.service.js';
import { AdminRepository } from './domain/admin.js';
import { KyselyAdminRepository } from './infrastructure/kysely-admin.repository.js';
import { AdminController } from './presentation/admin.controller.js';

@Module({
  imports: [UsersModule, AuthModule],
  controllers: [AdminController],
  providers: [AdminService, { provide: AdminRepository, useClass: KyselyAdminRepository }],
})
export class AdminModule {}
