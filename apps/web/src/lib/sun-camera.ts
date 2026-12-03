/**
 * LOOKING AT THE SUN THROUGH THE CAMERA (217b, ADR-328): where the phone's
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

/** The compass's accuracy (degrees) past which a reading is not used. */
export const IOS_COMPASS_WORST = 40;
/** How much of the camera's look must be level for its heading to mean anything. */
export const UPRIGHT = 0.35;

/**
 * The iOS correction after one reading, smoothed (a tenth of the gap each
 * time). A reading only counts when the compass knows (`accuracy` 0..40°)
 * and the phone stands up: lying flat or looking at the ground, the camera's
 * heading is noise and the compass's is the top edge's, half a turn away.
 */
export function iosOffsetStep(
  prev: number | null,
  q: { alpha: number; beta: number; gamma: number; compassHeading: number; accuracy?: number | null },
): number | null {
  if (!(q.compassHeading >= 0)) return prev;
  if (q.accuracy != null && (q.accuracy < 0 || q.accuracy > IOS_COMPASS_WORST)) return prev;
  const [fx, fy] = cameraPose({ alpha: q.alpha, beta: q.beta, gamma: q.gamma }).forward;
  if (Math.hypot(fx, fy) <= UPRIGHT) return prev;
  const off = iosAlphaOffset(q);
  if (prev == null) return off;
  const d = ((off - prev + 540) % 360) - 180;
  return norm360(prev + d * 0.1);
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A step of the smoothing: `k` of the way from `prev` to `next`, then made
 * square again (Gram-Schmidt from the look). Averaged vectors shrink and
 * lean on each other; the arc drawn with them would stretch as one turns.
 */
export function blendPose(prev: CameraPose, next: CameraPose, k: number): CameraPose {
  const mix = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const forward = unit(mix(prev.forward, next.forward));
  const r = mix(prev.right, next.right);
  const right = unit([r[0] - dot(r, forward) * forward[0], r[1] - dot(r, forward) * forward[1], r[2] - dot(r, forward) * forward[2]]);
  // right × up = −forward (the device's x × y = z, and the camera looks along −z).
  return { forward, right, up: cross(right, forward) };
}

/** The fine adjustment: the whole pose turned `deg` clockwise about the vertical (the heading grows by `deg`). */
export function trimPose(pose: CameraPose, deg: number): CameraPose {
  if (!deg) return pose;
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  const turn = (v: V3): V3 => [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]];
  return { forward: turn(pose.forward), right: turn(pose.right), up: turn(pose.up) };
}

/**
 * Where a label goes beside a point drawn on the camera: above it (a finger
 * or the sun's disc below does not cover it), to its right, turned to its
 * left near the right edge, and under it when the top bar would hide it.
 * `textW`: the label's width in px, roughly.
 */
export function labelSpot(
  p: { x: number; y: number },
  view: { w: number; h: number; top: number; right?: number },
  textW: number,
  gap = 10,
): { x: number; y: number; anchor: 'start' | 'end' } {
  const right = p.x + gap + textW <= (view.right ?? view.w) - gap;
  const above = p.y - gap - 4 >= view.top + 12;
  return { x: right ? p.x + gap : p.x - gap, y: above ? p.y - gap - 4 : p.y + gap + 14, anchor: right ? 'start' : 'end' };
}

/** The part of the screen nothing covers: where a thing is «on screen». */
export interface ClearView {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * What the top bar and the foot leave free. The foot spans the screen under
 * the sky with the phone upright and takes height; with the phone lying down
 * it stands at the far side (narrower than the screen) and takes width.
 */
export function clearView(q: { w: number; h: number; top: number; foot: { w: number; h: number } }): ClearView {
  const aside = q.foot.w > 0 && q.foot.w < q.w - 1;
  return { left: 0, top: q.top, right: aside ? q.w - q.foot.w : q.w, bottom: aside ? q.h : q.h - q.foot.h };
}

export const inClear = (p: { x: number; y: number }, c: ClearView) => p.x >= c.left && p.x <= c.right && p.y >= c.top && p.y <= c.bottom;

export type CameraGuide = 'see' | 'left' | 'right' | 'up' | 'down';

/**
 * What the camera's one sentence says: the sun is in the clear, or which way
 * to move the phone to bring it there. The screen decides, not a fixed
 * angle: a sun already within the width (10° off with a field of 40°) asks
 * to raise or lower the phone, not to turn; one off to a side says which
 * side. Behind the camera (`spot` null) the compass decides: `turn` is the
 * way from where the camera looks to the sun (`turnBetween`, negative to
 * the left), `lift` the sun's height over the camera's tilt.
 */
export function cameraGuide(q: { spot: { x: number; y: number } | null; clear: ClearView; turn: number; lift: number; fovH: number }): CameraGuide {
  const { spot, clear } = q;
  if (spot) {
    if (spot.x < clear.left) return 'left';
    if (spot.x > clear.right) return 'right';
    return spot.y < clear.top ? 'up' : spot.y > clear.bottom ? 'down' : 'see';
  }
  if (Math.abs(q.turn) > q.fovH / 2) return q.turn < 0 ? 'left' : 'right';
  return q.lift >= 0 ? 'up' : 'down';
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
