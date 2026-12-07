import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { getErrorMessage } from '@/core/api/errors';
import { credentialsSchema, useSignIn, type Credentials } from '@/core/auth/session';
import { TextField } from '@/core/forms/text-field';
import { useTranslation } from '@/core/i18n/use-translation';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { Field, FieldGroup } from '@/shared/ui/field';
import { Spinner } from '@/shared/ui/spinner';

/**
 * After a successful sign-in the session query is populated and the guest guard
 * redirects into the app, which refuses accounts that are not administrators.
 */
export function SignInForm() {
  const { t } = useTranslation('auth');
  const signIn = useSignIn();

  const form = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { email: '', password: '' },
  });

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t('signIn.title')}</CardTitle>
        <CardDescription>{t('signIn.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((values) => signIn.mutate(values))} noValidate>
          <FieldGroup>
            {signIn.isError && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(signIn.error)}</AlertDescription>
              </Alert>
            )}
            <TextField
              control={form.control}
              name="email"
              label={t('fields.email')}
              type="email"
              autoComplete="email"
            />
            <TextField
              control={form.control}
              name="password"
              label={t('fields.password')}
              type="password"
              autoComplete="current-password"
            />
            <Field>
              <Button type="submit" disabled={signIn.isPending}>
                {signIn.isPending && <Spinner />} {t('signIn.submit')}
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
