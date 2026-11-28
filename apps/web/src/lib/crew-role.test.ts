import { describe, expect, test } from 'vitest';
import { crewRoleWord } from './crew-role';

describe('crewRoleWord', () => {
  test('a known slug speaks the locale; anything else is shown as typed', () => {
    expect(crewRoleWord('stage_manager', 'es')).toBe('regidoría');
    expect(crewRoleWord('Lighting', 'ca')).toBe('il·luminació');
    expect(crewRoleWord('dramaturgia_sonora', 'es')).toBe('dramaturgia sonora');
    expect(crewRoleWord(null, 'es')).toBe('');
  });
});
