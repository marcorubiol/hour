// La casa vive en /app/today (ADR-220). Una carga completa de /app/desk la
// redirige el hook (`hooks.server.ts`); una navegación dentro de la app, aquí.
// La query viaja con ella (`?scope=`).
import { redirect } from '@sveltejs/kit';

export function load({ url }) {
  redirect(301, `/app/today${url.search}`);
}
