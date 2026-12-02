import { describe, expect, it } from 'vitest';
import { cameraAim, cameraPose, horizonAt, iosAlphaOffset, project, visibleFov } from './sun-camera';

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
