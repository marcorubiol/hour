/** Public link origin, shared by HTTP handlers and scheduled integrations. */
export const DEFAULT_APP_ORIGIN = 'https://app.zerotour.studio';

export function appOrigin(env?: { PUBLIC_APP_ORIGIN?: string } | Partial<Record<`PUBLIC_${string}`, string>> | null): string {
  return (env?.PUBLIC_APP_ORIGIN?.trim() || DEFAULT_APP_ORIGIN).replace(/\/+$/, '');
}
