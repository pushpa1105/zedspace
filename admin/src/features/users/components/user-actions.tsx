import { Ellipsis } from 'lucide-react';

import type { User } from '@/core/auth/session';
import { useTranslation } from '@/core/i18n/use-translation';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

import type { UserAction } from '../api/users';

/** Row menu. Each choice opens a confirmation; nothing runs from the menu itself. */
export function UserActions({
  user,
  onSelect,
}: {
  user: User;
  onSelect: (action: UserAction) => void;
}) {
  const { t } = useTranslation('users');
  const actions: UserAction[] = [
    user.role === 'admin' ? 'makeUser' : 'makeAdmin',
    user.suspendedAt ? 'reactivate' : 'suspend',
    'revokeSessions',
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('table.actionsFor', user)}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem key={action} onSelect={() => onSelect(action)}>
            {t(`actions.${action}.label`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => onSelect('delete')}>
          {t('actions.delete.label')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
