/**
 * Materials domain helpers (ADR-056) — the versioned-assets registry.
 * "Materials" is the UI word; the schema entity is `asset_version`
 * (research 99-patterns §1.1: knowing which version went where is the
 * sector's universal pain #1).
 */

import * as v from 'valibot';
import { Constants, type Enums, type Tables } from './db-types';
import { t, type Locale } from './i18n';

type AssetKind = Enums<'asset_kind'>;
type AssetDirection = Enums<'asset_direction'>;

/** All kinds in schema enum order (runtime mirror of the DB enum). */
export const ASSET_KINDS = Constants.public.Enums.asset_kind;

/** Dictionary key of each kind label (lib/i18n). */
export const KIND_KEYS: Record<AssetKind, string> = {
  rider: 'line.material_rider',
  stage_plot: 'line.material_stage_plot',
  tech_sheet: 'line.material_tech_sheet',
  bar_plot: 'line.material_bar_plot',
  dossier: 'line.material_dossier',
  roadsheet_snapshot: 'line.material_roadsheet_snapshot',
  photo: 'line.material_photo',
  video: 'line.material_video',
  other: 'line.material_other',
};

export function kindLabel(kind: string, locale: Locale): string {
  const key = KIND_KEYS[kind as AssetKind];
  return key ? t(key, locale) : kind.replace(/_/g, ' ');
}

const DIRECTION_KEYS: Record<AssetDirection, string> = {
  outbound: 'line.material_dir_outbound',
  inbound: 'line.material_dir_inbound',
  adapted: 'line.material_dir_adapted',
};

export function directionLabel(direction: string, locale: Locale): string {
  const key = DIRECTION_KEYS[direction as AssetDirection];
  return key ? t(key, locale) : direction;
}

const PRIVATE_ASSET_PATH = /^\/api\/files\/ws\/[0-9a-f-]{36}\/asset\/[0-9a-f]{32}\.(jpg|png|pdf)$/;

const MaterialUrlSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(2000),
  v.check(
    (s) => PRIVATE_ASSET_PATH.test(s) || (/^https?:\/\//i.test(s) && (() => { try { new URL(s); return true; } catch { return false; } })()),
    'must be an http(s) URL or a private asset file',
  ),
);

/**
 * POST /api/lines/:id/materials body. Direction is fixed 'outbound' at
 * line scope in v1 (the table CHECK forbids 'inbound' without a
 * performance; 'adapted' needs a source) — so it is not in the schema.
 */
export const MaterialCreateSchema = v.object({
  kind: v.picklist(ASSET_KINDS),
  url: MaterialUrlSchema,
  notes: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(500)))),
});

/**
 * POST /api/performances/:key/materials body — attaches a technical sheet,
 * rider, stage plot, etc. directly to a performance (either outbound sent to
 * the theatre, or inbound received from it).
 */
export const PerformanceMaterialCreateSchema = v.object({
  kind: v.picklist(ASSET_KINDS),
  direction: v.optional(v.picklist(['outbound', 'inbound'] as const), 'outbound'),
  url: MaterialUrlSchema,
  notes: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(500)))),
});

export type MaterialItem = Pick<
  Tables<'asset_version'>,
  'id' | 'kind' | 'direction' | 'url' | 'notes' | 'uploaded_at' | 'uploaded_by'
>;
