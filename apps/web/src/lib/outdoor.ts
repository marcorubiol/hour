/**
 * «Al aire libre» (217, ADR-328): the one rule. The show says it
 * (`project.outdoor`, by default no); a performance may say otherwise
 * (`performance.outdoor`, null = as its show): the street show that comes
 * into a hall in winter, the hall show that goes out to the square one night.
 * The sun view (217) and the weather (216) both ask here, never the columns.
 */
export function isOutdoor(
  performance: { outdoor?: boolean | null } | null | undefined,
  project: { outdoor?: boolean | null } | null | undefined,
): boolean {
  return performance?.outdoor ?? project?.outdoor ?? false;
}

/**
 * What a performance writes when its switch is set: null when it says what
 * its show says (it follows the show again), else the exception.
 */
export function outdoorPatch(want: boolean, project: { outdoor?: boolean | null } | null | undefined): boolean | null {
  return want === (project?.outdoor ?? false) ? null : want;
}
