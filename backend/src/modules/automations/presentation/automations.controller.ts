import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser } from '../../../core/security/index.js';
import { AutomationsService } from '../application/automations.service.js';
import type { Automation } from '../domain/automation.js';

const id = z.uuid();
const prop = z.string().min(1).max(64);
const cell = z.union([
  z.string().max(2000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(64)).max(50),
]);
const trigger = z.discriminatedUnion('on', [
  z.object({ on: z.literal('button') }),
  z.object({ on: z.literal('row_added') }),
  z.object({ on: z.literal('property_changed'), propertyId: prop }),
  z.object({ on: z.literal('schedule'), every: z.enum(['hour', 'day', 'week']) }),
]);
const action = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add_row'), cells: z.record(prop, cell) }),
  z.object({ do: z.literal('set_property'), propertyId: prop, value: cell.nullable() }),
  z.object({ do: z.literal('notify'), userId: id, message: z.string().trim().min(1).max(500) }),
  z.object({ do: z.literal('webhook'), url: z.url().max(2000) }),
]);
const fields = {
  name: z.string().trim().min(1).max(200),
  trigger,
  conditions: z.array(z.object({ propertyId: prop, equals: z.string().max(200) })).max(5),
  actions: z.array(action).min(1).max(5),
  confirm: z.boolean(),
};
const createSchema = z
  .object({
    ...fields,
    databaseId: prop,
    conditions: fields.conditions.default([]),
    confirm: fields.confirm.default(false),
  })
  .meta({ id: 'CreateAutomationRequest' });
const updateSchema = z
  .object({ ...fields, enabled: z.boolean() })
  .partial()
  .meta({ id: 'UpdateAutomationRequest' });
const automationSchema = createSchema
  .extend({
    id,
    pageId: id,
    enabled: z.boolean(),
    nextRunAt: z.iso.datetime().nullable(),
    secret: z.string().nullable().describe('Webhook signing secret, only for whom it runs as'),
  })
  .meta({ id: 'Automation' });
const runSchema = z
  .object({
    id,
    status: z.enum(['queued', 'done', 'failed']),
    rowId: z.string().nullable(),
    attempts: z.number(),
    error: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'AutomationRun' });

const present = ({ createdBy, secret, ...automation }: Automation, userId: string) => ({
  ...automation,
  secret: createdBy === userId ? secret : null,
});
const HOST = '`AUTOMATION_WEBHOOK_HOST`: a webhook host the server does not allow';

@ApiTags('Automations')
@ApiProblemResponses()
@Controller({ version: '1' })
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Post('pages/:id/automations')
  @ApiOperation({ summary: 'Create a button or automation on a database of the page (needs edit)' })
  @ApiOkResponse({ standardSchema: automationSchema })
  @ApiProblem(400, '`AUTOMATION_DATABASE_NOT_FOUND`: no such database on the page')
  @ApiProblem(400, HOST)
  async create(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) pageId: string,
    @Body({ schema: createSchema }) body: z.infer<typeof createSchema>,
  ) {
    return present(await this.automations.create(pageId, userId, body), userId);
  }

  @Get('pages/:id/automations')
  @ApiOperation({ summary: 'Buttons and automations of the page (needs edit access)' })
  @ApiOkResponse({ standardSchema: z.array(automationSchema) })
  async list(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return (await this.automations.list(pageId, userId)).map((item) => present(item, userId));
  }

  @Patch('automations/:id')
  @ApiOperation({
    summary: 'Change or pause an automation; a change other than pausing makes it run as you',
  })
  @ApiOkResponse({ standardSchema: automationSchema })
  @ApiProblem(400, HOST)
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) automationId: string,
    @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>,
  ) {
    return present(await this.automations.update(automationId, userId, body), userId);
  }

  @Delete('automations/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an automation and its run history' })
  remove(@CurrentUser('id') userId: string, @Param('id', { schema: id }) automationId: string) {
    return this.automations.remove(automationId, userId);
  }

  @Post('automations/:id/press')
  @HttpCode(200)
  @ApiOperation({ summary: 'Press a button; a repeated runId returns the first run, runs nothing' })
  @ApiOkResponse({ standardSchema: runSchema })
  @ApiProblem(400, '`AUTOMATION_NOT_A_BUTTON`: another trigger; `AUTOMATION_PAUSED`: paused')
  press(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) automationId: string,
    @Body({ schema: z.object({ runId: id }) }) body: { runId: string },
  ) {
    return this.automations.press(automationId, userId, body.runId);
  }

  @Get('automations/:id/preview')
  @ApiOperation({ summary: 'How many rows a press would change right now' })
  @ApiOkResponse({ standardSchema: z.object({ rows: z.number() }) })
  preview(@CurrentUser('id') userId: string, @Param('id', { schema: id }) automationId: string) {
    return this.automations.preview(automationId, userId);
  }

  @Get('automations/:id/runs')
  @ApiOperation({ summary: 'The 20 newest runs, with the error of failed ones' })
  @ApiOkResponse({ standardSchema: z.array(runSchema) })
  runs(@CurrentUser('id') userId: string, @Param('id', { schema: id }) automationId: string) {
    return this.automations.runs(automationId, userId);
  }
}
