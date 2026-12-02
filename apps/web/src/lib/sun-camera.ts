/**
 * LOOKING AT THE SUN THROUGH THE CAMERA (217b, ADR-325): where the phone's
 * rear camera points, from the device's orientation, and where a point of
 * the sky (the sun's arc) falls on the screen. Pure; the component feeds it
 * `deviceorientation` and draws.
 *
 * Frames (W3C DeviceOrientation): the earth's is x east, y north, z up; the
 * device's is x to the screen's right, y to its top, z out of the screen.
 * The device's rotation is R = Rz(alpha) · Rx(beta) · Ry(gamma). The rear
 * camera looks along the device's −z.
 */

import type { SunPoint } from '$lib/sun';

type V3 = [number, number, number];

const RAD = Math.PI / 180;
const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

/** Columns of R: where the device's x, y and z axes point on earth. */
function axes(alpha: number, beta: number, gamma: number): { x: V3; y: V3; z: V3 } {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  return {
    x: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    y: [-sa * cb, ca * cb, sb],
    z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  };
}

export interface CameraPose {
  /** Where the camera looks on earth (unit vector, x east, y north, z up). */
  forward: V3;
  /** The screen's right and up as they stand, on earth. */
  right: V3;
  up: V3;
}

/**
 * The camera's pose from an orientation event. `alpha` must be absolute
 * (from north): Android's `deviceorientationabsolute`, or iOS's relative
 * alpha corrected with `headingOffset`. `screenAngle` is
 * `screen.orientation.angle` (90 when the phone lies on its left side).
 * `trim`: the person's fine adjustment, degrees added to the heading.
 */
export function cameraPose(q: { alpha: number; beta: number; gamma: number; screenAngle?: number; trim?: number }): CameraPose {
  const { x, y, z } = axes(q.alpha + (q.trim ? -q.trim : 0), q.beta, q.gamma);
  const t = (q.screenAngle ?? 0) * RAD;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const mix = (u: V3, v: V3, a: number, b: number): V3 => [u[0] * a + v[0] * b, u[1] * a + v[1] * b, u[2] * a + v[2] * b];
  return { forward: [-z[0], -z[1], -z[2]], right: mix(x, y, c, -s), up: mix(x, y, s, c) };
}

/** The camera's compass heading (where it looks, clockwise from north) and its tilt above the horizon. */
export function cameraAim(pose: CameraPose): { heading: number; pitch: number } {
  const [fx, fy, fz] = pose.forward;
  return { heading: norm360(Math.atan2(fx, fy) / RAD), pitch: Math.asin(Math.max(-1, Math.min(1, fz))) / RAD };
}

/**
 * iOS gives a relative alpha and, apart, `webkitCompassHeading` (where the
 * rear camera looks, from magnetic north, when the phone stands up). The
 * correction to add to that alpha so the pose is absolute.
 */
export function iosAlphaOffset(q: { alpha: number; beta: number; gamma: number; compassHeading: number }): number {
  const { heading } = cameraAim(cameraPose({ alpha: q.alpha, beta: q.beta, gamma: q.gamma }));
  // A larger alpha turns the camera to the west (counter-clockwise): heading falls.
  return norm360(heading - q.compassHeading);
}

/**
 * The visible field of view of a camera shown with `object-fit: cover`.
 * `longFov`: the sensor's field along its long side (a phone's main camera,
 * about 65°). Returns horizontal and vertical degrees of what the screen shows.
 */
export function visibleFov(q: { longFov?: number; videoW: number; videoH: number; screenW: number; screenH: number }): { h: number; v: number } {
  const long = (q.longFov ?? DEFAULT_LONG_FOV) * RAD;
  const vw = q.videoW > 0 ? q.videoW : q.screenW;
  const vh = q.videoH > 0 ? q.videoH : q.screenH;
  const tanLong = Math.tan(long / 2);
  const tanW = vw >= vh ? tanLong : (tanLong * vw) / vh;
  const tanH = vh >= vw ? tanLong : (tanLong * vh) / vw;
  const scale = Math.max(q.screenW / vw, q.screenH / vh);
  const fw = q.screenW / (vw * scale);
  const fh = q.screenH / (vh * scale);
  return { h: (2 * Math.atan(tanW * fw)) / RAD, v: (2 * Math.atan(tanH * fh)) / RAD };
}

export const DEFAULT_LONG_FOV = 65;

/** A point of the sky as a vector on earth (x east, y north, z up). */
export function skyVector(p: SunPoint): V3 {
  const [az, alt] = [p.azimuth * RAD, p.altitude * RAD];
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

/**
 * Where a point of the sky falls on the screen (pixels from the top left),
 * or null when it is behind the camera. Off-screen points come back too
 * (outside 0..w, 0..h): the arc is drawn through the edge.
 */
export function project(p: SunPoint, pose: CameraPose, view: { w: number; h: number; fovH: number; fovV: number }): { x: number; y: number } | null {
  const s = skyVector(p);
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const zc = dot(s, pose.forward);
  if (zc <= 0.05) return null;
  const xc = dot(s, pose.right) / zc;
  const yc = dot(s, pose.up) / zc;
  return {
    x: view.w / 2 + (xc * (view.w / 2)) / Math.tan((view.fovH * RAD) / 2),
    y: view.h / 2 - (yc * (view.h / 2)) / Math.tan((view.fovV * RAD) / 2),
  };
}

/** The horizon's line through the screen (two points), for drawing it. */
export function horizonAt(pose: CameraPose, view: { w: number; h: number; fovH: number; fovV: number }): Array<{ x: number; y: number }> {
  const { heading } = cameraAim(pose);
  const out: Array<{ x: number; y: number }> = [];
  for (const d of [-60, -30, 0, 30, 60]) {
    const pt = project({ azimuth: heading + d, altitude: 0 }, pose, view);
    if (pt) out.push(pt);
  }
  return out;
}
