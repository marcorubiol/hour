import { describe, expect, it } from 'vitest';
import { addDifusion, difusionBatch, difusionTargets } from './contact-import-difusion';

describe('difusionTargets (C3, ADR-266)', () => {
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

describe('difusionBatch (revisión de C3)', () => {
  it('de 200 en 200, y dice desde dónde sigue', () => {
    const xs = Array.from({ length: 450 }, (_, i) => i);
    expect(difusionBatch(xs, 0)).toMatchObject({ next: 200 });
    expect(difusionBatch(xs, 400)).toEqual({ batch: xs.slice(400), next: null });
    expect(addDifusion({ opened: 1, existing: 2, failed: 0 }, { opened: 3, existing: 0, failed: 1 })).toEqual({ opened: 4, existing: 2, failed: 1 });
  });
});
