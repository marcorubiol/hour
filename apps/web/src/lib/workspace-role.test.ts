import { describe, expect, test } from 'vitest';
import {
  homeWorkspace,
  importSpaces,
  isGuestIn,
  settingsSectionsFor,
  settingsWorkspace,
  spaceWriteWorkspaces,
  taskWorkspaces,
  withMyRole,
  writesSpaceIn,
  writesTasksIn,
  type WorkspaceRole,
} from './workspace-role';

const ws = (id: string, my_role?: WorkspaceRole | null) => ({ id, slug: id, my_role });

// The technician of one night: guest of the company's space, owner of the
// personal space signup made for them.
const COMPANY = ws('muk-cia', 'guest');
const OWN = ws('mine', 'owner');

describe('a guest of a bolo writes nothing of the space', () => {
  test('no task, no availability, no project, no feed', () => {
    expect(isGuestIn(COMPANY)).toBe(true);
    expect(writesTasksIn(COMPANY)).toBe(false);
    expect(writesSpaceIn(COMPANY)).toBe(false);
  });

  test('a viewer writes tasks but makes no project; a member does both', () => {
    expect(writesTasksIn(ws('a', 'viewer'))).toBe(true);
    expect(writesSpaceIn(ws('a', 'viewer'))).toBe(false);
    expect(writesTasksIn(ws('a', 'member'))).toBe(true);
    expect(writesSpaceIn(ws('a', 'member'))).toBe(true);
  });

  test('only an explicit role narrows: unknown reads as able', () => {
    expect(isGuestIn(ws('a'))).toBe(false);
    expect(writesTasksIn(ws('a'))).toBe(true);
    expect(writesSpaceIn(ws('a', null))).toBe(true);
    expect(isGuestIn(null)).toBe(false);
  });
});

describe('a door points at a space that takes it, never at the first one', () => {
  test('the company first in the list: the task goes to their own space', () => {
    expect(taskWorkspaces([COMPANY, OWN]).map((w) => w.id)).toEqual(['mine']);
    expect(spaceWriteWorkspaces([COMPANY, OWN]).map((w) => w.id)).toEqual(['mine']);
  });

  test('only the company on screen: no door at all', () => {
    expect(taskWorkspaces([COMPANY])).toEqual([]);
    expect(spaceWriteWorkspaces([COMPANY])).toEqual([]);
  });

  test('settings without a space in the URL: their own, else the first', () => {
    expect(homeWorkspace([COMPANY, OWN])?.id).toBe('mine');
    expect(homeWorkspace([COMPANY])?.id).toBe('muk-cia');
    expect(homeWorkspace([])).toBeUndefined();
  });
});

describe('settingsWorkspace: the company, not the personal space', () => {
  const own = { id: 'own', kind: 'personal' as const, my_role: 'owner' as const };
  const cia = { id: 'cia', kind: 'team' as const, my_role: 'admin' as const };
  const band = { id: 'band', kind: 'team' as const, my_role: 'member' as const };
  const guest = { id: 'guest', kind: 'team' as const, my_role: 'guest' as const };
  const all = [own, cia, band, guest];
  test('the one in scope, else the last company, else the first company, else their own', () => {
    expect(settingsWorkspace(all, [own], 'band')?.id).toBe('own');
    expect(settingsWorkspace(all, all, 'band')?.id).toBe('band');
    expect(settingsWorkspace(all, all, null)?.id).toBe('cia');
    expect(settingsWorkspace(all, [guest], null)?.id).toBe('cia');
    expect(settingsWorkspace([own, guest], [own, guest], 'guest')?.id).toBe('own');
  });
  test('a space with shows is a company even when written personal (S10)', () => {
    const demo = { id: 'demo', kind: 'personal' as const, my_role: 'owner' as const };
    expect(settingsWorkspace([own, demo], [own, demo], null)?.id).toBe('own');
    expect(settingsWorkspace([own, demo], [own, demo], null, new Set(['demo']))?.id).toBe('demo');
  });
});

describe('settings in a space they are a guest of', () => {
  const ALL = ['profile', 'workspaces', 'space', 'lenses'] as const;
  test('only the profile', () => {
    expect(settingsSectionsFor(COMPANY, ALL, ['profile'])).toEqual(['profile']);
  });
  test('anyone else, every section', () => {
    expect(settingsSectionsFor(OWN, ALL, ['profile'])).toEqual([...ALL]);
    expect(settingsSectionsFor(undefined, ALL, ['profile'])).toEqual([...ALL]);
  });
});

describe('withMyRole: the caller\'s own membership rows on each workspace', () => {
  test('a role where there is a row, null where there is none', () => {
    const items = withMyRole(
      [{ id: 'muk-cia' }, { id: 'mine' }, { id: 'other' }],
      [
        { workspace_id: 'muk-cia', workspace_role: 'guest' },
        { workspace_id: 'mine', workspace_role: 'owner' },
      ],
    );
    expect(items.map((w) => w.my_role)).toEqual(['guest', 'owner', null]);
  });

  test('the package and «lo mío / todo» ride along; absent reads as null (ADR-151)', () => {
    const items = withMyRole(
      [{ id: 'muk-cia' }, { id: 'mine' }],
      [
        { workspace_id: 'muk-cia', workspace_role: 'member', preset: 'equip', view_scope: 'all', planner_view: 'board' },
        { workspace_id: 'mine', workspace_role: 'owner' },
      ],
    );
    expect(items.map((w) => [w.my_preset, w.view_scope, w.planner_view])).toEqual([
      ['equip', 'all', 'board'],
      [null, null, null],
    ]);
  });
});

describe('importSpaces (H4, 28-11)', () => {
  const spaces = [
    { id: 'me', kind: 'personal' as const },
    { id: 'cia', kind: 'team' as const },
    { id: 'other', kind: 'team' as const },
  ];
  test('sin alcance, un espacio de equipo antes que el personal', () => {
    expect(importSpaces(spaces, null)).toEqual(['cia', 'other', 'me']);
  });
  test('sin alcance, el que tiene espectáculos antes que uno vacío, aunque los dos sean personales (Neon B2)', () => {
    const two = [
      { id: 'me', kind: 'personal' as const },
      { id: 'cia', kind: 'personal' as const },
    ];
    expect(importSpaces(two, null, new Set(['cia']))).toEqual(['cia', 'me']);
    expect(importSpaces(spaces, null, new Set(['other']))).toEqual(['other', 'cia', 'me']);
  });
  test('el espacio del alcance va primero, también el personal', () => {
    expect(importSpaces(spaces, 'other')).toEqual(['other', 'cia', 'me']);
    expect(importSpaces(spaces, 'me')).toEqual(['me', 'cia', 'other']);
    expect(importSpaces(spaces, 'gone')).toEqual(['cia', 'other', 'me']);
  });
});
