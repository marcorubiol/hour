import { describe, expect, it } from 'vitest';
import { difusionTargets } from './contact-import-difusion';

describe('difusionTargets (C3, ADR-263)', () => {
  it('una por organización, con su primer contacto importado; una persona sin casa, la suya', () => {
    const out = difusionTargets(
      [{ id: 'o1' }, { id: 'o2' }],
      [
        { person_id: 'p1', organization_id: 'o1' },
        { person_id: 'p2', organization_id: 'o1' },
        { person_id: 'p3', organization_id: 'o9' },
        { person_id: 'p4', organization_id: null },
      ],
    );
    expect(out).toEqual([
      { organization_id: 'o1', person_id: 'p1' },
      { organization_id: 'o2', person_id: null },
      { organization_id: 'o9', person_id: 'p3' },
      { organization_id: null, person_id: 'p4' },
    ]);
  });
});
