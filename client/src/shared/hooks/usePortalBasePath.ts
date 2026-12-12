import { useLocation } from 'react-router-dom';

export type PortalBasePath = '/admin' | '/app';

/**
 * Facility pages (sessions, check-in station, cleaning, complaints) are mounted in both the admin portal and the
 * operations portal. Inner links keep the portal the user is in, so an admin never lands in the other layout.
 */
export function usePortalBasePath(): PortalBasePath {
  const { pathname } = useLocation();
  return pathname.startsWith('/admin') ? '/admin' : '/app';
}
