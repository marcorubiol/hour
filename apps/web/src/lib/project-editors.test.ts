import { describe, expect, it } from 'vitest';
import {
  canAddEditor,
  canEditShow,
  editorActions,
  editorTerm,
  type ProjectEditor,
  type ProjectEditors,
} from './project-editors';

const editor = (over: Partial<ProjectEditor> = {}): ProjectEditor => ({
  user_id: 'u1',
  person_id: null,
  name: 'Laia',
  via: 'show',
  workspace_role: 'member',
  preset: 'coordinacio',
  is_me: false,
  can_remove: true,
  ...over,
});

const data = (over: Partial<ProjectEditors> = {}): ProjectEditors => ({
  project_id: 'p1',
  can_edit: false,
  can_grant: false,
  editors: [],
  candidates: [],
  ...over,
});

describe('project editors (227, ADR-334)', () => {
  it('edits only when the database says so; loading or an error is no', () => {
    expect(canEditShow(undefined)).toBe(false);
    expect(canEditShow(null)).toBe(false);
    expect(canEditShow(data())).toBe(false);
    expect(canEditShow(data({ can_edit: true }))).toBe(true);
  });

  it('an owner or admin is named by their role in the space', () => {
    expect(editorTerm(editor({ via: 'space', workspace_role: 'owner', preset: null }))).toEqual({ kind: 'space', role: 'owner' });
    expect(editorTerm(editor({ via: 'space', workspace_role: 'admin', preset: 'direccio' }))).toEqual({ kind: 'space', role: 'admin' });
  });

  it('who edits by the show is named by its package', () => {
    expect(editorTerm(editor({ preset: 'direccio' }))).toEqual({ kind: 'show', preset: 'direccio' });
    expect(editorTerm(editor({ preset: 'coordinacio' }))).toEqual({ kind: 'show', preset: 'coordinacio' });
    // A hand-made package (facets changed by hand) has no name to show.
    expect(editorTerm(editor({ preset: null }))).toEqual({ kind: 'show', preset: null });
  });

  it('offers the other package and removing, only when the database lets', () => {
    expect(editorActions(editor({ preset: 'coordinacio' }))).toEqual([{ kind: 'set', preset: 'direccio' }, { kind: 'remove' }]);
    expect(editorActions(editor({ preset: 'direccio' }))).toEqual([{ kind: 'set', preset: 'coordinacio' }, { kind: 'remove' }]);
    expect(editorActions(editor({ can_remove: false }))).toEqual([]);
    expect(editorActions(editor({ via: 'space', workspace_role: 'admin', can_remove: true }))).toEqual([]);
  });

  it('adding needs the right to grant and someone left to give it to', () => {
    expect(canAddEditor(undefined)).toBe(false);
    expect(canAddEditor(data({ can_grant: true }))).toBe(false);
    expect(canAddEditor(data({ candidates: [{ user_id: 'u2', person_id: null, name: 'Pau', preset: null }] }))).toBe(false);
    expect(
      canAddEditor(data({ can_grant: true, candidates: [{ user_id: 'u2', person_id: null, name: 'Pau', preset: null }] })),
    ).toBe(true);
  });
});
