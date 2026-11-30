/**
 * La hoja: abrir, sustituir, cerrar (ADR-300, sobre ADR-139 p1 A). El
 * vocabulario puro es `$lib/peek`; dónde se queda la hoja al soltarla,
 * `$lib/sheet`; el marco, `components/peek/Peek.svelte`.
 *
 * DOS NIVELES. Nivel 1 es la lente; nivel 2, la ficha de una cosa en la
 * hoja. Abrir desde la lente empuja una entrada superficial (no corre
 * ningún load, la lente conserva su estado y su scroll) y `page.state`
 * cuenta cuántas lleva (`peekDepth`). Abrir otra cosa desde dentro de la
 * hoja empuja una más con el nombre de la anterior (`peekBack`, la pastilla
 * «‹ …»); una tercera SUSTITUYE a la segunda, nunca apila (tope 2). Cerrar
 * (×, velo, Esc, deslizar) vuelve siempre a la lente de un gesto:
 * `history.go(-profundidad)`. El atrás del sistema da un paso: de la segunda
 * a la primera, de la primera a la lente.
 *
 * Una hoja que llegó con la dirección (un enlace pegado, una recarga) no
 * tiene entradas debajo: cerrar reescribe la dirección sin ella, también
 * cuando desde ella se abrió otra.
 *
 * LA HOJA NACE DE LO TOCADO. `openPeek(t, { from })` con el elemento que se
 * tocó (una tarjeta, una fila) lo hace crecer hasta la hoja con View
 * Transitions: el nombre `ficha` lo lleva el elemento antes y la hoja
 * después, nunca los dos a la vez; mientras la hoja está abierta el
 * elemento se «levanta» (`data-peek-lifted`, no se dibuja dos veces) y al
 * cerrar la hoja vuelve a él. Sin soporte, o sin `from`, la hoja sube con su
 * `transform`; con movimiento reducido, aparece.
 *
 * La ruta superficial nunca mueve `page.url` (tests/scope-url.spec.ts): la
 * verdad es `location.href`, que se relee cuando cambia `page.state` o
 * `page.url`.
 */

import { goto, pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { tick } from 'svelte';
import { MOBILE_QUERY } from './breakpoints';
import { PEEK_PARAM, focusBackTarget, formatPeek, fullHref, opensInSheet, parsePeek, samePeek, withPeek, type PeekTarget } from './peek';

/** Nunca más de dos fichas en la historia de la hoja: la tercera sustituye a la segunda. */
export const PEEK_MAX_DEPTH = 2;
/** El nombre temporal del elemento compartido: lo tocado antes, la hoja después. */
const MORPH = 'ficha';
const LIFTED = 'data-peek-lifted';

type PeekState = App.PageState & { peekDepth?: number; peekBack?: string };

function depthOf(state: unknown): number {
  const d = (state as PeekState | undefined)?.peekDepth;
  return typeof d === 'number' && d > 0 ? d : 0;
}

export interface OpenPeekOptions {
  /** Lo que se tocó: crece hasta la hoja y la hoja vuelve a él al cerrar. */
  from?: Element | null;
  /** Desde dentro de la hoja, el nombre de la pastilla de vuelta («sáb 30 · Zaragoza»).
      Sin él, el título de lo que había. */
  back?: string;
  /** Fila o momento concreto que debe abrirse al entrar en la ficha (p. ej. desde Hoy). */
  focus?: string | null;
}

export interface ClosePeekOptions {
  /** false: sin volver a lo tocado (la hoja ya bajó deslizando). */
  morph?: boolean;
}

/**
 * Lo que la hoja sabe de sí misma, compartido entre la navegación y el
 * marco: de dónde nació, si está creciendo, y lo que su cabeza dice
 * (`setPeekWhere`).
 */
export const peekSheet = $state<{
  from: HTMLElement | null;
  morphing: boolean;
  /** Closing: the sheet is drawn closed while the address catches up (`closeOnce`). */
  leaving: boolean;
  where: { key: string; text: string } | null;
  /** Optional row/section id to open and scroll into view when the sheet opens. */
  focus: { key: string; row: string } | null;
}>({ from: null, morphing: false, leaving: false, where: null, focus: null });

/** What the address bar has open now (reactive inside `$derived`). */
export function currentPeek(): PeekTarget | null {
  void page.url;
  void page.state;
  if (typeof location === 'undefined') return null;
  return parsePeek(new URL(location.href).searchParams.get(PEEK_PARAM));
}

/** El nombre de la pastilla de vuelta, si la hoja está en su segunda ficha. */
export function peekBack(): string | null {
  const s = page.state as PeekState;
  return depthOf(s) > 0 && typeof s.peekBack === 'string' && s.peekBack ? s.peekBack : null;
}

/**
 * Lo que la cabeza de la hoja dice que es esto y dónde está («Hoy · sáb 30
 * nov · día 3 de 5»). Lo pone la ficha abierta; vale mientras sea ella la
 * abierta. Sin él, la cabeza dice la lente y la clase de cosa.
 */
export function setPeekWhere(text: string | null): void {
  const t = currentPeek();
  peekSheet.where = t && text ? { key: formatPeek(t), text } : null;
}

function phone(): boolean {
  return typeof matchMedia === 'function' && matchMedia(MOBILE_QUERY).matches;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** El título de la ficha que hay en la hoja: el nombre por defecto de la pastilla. */
function sheetTitle(): string | undefined {
  const h = document.querySelector('[data-testid="peek"] h1');
  const text = h?.textContent?.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

type Transitioning = Document & {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
};

function canMorph(el: HTMLElement | null): el is HTMLElement {
  return (
    !!el &&
    el.isConnected &&
    !peekSheet.morphing &&
    typeof (document as Transitioning).startViewTransition === 'function' &&
    !reducedMotion()
  );
}

function unlift(): void {
  peekSheet.from?.removeAttribute(LIFTED);
}

/**
 * Lo tocado se devuelve a su sitio y vuelve a ser suyo el foco cuando la
 * hoja se ha cerrado por cualquier camino (también el atrás del sistema).
 */
export function peekClosed(): void {
  const from = peekSheet.from;
  unlift();
  peekSheet.from = null;
  peekSheet.where = null;
  peekSheet.focus = null;
  if (!from) return;
  // After the sheet's own <dialog> has closed (its effect runs in this same
  // flush, and the focus was still inside it), and to a control: the row it
  // grew from is a box that ignores `.focus()` (`focusBackTarget`).
  setTimeout(() => {
    if (from.isConnected && (document.activeElement === document.body || !document.activeElement)) {
      focusBackTarget(from).focus({ preventScroll: true });
    }
  }, 0);
}

/**
 * Abre `t` en la hoja. Desde la lente, crece desde `from`; desde dentro de
 * la hoja, sustituye lo que hay (con la pastilla de vuelta, tope 2). En el
 * móvil, lo que necesita la pantalla entera (una conversación, una
 * persona) abre su página.
 */
export function openPeek(t: PeekTarget, opts: OpenPeekOptions = {}): void {
  if (!opensInSheet(t) && phone()) {
    const href = fullHref(t);
    if (href) {
      void goto(href);
      return;
    }
  }
  const here = new URL(location.href);
  const current = parsePeek(here.searchParams.get(PEEK_PARAM));
  const nextKey = formatPeek(t);
  peekSheet.focus = opts.focus ? { key: nextKey, row: opts.focus } : null;
  if (samePeek(current, t)) return;
  const depth = depthOf(page.state);
  const next = withPeek(here, t);

  if (current) {
    // Dentro de la hoja: la ficha nueva sustituye a la que hay.
    if (depth >= PEEK_MAX_DEPTH) replaceState(next, { ...page.state });
    else pushState(next, { ...page.state, peekDepth: depth + 1, peekBack: opts.back ?? sheetTitle() });
    return;
  }

  const from = opts.from instanceof HTMLElement ? opts.from : null;
  peekSheet.from = from;
  const push = () => pushState(next, { ...page.state, peekDepth: depth + 1, peekBack: undefined });
  if (!canMorph(from)) {
    push();
    return;
  }
  void morph(async () => {
    from.style.viewTransitionName = '';
    from.setAttribute(LIFTED, '');
    push();
    await tick();
    document.documentElement.dataset.morph = 'in';
  }, () => {
    from.style.viewTransitionName = '';
  }, () => {
    from.style.viewTransitionName = MORPH;
  });
}

/**
 * Cierra la hoja entera y vuelve a la lente, a lo tocado si sigue ahí.
 *
 * UN CIERRE A LA VEZ. Salir es asíncrono (`history.go` y su `popstate`) y,
 * mientras tanto, la dirección aún lleva `?peek=`: un segundo cierre en ese
 * intervalo retrocedía otra vez. Al borrar una fecha desde su hoja, el efecto
 * de la ficha («ya no existe, la hoja se va») se repetía con cada lectura y
 * la pestaña acababa en la página anterior a la app, `about:blank` en el E2E
 * (29-11). El segundo cierre espera al primero.
 */
let closing: Promise<void> | null = null;
export function closePeek(opts: ClosePeekOptions = {}): Promise<void> {
  closing ??= closeOnce(opts).finally(() => {
    closing = null;
  });
  return closing;
}

async function closeOnce(opts: ClosePeekOptions): Promise<void> {
  const here = new URL(location.href);
  if (!here.searchParams.has(PEEK_PARAM)) return;
  const depth = depthOf(page.state);
  const from = opts.morph === false ? null : peekSheet.from;
  if (!canMorph(from)) {
    unlift();
    await leave(here, depth);
    return;
  }
  /* THE FRAME DOES NOT WAIT FOR THE ADDRESS (30-11): the browser holds the
     page frozen while `update` runs, and `leave` waits for a `popstate` and
     a turn of the router. Now the sheet is drawn closed at once
     (`peekSheet.leaving`) and the address follows, under the animation. */
  let left: Promise<void> | null = null;
  try {
    await morph(async () => {
      delete document.documentElement.dataset.morph;
      unlift();
      peekSheet.leaving = true;
      await tick();
      from.style.viewTransitionName = MORPH;
      left = leave(here, depth);
    }, () => {
      from.style.viewTransitionName = '';
      if (document.activeElement === document.body) focusBackTarget(from).focus({ preventScroll: true });
    }, () => {
      document.documentElement.dataset.morph = 'out';
    });
    await (left ?? leave(here, depth));
  } finally {
    peekSheet.leaving = false;
  }
}

/** Un paso atrás dentro de la hoja: de la segunda ficha a la primera (la pastilla). */
export function backInPeek(): void {
  if (depthOf(page.state) > 0) history.back();
}

/**
 * Sale de la hoja: atrás tantas entradas como empujó y, si debajo quedaba
 * una hoja llegada con la dirección, la quita también.
 */
function leave(here: URL, depth: number): Promise<void> {
  if (depth === 0) {
    replaceState(withPeek(here, null), { ...page.state, peekDepth: 0, peekBack: undefined });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      removeEventListener('popstate', onPop);
      // Después del router, que también escucha `popstate`.
      setTimeout(() => {
        const now = new URL(location.href);
        if (now.searchParams.has(PEEK_PARAM)) replaceState(withPeek(now, null), { ...page.state, peekDepth: 0 });
        resolve();
      }, 0);
    };
    const onPop = () => finish();
    addEventListener('popstate', onPop);
    history.go(-depth);
    // Si el navegador no avisa (no debería), no dejamos la transición colgada.
    setTimeout(finish, 1000);
  });
}

/**
 * Una View Transition con su nombre temporal: `before` pone el nombre en el
 * lado viejo, `update` cambia el DOM y lo pone en el nuevo, `after` limpia.
 * La raíz (el velo, el resto de la hoja) se funde a la vez
 * (`:root[data-morphing]`, base.css); `data-morph="in|out"` dice qué lado
 * de la hoja lleva el nombre.
 */
async function morph(update: () => Promise<void>, after: () => void, before: () => void): Promise<void> {
  peekSheet.morphing = true;
  document.documentElement.dataset.morphing = '';
  before();
  try {
    const vt = (document as Transitioning).startViewTransition!(update);
    await vt.finished;
  } catch {
    // Una transición saltada (otra encima, o la pestaña oculta) ya aplicó el cambio.
  } finally {
    delete document.documentElement.dataset.morph;
    delete document.documentElement.dataset.morphing;
    peekSheet.morphing = false;
    after();
  }
}

/* ── UNA HOJA PROPIA (ADR-307) ─────────────────────────────────────────
   Lo que no es la ficha de una cosa pero vive en la misma superficie
   («Comer»): la misma hoja (`Peek`), que crece desde el botón tocado, se
   cierra deslizando, con el ×, Esc, el velo y el atrás del sistema. Sobre la
   lente empuja una entrada superficial (`page.state.sheet`) para que el atrás
   la cierre; sobre una ficha abierta no toca la historia (la ficha cuenta
   sus entradas) ni crece (dos hojas no comparten el nombre de la transición). */
type SheetState = App.PageState & { sheet?: string };

/** Lo tocado para abrir una hoja propia: el foco vuelve a él al cerrarla. */
let localFrom: HTMLElement | null = null;
const localOpen = $state<{ name: string | null }>({ name: null });

/** Si la hoja propia `name` está abierta (reactivo). */
export function localSheetOpen(name: string): boolean {
  return localOpen.name === name || (page.state as SheetState).sheet === name;
}

export function openLocalSheet(name: string, from?: Element | null): void {
  if (localSheetOpen(name)) return;
  const el = from instanceof HTMLElement ? from : null;
  localFrom = el;
  if (currentPeek()) {
    localOpen.name = name;
    return;
  }
  const push = () => pushState('', { ...page.state, sheet: name });
  if (!canMorph(el)) {
    push();
    return;
  }
  void morph(async () => {
    el.style.viewTransitionName = '';
    push();
    await tick();
    document.documentElement.dataset.morph = 'in';
  }, () => {
    el.style.viewTransitionName = '';
  }, () => {
    el.style.viewTransitionName = MORPH;
  });
}

export function closeLocalSheet(name: string): void {
  if (localOpen.name === name) localOpen.name = null;
  else if ((page.state as SheetState).sheet === name) history.back();
  else return;
  const from = localFrom;
  localFrom = null;
  if (from) setTimeout(() => from.isConnected && focusBackTarget(from).focus({ preventScroll: true }), 0);
}
