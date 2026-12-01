/**
 * RLS: unplaced private notes («Sin colocar», 163 fase 3, `20261202110000_note_unplaced`).
 *
 * Verifies:
 *   - `create_note` accepts `p_on_day: null` and stores `on_day IS NULL`;
 *   - unplaced notes stay private to the author (another user reads 0 rows);
 *   - range queries (`on_day >= ... AND on_day <= ...`) exclude unplaced notes;
 *   - `place_note` sets `on_day` for the author and refuses other users (42501)
 *     and null dates (22023).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, limitedEnvReady, login, pgGet, pgRpc, requireEnv, requireLimitedEnv } from './_helpers';

const RUN = Date.now().toString(36);
const TODAY = new Date().toISOString().slice(0, 10);

interface NoteRow {
  id: string;
  on_day: string | null;
  body: string;
}

describe.skipIf(!envReady())('RLS: unplaced notes («Sin colocar», 163 fase 3)', () => {
  let jwt: string;
  let wsId: string;
  const created: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const ws = await pgGet<{ id: string }>(
      'workspace',
      jwt,
      new URLSearchParams({ select: 'id', slug: 'eq.playwright', limit: '1' }),
    );
    expect(ws.rows.length).toBe(1);
    wsId = ws.rows[0]!.id;
  });

  afterAll(async () => {
    if (!jwt) return;
    for (const id of created) {
      await pgRpc('delete_note', jwt, { p_note_id: id });
    }
  });

  test('create unplaced note, isolate from other user, then place on a day', async () => {
    const res = await pgRpc<NoteRow>('create_note', jwt, {
      p_body: `ZZZ Unplaced ${RUN}`,
      p_on_day: null,
      p_workspace_id: wsId,
    });
    expect(res.status, res.error).toBe(200);
    const note = Array.isArray(res.data) ? res.data[0]! : res.data!;
    expect(note.id).toBeTruthy();
    expect(note.on_day).toBeNull();
    created.push(note.id);

    // Visible in unplaced query for author.
    const unplaced = await pgGet<NoteRow>(
      'note',
      jwt,
      new URLSearchParams({ select: 'id,on_day,body', id: `eq.${note.id}`, on_day: 'is.null', deleted_at: 'is.null' }),
    );
    expect(unplaced.rows.length).toBe(1);

    // Excluded from ranged queries.
    const ranged = await pgGet<NoteRow>(
      'note',
      jwt,
      new URLSearchParams({
        select: 'id',
        id: `eq.${note.id}`,
        on_day: `gte.2000-01-01`,
        deleted_at: 'is.null',
      }),
    );
    expect(ranged.rows.length).toBe(0);

    // Another user sees nothing and cannot place it.
    if (limitedEnvReady()) {
      const lim = requireLimitedEnv();
      const limJwt = await login(lim.email, lim.password);
      const leaked = await pgGet<NoteRow>(
        'note',
        limJwt,
        new URLSearchParams({ select: 'id', id: `eq.${note.id}` }),
      );
      expect(leaked.rows.length).toBe(0);

      const hijack = await pgRpc('place_note', limJwt, { p_note_id: note.id, p_on_day: TODAY });
      expect(hijack.status).toBe(403);
    }

    // Null day rejected by place_note.
    const badDay = await pgRpc('place_note', jwt, { p_note_id: note.id, p_on_day: null });
    expect(badDay.status).toBe(400);

    // Author places it on TODAY.
    const placed = await pgRpc<NoteRow>('place_note', jwt, { p_note_id: note.id, p_on_day: TODAY });
    expect(placed.status, placed.error).toBe(200);
    const placedRow = Array.isArray(placed.data) ? placed.data[0]! : placed.data!;
    expect(placedRow.on_day).toBe(TODAY);

    // No longer in unplaced query.
    const afterUnplaced = await pgGet<NoteRow>(
      'note',
      jwt,
      new URLSearchParams({ select: 'id', id: `eq.${note.id}`, on_day: 'is.null', deleted_at: 'is.null' }),
    );
    expect(afterUnplaced.rows.length).toBe(0);
  });
});
