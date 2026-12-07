import { Module } from '@nestjs/common';
import { CollabModule } from '../collab/index.js';
import { PagesModule } from '../pages/index.js';
import { FormsService } from './application/forms.service.js';
import { FormRepository } from './domain/form.repository.js';
import { KyselyFormRepository } from './infrastructure/kysely-form.repository.js';
import { FormsController } from './presentation/forms.controller.js';

@Module({
  imports: [PagesModule, CollabModule],
  controllers: [FormsController],
  providers: [FormsService, { provide: FormRepository, useClass: KyselyFormRepository }],
})
export class FormsModule {}
