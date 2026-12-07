import type { Form, OpenRequest, Request } from './form.js';

export abstract class FormRepository {
  abstract insert(form: Form): Promise<void>;
  abstract listForPage(pageId: string): Promise<Form[]>;
  abstract find(by: { id: string } | { token: string }): Promise<Form | null>;
  abstract delete(id: string): Promise<void>;
  /** Records a submission. False when its id was already recorded (a retry). */
  abstract addSubmission(request: Request): Promise<boolean>;
  abstract releaseSubmission(formId: string, submissionId: string): Promise<void>;
  /** Requests of the page still waiting for a decision: pending first, oldest first. */
  abstract listOpenRequests(pageId: string): Promise<OpenRequest[]>;
  abstract findRequest(formId: string, id: string): Promise<Request | null>;
  /**
   * Moves a request out of the state the caller saw it in. False when someone else moved
   * it first, which is what makes a decision happen exactly once.
   */
  abstract moveRequest(
    seen: Request,
    to: Pick<Request, 'state' | 'rowId'> & { decidedBy: string },
  ): Promise<boolean>;
}
