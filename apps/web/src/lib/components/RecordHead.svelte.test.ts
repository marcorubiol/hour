import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import RecordHead from './RecordHead.svelte';
import EmptyLine from './EmptyLine.svelte';

describe('RecordHead', () => {
  const crumbs = [
    { label: 'mük cia', href: '/app/muk-cia/', accent: 'var(--accent-3)' },
    { label: 'Sirena', href: '/app/muk-cia/project/sirena/' },
    { label: 'Función' },
  ];

  it('wears the lens head: one h1 in the lens title, at the lens size', () => {
    const { container } = render(RecordHead, { crumbs, title: 'Teatre Municipal de Girona' });
    const h1s = container.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0].className).toContain('lenshead__title');
    expect(h1s[0].textContent).toBe('Teatre Municipal de Girona');
    expect(container.querySelector('header')!.className).toContain('lenshead');
  });

  it('slim: the address and the verbs on one line, the h1 only for assistive tech', () => {
    const { container } = render(RecordHead, {
      crumbs,
      title: 'Teatre Municipal de Girona',
      slim: true,
      tools: [{ label: 'Invitar', onclick: () => {} }],
    });
    const header = container.querySelector('header')!;
    expect(header.className).toContain('record-head--slim');
    expect(header.className).not.toContain('lenshead');
    const h1 = container.querySelector('h1')!;
    expect(h1.className).toContain('visually-hidden');
    expect(container.querySelector('.lenshead__titlerow')).toBeNull();
    expect(container.querySelector('.record-head__slimtools')!.textContent).toContain('Invitar');
  });

  it('ends the address with the kind, unlinked and current; the ancestry links', () => {
    const { container } = render(RecordHead, { crumbs, title: 'Teatre Municipal de Girona' });
    const nav = container.querySelector('nav.record-head__crumbs')!;
    const links = nav.querySelectorAll('a');
    expect([...links].map((a) => a.getAttribute('href'))).toEqual(['/app/muk-cia/', '/app/muk-cia/project/sirena/']);
    const here = nav.querySelector('[aria-current="page"]')!;
    expect(here.textContent).toBe('Función');
    expect(nav.querySelectorAll('.record-head__dot')).toHaveLength(1);
  });

  it('says every verb of a record the same way: a hairline button, a link as one too (tarea 134)', async () => {
    let edited = 0;
    const { container } = render(RecordHead, {
      crumbs,
      title: 'x',
      tools: [
        { label: 'Compartir la hoja de ruta', href: '/app/muk-cia/performance/x?share=1' },
        { label: 'Editar', onclick: () => edited++ },
      ],
    });
    const tools = container.querySelector('.lenshead__tools')!;
    const drawn = [...tools.querySelectorAll('a, button')];
    expect(drawn.map((el) => el.textContent?.trim())).toEqual(['Compartir la hoja de ruta', 'Editar']);
    for (const el of drawn) expect(el.className).toMatch(/btn--secondary.*btn--xs|btn--secondary btn--xs/);
    expect(drawn[0].getAttribute('href')).toBe('/app/muk-cia/performance/x?share=1');
    (drawn[1] as HTMLButtonElement).click();
    expect(edited).toBe(1);
  });

  it('draws no tools row when a record has no verb', () => {
    const { container } = render(RecordHead, { crumbs, title: 'x', tools: [] });
    expect(container.querySelector('.lenshead__tools')).toBeNull();
  });

  it('draws no address, facts or band when given none', () => {
    const { container } = render(RecordHead, { crumbs: [], title: 'x' });
    expect(container.querySelector('nav')).toBeNull();
    expect(container.querySelector('.lenshead__sub')).toBeNull();
    expect(container.querySelector('.record-head__band')).toBeNull();
  });
});

describe('EmptyLine', () => {
  it('is one line: a paragraph with its sentence', () => {
    const { container } = render(EmptyLine, { text: 'Sin mensajes.' });
    const p = container.querySelector('p.empty-line')!;
    expect(p.textContent).toBe('Sin mensajes.');
    expect(p.querySelector('.empty-line__label')).toBeNull();
  });

  it('stands for a whole empty block with its label', () => {
    const { container } = render(EmptyLine, { text: 'todavía ningún correo', label: 'Buzones' });
    const label = container.querySelector('.empty-line__label')!;
    expect(label.textContent).toBe('Buzones');
    expect(label.className).toContain('eyebrow--sub');
  });

  it('says it is busy while it loads', () => {
    const { container } = render(EmptyLine, { text: 'Cargando…', busy: true });
    expect(container.querySelector('p')!.getAttribute('aria-busy')).toBe('true');
  });
});
