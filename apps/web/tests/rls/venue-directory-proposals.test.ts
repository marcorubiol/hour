/**
 * RLS & threshold regression: Directorio global de salas fase 2
 * (`venue_directory_proposal`, `venue_directory_proposal_vote`,
 * `venue_directory_revision`; migración 20261202170000_venue_directory_proposals.sql).
 *
 * Comprueba:
 *   - una compañía puede proponer una sala nueva (`addition`) y una corrección
 *     (`correction`) con fuente obligatoria;
 *   - una compañía NO puede validar su propia propuesta (400);
 *   - 1 compañía externa confirmando deja la propuesta en `pending`;
 *   - al confirmar una 2.ª compañía externa (total 3 compañías en altas, 2 externas
 *     en correcciones), se aplica automáticamente:
 *       * `addition` crea la fila en `venue_directory` (source='community') + revisión;
 *       * `correction` actualiza la fila + `field_sources` + revisión con `before_data`/`after_data`;
 *   - un usuario ajeno a un workspace recibe 403;
 *   - INSERT directo en `venue_directory_proposal` está bloqueado (403).
 */

import { beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  externalEnvReady,
  limitedEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const one = <T>(d: T | T[] | null): T | undefined => (Array.isArray(d) ? d[0] : (d ?? undefined));

describe.skipIf(!envReady() || !limitedEnvReady() || !externalEnvReady())(
  'RLS: venue_directory phase 2 proposals & consensus',
  () => {
    let adminJwt: string;
    let limitedJwt: string;
    let externalJwt: string;
    let ws1 = '';
    let ws2 = '';
    let ws3 = '';

    beforeAll(async () => {
      const admin = requireEnv();
      adminJwt = await login(admin.email, admin.password);
      const limited = requireLimitedEnv();
      limitedJwt = await login(limited.email, limited.password);
      const ext = requireExternalEnv();
      externalJwt = await login(ext.email, ext.password);

      // ws1 = existing `playwright` workspace (never create extra workspaces as `playwright`,
      // because cross-tenant.test.ts asserts playwright belongs only to `playwright`).
      const pwWs = await pgGet<{ id: string }>(
        'workspace',
        adminJwt,
        new URLSearchParams({ slug: 'eq.playwright', select: 'id' }),
      );
      ws1 = pwWs.rows[0]!.id;

      // ws2 & ws3 = two independent companies owned by `external`.
      for (const idx of [2, 3] as const) {
        const w = await pgRpc<{ id: string }>('create_workspace', externalJwt, {
          p_name: `RLS DirProp ${idx} ${RUN}`,
          p_slug: `zzz-rls-dirprop-${idx}-${RUN.toLowerCase()}`,
        });
        expect(w.status, w.error).toBe(200);
        const id = one(w.data)!.id;
        if (idx === 2) ws2 = id;
        else ws3 = id;
      }
    });

    test('addition y correction se aplican al alcanzar 2 confirmaciones externas con historial', async () => {
      // 1. Proponer sala nueva desde ws1 (`playwright`)
      const addProp = await pgRpc<{ id: string; status: string }>('propose_directory_change', adminJwt, {
        p_workspace_id: ws1,
        p_kind: 'addition',
        p_source_note: 'Web oficial de la sala',
        p_payload: {
          name: `Sala Comunitaria ${RUN}`,
          kind: 'theatre',
          city: 'València',
          country: 'ES',
          capacity: 220,
        },
      });
      expect(addProp.status, addProp.error).toBe(200);
      const addId = one(addProp.data)!.id;
      expect(one(addProp.data)!.status).toBe('pending');

      // Auto-validación por ws1 rechazada (400)
      const selfVote = await pgRpc('vote_directory_proposal', adminJwt, {
        p_proposal_id: addId,
        p_workspace_id: ws1,
        p_vote: 'confirm',
      });
      expect(selfVote.status).toBe(400);

      // Usuario ajeno a ws2 (`limited`) recibe 403
      const foreignVote = await pgRpc('vote_directory_proposal', limitedJwt, {
        p_proposal_id: addId,
        p_workspace_id: ws2,
        p_vote: 'confirm',
      });
      expect(foreignVote.status).toBe(403);

      // 1.ª confirmación externa (ws2): sigue pending
      const v1 = await pgRpc<{ status: string; confirms: number; applied_directory_id: string | null }>(
        'vote_directory_proposal',
        externalJwt,
        { p_proposal_id: addId, p_workspace_id: ws2, p_vote: 'confirm' },
      );
      expect(v1.status, v1.error).toBe(200);
      expect(one(v1.data)).toMatchObject({ status: 'pending', confirms: 1, applied_directory_id: null });

      // 2.ª confirmación externa (ws3): aplica y crea fila en venue_directory + revisión
      const v2 = await pgRpc<{ status: string; confirms: number; applied_directory_id: string | null }>(
        'vote_directory_proposal',
        externalJwt,
        { p_proposal_id: addId, p_workspace_id: ws3, p_vote: 'confirm' },
      );
      expect(v2.status, v2.error).toBe(200);
      const appliedDirId = one(v2.data)!.applied_directory_id!;
      expect(one(v2.data)).toMatchObject({ status: 'applied', confirms: 2 });
      expect(appliedDirId).toBeTruthy();

      // 2. Proponer corrección de aforo (220 -> 260) desde ws2 (`external`)
      const corrProp = await pgRpc<{ id: string }>('propose_directory_change', externalJwt, {
        p_workspace_id: ws2,
        p_kind: 'correction',
        p_directory_id: appliedDirId,
        p_source_note: 'Rider técnico 2026',
        p_payload: { capacity: 260 },
      });
      expect(corrProp.status, corrProp.error).toBe(200);
      const corrId = one(corrProp.data)!.id;

      // ws1 (`playwright`) y ws3 (`external`) confirman la corrección -> aplica con historial
      const cv1 = await pgRpc<{ status: string }>('vote_directory_proposal', adminJwt, {
        p_proposal_id: corrId,
        p_workspace_id: ws1,
        p_vote: 'confirm',
      });
      expect(one(cv1.data)?.status).toBe('pending');

      const cv2 = await pgRpc<{ status: string }>('vote_directory_proposal', externalJwt, {
        p_proposal_id: corrId,
        p_workspace_id: ws3,
        p_vote: 'confirm',
      });
      expect(one(cv2.data)?.status).toBe('applied');

      const dirRow = await pgGet<{ capacity: number; field_sources: Record<string, string> }>(
        'venue_directory',
        adminJwt,
        new URLSearchParams({ id: `eq.${appliedDirId}`, select: 'capacity,field_sources' }),
      );
      expect(dirRow.rows[0]?.capacity).toBe(260);
      expect(dirRow.rows[0]?.field_sources?.capacity).toBe('community');

      const revs = await pgGet<{ action: string; before_data: { capacity?: number } | null; after_data: { capacity?: number } }>(
        'venue_directory_revision',
        adminJwt,
        new URLSearchParams({
          directory_id: `eq.${appliedDirId}`,
          select: 'id,action,before_data,after_data,applied_at',
          order: 'applied_at.asc',
        }),
      );
      expect(revs.status).toBe(200);
      expect(revs.rows).toHaveLength(2);
      expect(revs.rows[0]?.action).toBe('addition');
      expect(revs.rows[1]?.action).toBe('correction');
      expect(revs.rows[1]?.before_data?.capacity).toBe(220);
      expect(revs.rows[1]?.after_data?.capacity).toBe(260);

      // INSERT directo denegado (403)
      const forged = await fetch(`${process.env.PUBLIC_SUPABASE_URL}/rest/v1/venue_directory_proposal`, {
        method: 'POST',
        headers: {
          apikey: process.env.PUBLIC_SUPABASE_ANON_KEY!,
          authorization: `Bearer ${adminJwt}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          kind: 'addition',
          proposer_workspace_id: ws1,
          payload: { name: 'Forged', country: 'ES' },
          source_note: 'forged',
        }),
      });
      expect(forged.status).toBe(403);
    });
  },
);
