/**
 * A form that opens under the edge of what is seen comes into view whole
 * (the hotel, a leg, «+ Voy» near the sheet's foot): the least scroll that
 * shows it, smooth unless motion is reduced. The sheet's fixed acts are out
 * of its scroll, so «nearest» never leaves it under them.
 * As a Svelte attachment: `{@attach reveal}` on the form.
 */
export function reveal(node: Element): void {
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // After the frame that lays it out (and after a first field took focus).
  requestAnimationFrame(() => node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still ? 'auto' : 'smooth' }));
}
