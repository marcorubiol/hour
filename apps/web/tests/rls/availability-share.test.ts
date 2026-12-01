/**
 * RLS regression — disponibilidad personal compartible (tarea 200).
 *
 * Fija:
 *   1. `user_availability_share` es deny-all por PostgREST para anon y
 *      authenticated: el token nunca se lee por tabla.
 *   2. El dueño crea (token URL-safe de 32), cambia `show_city`, lo lee y lo
 *      revoca; rotar mata el token anterior. Dos creaciones a la vez no
 *      chocan (23505): se ponen en fila sobre el perfil.
 *   3. Otra persona no lee, ni cambia, ni revoca el enlace del dueño: sus
 *      RPC actúan sobre sí misma.
 *   4. `get_public_availability` como anon devuelve días ocupados con
 *      `city: null` si `show_city = false` y la ciudad si `true`; NULL tras
 *      revocar; y nunca el nombre del proyecto, la sala, el título, las
 *      notas ni el correo.
 *
 * Autolimpiante: la fecha de prueba vive en `zzz-e2e-collab` (espacio
 * `playwright`) con prefijo ZZZ y se borra al final, y el enlace se revoca.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
} from './_helpers';

type ShareRow = { id: string; token: string; show_city: boolean; expires_at: string; revoked_at: string | null };
type Availability = {
  owner_name: string | null;
  show_city: boolean;
  from: string;
  to: string;
  days: Array<{ date: string; status: string; city: string | null }>;
};

const RUN = Date.now().toString(36);
const CITY = `ZZZ Ciutat ${RUN}`;
const VENUE = `ZZZ Sala Secreta ${RUN}`;
const TITLE = `ZZZ Assaig Privat ${RUN}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

/** A day inside the default 180-day window, in UTC. */
function dayAhead(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
}

describe.skipIf(!envReady())('RLS — availability share (tarea 200)', () => {
  let jwt: string;
  let email: string;
  let projectName = '';
  let dateId: string | null = null;
  const busyDay = dayAhead(20);

  beforeAll(async () => {
    const env = requireEnv();
    email = env.email;
    jwt = await login(env.email, env.password);
    // Nothing active from an earlier run.
    await pgRpc('revoke_my_availability_share', jwt, {});

    const p = await pgGet<{ id: string; name: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({ select: 'id,name,workspace_id', slug: 'eq.zzz-e2e-collab', limit: '1' }),
    );
    const project = p.rows[0];
    if (!project) return;
    projectName = project.name;

    const sub = decodeJwt(jwt).sub as string;
    const me = await pgGet<{ person_id: string | null }>(
      'user_profile',
      jwt,
      new URLSearchParams({ user_id: `eq.${sub}`, select: 'person_id' }),
    );
    const person = me.rows[0]?.person_id;
    if (!person) return;

    // A rehearsal with a city, a venue name and a title, and the owner's «voy».
    const d = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: project.id,
      p_kind: 'rehearsal',
      p_status: 'confirmed',
      p_starts_at: `${busyDay}T10:00:00Z`,
      p_title: TITLE,
      p_venue_name: VENUE,
      p_city: CITY,
    });
    expect(d.status, d.error).toBe(200);
    dateId = one(d.data)!.id;
    // Best effort: a note that must never ride the public answer.
    await pgPatch('date', jwt, { notes: `ZZZ nota ${RUN}` }, new URLSearchParams({ id: `eq.${dateId}` }));
    const going = await pgRpc('set_commitment_person', jwt, {
      p_target_table: 'date',
      p_target_id: dateId,
      p_person_id: person,
      p_state: 'going',
    });
    expect(going.status, going.error).toBe(200);
  });

  afterAll(async () => {
    await pgRpc('revoke_my_availability_share', jwt, {});
    if (dateId) await pgRpc('delete_date', jwt, { p_date_id: dateId });
  });

  test('the table is deny-all for anon and authenticated', async () => {
    for (const who of [null, jwt]) {
      const direct = await pgGet('user_availability_share', who, new URLSearchParams({ select: 'token', limit: '1' }));
      expect(direct.status).toBeGreaterThanOrEqual(400);
      expect(direct.rows).toHaveLength(0);
    }
  });

  test('anon cannot create, read, toggle or revoke a share', async () => {
    for (const [fn, args] of [
      ['create_my_availability_share', { p_show_city: true }],
      ['get_my_availability_share', {}],
      ['update_my_availability_share', { p_show_city: true }],
      ['revoke_my_availability_share', {}],
    ] as const) {
      const r = await pgRpc(fn, null, args);
      expect(r.status, fn).toBeGreaterThanOrEqual(400);
    }
  });

  test('lifecycle: create, toggle the city, read, rotate and revoke; never what or where', async () => {
    const created = await pgRpc<ShareRow>('create_my_availability_share', jwt, { p_show_city: false });
    expect(created.status, created.error).toBe(200);
    expect(created.data?.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(created.data?.show_city).toBe(false);
    const token = created.data!.token;

    const mine = await pgRpc<ShareRow[]>('get_my_availability_share', jwt, {});
    expect(mine.status).toBe(200);
    expect(one(mine.data)?.token).toBe(token);

    // Without the city: busy, city NULL from SQL.
    const hidden = await pgRpc<Availability | null>('get_public_availability', null, { p_token: token });
    expect(hidden.status).toBe(200);
    expect(hidden.data?.show_city).toBe(false);
    expect(Object.keys(hidden.data ?? {}).sort()).toEqual(['days', 'from', 'owner_name', 'show_city', 'to']);
    expect(hidden.data?.days.every((d) => d.city === null && d.status === 'busy')).toBe(true);
    if (dateId) expect(hidden.data?.days.some((d) => d.date === busyDay)).toBe(true);

    // With the city: the day says where, and nothing else.
    const toggled = await pgRpc<ShareRow>('update_my_availability_share', jwt, { p_show_city: true });
    expect(toggled.status, toggled.error).toBe(200);
    expect(toggled.data?.show_city).toBe(true);
    const shown = await pgRpc<Availability | null>('get_public_availability', null, { p_token: token });
    expect(shown.data?.show_city).toBe(true);
    if (dateId) expect(shown.data?.days.find((d) => d.date === busyDay)?.city).toBe(CITY);
    for (const d of shown.data?.days ?? []) expect(Object.keys(d).sort()).toEqual(['city', 'date', 'status']);

    // Never the project, the venue, the title, the notes or the email.
    for (const payload of [hidden.data, shown.data]) {
      const raw = JSON.stringify(payload);
      expect(raw).not.toContain(VENUE);
      expect(raw).not.toContain(TITLE);
      expect(raw).not.toContain(`ZZZ nota ${RUN}`);
      if (projectName) expect(raw).not.toContain(projectName);
      expect(raw).not.toContain(email);
      expect(raw).not.toMatch(/"(project|venue_name|title|notes|fee\w*|workspace\w*|email)"/);
    }

    // The window is clamped: never more than 366 days.
    const wide = await pgRpc<Availability | null>('get_public_availability', null, {
      p_token: token,
      p_from: dayAhead(0),
      p_to: dayAhead(2000),
    });
    const span = (Date.parse(wide.data!.to) - Date.parse(wide.data!.from)) / 86_400_000;
    expect(span).toBeLessThanOrEqual(366);

    // Rotate: the old token dies, the new one lives and keeps nothing else.
    const rotated = await pgRpc<ShareRow>('create_my_availability_share', jwt, { p_show_city: true });
    expect(rotated.status).toBe(200);
    expect(rotated.data?.token).not.toBe(token);
    const old = await pgRpc('get_public_availability', null, { p_token: token });
    expect(old.status).toBe(200);
    expect(old.data).toBeNull();

    // Revoke: dead on the next request.
    const revoked = await pgRpc('revoke_my_availability_share', jwt, {});
    expect(revoked.status).toBeLessThan(300);
    const dead = await pgRpc('get_public_availability', null, { p_token: rotated.data!.token });
    expect(dead.status).toBe(200);
    expect(dead.data).toBeNull();
    const none = await pgRpc<ShareRow[]>('get_my_availability_share', jwt, {});
    expect(none.data ?? []).toHaveLength(0);

    // A bogus token is NULL, not an error (no oracle).
    const bogus = await pgRpc('get_public_availability', null, { p_token: 'x'.repeat(32) });
    expect(bogus.status).toBe(200);
    expect(bogus.data).toBeNull();
  });

  test('two creates at once queue on the profile row: both answer, one link lives', async () => {
    const [a, b] = await Promise.all([
      pgRpc<ShareRow>('create_my_availability_share', jwt, { p_show_city: false }),
      pgRpc<ShareRow>('create_my_availability_share', jwt, { p_show_city: false }),
    ]);
    expect(a.status, a.error).toBe(200);
    expect(b.status, b.error).toBe(200);
    const mine = await pgRpc<ShareRow[]>('get_my_availability_share', jwt, {});
    expect(mine.data ?? []).toHaveLength(1);
    expect([a.data?.token, b.data?.token]).toContain(one(mine.data)?.token);
    await pgRpc('revoke_my_availability_share', jwt, {});
  });

  describe.skipIf(!limitedEnvReady())('another user', () => {
    test('cannot read, toggle or revoke the owner\'s share', async () => {
      const l = requireLimitedEnv();
      const other = await login(l.email, l.password);
      await pgRpc('revoke_my_availability_share', other, {});

      const created = await pgRpc<ShareRow>('create_my_availability_share', jwt, { p_show_city: false });
      expect(created.status).toBe(200);
      const token = created.data!.token;
      try {
        // Their read sees only their own (none), never the owner's.
        const theirs = await pgRpc<ShareRow[]>('get_my_availability_share', other, {});
        expect(theirs.status).toBe(200);
        expect((theirs.data ?? []).some((r) => r.token === token)).toBe(false);

        // Their toggle has no active share of their own to touch.
        const toggle = await pgRpc('update_my_availability_share', other, { p_show_city: true });
        expect(toggle.status).toBeGreaterThanOrEqual(400);

        // Their revoke revokes only theirs.
        await pgRpc('revoke_my_availability_share', other, {});
        const still = await pgRpc<Availability | null>('get_public_availability', null, { p_token: token });
        expect(still.data).not.toBeNull();
        expect(still.data?.show_city).toBe(false);
      } finally {
        await pgRpc('revoke_my_availability_share', jwt, {});
      }
    });
  });
});
