import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import DeskChanged from './DeskChanged.svelte';
import type { Change } from '$lib/desk-bands';

describe('DeskChanged', () => {
  afterEach(cleanup);

  it('renders multiple bolo_status items with identical timestamps and builds scoped booksHref links', () => {
    const ts = '2026-12-02T10:00:00.000Z';
    const changes: Change[] = [
      {
        kind: 'bolo_status',
        at: ts,
        change: {
          id: 'chg-1',
          bolo_id: 'bolo-1',
          project_id: 'proj-1',
          from_status: 'hold',
          to_status: 'confirmed',
          at: ts,
          venue_name: 'Teatre Lliure',
          city: 'Barcelona',
          project_name: 'Obra A',
        },
      },
      {
        kind: 'bolo_status',
        at: ts,
        change: {
          id: 'chg-2',
          bolo_id: 'bolo-2',
          project_id: 'proj-2',
          from_status: 'proposed',
          to_status: 'hold',
          at: ts,
          venue_name: 'Teatro Arriaga',
          city: 'Bilbao',
          project_name: 'Obra B',
        },
      },
      {
        kind: 'payment',
        at: ts,
        payment: {
          id: 'pay-1',
          at: ts,
          amount: 1500,
          currency: 'EUR',
          payer: null,
          bolo: {
            id: 'bolo-3',
            venue_name: 'Sala Beckett',
            city: 'Barcelona',
            project: { id: 'proj-3', slug: 'p3', name: 'Obra C', accent: null, workspace_id: 'ws-1' },
          },
        },
      },
    ];

    render(DeskChanged, {
      changes,
      loading: false,
      errored: false,
      onretry: () => {},
      quietLabel: 'Nothing new',
      sinceLabel: 'yesterday',
      workspaceSlugById: new Map([['ws-1', 'demo']]),
      locale: 'en',
    });

    const links = screen.getAllByRole('link');
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/app/books?scope=p:proj-1#bolo-bolo-1');
    expect(hrefs).toContain('/app/books?scope=p:proj-2#bolo-bolo-2');
    expect(hrefs).toContain('/app/books?scope=p:proj-3#bolo-bolo-3');
  });
});
