/**
 * Quién edita un espectáculo (229, ADR-334): lo que dice `project_editors`
 * (20261203200000). Editan quienes tienen Coordinació o Direcció en él y el
 * owner o admin del espacio; el rol en la compañía no cuenta, y un invitado
 * nunca edita. Lo da o lo quita el admin o quien tiene Direcció en ese
 * espectáculo.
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
  /** Lo edita de verdad: un invitado con fila de editor, no. */
  edits: boolean;
  /** Además da y quita el permiso (admin, o el techo de Direcció aquí). */
  grants: boolean;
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
  /** La lista espera a la migración (un Worker desplegado antes que ella): sólo vale `can_edit`. */
  pending?: boolean;
}

export function projectEditorsQueryOptions(projectId: string | null | undefined) {
  return {
    queryKey: ['project-editors', projectId ?? null] as const,
    enabled: Boolean(projectId),
    // Permisos: se preguntan cada vez, nunca de una copia guardada en el dispositivo.
    meta: { persist: false },
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<ProjectEditors>(`/api/projects/${projectId}/editors`, signal),
  };
}

/** Editar el espectáculo: sólo si la base lo dice. Sin respuesta (cargando, error), no. */
export function canEditShow(data: ProjectEditors | null | undefined): boolean {
  return data?.can_edit === true;
}

/** El bloque «Quién lo edita» se pinta cuando la base da la lista, no con la respuesta de reserva. */
export function showsEditors(data: ProjectEditors | null | undefined): data is ProjectEditors {
  return data != null && data.pending !== true;
}

/** ¿Cambia algo de quien mira? Entonces cambia también lo que dicen `/api/projects` y los accesos. */
export function touchesMe(data: ProjectEditors, userId: string): boolean {
  return data.editors.some((e) => e.is_me && e.user_id === userId);
}

/** Lo que se dice junto al nombre: el rol del espacio o el paquete del espectáculo. */
export type EditorTerm = { kind: 'space'; role: 'owner' | 'admin' } | { kind: 'show'; preset: EditorPreset | null };

export function editorTerm(e: ProjectEditor): EditorTerm {
  if (e.via === 'space') return { kind: 'space', role: e.workspace_role === 'owner' ? 'owner' : 'admin' };
  return { kind: 'show', preset: e.preset === 'direccio' || e.preset === 'coordinacio' ? e.preset : null };
}

/** Lo que el permiso deja hacer, dicho junto a su nombre (no es el rol en la compañía). */
export type EditorAllows = 'edits' | 'edits_grants' | 'nothing';

export function editorAllows(e: ProjectEditor): EditorAllows {
  if (!e.edits) return 'nothing';
  return e.grants ? 'edits_grants' : 'edits';
}

/** Lo que se puede hacer con alguien de la lista: cambiar de paquete o quitarlo. */
export type EditorAction = { kind: 'set'; preset: EditorPreset } | { kind: 'remove' };

export function editorActions(e: ProjectEditor): EditorAction[] {
  if (!e.can_remove || e.via !== 'show') return [];
  const remove: EditorAction = { kind: 'remove' };
  // Un invitado no edita: sólo se le quita la fila que le quedó.
  if (!e.edits) return [remove];
  const term = editorTerm(e);
  const preset = term.kind === 'show' ? term.preset : null;
  const others = (['coordinacio', 'direccio'] as const).filter((p) => p !== preset);
  return [...others.map((p): EditorAction => ({ kind: 'set', preset: p })), remove];
}

/**
 * El pie del bloque: dar permiso, decir por qué no hay a quién (se da a
 * miembros del espacio y ya lo tienen todos), o nada si quien mira no concede.
 * Sin nadie a quien darlo, el admin va a Espacios y roles ('nobody'); quien
 * tiene Direcció sin administrar no puede invitar allí: se le dice que lo pida
 * a la administración ('ask').
 */
export type EditorsFoot = 'add' | 'nobody' | 'ask' | 'none';

export function editorsFoot(data: ProjectEditors | null | undefined): EditorsFoot {
  if (!data?.can_grant) return 'none';
  if (data.candidates.length > 0) return 'add';
  return data.editors.some((e) => e.is_me && e.via === 'space') ? 'nobody' : 'ask';
}
