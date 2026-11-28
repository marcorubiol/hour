/** An XML file to download, private and never cached (an invoice carries fiscal data). */
export function xmlDownload(xml: string, filename: string): Response {
  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'content-disposition': `attachment; filename="${filename.replace(/[^0-9A-Za-z._-]/g, '_')}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
