// The printable proforma moved to /invoice/:id (ADR-271), which draws every
// kind of invoice. Old links still land.
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const ssr = false;
export const load: PageLoad = ({ params }) => {
  redirect(308, `/invoice/${encodeURIComponent(params.id)}`);
};
