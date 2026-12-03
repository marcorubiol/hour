import { describe, expect, it } from 'vitest';
import {
  canEditShow,
  editorActions,
  editorAllows,
  editorsFoot,
  editorTerm,
  showsEditors,
  touchesMe,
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
  edits: true,
  grants: false,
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

describe('project editors (229, ADR-334)', () => {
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

  it('says what the permission lets do, not a role: edits, edits and grants, or nothing for a guest', () => {
    expect(editorAllows(editor())).toBe('edits');
    expect(editorAllows(editor({ preset: 'direccio', grants: true }))).toBe('edits_grants');
    expect(editorAllows(editor({ via: 'space', workspace_role: 'owner', preset: null, grants: true }))).toBe('edits_grants');
    expect(editorAllows(editor({ workspace_role: 'guest', edits: false }))).toBe('nothing');
  });

  it('offers the other package and removing, only when the database lets', () => {
    expect(editorActions(editor({ preset: 'coordinacio' }))).toEqual([{ kind: 'set', preset: 'direccio' }, { kind: 'remove' }]);
    expect(editorActions(editor({ preset: 'direccio' }))).toEqual([{ kind: 'set', preset: 'coordinacio' }, { kind: 'remove' }]);
    expect(editorActions(editor({ can_remove: false }))).toEqual([]);
    expect(editorActions(editor({ via: 'space', workspace_role: 'admin', can_remove: true }))).toEqual([]);
  });

  it('a hand-made package can become either one; a guest can only be taken off (Neon 13, 2)', () => {
    expect(editorActions(editor({ preset: null }))).toEqual([
      { kind: 'set', preset: 'coordinacio' },
      { kind: 'set', preset: 'direccio' },
      { kind: 'remove' },
    ]);
    expect(editorActions(editor({ workspace_role: 'guest', edits: false }))).toEqual([{ kind: 'remove' }]);
  });

  it('the foot: give permission, say why there is nobody to give it to, or nothing (Neon 13)', () => {
    const pau = { user_id: 'u2', person_id: null, name: 'Pau', preset: null };
    expect(editorsFoot(undefined)).toBe('none');
    expect(editorsFoot(data({ candidates: [pau] }))).toBe('none');
    const admin = editor({ via: 'space', workspace_role: 'owner', preset: null, is_me: true });
    expect(editorsFoot(data({ can_grant: true, editors: [admin] }))).toBe('nobody');
    expect(editorsFoot(data({ can_grant: true, candidates: [pau] }))).toBe('add');
  });

  it('Direcció who is not an admin is told to ask the administration, without the link (Neon v2)', () => {
    const me = editor({ preset: 'direccio', grants: true, is_me: true });
    const owner = editor({ user_id: 'u0', via: 'space', workspace_role: 'owner', preset: null });
    expect(editorsFoot(data({ can_grant: true, editors: [owner, me] }))).toBe('ask');
  });

  it('the block waits for the list: the fallback before the migration is not drawn (Neon v2)', () => {
    expect(showsEditors(undefined)).toBe(false);
    expect(showsEditors(data({ can_edit: true, pending: true }))).toBe(false);
    expect(showsEditors(data({ editors: [editor()] }))).toBe(true);
  });

  it('a change to oneself also refreshes what says can_edit (Neon v2)', () => {
    const d = data({ editors: [editor({ user_id: 'me', is_me: true }), editor({ user_id: 'u2' })] });
    expect(touchesMe(d, 'me')).toBe(true);
    expect(touchesMe(d, 'u2')).toBe(false);
  });
});
