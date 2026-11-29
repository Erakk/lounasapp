import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useShallow } from 'zustand/react/shallow';
import { db, type Note, type Visit } from '../db/db';
import * as repo from '../db/repo';
import { useAllStats as useLocalStats } from '../db/hooks';
import { EMPTY_STATS, type PlaceStats } from '../domain/stats';
import type { Filters, StatsMap } from '../domain/filters';
import { applyPresence, buildGroupStats, memberNames, type GroupData, type GroupVisit } from '../group/model';
import * as G from '../group/store';
import { useGroup } from '../group/store';
import { selectFilters, useFilters } from './filterStore';

/**
 * One place for "whose data": with an active group everything below reads and writes the group's shared
 * data; otherwise this phone's own (IndexedDB). Screens use these hooks and actions and don't need to care.
 * Hiding a place is always personal.
 */

/** Group mode: a group is chosen and we're signed in (or still restoring the session). */
export function useGroupMode(): { on: boolean; data: GroupData | null; uid?: string } {
  return useGroup(
    useShallow((s) => ({ on: !!s.activeId && (s.status === 'signedIn' || s.status === 'loading'), data: s.data, uid: s.uid })),
  );
}

const groupOn = () => {
  const s = useGroup.getState();
  return !!s.activeId && s.status === 'signedIn';
};

export function useStats(): StatsMap {
  const local = useLocalStats();
  const prefs = useLiveQuery(() => db.prefs.toArray(), []);
  const { on, data, uid } = useGroupMode();
  return useMemo(() => {
    if (!on) return local;
    return data && uid ? buildGroupStats(data, uid, prefs ?? []) : new Map();
  }, [on, data, uid, local, prefs]);
}

export function usePlaceStats(placeId: string): PlaceStats {
  return useStats().get(placeId) ?? EMPTY_STATS;
}

/** The list/map/random filters with "Mukana tänään" applied (group size, diets). */
export function useEffectiveFilters(): Filters {
  const filters = useFilters(useShallow(selectFilters));
  const { on, data } = useGroupMode();
  return useMemo(() => (on ? applyPresence(filters, data) : filters), [filters, on, data]);
}

// ── Visits ─────────────────────────────────────────────

export interface VisitRow {
  id: string;
  placeId: string;
  date: string;
  groupSize?: number;
  /** Group mode: who logged it. */
  who?: string;
  mine: boolean;
}

function groupVisitRows(data: GroupData | null, uid: string | undefined, placeId?: string): VisitRow[] {
  if (!data) return [];
  const name = memberNames(data.members);
  return data.visits
    .filter((v) => !placeId || v.placeId === placeId)
    .map((v) => ({ id: v.id, placeId: v.placeId, date: v.date, who: name(v.uid), mine: v.uid === uid }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

const localVisitRow = (v: Visit): VisitRow => ({ id: v.id, placeId: v.placeId, date: v.date, groupSize: v.groupSize, mine: true });

/** Newest first. */
export function usePlaceVisits(placeId: string): VisitRow[] {
  const local = useLiveQuery(() => db.visits.where('placeId').equals(placeId).reverse().sortBy('date'), [placeId]);
  const { on, data, uid } = useGroupMode();
  return useMemo(() => (on ? groupVisitRows(data, uid, placeId) : (local ?? []).map(localVisitRow)), [on, data, uid, placeId, local]);
}

export function useAllVisitRows(): VisitRow[] {
  const local = useLiveQuery(() => db.visits.orderBy('date').reverse().toArray(), []);
  const { on, data, uid } = useGroupMode();
  return useMemo(() => (on ? groupVisitRows(data, uid) : (local ?? []).map(localVisitRow)), [on, data, uid, local]);
}

/** Logs a visit and returns how to undo it. */
export async function logVisit(placeId: string, groupSize?: number): Promise<() => void> {
  if (groupOn()) {
    const v = await G.groupLogVisit(placeId);
    return () => v && void G.groupRemoveVisit(v.id);
  }
  const v = await repo.addVisit(placeId, groupSize);
  return () => void repo.removeVisit(v.id);
}

/** Removes a visit and returns how to put it back. */
export async function removeVisit(row: VisitRow): Promise<() => void> {
  if (groupOn()) {
    const v = useGroup.getState().data?.visits.find((x) => x.id === row.id);
    await G.groupRemoveVisit(row.id);
    return () => v && void G.groupRestoreVisit(v as GroupVisit);
  }
  const v = await db.visits.get(row.id);
  await repo.removeVisit(row.id);
  return () => v && void repo.restoreVisit(v);
}

// ── Marks ──────────────────────────────────────────────

/** ♥ – in a group this is my own mark; the place is a group favourite if anyone has marked it. */
export function setFavourite(placeId: string, on: boolean) {
  if (groupOn()) return G.groupSetMark(placeId, { fav: on });
  return repo.setFavourite(placeId, on);
}

/** 👎 – left out of the random pick (in a group: when that person is coming, or nobody is ticked). */
export function setDisliked(placeId: string, on: boolean) {
  if (groupOn()) return G.groupSetMark(placeId, { dislike: on });
  return repo.setDisliked(placeId, on);
}

export const setHidden = repo.setHidden;

// ── Notes ──────────────────────────────────────────────

export interface NoteRow {
  id: string;
  placeId: string;
  date: string;
  updated?: string;
  text: string;
  stars?: 1 | 2 | 3 | 4 | 5;
  tags: string[];
  who?: string;
  mine: boolean;
}

function groupNoteRows(data: GroupData | null, uid: string | undefined, placeId?: string): NoteRow[] {
  if (!data) return [];
  const name = memberNames(data.members);
  return data.notes
    .filter((n) => !placeId || n.placeId === placeId)
    .map((n) => ({ ...n, who: name(n.uid), mine: n.uid === uid }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

const localNoteRow = (n: Note): NoteRow => ({ ...n, mine: true });

export function usePlaceNotes(placeId: string): NoteRow[] {
  const local = useLiveQuery(() => db.notes.where('placeId').equals(placeId).reverse().sortBy('date'), [placeId]);
  const { on, data, uid } = useGroupMode();
  return useMemo(() => (on ? groupNoteRows(data, uid, placeId) : (local ?? []).map(localNoteRow)), [on, data, uid, placeId, local]);
}

export function useAllNoteRows(): NoteRow[] {
  const local = useLiveQuery(() => db.notes.orderBy('date').reverse().toArray(), []);
  const { on, data, uid } = useGroupMode();
  return useMemo(() => (on ? groupNoteRows(data, uid) : (local ?? []).map(localNoteRow)), [on, data, uid, local]);
}

type NoteInput = Pick<Note, 'text' | 'stars' | 'tags'>;

export function addNote(placeId: string, input: NoteInput) {
  if (groupOn()) return G.groupAddNote(placeId, input);
  return repo.addNote(placeId, input);
}

export function updateNote(id: string, input: NoteInput) {
  if (groupOn()) return G.groupUpdateNote(id, input);
  return repo.updateNote(id, input);
}

export function deleteNote(id: string) {
  if (groupOn()) return G.groupDeleteNote(id);
  return repo.deleteNote(id);
}
