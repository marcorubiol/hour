/**
 * BAJO LA CABECERA FIJA (ADR-344): la ficha de una función que es hoy deja su
 * cabecera entera arriba mientras el día se desplaza; lo que se le pide ver
 * (la parada de ahora al abrir, una puerta tocada) queda justo debajo de ella,
 * no tapado. Desplaza el contenedor con scroll más cercano a `el`.
 */
export function revealUnderHead(el: HTMLElement, smooth = false): void {
  let sc: HTMLElement | null = el.parentElement;
  while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
  if (!sc) return;
  const head = el.closest('.ficha')?.querySelector<HTMLElement>('.ficha__pin');
  const top = head ? head.getBoundingClientRect().bottom : sc.getBoundingClientRect().top;
  sc.scrollTo({ top: sc.scrollTop + el.getBoundingClientRect().top - top, behavior: smooth ? 'smooth' : 'instant' });
}
