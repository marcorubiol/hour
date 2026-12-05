import { describe, expect, test } from 'vitest';
import { chatTabs, tabForKey, type ChatTab } from './chat-tabs';

describe('chatTabs (ADR-345 § 2)', () => {
  test('without a conversation with the venue there are no tabs', () => {
    expect(chatTabs(null)).toEqual([]);
    expect(chatTabs(undefined)).toEqual([]);
  });
  test('with one, the team first and the venue second', () => {
    expect(chatTabs({ name: 'Teatre El Musical', slug: 'teatre-el-musical' })).toEqual(['team', 'venue']);
  });
});

describe('tabForKey', () => {
  const tabs: ChatTab[] = ['team', 'venue'];
  test('arrows move to the next tab and wrap around', () => {
    expect(tabForKey('ArrowRight', tabs, 'team')).toBe('venue');
    expect(tabForKey('ArrowRight', tabs, 'venue')).toBe('team');
    expect(tabForKey('ArrowLeft', tabs, 'team')).toBe('venue');
    expect(tabForKey('ArrowLeft', tabs, 'venue')).toBe('team');
    expect(tabForKey('ArrowDown', ['a', 'b', 'c'], 'c')).toBe('a');
    expect(tabForKey('ArrowUp', ['a', 'b', 'c'], 'b')).toBe('a');
  });
  test('Home and End go to the first and the last', () => {
    expect(tabForKey('Home', ['a', 'b', 'c'], 'c')).toBe('a');
    expect(tabForKey('End', ['a', 'b', 'c'], 'a')).toBe('c');
  });
  test('any other key is not the row’s', () => {
    expect(tabForKey('Enter', tabs, 'team')).toBeNull();
    expect(tabForKey('a', tabs, 'team')).toBeNull();
    expect(tabForKey('ArrowRight', [], 'team')).toBeNull();
  });
  test('a current tab that is not in the row counts as the first', () => {
    expect(tabForKey('ArrowRight', ['a', 'b', 'c'], 'z')).toBe('b');
  });
});
