// Client-only like /app (no anonymous render, no SEO): a thin fetch-and-render
// over /api/invoices/:id/document, under the session's cookie.
export const ssr = false;
