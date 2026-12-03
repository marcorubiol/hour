import { describe, expect, it } from 'vitest';
import { blendPose, cameraAim, cameraPose, horizonAt, iosAlphaOffset, iosOffsetStep, labelSpot, project, trimPose, visibleFov } from './sun-camera';

const view = { w: 400, h: 800, fovH: 40, fovV: 70 };

describe('cameraPose', () => {
  it('looks north and level with the phone upright and alpha 0', () => {
    const aim = cameraAim(cameraPose({ alpha: 0, beta: 90, gamma: 0 }));
    expect(aim.heading).toBeCloseTo(0, 6);
    expect(aim.pitch).toBeCloseTo(0, 6);
  });

  it('turns west as alpha grows (counter-clockwise)', () => {
    expect(cameraAim(cameraPose({ alpha: 90, beta: 90, gamma: 0 })).heading).toBeCloseTo(270, 6);
    expect(cameraAim(cameraPose({ alpha: 270, beta: 90, gamma: 0 })).heading).toBeCloseTo(90, 6);
  });

  it('looks down when the phone lies flat, and up when tilted back', () => {
    expect(cameraAim(cameraPose({ alpha: 0, beta: 0, gamma: 0 })).pitch).toBeCloseTo(-90, 6);
    expect(cameraAim(cameraPose({ alpha: 0, beta: 120, gamma: 0 })).pitch).toBeCloseTo(30, 6);
  });

  it('adds the fine adjustment to the heading', () => {
    expect(cameraAim(cameraPose({ alpha: 0, beta: 90, gamma: 0, trim: 5 })).heading).toBeCloseTo(5, 6);
  });

  it('keeps the screen’s up pointing to the sky in landscape', () => {
    // Phone on its left side: the device's right edge points up.
    const pose = cameraPose({ alpha: 0, beta: 0, gamma: -90, screenAngle: 90 });
    expect(pose.up[2]).toBeCloseTo(1, 6);
    expect(cameraAim(pose).pitch).toBeCloseTo(0, 6);
  });
});

describe('iosAlphaOffset', () => {
  it('turns a relative alpha into the compass’s heading', () => {
    const rel = { alpha: 37, beta: 90, gamma: 0 };
    const off = iosAlphaOffset({ ...rel, compassHeading: 200 });
    expect(cameraAim(cameraPose({ ...rel, alpha: rel.alpha + off })).heading).toBeCloseTo(200, 6);
  });
});

describe('iosOffsetStep', () => {
  const upright = { alpha: 37, beta: 90, gamma: 0, compassHeading: 200 };

  it('takes the first good reading whole, then a tenth of each gap', () => {
    const off = iosOffsetStep(null, upright)!;
    expect(off).toBeCloseTo(iosAlphaOffset(upright), 6);
    expect(iosOffsetStep(off, { ...upright, compassHeading: 210 })).toBeCloseTo((off - 1 + 360) % 360, 6);
  });

  it('ignores the phone lying flat or looking at the ground', () => {
    expect(iosOffsetStep(12, { alpha: 37, beta: 0, gamma: 0, compassHeading: 20 })).toBe(12);
    expect(iosOffsetStep(12, { alpha: 37, beta: -10, gamma: 175, compassHeading: 20 })).toBe(12);
    expect(iosOffsetStep(null, { alpha: 37, beta: 5, gamma: 0, compassHeading: 20 })).toBeNull();
  });

  it('ignores a compass that does not know (accuracy −1 or past 40°)', () => {
    expect(iosOffsetStep(12, { ...upright, accuracy: -1 })).toBe(12);
    expect(iosOffsetStep(12, { ...upright, accuracy: 55 })).toBe(12);
    expect(iosOffsetStep(null, { ...upright, accuracy: 15 })).not.toBeNull();
  });
});

describe('blendPose and trimPose', () => {
  const len = (v: number[]) => Math.hypot(v[0], v[1], v[2]);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  it('keeps the pose square while it smooths a turn', () => {
    const a = cameraPose({ alpha: 0, beta: 90, gamma: 0 });
    const b = cameraPose({ alpha: 170, beta: 100, gamma: 10 });
    const m = blendPose(a, b, 0.3);
    for (const v of [m.forward, m.right, m.up]) expect(len(v)).toBeCloseTo(1, 9);
    expect(dot(m.forward, m.right)).toBeCloseTo(0, 9);
    expect(dot(m.forward, m.up)).toBeCloseTo(0, 9);
    expect(dot(m.right, m.up)).toBeCloseTo(0, 9);
  });

  it('keeps the screen’s up up (the same hand as the device)', () => {
    const a = cameraPose({ alpha: 0, beta: 90, gamma: 0 });
    const m = blendPose(a, a, 0.3);
    expect(m.up[2]).toBeCloseTo(1, 9);
    expect(m.right[0]).toBeCloseTo(1, 9);
  });

  it('turns the whole pose by the fine adjustment, as the alpha did', () => {
    const base = { alpha: 30, beta: 100, gamma: 5 };
    const trimmed = trimPose(cameraPose(base), 7);
    const viaAlpha = cameraPose({ ...base, trim: 7 });
    for (const k of ['forward', 'right', 'up'] as const) for (let i = 0; i < 3; i++) expect(trimmed[k][i]).toBeCloseTo(viaAlpha[k][i], 9);
  });
});

describe('labelSpot', () => {
  const view = { w: 390, h: 844, top: 60 };

  it('puts a label above and to the right', () => {
    expect(labelSpot({ x: 100, y: 400 }, view, 80)).toEqual({ x: 110, y: 386, anchor: 'start' });
  });

  it('turns it to the left near the right edge', () => {
    expect(labelSpot({ x: 360, y: 400 }, view, 80)).toMatchObject({ x: 350, anchor: 'end' });
  });

  it('puts it below under the top bar', () => {
    expect(labelSpot({ x: 100, y: 70 }, view, 80).y).toBe(94);
  });
});

describe('project', () => {
  const north = cameraPose({ alpha: 0, beta: 90, gamma: 0 });

  it('puts what is straight ahead in the middle', () => {
    const p = project({ azimuth: 0, altitude: 0 }, north, view)!;
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(400);
  });

  it('puts the east to the right and the sky up', () => {
    const p = project({ azimuth: 20, altitude: 0 }, north, view)!;
    expect(p.x).toBeCloseTo(400);
    const q = project({ azimuth: 0, altitude: 35 }, north, view)!;
    expect(q.y).toBeCloseTo(0);
  });

  it('drops what is behind the camera', () => {
    expect(project({ azimuth: 180, altitude: 10 }, north, view)).toBeNull();
  });

  it('draws the horizon across the middle when the phone stands level', () => {
    const line = horizonAt(north, view);
    expect(line.length).toBeGreaterThan(1);
    for (const p of line) expect(p.y).toBeCloseTo(400);
  });
});

describe('visibleFov', () => {
  it('gives the long side’s field along a landscape video shown whole', () => {
    const f = visibleFov({ longFov: 65, videoW: 1600, videoH: 1200, screenW: 1600, screenH: 1200 });
    expect(f.h).toBeCloseTo(65, 6);
    expect(f.v).toBeLessThan(65);
  });

  it('narrows the width a portrait screen crops from a landscape video', () => {
    const f = visibleFov({ longFov: 65, videoW: 1600, videoH: 1200, screenW: 390, screenH: 844 });
    // Cover scales the 1200 px height to 844: the 390 px width shows a quarter-ish of the 1600.
    expect(f.v).toBeCloseTo((2 * Math.atan(Math.tan((65 * Math.PI) / 360) * 0.75) * 180) / Math.PI, 4);
    expect(f.h).toBeLessThan(f.v);
  });
});
