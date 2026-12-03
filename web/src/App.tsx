import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as A from './api';
import type { Coin, Me, PickScore } from './api';
import { t } from './i18n';
import { haptic, shareLink, openExternal, inTelegram, devUser, tg } from './tg';
import { verifyInBrowser } from './verify';
import { Icon } from './icons';
import type { IconName } from './icons';

type Tab = 'draft' | 'live' | 'board' | 'invite';
type CId = A.ContestId;
const fmtPrice = (p: number | null) => p == null ? '' : p >= 1 ? `$${p.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `$${p.toPrecision(3)}`;
const fmtLeft = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`; if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`; return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`; };
const fmtKey = (k: string) => (k.includes(':') ? `${k.slice(k.indexOf(':') + 1).replace('T', ' ')} UTC` : `${k} UTC`);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock = (ms: number, long: boolean) => { const d = new Date(ms); const hh = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`; return long ? `${DAYS[d.getUTCDay()]} ${hh}` : hh; };

const CONTEST: Record<CId, { name: string; short: string; icon: IconName; len: string; what: string }> = {
  '1h': { name: 'Hourly', short: '1h', icon: 'zap', len: '1 hour', what: 'Fast rounds. Picks lock on the hour and the round lasts one hour.' },
  '4h': { name: '4 hours', short: '4h', icon: 'clock', len: '4 hours', what: 'Six rounds a day. Picks lock every 4 hours (00, 04, 08, 12, 16, 20 UTC).' },
  '1d': { name: 'Daily', short: '24h', icon: 'calendar', len: '24 hours', what: 'One round per day. Picks lock at 00:00 UTC and the round lasts the whole day.' },
  '7d': { name: 'Weekly', short: '7d', icon: 'trophy', len: '7 days', what: 'Long game. Picks lock Monday 00:00 UTC and the round lasts a week.' },
};
const COIN_IMG: Record<string, string> = {
  bitcoin: 'https://coin-images.coingecko.com/coins/images/1/small/bitcoin.png',
  ethereum: 'https://coin-images.coingecko.com/coins/images/279/small/ethereum.png',
  solana: 'https://coin-images.coingecko.com/coins/images/4128/small/solana.png',
};

/** One-tap invite: Telegram's native share sheet with a prepared card (logo + Play button with the player's referral link); falls back to a t.me share link. */
async function inviteFriends(link: string) {
  const w = tg;
  if (w?.shareMessage && w.isVersionAtLeast?.('8.0')) {
    try { const r = await A.prepareShare(); w.shareMessage(r.id); haptic('success'); return; } catch { /* fall back below */ }
  }
  shareLink(link, t.inviteText);
}

function Av({ coin, size }: { coin: Pick<Coin, 'thumb' | 'symbol'>; size?: number }) {
  const [bad, setBad] = useState(false);
  const st = size ? { width: size, height: size } : undefined;
  return coin.thumb && !bad ? <img className="av" style={st} src={coin.thumb} alt="" onError={() => setBad(true)} /> : <div className="av" style={st}>{coin.symbol.slice(0, 2)}</div>;
}
const Empty = ({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) => (
  <div className="empty"><div className="eic"><Icon n={icon} size={30} /></div><div className="et">{title}</div><div className="sub">{text}</div>{action}</div>
);

function GateScreen({ gate, onChecked }: { gate: NonNullable<Me['gate']>; onChecked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [no, setNo] = useState(false);
  const recheck = async () => { setBusy(true); setNo(false); try { const r = await A.checkMembership(); if (r.member) { haptic('success'); onChecked(); } else { haptic('error'); setNo(true); } } catch { setNo(true); } setBusy(false); };
  return (
    <div className="ob">
      <div className="ic"><Icon n="lock" size={34} /></div>
      <h1>Join {gate.channel} to play</h1>
      <p>Trend Draft is for our community: results, new contests and announcements go to the channel. Join, then come back and tap "I joined".</p>
      <button className="btn" onClick={() => { haptic('light'); if (tg?.openTelegramLink) tg.openTelegramLink(gate.url); else window.open(gate.url, '_blank'); }}>Join channel</button>
      <button className="btn ghost" disabled={busy} onClick={() => void recheck()}>{busy ? t.loading : 'I joined'}</button>
      {no && <p style={{ marginTop: 12 }} className="no">Not a member yet. Join the channel first, then tap again.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- onboarding (swipeable, re-openable from the "?" button)
function ArtPick() {
  return (<div className="art"><div className="artcoins">{(['bitcoin', 'ethereum', 'solana'] as const).map((id, i) => <div key={id} className={`artcoin c${i}`}><Av coin={{ thumb: COIN_IMG[id], symbol: id.slice(0, 3).toUpperCase() }} size={54} /><span className="chk"><Icon n="check" size={13} /></span></div>)}</div>
    <div className="artline"><Icon n="trend" size={18} /><span>CoinGecko trending list</span></div></div>);
}
function ArtScore() {
  const rows = [['Solana', 'Trended, best rank #2', '+150', true], ['Ethereum', 'Not on the list', '+0', false], ['Bitcoin', 'Trended, best rank #1', '+150', true]] as const;
  return (<div className="art"><div className="artcard">{rows.map(([n, d, p, hit]) => <div className="artrow" key={n}><span className={`dot ${hit ? 'hit' : 'miss'}`}><Icon n={hit ? 'check' : 'x'} size={13} /></span><div className="grow"><b>{n}</b><span>{d}</span></div><i>{p}</i></div>)}
    <div className="arttot"><span>Total</span><b>300</b></div></div></div>);
}
function ArtContests() {
  return (<div className="art"><div className="artgrid">{(['1h', '4h', '1d', '7d'] as CId[]).map((c) => <div className="artc" key={c}><Icon n={CONTEST[c].icon} size={22} /><b>{CONTEST[c].name}</b><span>{CONTEST[c].len}</span></div>)}</div></div>);
}
function ArtInvite() {
  return (<div className="art"><div className="artinv"><div className="avs">{['A', 'B', 'C'].map((x) => <span key={x}>{x}</span>)}<span className="more">+</span></div><div className="artline"><Icon n="gift" size={18} /><span>+30 points per friend</span></div><div className="artline"><Icon n="trophy" size={18} /><span>Climb the leaderboard</span></div></div></div>);
}
const SLIDES: { art: React.ReactNode; title: string; text: string }[] = [
  { art: <ArtPick />, title: 'Guess what will trend', text: 'CoinGecko publishes a list of the coins people search for most. Pick 3 coins you think will be on that list. It is free and you do not need a wallet.' },
  { art: <ArtScore />, title: 'Score points', text: 'Every pick that shows up on the trending list earns +100, plus up to +50 for a high rank. Rare picks earn a bonus. All 3 right? +50 more.' },
  { art: <ArtContests />, title: 'Pick a contest', text: 'Play several at once: hourly, 4 hours, daily or weekly. Each has its own timer. Picks lock when the round starts, results arrive a few minutes after it ends.' },
  { art: <ArtInvite />, title: 'Invite and climb', text: 'Friends who play their first round earn you +30 points each. Everyone competes on the leaderboards, and every pick is sealed on Solana so nobody can cheat.' },
];
function Onboarding({ onDone, again }: { onDone: () => void; again?: boolean }) {
  const [i, setI] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const go = (k: number) => { setI(k); const el = scroller.current; if (el) el.scrollTo({ left: el.clientWidth * k, behavior: 'smooth' }); };
  const last = i === SLIDES.length - 1;
  return (
    <div className="obx">
      <div className="obtop"><span className="sub">{i + 1} / {SLIDES.length}</span>{!last && <button className="link" onClick={onDone}>Skip</button>}{again && last && <button className="link" onClick={onDone}>Close</button>}</div>
      <div className="slides" ref={scroller} onScroll={(e) => { const el = e.currentTarget; const k = Math.round(el.scrollLeft / el.clientWidth); if (k !== i) setI(k); }}>
        {SLIDES.map((s, k) => <section key={k} className="slide">{s.art}<h1>{s.title}</h1><p>{s.text}</p></section>)}
      </div>
      <div className="dots">{SLIDES.map((_, k) => <i key={k} className={k === i ? 'on' : ''} onClick={() => go(k)} />)}</div>
      <button className="btn" onClick={() => (last ? onDone() : go(i + 1))}>{last ? (again ? 'Got it' : "Let's play") : 'Next'}</button>
    </div>
  );
}

// ---------------------------------------------------------------- app shell
export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(new URLSearchParams(location.search).get('tab') as Tab || 'draft');
  const [toast, setToast] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const [onboarding, setOnboarding] = useState(false);
  const [help, setHelp] = useState(false);
  const [contest, setContest] = useState<CId>('1d');

  const load = useCallback(async () => {
    try { const m = await A.getMe(); setMe(m); setOffset(m.now - Date.now()); setErr(null); if (!(m.gate && !m.gate.member) && !m.user.onboarded && !new URLSearchParams(location.search).has('skipob')) setOnboarding(true); }
    catch (e) { setErr((e as A.ApiError).code ?? 'error'); }
  }, []);
  useEffect(() => { void load(); const i = setInterval(() => void load(), 60_000); return () => clearInterval(i); }, [load]);
  // a contest round just locked: refresh so its countdown jumps to the next round
  const meRef = useRef<Me | null>(null); meRef.current = me;
  const lastReload = useRef(0);
  useEffect(() => {
    const i = setInterval(() => {
      const m = meRef.current; if (!m?.contests) return;
      const n = Date.now() + offset;
      if (m.contests.some((c) => c.open.cutoffMs <= n) && Date.now() - lastReload.current > 5000) { lastReload.current = Date.now(); void load(); }
    }, 2000);
    return () => clearInterval(i);
  }, [load, offset]);
  const say = (msg: string, bad = false) => { setToast({ msg, bad }); setTimeout(() => setToast(null), 3200); };

  if (err === 'unauthorized' || (!inTelegram && !devUser && err)) return <div className="ob"><div className="ic"><Icon n="trend" size={34} /></div><h1>Trend Draft</h1><p>{t.openInTelegram}</p></div>;
  if (err && !me) return <div className="ob"><p>{t.err}</p><button className="btn" onClick={() => void load()}>{t.retry}</button></div>;
  if (!me) return <div className="ob"><div className="spin" /><p>{t.loading}</p></div>;
  if (me.gate && !me.gate.member) return <GateScreen gate={me.gate} onChecked={() => void load()} />;
  if (onboarding) return <Onboarding onDone={() => { setOnboarding(false); void A.markOnboarded(); }} />;
  if (help) return <Onboarding again onDone={() => setHelp(false)} />;

  const cv = me.contests?.find((c) => c.id === contest);
  const view: Me = cv ? { ...me, open: cv.open, live: cv.live, last: cv.last, lastDate: cv.lastDate, streak: cv.streak } : me;
  const TABS: { k: Tab; label: string; icon: IconName }[] = [{ k: 'draft', label: 'Play', icon: 'target' }, { k: 'live', label: 'Results', icon: 'flag' }, { k: 'board', label: 'Leaders', icon: 'trophy' }, { k: 'invite', label: 'Invite', icon: 'users' }];
  return (
    <>
      <div className="brand">
        <span className="row" style={{ gap: 8 }}><img src="/favicon.svg" alt="" width={28} height={28} style={{ borderRadius: 9 }} /><span>Trend<b>&nbsp;Draft</b></span></span>
        <span className="row" style={{ gap: 6 }}>
          <button className="iconbtn" aria-label="How to play" onClick={() => { haptic('select'); setHelp(true); }}><Icon n="help" size={19} /></button>
          <button className="pill invite" onClick={() => void inviteFriends(me.referral.link)}><Icon n="users" size={15} />Invite</button>
        </span>
      </div>
      <ContestBar me={me} offset={offset} contest={contest} onPick={setContest} />
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`}><Icon n={toast.bad ? 'x' : 'check'} />{toast.msg}</div>}
      {tab === 'draft' && <Play key={contest} me={view} contest={contest} offset={offset} reload={load} say={say} goResults={() => setTab('live')} />}
      {tab === 'live' && <Results me={view} contest={contest} goPlay={() => setTab('draft')} />}
      {tab === 'board' && <Board key={contest} me={me} contest={contest} />}
      {tab === 'invite' && <Invite me={me} say={say} />}
      <div className="foot">{t.dataBy} · <a onClick={() => openExternal('https://www.coingecko.com')}>coingecko.com</a></div>
      <nav className="nav"><div>
        {TABS.map((x) => (
          <button key={x.k} className={tab === x.k ? 'on' : ''} onClick={() => { haptic('select'); setTab(x.k); window.scrollTo(0, 0); }}><Icon n={x.icon} />{x.label}</button>
        ))}
      </div></nav>
    </>
  );
}

/** Contest picker: one card per timeframe with its own countdown to the next lock. */
function ContestBar({ me, offset, contest, onPick }: { me: Me; offset: number; contest: CId; onPick: (c: CId) => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const nowMs = Date.now() + offset;
  return (
    <div className="contests" role="tablist">
      {(me.contests ?? []).map((c) => {
        const left = c.open.cutoffMs - nowMs; const m = CONTEST[c.id];
        return (
          <button key={c.id} role="tab" aria-selected={contest === c.id} className={`contest ${contest === c.id ? 'on' : ''} ${c.open.draft ? 'in' : ''}`} onClick={() => { haptic('select'); onPick(c.id); }}>
            <span className="ct"><Icon n={m.icon} size={16} /><span className="cn">{m.name}</span></span>
            <span className="cl">{left > 0 ? fmtLeft(left) : '…'}</span>
            <span className="cs">{c.open.draft ? <><Icon n="check" size={12} />picks in</> : 'to pick'}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Play: journey + picking
function Step({ n, icon, label, sub, state }: { n: number; icon: IconName; label: string; sub: string; state: 'done' | 'active' | 'todo' }) {
  return (<div className={`step ${state}`}><div className="sdot">{state === 'done' ? <Icon n="check" size={16} /> : <Icon n={icon} size={16} />}</div><div className="slab">{n}. {label}</div><div className="ssub">{sub}</div></div>);
}

function Play({ me, contest, offset, reload, say, goResults }: { me: Me; contest: CId; offset: number; reload: () => Promise<void>; say: (m: string, bad?: boolean) => void; goResults: () => void }) {
  const saved = me.open.draft?.coins ?? [];
  const [picks, setPicks] = useState<Coin[]>(saved);
  const [picking, setPicking] = useState(saved.length === 0);
  const [tab, setTab] = useState<'trending' | 'movers' | 'top' | 'search'>('trending');
  const [list, setList] = useState<Coin[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(me.open.cutoffMs - (Date.now() + offset));
  const listRef = useRef<HTMLDivElement>(null);
  const dirty = useMemo(() => picks.map((c) => c.id).sort().join() !== saved.map((c) => c.id).sort().join(), [picks, saved]);
  const need = me.rules.draftSize;
  const c = CONTEST[contest];
  const cinfo = me.contests?.find((x) => x.id === contest);
  const winMs = cinfo?.ms ?? 86_400_000;
  const long = contest === '1d' || contest === '7d';
  const lockAt = me.open.cutoffMs, endAt = lockAt + winMs, resAt = endAt + 5 * 60_000;
  const hasSaved = saved.length === need;

  useEffect(() => { const i = setInterval(() => setLeft(me.open.cutoffMs - (Date.now() + offset)), 1000); return () => clearInterval(i); }, [me.open.cutoffMs, offset]);
  useEffect(() => { if (left <= 0) void reload(); }, [left <= 0]);
  useEffect(() => {
    if (!picking || tab === 'search') return;
    setList(null); void A.getCoins(tab).then((r) => setList(r.coins)).catch(() => setList([]));
  }, [tab, picking]);
  useEffect(() => {
    if (tab !== 'search' || q.trim().length < 2) { if (tab === 'search') setList([]); return; }
    const h = setTimeout(() => { A.searchCoins(q).then((r) => setList(r.coins)).catch((e: A.ApiError) => { setList([]); say(e.code === 'slow_down' ? t.coingeckoDown : t.err, true); }); }, 450);
    return () => clearTimeout(h);
  }, [q, tab]);

  const toggle = (coin: Coin) => {
    haptic('select');
    setPicks((p) => (p.some((x) => x.id === coin.id) ? p.filter((x) => x.id !== coin.id) : p.length >= need ? [...p.slice(1), coin] : [...p, coin]));
  };
  const submit = async () => {
    setBusy(true);
    try { await A.saveDraft(picks.map((x) => x.id), contest); haptic('success'); say('Picks locked in. Good luck!'); setPicking(false); await reload(); }
    catch (e) { haptic('error'); if ((e as A.ApiError).code === 'not_member') void reload(); say((e as A.ApiError).message || t.err, true); }
    setBusy(false);
  };
  const closed = left <= 0;
  const startPicking = () => { setPicking(true); haptic('light'); setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };

  const s1: 'done' | 'active' = hasSaved && !dirty ? 'done' : 'active';
  const s2: 'done' | 'active' | 'todo' = closed ? 'done' : s1 === 'done' ? 'active' : 'todo';
  const statusLine = closed ? 'Round is locking…' : !hasSaved ? `Pick ${need} coins before the round locks` : dirty ? 'You changed your picks. Lock them in.' : 'Your picks are saved. You can still change them until the lock.';

  return (
    <>
      <div className="card journey">
        <div className="row between"><div><div className="eyebrow">{c.name} contest · {c.len} rounds</div><div className="jt">{closed ? 'Locking…' : `Locks in ${fmtLeft(left)}`}</div></div>
          {me.streak > 0 && <span className="pill streak"><Icon n="flame" size={14} />{me.streak} in a row</span>}</div>
        <div className="steps">
          <Step n={1} icon="pencil" label="Pick" state={s1} sub={hasSaved ? 'Saved' : `${picks.length}/${need} chosen`} />
          <div className="sline" />
          <Step n={2} icon="lock" label="Lock" state={s2} sub={clock(lockAt, long)} />
          <div className="sline" />
          <Step n={3} icon="flag" label="Results" state="todo" sub={`~${clock(resAt, long)}`} />
        </div>
        <div className="tray">
          {Array.from({ length: need }).map((_, i) => {
            const coin = picks[i];
            return coin ? (
              <div key={coin.id} className="slot full" onClick={() => picking && toggle(coin)}>{picking && <span className="x"><Icon n="x" size={12} /></span>}<Av coin={coin} size={44} /><span className="sym">{coin.symbol}</span><span className="nm">{coin.name}</span></div>
            ) : (<div key={i} className="slot" onClick={startPicking}><div className="plusc"><Icon n="plus" size={18} /></div>Coin {i + 1}</div>);
          })}
        </div>
        <div className="status"><Icon n="info" size={15} />{statusLine}</div>
        <div className="how"><b>{c.name}:</b> {c.what} Picks for this round are scored on the trending lists seen from {clock(lockAt, long)} to {clock(endAt, long)}; results arrive about 5 minutes after.</div>
        {!picking && hasSaved && (
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost" style={{ flex: 1 }} onClick={startPicking}><Icon n="pencil" size={16} />Edit picks</button>
            <button className="btn" style={{ flex: 1 }} onClick={() => void inviteFriends(me.referral.link)}><Icon n="users" size={16} />Invite friends</button>
          </div>
        )}
        {!picking && !hasSaved && <button className="btn" style={{ marginTop: 14 }} onClick={startPicking}><Icon n="target" size={18} />Pick your 3 coins</button>}
        {me.last && <button className="linkrow" onClick={goResults}><span className="row"><Icon n="flag" size={16} />Last round: {me.last.score.total} points · {me.last.score.hits}/{me.last.score.picks.length} trended</span><Icon n="chevron" size={16} /></button>}
      </div>

      {picking && (
        <div ref={listRef}>
          <div className="sectionh"><Icon n="trend" size={18} /><div><div className="st">Choose your coins</div><div className="sub">Tap a coin to pick it. {t.hint}</div></div></div>
          <div className="tabs">
            {(['trending', 'movers', 'top', 'search'] as const).map((k) => <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{k === 'search' && <Icon n="search" size={14} />}{({ trending: t.trending, movers: t.movers, top: t.top, search: t.search })[k]}</button>)}
          </div>
          {tab === 'search' && <input className="search" autoFocus placeholder={t.searchPh} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div>
            {list === null && <div className="sub" style={{ padding: 16 }}>{t.loading}</div>}
            {list?.map((coin) => {
              const sel = picks.some((p) => p.id === coin.id);
              return (
                <button key={coin.id} className={`coin ${sel ? 'sel' : ''}`} onClick={() => toggle(coin)} disabled={closed}>
                  <Av coin={coin} size={42} />
                  <div className="grow"><div className="nm">{coin.name} <span>{coin.symbol}</span></div>
                    <div className="meta"><bdi>{coin.mcapRank ? `#${coin.mcapRank} · ` : ''}{fmtPrice(coin.price)}</bdi> {coin.change24h != null && <bdi className={coin.change24h >= 0 ? 'up' : 'down'}>{coin.change24h >= 0 ? '+' : ''}{coin.change24h.toFixed(1)}%</bdi>}</div></div>
                  {coin.trendingRank ? <span className="tag"><Icon n="flame" size={13} />#{coin.trendingRank} now</span> : null}
                  <span className="add"><Icon n={sel ? 'check' : 'plus'} size={18} /></span>
                </button>
              );
            })}
            {list?.length === 0 && tab === 'search' && q.length >= 2 && <Empty icon="search" title="No coins found" text="Try another name or symbol." />}
          </div>
          <div className="bar"><button className="btn" disabled={busy || closed || picks.length !== need || !dirty} onClick={() => void submit()}>
            {busy ? t.saving : picks.length !== need ? `Pick ${need - picks.length} more coin${need - picks.length > 1 ? 's' : ''}` : hasSaved ? 'Update my picks' : <><Icon n="lock" size={17} />Lock in my picks</>}</button></div>
        </div>
      )}
    </>
  );
}

function ProofPanel({ round, uid }: { round: Me['live']; uid?: number }) {
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'bad'>('idle');
  const c = round.commit;
  if (!c) return <div className="sub">{round.nEntries === 0 ? '—' : t.scoredAt}</div>;
  const verify = async () => {
    setState('busy');
    try {
      const p = await A.getMyProof(round.date);
      const v = await verifyInBrowser(p);
      setState(v.leafOk && v.rootOk && p.root === c.root ? 'ok' : 'bad');
    } catch { setState('bad'); }
  };
  void uid;
  return (
    <div>
      <div className="row between"><span className="row sec grow"><Icon n="lock" />{t.committed}</span><span className={`pill ${c.signature && c.cluster !== 'simulated' ? 'good' : ''}`}>{c.cluster === 'simulated' ? t.simulated : c.signature ? c.cluster : t.pending}</span></div>
      <div className="mono" style={{ margin: '10px 0' }}>{c.memo}</div>
      <div className="row">
        {c.explorerUrl && <button className="btn ghost small" onClick={() => openExternal(c.explorerUrl!)}>{t.viewTx}<Icon n="arrow" /></button>}
        {round.picks && <button className="btn ghost small" onClick={() => void verify()} disabled={state === 'busy'}>{state === 'busy' ? t.verifying : t.verify}</button>}
      </div>
      {state === 'ok' && <div className="ok row" style={{ marginTop: 10, fontSize: 13 }}><Icon n="check" />{t.verifyOk}</div>}
      {state === 'bad' && <div className="no row" style={{ marginTop: 10, fontSize: 13 }}><Icon n="x" />{t.verifyBad}</div>}
    </div>
  );
}


// ---------------------------------------------------------------- Results: why you got your points
function Breakdown({ p }: { p: PickScore }) {
  return (
    <div className="bk">
      <div className="row"><Av coin={p.coin} size={40} />
        <div className="grow"><div style={{ fontWeight: 500 }}>{p.coin.name} <span className="mutsym">{p.coin.symbol}</span></div>
          <div className={p.hit ? 'ok' : 'no'} style={{ fontSize: 13 }}>{p.hit ? `Trended${p.bestRank ? ` · best rank #${p.bestRank}` : ''}` : 'Did not make the trending list'}</div></div>
        <div className={`pts ${p.hit ? '' : 'miss'}`}>+{p.points}</div></div>
      {p.hit && (
        <div className="parts"><span>Trended <b>+{p.base}</b></span>{p.rankBonus > 0 && <span>Rank bonus <b>+{p.rankBonus}</b></span>}{p.contrarian > 0 && <span>Rare pick ({Math.round(p.pickShare * 100)}% chose it) <b>+{p.contrarian}</b></span>}</div>
      )}
    </div>
  );
}

function Results({ me, contest, goPlay }: { me: Me; contest: CId; goPlay: () => void }) {
  const last = me.last;
  const m = CONTEST[contest];
  return (
    <>
      <div className="sectionh"><Icon n="flag" size={18} /><div><div className="st">{m.name} results</div><div className="sub">Finished rounds show here with a full explanation of your points.</div></div></div>
      {last ? (
        <div className="card featured">
          <div className="row between"><span className="eyebrow">Round {fmtKey(last.date)}</span>{last.score.streak > 1 && <span className="pill streak"><Icon n="flame" size={14} />{last.score.streak} in a row</span>}</div>
          <div className="big" style={{ margin: '12px 0 4px' }}>{last.score.total}<small>points</small></div>
          <div className="sub">{last.score.hits} of {last.score.picks.length} picks made the trending list.</div>
          <div className="sectionlbl">How you got these points</div>
          {last.picks.map((p) => <Breakdown key={p.coinId} p={p} />)}
          {(last.score.perfect > 0 || last.score.streakBonus > 0) && <div className="parts" style={{ marginTop: 10 }}>{last.score.perfect > 0 && <span>Perfect draft (all picks trended) <b>+{last.score.perfect}</b></span>}{last.score.streakBonus > 0 && <span>Streak bonus <b>+{last.score.streakBonus}</b></span>}</div>}
          <button className="btn" style={{ marginTop: 14 }} onClick={() => shareLink(me.referral.link, `I scored ${last.score.total} points on Trend Draft (${last.score.hits}/${last.score.picks.length} coins trended). Beat me!`)}><Icon n="share" size={16} />Share my score</button>
          <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => void inviteFriends(me.referral.link)}><Icon n="users" size={16} />Invite friends</button>
        </div>
      ) : (
        <Empty icon="hourglass" title="No finished round yet" text={`Make your picks on the Play tab. Results for this ${m.len} contest appear a few minutes after the round ends.`} action={<button className="btn" style={{ marginTop: 14 }} onClick={goPlay}>Go pick coins</button>} />
      )}
      <div className="card">
        <div className="row between"><span className="eyebrow">Round in progress · {fmtKey(me.live.date)}</span><span className="pill"><Icon n="lock" size={13} />Locked</span></div>
        <div style={{ marginTop: 8 }}>
          {me.live.picks ? me.live.picks.map((p) => (
            <div className="pickrow" key={p.coin.id}><Av coin={p.coin} size={40} /><div className="grow"><div style={{ fontWeight: 500 }}>{p.coin.name} <span className="mutsym">{p.coin.symbol}</span></div></div>
              <span className={`tag ${p.hit ? 'hit' : ''}`}>{p.hit ? <><Icon n="flame" size={13} />Trending #{p.bestRank}</> : 'Not yet'}</span></div>
          )) : <Empty icon="eye" title="You are not in this round" text="You did not pick before it locked. Join the next one from the Play tab." />}
        </div>
        <div className="hr" />
        <ProofPanel round={me.live} />
      </div>
      {me.live.crowd.length > 0 && (
        <div className="card"><span className="eyebrow">Most picked coins this round</span>
          {me.live.crowd.map((c) => (<div className="pickrow" key={c.id}><Av coin={c} size={36} /><div className="grow" style={{ fontWeight: 500 }}>{c.symbol}</div><span className="pill acc">{Math.round(c.share * 100)}% of players</span></div>))}
        </div>)}
    </>
  );
}

function Board({ me, contest }: { me: Me; contest: CId }) {
  const [scope, setScope] = useState<'daily' | 'season'>('daily');
  const [data, setData] = useState<{ rows: A.BoardRow[]; date: string; season: Me['season']['season'] } | null>(null);
  useEffect(() => { setData(null); void A.getBoard(scope, undefined, contest).then(setData).catch(() => setData({ rows: [], date: '', season: me.season.season })); }, [scope]);
  const cinfo = me.contests?.find((c) => c.id === contest);
  const days = cinfo?.boardMs ? Math.round(cinfo.boardMs / 86_400_000) : 0;
  const medal = (r: number) => (r === 1 ? 'gold' : r === 2 ? 'silver' : r === 3 ? 'bronze' : '');
  return (
    <>
      <div className="sectionh"><Icon n="trophy" size={18} /><div><div className="st">{CONTEST[contest].name} leaderboard</div>
        <div className="sub">{contest === '1d' ? (scope === 'season' ? t.seasonLabel(me.season.season.n, me.season.season.start, me.season.season.end) : `Scores from ${data?.date || 'the latest finished day'}`) : `Points from this contest over the last ${days >= 1 ? (days === 1 ? '24 hours' : `${days} days`) : 'period'}.`}</div></div></div>
      {contest === '1d' && <div className="tabs"><button className={`chip ${scope === 'daily' ? 'on' : ''}`} onClick={() => setScope('daily')}>Latest day</button><button className={`chip ${scope === 'season' ? 'on' : ''}`} onClick={() => setScope('season')}>Season</button></div>}
      {contest === '1d' && scope === 'season' && me.season.rank && <div className="card slim"><Icon n="medal" size={18} />Your rank: <b>#{me.season.rank}</b> · {me.season.total} points</div>}
      <div className="card board">
        {data === null && <div className="sub">{t.loading}</div>}
        {data?.rows.length === 0 && <Empty icon="trophy" title="No scores yet" text="The board fills up when the first round finishes. Make your picks to be on it." />}
        {data?.rows.map((r) => (
          <div key={r.userId} className={`r ${r.userId === me.user.id ? 'me' : ''}`}>
            <div className={`n ${medal(r.rank)}`}>{r.rank <= 3 ? <Icon n="medal" size={16} /> : r.rank}</div>
            <div className="lav">{r.name.slice(0, 1).toUpperCase()}</div>
            <div className="grow" style={{ fontWeight: 500 }}>{r.name}{r.userId === me.user.id ? ' (you)' : ''}<div className="sub" style={{ fontSize: 12 }}>{r.hits} {r.hits === 1 ? "coin" : "coins"} trended</div></div>
            <div className="pts">{r.total}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function Invite({ me, say }: { me: Me; say: (m: string) => void }) {
  const r = me.referral;
  const copy = async () => { try { await navigator.clipboard.writeText(r.link); say('Link copied'); } catch { say(r.link); } };
  const sd = me.season;
  const steps: [IconName, string, string][] = [['share', 'Send your link', 'One tap opens Telegram\'s share sheet with a ready-made card.'], ['target', 'A friend plays', 'They open the game and lock in their first picks.'], ['gift', `You get +${r.pointsPerInvite} points`, `For each friend who plays, up to ${r.cap} friends per season.`]];
  return (
    <>
      <div className="sectionh"><Icon n="users" size={18} /><div><div className="st">Invite friends</div><div className="sub">Earn points and compete together on the leaderboard.</div></div></div>
      <div className="card"><div className="row stats"><div className="stat"><b>{r.invited}</b><span>Friends joined</span></div><div className="stat"><b>+{r.earned ?? 0}</b><span>Points earned</span></div><div className="stat"><b>{sd.rank ? `#${sd.rank}` : '—'}</b><span>Season rank</span></div></div></div>
      <div className="card">
        {steps.map(([ic, ti, tx], i) => (<div className="how3" key={ti}><div className="n3"><Icon n={ic} size={18} /></div><div><div style={{ fontWeight: 500 }}>{i + 1}. {ti}</div><div className="sub">{tx}</div></div></div>))}
        <button className="btn" style={{ marginTop: 14 }} onClick={() => void inviteFriends(r.link)}><Icon n="users" size={17} />Invite friends</button>
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => void copy()}><Icon n="copy" size={16} />Copy link</button>
        <div className="mono" style={{ marginTop: 12 }}>{r.link}</div>
      </div>
      <div className="card"><div className="eyebrow">How scoring works</div>
        <div className="parts col"><span>Pick trends on CoinGecko <b>+100</b></span><span>High rank bonus <b>up to +50</b></span><span>Rare pick bonus <b>up to +50%</b></span><span>All 3 picks trended <b>+50</b></span><span>Playing rounds in a row <b>+10 each, max +50</b></span></div></div>
    </>
  );
}
