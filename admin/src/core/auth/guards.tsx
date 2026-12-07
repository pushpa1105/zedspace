import type { ReactNode } from 'react';

import { HOME_AFTER_LOGIN, routes } from '@/core/config/routes';
import { Navigate, useLocation, useSearchParams } from '@/core/router/router';
import { PageLoader } from '@/shared/components/page-loader';

import { useSession } from './session';

/**
 * Renders children only for a signed-in platform administrator. Anyone else who is
 * signed in gets `forbidden`. A convenience, not a security boundary: the API
 * authorizes every request.
 */
export function RequireAdmin({
  children,
  forbidden,
}: {
  children: ReactNode;
  forbidden: ReactNode;
}) {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) return <PageLoader />;

  if (!session.data) {
    return (
      <Navigate
        to={routes.login.href({ redirectTo: location.pathname + location.search })}
        replace
      />
    );
  }

  return session.data.role === 'admin' ? children : forbidden;
}

/** Renders children only for signed-out users (the sign-in page). */
export function RequireGuest({ children }: { children: ReactNode }) {
  const session = useSession();
  const [searchParams] = useSearchParams();

  if (session.isPending) return <PageLoader />;

  if (session.data) {
    return <Navigate to={safeRedirect(searchParams.get('redirectTo'))} replace />;
  }

  return children;
}

/** Only allow same-origin, in-app redirects (prevents open-redirect attacks). */
export function safeRedirect(target: string | null | undefined): string {
  if (target && target.startsWith('/') && !target.startsWith('//')) return target;
  return HOME_AFTER_LOGIN.href();
}
