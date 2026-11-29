import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { DIETS, type Diet } from '../domain/schema';
import { useGroup, addMember, clearError, createGroup, deleteGroup, removeMember, renameGroup, setActive, setGroupBase, setMyDiets, setPresent, signIn, signOut, signUp } from '../group/store';
import type { GroupDoc } from '../group/model';
import { useFilters } from '../state/filterStore';
import { useOrigin } from '../state/originStore';
import { useToast } from '../state/toastStore';
import { SubHeading, Switch, Toggle } from './SettingsControls';
import { fi } from '../i18n/fi';

const input = 'min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-[15px] outline-none focus-visible:border-accent';
const primary = 'min-h-11 rounded-xl bg-ink px-4 text-sm font-bold text-bg disabled:opacity-50';
const secondary = 'min-h-11 rounded-xl border border-line px-4 text-sm font-bold disabled:opacity-50';

/** Asetukset → Ryhmä: account, choosing the active group, and everything about it. */
export function GroupSettings() {
  const { status, username, error } = useGroup(useShallow((s) => ({ status: s.status, username: s.username, error: s.error })));

  if (status === 'off') return <p className="text-sm text-ink-2">{fi.group.off}</p>;
  return (
    <>
      <p className="mb-3 text-[13px] text-ink-2">{fi.group.intro}</p>
      {error && (
        <p role="alert" className="mb-3 flex items-start justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent-text">
          <span>{error}</span>
          <button type="button" onClick={clearError} aria-label={fi.map.close} className="flex-none">
            ✕
          </button>
        </p>
      )}
      {status === 'signedIn' ? <SignedIn username={username ?? ''} /> : <LoginForm busy={status === 'loading'} />}
    </>
  );
}

function LoginForm({ busy }: { busy: boolean }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [working, setWorking] = useState(false);
  const run = async (fn: typeof signIn) => {
    setWorking(true);
    await fn(username, password);
    setWorking(false);
  };
  const disabled = busy || working || username.trim().length < 3 || password.length < 1;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(signIn);
      }}
      className="flex flex-col gap-2"
    >
      <label className="sr-only" htmlFor="g-user">
        {fi.group.username}
      </label>
      <input id="g-user" className={input} placeholder={fi.group.username} autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} />
      <label className="sr-only" htmlFor="g-pass">
        {fi.group.password}
      </label>
      <input id="g-pass" className={input} type="password" placeholder={fi.group.password} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <button type="submit" disabled={disabled} className={primary}>
          {working ? fi.group.working : fi.group.signIn}
        </button>
        <button type="button" disabled={disabled} onClick={() => void run(signUp)} className={secondary}>
          {fi.group.signUp}
        </button>
      </div>
      <p className="text-xs text-ink-3">{fi.group.noReset}</p>
    </form>
  );
}

function SignedIn({ username }: { username: string }) {
  const { groups, activeId, data, uid } = useGroup(useShallow((s) => ({ groups: s.groups, activeId: s.activeId, data: s.data, uid: s.uid })));
  const [newName, setNewName] = useState('');
  const applyBase = useApplyBase();

  const choose = (g: GroupDoc | null) => {
    setActive(g?.id ?? null);
    if (g?.base) applyBase(g);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-bg px-4 py-2.5">
        <span className="truncate text-sm font-bold">👤 {fi.group.signedInAs(username)}</span>
        <button type="button" onClick={() => void signOut()} className="flex-none text-[13px] font-bold text-accent-text">
          {fi.group.signOut}
        </button>
      </div>

      <SubHeading>{fi.group.groups}</SubHeading>
      <div role="radiogroup" aria-label={fi.group.groups} className="flex flex-col gap-1">
        <GroupOption selected={!activeId} title={fi.group.none} sub={fi.group.noneHint} onClick={() => choose(null)} />
        {groups.map((g) => (
          <GroupOption
            key={g.id}
            selected={activeId === g.id}
            title={g.name}
            sub={`${fi.group.members(g.memberUids.length)}${g.ownerUid === uid ? ` · ${fi.group.owner}` : ''}`}
            onClick={() => choose(g)}
          />
        ))}
      </div>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void createGroup(newName).then((id) => id && setNewName(''));
        }}
        className="mt-2 flex gap-2"
      >
        <input className={input} placeholder={fi.group.createPlaceholder} value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} aria-label={fi.group.createPlaceholder} />
        <button type="submit" disabled={!newName.trim()} className={primary}>
          {fi.group.create}
        </button>
      </form>

      {activeId && data && uid && <ActiveGroup />}
    </>
  );
}

function GroupOption({ selected, title, sub, onClick }: { selected: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left ${selected ? 'bg-ink text-bg' : 'bg-bg'}`}
    >
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-bold">{title}</span>
        <span className={`block truncate text-[12px] ${selected ? 'text-bg/75' : 'text-ink-2'}`}>{sub}</span>
      </span>
      {selected && <span aria-hidden>✓</span>}
    </button>
  );
}

/** Applies the group's home base: starting point and area. */
function useApplyBase() {
  const setOrigin = useOrigin((s) => s.setOrigin);
  const setFilters = useFilters((s) => s.set);
  const showToast = useToast((s) => s.show);
  return (g: GroupDoc) => {
    if (!g.base) return;
    const ok = setOrigin({ id: `group-${g.id}`, name: g.base.name, lat: g.base.lat, lon: g.base.lon, kind: 'preset' });
    if (ok) {
      setFilters({ maxDistanceM: g.base.areaM });
      showToast(fi.group.baseUsed(g.base.name));
    }
  };
}

function ActiveGroup() {
  const { data, uid } = useGroup(useShallow((s) => ({ data: s.data!, uid: s.uid! })));
  const origin = useOrigin((s) => s.origin);
  const area = useFilters((s) => s.maxDistanceM);
  const showToast = useToast((s) => s.show);
  const applyBase = useApplyBase();
  const [newMember, setNewMember] = useState('');
  const [memberMsg, setMemberMsg] = useState<string | null>(null);

  const g = data.group;
  const isOwner = g.ownerUid === uid;
  const me = data.members.find((m) => m.uid === uid);
  const members = [...data.members].sort((a, b) => (a.uid === g.ownerUid ? -1 : b.uid === g.ownerUid ? 1 : a.username.localeCompare(b.username, 'fi')));

  const togglePresent = (memberUid: string, on: boolean) =>
    void setPresent(on ? [...new Set([...data.present, memberUid])] : data.present.filter((x) => x !== memberUid));
  const toggleDiet = (d: Diet) => {
    const current = me?.diets ?? [];
    void setMyDiets(current.includes(d) ? current.filter((x) => x !== d) : [...current, d]);
  };

  return (
    <div className="mt-4 rounded-2xl border border-line p-3">
      <h3 className="font-display text-lg font-bold">{g.name}</h3>
      <p className="text-xs text-ink-2">{fi.group.shared(g.name)}</p>

      <SubHeading>{fi.group.present}</SubHeading>
      <div role="group" aria-label={fi.group.present}>
        {members.map((m) => (
          <Switch
            key={m.uid}
            label={`${m.username}${m.uid === uid ? ` (${fi.group.you})` : ''}`}
            hint={m.diets.length ? m.diets.map((d) => fi.diets[d]).join(', ') : undefined}
            checked={data.present.includes(m.uid)}
            onChange={(on) => togglePresent(m.uid, on)}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-3">{data.present.length ? `${fi.group.presentCount(data.present.length)} · ${fi.group.presentHint}` : fi.group.presentNone}</p>

      <SubHeading>{fi.group.myDiets}</SubHeading>
      <div className="flex flex-wrap gap-2">
        {DIETS.map((d) => (
          <Toggle key={d} on={!!me?.diets.includes(d)} onClick={() => toggleDiet(d)}>
            {fi.diets[d]}
          </Toggle>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-3">{fi.group.myDietsHint}</p>

      <SubHeading>{fi.group.base}</SubHeading>
      <p className="text-sm font-semibold">{g.base ? fi.group.baseValue(g.base.name, fi.filters.areaLabel(g.base.areaM)) : fi.group.baseNone}</p>
      <div className="mt-2 flex flex-col gap-2">
        {g.base && (
          <button type="button" onClick={() => applyBase(g)} className={secondary}>
            {fi.group.useBase}
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              void setGroupBase(g.id, { name: origin.name, lat: origin.lat, lon: origin.lon, areaM: area });
              showToast(fi.group.baseSet);
            }}
            className={secondary}
          >
            {fi.group.setBase}
          </button>
        )}
      </div>

      <SubHeading>{fi.group.members(members.length)}</SubHeading>
      <ul className="flex flex-col gap-1">
        {members.map((m) => (
          <li key={m.uid} className="flex min-h-10 items-center justify-between gap-2 rounded-xl bg-bg px-3">
            <span className="truncate text-sm font-semibold">
              {m.username}
              {m.uid === g.ownerUid && <span className="ml-1.5 text-xs text-ink-3">{fi.group.owner}</span>}
              {m.uid === uid && <span className="ml-1.5 text-xs text-ink-3">{fi.group.you}</span>}
            </span>
            {isOwner && m.uid !== uid && (
              <button
                type="button"
                onClick={() => window.confirm(fi.group.removeConfirm(m.username)) && void removeMember(g.id, m.uid)}
                className="flex-none text-xs font-bold text-accent-text"
              >
                {fi.group.remove}
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = newMember;
            void addMember(g.id, name).then((err) => {
              setMemberMsg(err);
              if (!err) {
                setNewMember('');
                showToast(fi.group.added(name.trim().toLowerCase()));
              }
            });
          }}
          className="mt-2"
        >
          <div className="flex gap-2">
            <input
              className={input}
              placeholder={fi.group.addPlaceholder}
              aria-label={fi.group.addPlaceholder}
              autoCapitalize="none"
              value={newMember}
              onChange={(e) => setNewMember(e.target.value)}
            />
            <button type="submit" disabled={newMember.trim().length < 3} className={primary}>
              {fi.group.add}
            </button>
          </div>
          {memberMsg ? <p className="mt-1.5 text-[13px] font-semibold text-accent-text">{memberMsg}</p> : <p className="mt-1.5 text-xs text-ink-3">{fi.group.addHint}</p>}
        </form>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {isOwner ? (
          <>
            <button type="button" onClick={() => { const n = window.prompt(fi.group.renamePrompt, g.name); if (n) void renameGroup(g.id, n); }} className={secondary}>
              {fi.group.rename}
            </button>
            <button type="button" onClick={() => window.confirm(fi.group.deleteConfirm(g.name)) && void deleteGroup(g.id)} className={`${secondary} text-accent-text`}>
              {fi.group.deleteGroup}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => window.confirm(fi.group.leaveConfirm(g.name)) && void removeMember(g.id, uid)} className={`${secondary} text-accent-text`}>
            {fi.group.leave}
          </button>
        )}
      </div>
    </div>
  );
}
