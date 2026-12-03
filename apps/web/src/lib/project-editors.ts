/**
 * Quién edita un espectáculo (227, ADR-334): lo que dice `project_editors`
 * (20261203200000). Editan quienes tienen Coordinació o Direcció en él y el
 * owner o admin del espacio; el papel en la compañía no cuenta. Lo da o lo
 * quita el admin o quien tiene Direcció en ese espectáculo.
 */

import { fetchJSON } from '$lib/api';

/** Lo que se da: Coordinació o Direcció. Quitar es bajar a Equip. */
export type EditorPreset = 'coordinacio' | 'direccio';
export type SetEditorPreset = EditorPreset | 'equip';

export interface ProjectEditor {
  user_id: string;
  person_id: string | null;
  name: string | null;
  /** 'space': owner o admin, edita todo el espacio; 'show': por su paquete en el espectáculo. */
  via: 'space' | 'show';
  workspace_role: 'owner' | 'admin' | 'member' | 'viewer' | 'guest';
  preset: string | null;
  is_me: boolean;
  can_remove: boolean;
}

export interface EditorCandidate {
  user_id: string;
  person_id: string | null;
  name: string | null;
  preset: string | null;
}

export interface ProjectEditors {
  project_id: string;
  /** Quien mira puede editar el espectáculo (`edit:project_meta`). */
  can_edit: boolean;
  /** Quien mira puede dar o quitar el derecho (admin o Direcció aquí). */
  can_grant: boolean;
  editors: ProjectEditor[];
  /** Sólo para quien puede dar: miembros del espacio que aún no lo editan. */
  candidates: EditorCandidate[];
}

export function projectEditorsQueryOptions(projectId: string | null | undefined) {
  return {
    queryKey: ['project-editors', projectId ?? null] as const,
    enabled: Boolean(projectId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<ProjectEditors>(`/api/projects/${projectId}/editors`, signal),
  };
}

/** Editar el espectáculo: sólo si la base lo dice. Sin respuesta (cargando, error), no. */
export function canEditShow(data: ProjectEditors | null | undefined): boolean {
  return data?.can_edit === true;
}

/** Lo que se dice junto al nombre: el rol del espacio o el paquete del espectáculo. */
export type EditorTerm = { kind: 'space'; role: 'owner' | 'admin' } | { kind: 'show'; preset: EditorPreset | null };

export function editorTerm(e: ProjectEditor): EditorTerm {
  if (e.via === 'space') return { kind: 'space', role: e.workspace_role === 'owner' ? 'owner' : 'admin' };
  return { kind: 'show', preset: e.preset === 'direccio' || e.preset === 'coordinacio' ? e.preset : null };
}

/** Lo que se puede hacer con alguien de la lista: cambiar de paquete o quitarlo. */
export type EditorAction = { kind: 'set'; preset: EditorPreset } | { kind: 'remove' };

export function editorActions(e: ProjectEditor): EditorAction[] {
  if (!e.can_remove || e.via !== 'show') return [];
  const other: EditorPreset = e.preset === 'direccio' ? 'coordinacio' : 'direccio';
  return [{ kind: 'set', preset: other }, { kind: 'remove' }];
}

/** Hay a quién dar el derecho: quien mira puede y queda alguien del espacio sin él. */
export function canAddEditor(data: ProjectEditors | null | undefined): boolean {
  return Boolean(data?.can_grant && data.candidates.length > 0);
}
