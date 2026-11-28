/**
 * La etapa de una sala en la temporada (ADR-261, C1 del repaso del 28-11):
 * Por escribir · Esperando · Hablando · Bolo · No esta vez. Una sala está en
 * una sola. Se deriva de los mismos hechos que la relación (`relationOf`) y
 * de sus bolos, y no se guarda. Su espejo en SQL es la etapa de
 * `conversation_feed` (`20261128130000_conversation_stage`): cambian juntos.
 *
 * Precedencia: «no esta vez» en vigor > un bolo vivo de esta temporada >
 * han contestado > les escribimos > nada todavía.
 *
 * - **Bolo**: un bolo en opción o firme (confirmado, hecho, facturado,
 *   cobrado) cuya última función es de esta temporada o después, o que aún no
 *   tiene fecha. Un bolo de otra temporada no deja la sala en Bolo: se le
 *   vuelve a escribir para la nueva.
 * - **Hablando**: nos escribieron alguna vez (o su estado viejo lo decía).
 * - **Esperando**: les escribimos y no han contestado nunca.
 * - **Por escribir**: nada todavía (incluidas las importadas).
 *
 * Sin red y sin reloj: `now` y el inicio de la temporada se inyectan.
 */

import { hasAnswered, notNowInForce, type RelationInput } from './conversation-relation';
import type { TurnBolo } from './conversation-overview';

export const STAGES = ['to_write', 'waiting', 'talking', 'bolo', 'not_now'] as const;
export type Stage = (typeof STAGES)[number];

/** El valor de `?etapa=` de cada etapa: lo que se lee en un enlace. */
export const STAGE_SLUG: Record<Stage, string> = {
  to_write: 'por-escribir',
  waiting: 'esperando',
  talking: 'hablando',
  bolo: 'bolo',
  not_now: 'no-esta-vez',
};

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value);
}

/** `?etapa=hablando` → `talking`; cualquier otra cosa, nada. */
export function parseStage(raw: string | null | undefined): Stage | undefined {
  return STAGES.find((s) => STAGE_SLUG[s] === raw);
}

/** En opción (la familia `hold`) o firme. Cancelado no. */
function liveStatus(status: string): boolean {
  return status === 'hold' || status.startsWith('hold_') || ['confirmed', 'done', 'invoiced', 'paid'].includes(status);
}

/** Un bolo vivo de esta temporada o después, o sin fecha todavía. */
export function seasonBolo(bolos: readonly TurnBolo[] | null | undefined, seasonStart: string): boolean {
  return (bolos ?? []).some((b) => {
    if (!liveStatus(b.status)) return false;
    const last = (b.last_performed_at ?? b.first_performed_at)?.slice(0, 10) ?? null;
    return last === null || last >= seasonStart;
  });
}

export type StageInput = RelationInput & { bolos?: readonly TurnBolo[] | null };

export function stageOf(row: StageInput, now: Date, seasonStart: string): Stage {
  if (notNowInForce(row, now)) return 'not_now';
  if (seasonBolo(row.bolos, seasonStart)) return 'bolo';
  if (hasAnswered(row)) return 'talking';
  const wrote = row.last?.direction === 'outbound' || Boolean(row.first_contacted_at) || row.contacted_undated;
  return wrote ? 'waiting' : 'to_write';
}

export type StageCounts = Record<Stage, { count: number; due: number }>;

export function emptyStageCounts(): StageCounts {
  return Object.fromEntries(STAGES.map((s) => [s, { count: 0, due: 0 }])) as StageCounts;
}

/**
 * La etapa que se abre al entrar sin pedir ninguna: Hablando, donde están
 * las respuestas; vacía, la primera con algo, en el orden de la temporada.
 */
export function defaultStage(counts: StageCounts | null | undefined): Stage {
  if (!counts || counts.talking.count > 0) return 'talking';
  return (['waiting', 'to_write', 'bolo', 'not_now'] as const).find((s) => counts[s].count > 0) ?? 'talking';
}
