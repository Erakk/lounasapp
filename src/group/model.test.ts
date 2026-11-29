import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS } from '../domain/filters';
import { applyPresence, buildFeed, buildGroupStats, dayKey, usernameError, usernameToEmail, type GroupData } from './model';

const NOW = new Date(2026, 10, 30, 12, 0); // Mon 30.11.2026 noon
const iso = (d: number, h = 11) => new Date(2026, 10, d, h, 0).toISOString();

function data(over: Partial<GroupData> = {}): GroupData {
  return {
    group: { id: 'g1', name: 'Työporukka', ownerUid: 'a', memberUids: ['a', 'b', 'c'], createdAt: iso(1) },
    members: [
      { uid: 'a', username: 'ville', diets: [] },
      { uid: 'b', username: 'anna', diets: ['vegan'] },
      { uid: 'c', username: 'olli', diets: ['gluten_free'] },
    ],
    visits: [
      { id: 'v1', placeId: 'sayam9', uid: 'a', date: iso(20) },
      { id: 'v2', placeId: 'sayam9', uid: 'b', date: iso(30) }, // today
      { id: 'v3', placeId: 'koski', uid: 'c', date: iso(29) },
    ],
    marks: [
      { placeId: 'sayam9', uid: 'a', fav: true, dislike: false, updatedAt: iso(25) },
      { placeId: 'koski', uid: 'b', fav: false, dislike: true, updatedAt: iso(26) },
      { placeId: 'koski', uid: 'x', fav: true, dislike: true, updatedAt: iso(27) }, // removed member
    ],
    notes: [
      { id: 'n1', placeId: 'sayam9', uid: 'b', text: 'Tulista!', stars: 4, tags: [], date: iso(28) },
      { id: 'n2', placeId: 'sayam9', uid: 'c', text: 'Hyvä', stars: 5, tags: [], date: iso(29, 13) },
    ],
    present: [],
    ...over,
  };
}

describe('usernames', () => {
  it('accepts short plain names and maps them to a non-deliverable address', () => {
    expect(usernameError('Ville')).toBeNull();
    expect(usernameToEmail(' Ville ')).toBe('ville@lounasapp.invalid');
    expect(usernameError('vi')).not.toBeNull();
    expect(usernameError('ville virtanen')).not.toBeNull();
    expect(usernameError('x'.repeat(21))).not.toBeNull();
  });
});

describe('buildGroupStats', () => {
  it('counts everyone’s visits and knows who ate somewhere today', () => {
    const s = buildGroupStats(data(), 'a', [], NOW);
    expect(s.get('sayam9')!.visitCount).toBe(2);
    expect(s.get('sayam9')!.todayBy).toEqual(['anna']);
    expect(s.get('koski')!.todayBy).toEqual([]);
    expect(s.get('sayam9')!.avgStars).toBe(4.5);
  });

  it('shares favourites and dislikes, ignoring removed members', () => {
    const s = buildGroupStats(data(), 'a', [], NOW);
    expect(s.get('sayam9')!.favourite).toBe(true);
    expect(s.get('sayam9')!.mine).toEqual({ fav: true, dislike: false });
    expect(s.get('koski')!.dislikeBy).toEqual(['anna']);
    expect(s.get('koski')!.favourite).toBe(false); // x is no longer a member
    expect(s.get('koski')!.disliked).toBe(true); // nobody ticked → everyone's dislikes count
  });

  it('uses only the dislikes of people coming today', () => {
    expect(buildGroupStats(data({ present: ['a', 'c'] }), 'a', [], NOW).get('koski')!.disliked).toBe(false);
    expect(buildGroupStats(data({ present: ['b'] }), 'a', [], NOW).get('koski')!.disliked).toBe(true);
  });

  it('keeps hiding personal', () => {
    const s = buildGroupStats(data(), 'a', [{ placeId: 'koski', hidden: true }], NOW);
    expect(s.get('koski')!.hidden).toBe(true);
  });
});

describe('applyPresence', () => {
  it('sets group size from the headcount and adds the diets of those coming', () => {
    const f = applyPresence(DEFAULT_FILTERS, data({ present: ['a', 'b', 'c'] }));
    expect(f.groupSize).toBe(3);
    expect(f.diets.sort()).toEqual(['gluten_free', 'vegan']);
  });

  it('keeps a bigger group size and changes nothing when nobody is ticked', () => {
    expect(applyPresence({ ...DEFAULT_FILTERS, groupSize: 6 }, data({ present: ['a', 'b'] })).groupSize).toBe(6);
    expect(applyPresence(DEFAULT_FILTERS, data())).toBe(DEFAULT_FILTERS);
  });
});

describe('buildFeed', () => {
  it('lists visits, notes and marks newest first with usernames', () => {
    const feed = buildFeed(data(), 4);
    expect(feed.map((f) => `${f.kind}:${f.who}`)).toEqual(['visit:anna', 'note:olli', 'visit:olli', 'note:anna']);
  });
});

describe('dayKey', () => {
  it('is the local calendar day', () => {
    expect(dayKey(NOW)).toBe('2026-11-30');
  });
});
