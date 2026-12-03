import { describe, expect, it } from 'vitest';
import { blendPose, cameraAim, cameraGuide, cameraPose, clearView, horizonAt, inClear, iosAlphaOffset, iosOffsetStep, labelSpot, project, trimPose, visibleFov } from './sun-camera';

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

  it('turns it to the left before a foot at the side', () => {
    expect(labelSpot({ x: 480, y: 200 }, { w: 844, h: 390, top: 52, right: 524 }, 60).anchor).toBe('end');
    expect(labelSpot({ x: 300, y: 200 }, { w: 844, h: 390, top: 52, right: 524 }, 60).anchor).toBe('start');
  });

  it('puts it below under the top bar', () => {
    expect(labelSpot({ x: 100, y: 70 }, view, 80).y).toBe(94);
  });
});

describe('clearView and cameraGuide', () => {
  const pose = cameraPose({ alpha: 0, beta: 90, gamma: 0 });
  const upright = clearView({ w: 400, h: 800, top: 60, foot: { w: 400, h: 220 } });
  const guide = (azimuth: number, altitude: number, clear = upright, v = view) =>
    cameraGuide({ spot: project({ azimuth, altitude }, pose, v), clear, turn: azimuth > 180 ? azimuth - 360 : azimuth, lift: altitude, fovH: v.fovH });

  it('takes the foot’s height with the phone upright and its width with the phone lying down', () => {
    expect(upright).toEqual({ left: 0, top: 60, right: 400, bottom: 580 });
    expect(clearView({ w: 844, h: 390, top: 52, foot: { w: 320, h: 338 } })).toEqual({ left: 0, top: 52, right: 524, bottom: 390 });
    // Not measured yet: the whole screen under the top bar.
    expect(clearView({ w: 400, h: 800, top: 60, foot: { w: 0, h: 0 } })).toEqual({ left: 0, top: 60, right: 400, bottom: 800 });
  });

  it('sees a sun in the clear', () => {
    expect(guide(0, 0)).toBe('see');
    expect(guide(8, 10)).toBe('see');
  });

  // The old rule asked to turn past 10° of bearing, with the sun inside a field of 40°.
  it('asks to raise the phone, not to turn, for a sun within the width', () => {
    expect(guide(15, 40)).toBe('up');
    expect(guide(345, 40)).toBe('up');
    expect(guide(12, -40, upright)).toBe('down');
  });

  it('says which way to turn for a sun off to a side', () => {
    expect(guide(60, 10)).toBe('right');
    expect(guide(300, 10)).toBe('left');
  });

  it('lets the compass decide for a sun behind the camera', () => {
    expect(project({ azimuth: 150, altitude: 10 }, pose, view)).toBeNull();
    expect(guide(150, 10)).toBe('right');
    expect(guide(210, 10)).toBe('left');
    // Looking at the ground with the sun ahead and overhead: nothing to turn.
    const down = cameraPose({ alpha: 0, beta: 20, gamma: 0 });
    expect(project({ azimuth: 0, altitude: 60 }, down, view)).toBeNull();
    expect(cameraGuide({ spot: null, clear: upright, turn: 0, lift: 130, fovH: 40 })).toBe('up');
  });

  it('does not see a sun under the top bar or the foot', () => {
    // Level and dead ahead it falls at mid-height: under a foot that reaches past it.
    const tall = clearView({ w: 400, h: 800, top: 60, foot: { w: 400, h: 420 } });
    expect(guide(0, 0, tall)).toBe('down');
    const spot = project({ azimuth: 0, altitude: 33 }, pose, view)!;
    expect(spot.y).toBeLessThan(60);
    expect(inClear(spot, upright)).toBe(false);
    expect(guide(0, 33)).toBe('up');
  });

  it('counts the foot at the side as off screen with the phone lying down', () => {
    const wide = { w: 844, h: 390, fovH: 65, fovV: 33 };
    const lying = clearView({ w: 844, h: 390, top: 52, foot: { w: 320, h: 338 } });
    const spot = project({ azimuth: 20, altitude: 0 }, pose, wide)!;
    expect(spot.x).toBeGreaterThan(lying.right);
    expect(spot.x).toBeLessThan(844);
    expect(guide(20, 0, lying, wide)).toBe('right');
    expect(guide(350, 0, lying, wide)).toBe('see');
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
