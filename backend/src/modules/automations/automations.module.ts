import { Module } from '@nestjs/common';
import { CollabModule } from '../collab/index.js';
import { PagesModule } from '../pages/index.js';
import { AutomationsService } from './application/automations.service.js';
import { AutomationRepository } from './domain/automation.js';
import { KyselyAutomationRepository } from './infrastructure/kysely-automation.repository.js';
import { AutomationsController } from './presentation/automations.controller.js';

@Module({
  imports: [PagesModule, CollabModule],
  controllers: [AutomationsController],
  providers: [
    AutomationsService,
    { provide: AutomationRepository, useClass: KyselyAutomationRepository },
  ],
})
export class AutomationsModule {}
