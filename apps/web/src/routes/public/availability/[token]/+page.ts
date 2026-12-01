// Client-only, like the public road sheet: a thin fetch-and-render over
// /api/public/availability/:token. No SSR means the token never reaches a
// server-rendered HTML cache.
export const ssr = false;
