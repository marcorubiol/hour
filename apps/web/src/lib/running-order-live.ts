/**
 * What the running order needs to write (the live doc): Yjs, its provider
 * and the doc's schedule. One module so `RunningOrder` asks for them in one
 * piece, the first time a hand comes near the order, and not with the
 * record (30-11: ~93 kB on every record with a running order).
 */
export { openCollabDoc } from './collab-doc';
export { readSchedule, scheduleArray, writeSchedule } from './schedule-doc';
