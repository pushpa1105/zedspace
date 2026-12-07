# Features

Every page is for platform administrators only. The API enforces that on each request
(`@Roles('admin')`); the portal's own guard is a convenience. All lists are paginated by the API
(20 per page here).

## Overview

`GET /admin/overview`, read each time the page opens.

| Number                 | Counts                                                    |
| ---------------------- | --------------------------------------------------------- |
| Users                  | All accounts, including suspended ones                    |
| Workspaces             | All workspaces                                            |
| Pages                  | Pages that are not in the trash                           |
| Active sessions        | Sign-ins that are neither revoked nor expired             |
| Sign-ups               | Accounts created in the last 7 days                       |
| Failed automation runs | Runs with status `failed` that started in the last 7 days |

A session is not a person: one user signed in on two devices counts twice, and a session stays
"active" until it expires (14 days after its last refresh) even if the browser is closed.

## Users

| Action              | Endpoint                                               | Effect                                                                   |
| ------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| List, search        | `GET /users?page=&search=`                             | Newest first; search matches name or email                               |
| Make admin / remove | `PATCH /users/:id/role`                                | Changes the platform role                                                |
| Suspend, reactivate | `PATCH /admin/users/:id/suspended`                     | Suspended accounts cannot sign in; suspending also revokes every session |
| Sign out everywhere | `POST /admin/users/:id/revoke-sessions`                | Revokes every session of the user                                        |
| Delete              | `DELETE /users/:id`, after typing the email to confirm | Deletes the account, its sessions, workspace memberships and page grants |

Limits you should know:

- **Never on your own account.** Your row shows "You" instead of a menu, and the API answers
  `403 CANNOT_MODIFY_SELF` regardless.
- **Up to 15 minutes of delay.** Access tokens are stateless and live 15 minutes. After a role
  change, a suspension or "sign out everywhere", a browser that is already open keeps working
  with its old access token until it expires. Nothing can be refreshed after that.
- **Deleting is refused while the user's content exists.** Workspaces, pages, forms, automations
  and invitations keep a reference to who created them, so the API answers
  `409 FOREIGN_KEY_VIOLATION` and the portal explains it. Delete the user's workspaces first, or
  suspend the account. There is no "transfer ownership" yet.
- **No "last sign-in" column.** The API does not store it.

## Workspaces

| Action       | Endpoint                                                         | Notes                                                                                                  |
| ------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| List, search | `GET /admin/workspaces?page=&search=`                            | Newest first; owner, member count, page count (trash excluded)                                         |
| Detail       | `GET /admin/workspaces/:id`, `GET /admin/workspaces/:id/members` | Members in joining order with their workspace role                                                     |
| Delete       | `DELETE /admin/workspaces/:id`, after typing the name to confirm | Deletes the workspace, its pages (trash included), their content, forms, automations and notifications |

The owner shown is the account that created the workspace (ownership cannot be transferred
today). The portal never shows page titles or document content.

Deleting emits the API's `access.changed` event so the collaboration service closes the
workspace's live editors. That path is covered by code reading only, not by a test.

## Automations

`GET /admin/automation-runs/failed?page=`: failed runs across all workspaces, newest first, with
the automation's name, its workspace (linked), the recorded error and when the run started. The
API returns neither the automation's definition nor its webhook secret.

Runs disappear from this list when their automation, page or workspace is deleted.

## Settings

Theme and language only, stored in this browser's `localStorage`. The portal has no profile
editor: change your name or password in the user app.
