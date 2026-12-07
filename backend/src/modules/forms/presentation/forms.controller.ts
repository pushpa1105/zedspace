import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser, Public } from '../../../core/security/index.js';
import { FormsService } from '../application/forms.service.js';
import { DECISIONS, type Form } from '../domain/form.js';

const id = z.uuid();
const token = z.string().min(20).max(64);
const prop = z.string().min(1).max(64);
const rules = z
  .array(z.object({ fieldId: prop, when: prop, equals: z.string().max(200) }))
  .max(20)
  .describe('Show fieldId only while the answer to "when" is, or contains, "equals"');
const formSchema = z
  .object({
    id,
    pageId: id,
    databaseId: z.string(),
    token: z.string(),
    title: z.string(),
    triage: z.boolean(),
    rules,
  })
  .meta({ id: 'Form' });
const createSchema = z
  .object({
    databaseId: z.string().min(1).max(64),
    title: z.string().trim().min(1).max(200),
    triage: z.boolean().default(false),
    rules: rules.default([]),
  })
  .meta({ id: 'CreateFormRequest' });
const publicFormSchema = z
  .object({
    title: z.string(),
    rules,
    fields: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        type: z.string(),
        options: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
      }),
    ),
  })
  .meta({ id: 'PublicForm' });
const submitSchema = z
  .object({
    submissionId: id,
    values: z.record(
      z.string().max(64),
      z.union([z.string().max(2000), z.number(), z.boolean(), z.array(z.string().max(64)).max(50)]),
    ),
  })
  .meta({ id: 'SubmitFormRequest' });

const requestSchema = z
  .object({
    id,
    formId: id,
    formTitle: z.string(),
    databaseId: z.string(),
    state: z.enum(['pending', 'deferred']),
    title: z.string(),
    answers: z.array(z.object({ name: z.string(), value: z.string() })),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'FormRequest' });
const decideSchema = z
  .object({ decision: z.enum(DECISIONS), rowId: z.string().min(1).max(64).optional() })
  .meta({ id: 'DecideRequest' });

const present = ({ createdBy: _c, ...form }: Form) => form;
/** Anonymous endpoints: a tight per-address limit instead of a login. */
const PUBLIC_THROTTLE = { default: { limit: 20, ttl: 60_000 } };

@ApiTags('Forms')
@ApiProblemResponses()
@Controller({ version: '1' })
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Post('pages/:id/forms')
  @ApiOperation({ summary: 'Create a public form for a database on the page (needs edit access)' })
  @ApiOkResponse({ standardSchema: formSchema })
  @ApiProblem(400, '`FORM_DATABASE_NOT_FOUND`: no such database on the page')
  async create(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) pageId: string,
    @Body({ schema: createSchema }) body: z.infer<typeof createSchema>,
  ) {
    return present(await this.forms.create(pageId, userId, body));
  }

  @Get('pages/:id/forms')
  @ApiOperation({ summary: 'Forms of the page with their links (needs edit access)' })
  @ApiOkResponse({ standardSchema: z.array(formSchema) })
  async list(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return (await this.forms.list(pageId, userId)).map(present);
  }

  @Delete('forms/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Close a form; its link stops working' })
  remove(@CurrentUser('id') userId: string, @Param('id', { schema: id }) formId: string) {
    return this.forms.remove(formId, userId);
  }

  @Get('pages/:id/requests')
  @ApiOperation({ summary: 'Form answers of the page waiting for triage (needs edit access)' })
  @ApiOkResponse({ standardSchema: z.array(requestSchema) })
  async requests(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    const open = await this.forms.requests(pageId, userId);
    return open.map(({ rowId: _r, requesterId: _q, ...request }) => request);
  }

  @Post('forms/:id/requests/:requestId')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Triage a request: accept (adds the row once), decline, merge (rowId = the duplicate), defer, undo',
  })
  @ApiProblem(404, '`FORM_NOT_FOUND`: unknown form or request')
  decide(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) formId: string,
    @Param('requestId', { schema: id }) requestId: string,
    @Body({ schema: decideSchema }) body: z.infer<typeof decideSchema>,
  ) {
    return this.forms.decide(formId, requestId, userId, body.decision, body.rowId ?? null);
  }

  @Post('forms/token/:token')
  @HttpCode(204)
  @ApiOperation({ summary: 'Submit a form as the signed-in person, who then hears the decision' })
  @ApiProblem(404, '`FORM_NOT_FOUND`: unknown or closed form')
  submitAs(
    @CurrentUser('id') userId: string,
    @Param('token', { schema: token }) formToken: string,
    @Body({ schema: submitSchema }) body: z.infer<typeof submitSchema>,
  ) {
    return this.forms.submit(formToken, body.submissionId, body.values, userId);
  }

  @Public()
  @Throttle(PUBLIC_THROTTLE)
  @Get('public/forms/:token')
  @ApiOperation({ summary: 'The title and questions of a form, for anyone with the link' })
  @ApiOkResponse({ standardSchema: publicFormSchema })
  @ApiProblem(404, '`FORM_NOT_FOUND`: unknown or closed form')
  view(@Param('token', { schema: token }) formToken: string) {
    return this.forms.view(formToken);
  }

  @Public()
  @Throttle(PUBLIC_THROTTLE)
  @Post('public/forms/:token')
  @HttpCode(204)
  @ApiOperation({ summary: 'Submit a form: adds one row; a repeated submissionId adds none' })
  @ApiProblem(404, '`FORM_NOT_FOUND`: unknown or closed form')
  submit(
    @Param('token', { schema: token }) formToken: string,
    @Body({ schema: submitSchema }) body: z.infer<typeof submitSchema>,
  ) {
    return this.forms.submit(formToken, body.submissionId, body.values);
  }
}
