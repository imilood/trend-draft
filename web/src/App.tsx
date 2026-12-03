import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as A from './api';
import type { Coin, Me, PickScore } from './api';
import { t } from './i18n';
import { haptic, shareLink, openExternal, inTelegram, devUser, tg } from './tg';
import { verifyInBrowser } from './verify';

type Tab = 'draft' | 'live' | 'board' | 'invite';
const fmtPrice = (p: number | null) => p == null ? '' : p >= 1 ? `$${p.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `$${p.toPrecision(3)}`;
const fmtLeft = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`; return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`; };
const fmtKey = (k: string) => (k.includes(':') ? `${k.slice(k.indexOf(':') + 1).replace('T', ' ')} UTC` : `${k} UTC`);
const CONTEST_NAMES: Record<A.ContestId, string> = { '1h': '1 hour', '4h': '4 hours', '1d': 'Daily', '7d': 'Weekly' };

/** Contest picker: one card per timeframe, each with its own live countdown to the next lock. */
function ContestBar({ me, offset, contest, onPick }: { me: Me; offset: number; contest: A.ContestId; onPick: (c: A.ContestId) => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const nowMs = Date.now() + offset;
  return (
    <div className="contests">
      {(me.contests ?? []).map((c) => {
        const left = c.open.cutoffMs - nowMs;
        return (
          <button key={c.id} className={`contest ${contest === c.id ? 'on' : ''} ${c.open.draft ? 'in' : ''}`} onClick={() => { haptic('select'); onPick(c.id); }}>
            <span className="cn">{CONTEST_NAMES[c.id]}</span>
            <span className="cl">{left > 0 ? fmtLeft(left) : '…'}</span>
            <span className="cs">{c.open.draft ? <><Icon n="check" />in</> : `${c.open.nEntries ?? 0} ${t.players}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One-tap invite: Telegram's native share sheet with a prepared card (logo + Play button with the player's referral link); falls back to a t.me share link. */
async function inviteFriends(link: string) {
  const w = tg;
  if (w?.shareMessage && w.isVersionAtLeast?.('8.0')) {
    try { const r = await A.prepareShare(); w.shareMessage(r.id); haptic('success'); return; } catch { /* fall back below */ }
  }
  shareLink(link, t.inviteText);
}

function GateScreen({ gate, onChecked }: { gate: NonNullable<Me['gate']>; onChecked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [no, setNo] = useState(false);
  const recheck = async () => { setBusy(true); setNo(false); try { const r = await A.checkMembership(); if (r.member) { haptic('success'); onChecked(); } else { haptic('error'); setNo(true); } } catch { setNo(true); } setBusy(false); };
  return (
    <div className="ob">
      <div className="ic"><Icon n="lock" /></div>
      <h1>Join {gate.channel} to play</h1>
      <p>Trend Draft is for our community: results, new contests and announcements go to the channel. Join, then come back and tap "I joined".</p>
      <button className="btn" onClick={() => { haptic('light'); if (tg?.openTelegramLink) tg.openTelegramLink(gate.url); else window.open(gate.url, '_blank'); }}>Join channel</button>
      <button className="btn ghost" disabled={busy} onClick={() => void recheck()}>{busy ? t.loading : 'I joined'}</button>
      {no && <p style={{ marginTop: 12 }} className="no">Not a member yet. Join the channel first, then tap again.</p>}
    </div>
  );
}

function Av({ coin, size }: { coin: Pick<Coin, 'thumb' | 'symbol'>; size?: number }) {
  const [bad, setBad] = useState(false);
  const st = size ? { width: size, height: size } : undefined;
  return coin.thumb && !bad ? <img className="av" style={st} src={coin.thumb} alt="" onError={() => setBad(true)} /> : <div className="av" style={st}>{coin.symbol.slice(0, 2)}</div>;
}

const paths = {
  draft: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z', live: 'M3 12h4l3-9 4 18 3-9h4',
  board: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3', invite: 'M16 11a4 4 0 10-8 0 4 4 0 008 0zM3 21a7 7 0 0118 0',
  flame: 'M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 .3 1.2 1 2 2 2-1-3 0-6 1-8z', plus: 'M12 5v14M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 12h.01', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', arrow: 'M7 17L17 7M9 7h8v8',
} as const;
type IconName = keyof typeof paths;
const Icon = ({ n }: { n: IconName }) => <svg className="i" viewBox="0 0 24 24"><path d={paths[n]} /></svg>;

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(new URLSearchParams(location.search).get('tab') as Tab || 'draft');
  const [toast, setToast] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const [onboarding, setOnboarding] = useState(false);
  const [contest, setContest] = useState<A.ContestId>('1d');

  const load = useCallback(async () => {
    try { const m = await A.getMe(); setMe(m); setOffset(m.now - Date.now()); setErr(null); if (!m.user.onboarded && !new URLSearchParams(location.search).has('skipob')) setOnboarding(true); }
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

  if (err === 'unauthorized' || (!inTelegram && !devUser && err)) return <div className="ob"><div className="ic"><Icon n="trend" /></div><h1>Trend Draft</h1><p>{t.openInTelegram}</p></div>;
  if (err && !me) return <div className="ob"><p>{t.err}</p><button className="btn" onClick={() => void load()}>{t.retry}</button></div>;
  if (!me) return <div className="ob"><p>{t.loading}</p></div>;
  if (me.gate && !me.gate.member) return <GateScreen gate={me.gate} onChecked={() => void load()} />;
  if (onboarding) return <Onboarding onDone={() => { setOnboarding(false); void A.markOnboarded(); }} />;

  const cv = me.contests?.find((c) => c.id === contest);
  const view: Me = cv ? { ...me, open: cv.open, live: cv.live, last: cv.last, lastDate: cv.lastDate, streak: cv.streak } : me;
  return (
    <>
      <div className="brand"><span className="row" style={{ gap: 8 }}><img src="/favicon.svg" alt="" width={26} height={26} style={{ borderRadius: 8 }} /><span>Trend<b>&nbsp;Draft</b></span></span>
        <span className="row"><button className="pill invite" onClick={() => void inviteFriends(me.referral.link)}><Icon n="invite" />Invite</button>{me.streak > 0 && <span className="pill streak"><Icon n="flame" />{t.streak(me.streak)}</span>}<span className="pill">{me.stats.players} {t.players}</span></span></div>
      <ContestBar me={me} offset={offset} contest={contest} onPick={setContest} />
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`}><Icon n={toast.bad ? 'x' : 'check'} />{toast.msg}</div>}
      {tab === 'draft' && <Draft key={contest} me={view} contest={contest} offset={offset} reload={load} say={say} />}
      {tab === 'live' && <Live me={view} contest={contest} say={say} />}
      {tab === 'board' && <Board key={contest} me={me} contest={contest} />}
      {tab === 'invite' && <Invite me={me} say={say} />}
      <div className="foot">{t.dataBy} · <a onClick={() => openExternal('https://www.coingecko.com')}>coingecko.com</a><br />{t.how}: {t.howD}</div>
      <nav className="nav"><div>
        {(['draft', 'live', 'board', 'invite'] as Tab[]).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { haptic('select'); setTab(k); window.scrollTo(0, 0); }}><Icon n={k} />{({ draft: t.tabDraft, live: t.tabLive, board: t.tabBoard, invite: t.tabInvite })[k]}</button>
        ))}
      </div></nav>
    </>
  );
}

function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const slides: { ic: IconName; t: string; d: string }[] = [{ ic: 'trend', t: t.ob1t, d: t.ob1d }, { ic: 'target', t: t.ob2t, d: t.ob2d }, { ic: 'lock', t: t.ob3t, d: t.ob3d }];
  const s = slides[i];
  return (
    <div className="ob">
      <div className="ic"><Icon n={s.ic} /></div><h1>{s.t}</h1><p>{s.d}</p>
      <div className="dots">{slides.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
      <button className="btn" onClick={() => (i < 2 ? setI(i + 1) : onDone())}>{i < 2 ? t.next : t.start}</button>
      {i < 2 && <button className="btn ghost" onClick={onDone}>{t.skip}</button>}
    </div>
  );
}

function Draft({ me, contest, offset, reload, say }: { me: Me; contest: A.ContestId; offset: number; reload: () => Promise<void>; say: (m: string, bad?: boolean) => void }) {
  const saved = me.open.draft?.coins ?? [];
  const [picks, setPicks] = useState<Coin[]>(saved);
  const [tab, setTab] = useState<'trending' | 'movers' | 'top' | 'search'>('trending');
  const [list, setList] = useState<Coin[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(me.open.cutoffMs - (Date.now() + offset));
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const dirty = useMemo(() => picks.map((c) => c.id).sort().join() !== saved.map((c) => c.id).sort().join(), [picks, saved]);
  const need = me.rules.draftSize;

  useEffect(() => { const i = setInterval(() => setLeft(me.open.cutoffMs - (Date.now() + offset)), 1000); return () => clearInterval(i); }, [me.open.cutoffMs, offset]);
  useEffect(() => { if (left <= 0) void reload(); }, [left <= 0]);
  useEffect(() => {
    if (tab === 'search') return;
    setList(null); void A.getCoins(tab).then((r) => setList(r.coins)).catch(() => setList([]));
  }, [tab]);
  useEffect(() => {
    if (tab !== 'search' || q.trim().length < 2) { if (tab === 'search') setList([]); return; }
    const h = setTimeout(() => { A.searchCoins(q).then((r) => setList(r.coins)).catch((e: A.ApiError) => { setList([]); say(e.code === 'slow_down' ? t.coingeckoDown : t.err, true); }); }, 450);
    return () => clearTimeout(h);
  }, [q, tab]);

  const toggle = (c: Coin) => {
    haptic('select');
    setPicks((p) => (p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : p.length >= need ? [...p.slice(1), c] : [...p, c]));
  };
  const submit = async () => {
    setBusy(true);
    try { const r = await A.saveDraft(picks.map((c) => c.id), contest); haptic('success'); setCardUrl(r.cardUrl); say(t.saved); await reload(); }
    catch (e) { haptic('error'); if ((e as A.ApiError).code === 'not_member') void reload(); say((e as A.ApiError).message || t.err, true); }
    setBusy(false);
  };
  const closed = left <= 0;

  return (
    <>
      <div className="row between"><div><div className="h1">{contest === '1d' ? t.draftTitle : `${CONTEST_NAMES[contest]} contest`}</div><div className="sub">{contest === '1d' ? t.pick3 : `Pick 3 coins you think will be on CoinGecko's trending list during ${CONTEST_NAMES[contest] === '1 hour' ? 'the next hour' : CONTEST_NAMES[contest] === '4 hours' ? 'the next 4 hours' : 'next week'}.`}</div></div></div>
      <div className="row between" style={{ margin: '8px 0 0' }}><span className="pill">{fmtKey(me.open.date)}</span><span className={`pill ${closed ? '' : 'acc'}`}>{closed ? t.closed : `${t.closesIn} ${fmtLeft(left)}`}</span></div>
      <div className="tray">
        {Array.from({ length: need }).map((_, i) => {
          const c = picks[i];
          return c ? (
            <div key={c.id} className="slot full" onClick={() => toggle(c)}><span className="x"><Icon n="x" /></span><Av coin={c} /><span className="sym">{c.symbol}</span><span className="nm">{c.name}</span></div>
          ) : (<div key={i} className="slot"><Icon n="plus" />{t.slotEmpty}</div>);
        })}
      </div>
      <div className="sub" style={{ fontSize: 12, margin: '4px 2px 0' }}>{t.hint}</div>
      <div className="tabs">
        {(['trending', 'movers', 'top', 'search'] as const).map((k) => <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{({ trending: t.trending, movers: t.movers, top: t.top, search: t.search })[k]}</button>)}
      </div>
      {tab === 'search' && <input className="search" autoFocus placeholder={t.searchPh} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div>
        {list === null && <div className="sub" style={{ padding: 16 }}>{t.loading}</div>}
        {list?.map((c) => {
          const sel = picks.some((p) => p.id === c.id);
          return (
            <button key={c.id} className={`coin ${sel ? 'sel' : ''}`} onClick={() => toggle(c)} disabled={closed}>
              <Av coin={c} />
              <div className="grow"><div className="nm">{c.name} <span>{c.symbol}</span></div>
                <div className="meta"><bdi>{c.mcapRank ? `#${c.mcapRank} · ` : ''}{fmtPrice(c.price)}</bdi> {c.change24h != null && <bdi className={c.change24h >= 0 ? 'up' : 'down'}>{c.change24h >= 0 ? '+' : ''}{c.change24h.toFixed(1)}%</bdi>}</div></div>
              {c.trendingRank ? <span className="tag"><Icon n="flame" />#{c.trendingRank}</span> : null}
              <span className="add"><Icon n={sel ? 'check' : 'plus'} /></span>
            </button>
          );
        })}
        {list?.length === 0 && tab === 'search' && q.length >= 2 && <div className="sub" style={{ padding: 16 }}>—</div>}
      </div>
      {saved.length === need && !dirty && (
        <div className="card"><div className="sub">{t.saved}. Challenge your friends: +{me.referral.pointsPerInvite} points for each friend who plays.</div>
          <button className="btn" style={{ marginTop: 12 }} onClick={() => void inviteFriends(me.referral.link)}>Invite friends</button></div>
      )}
      <div className="bar"><button className="btn" disabled={busy || closed || picks.length !== need || !dirty} onClick={() => void submit()}>
        {busy ? t.saving : picks.length !== need ? t.pickMore(need - picks.length) : saved.length ? t.update : t.lock}</button></div>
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

function PickLine({ p }: { p: PickScore }) {
  return (
    <div className="pickrow"><Av coin={p.coin} />
      <div className="grow"><div style={{ fontWeight: 500 }}>{p.coin.name} <span style={{ color: 'var(--mut2)', fontWeight: 400 }}>{p.coin.symbol}</span></div>
        <div className={p.hit ? 'ok' : 'no'} style={{ fontSize: 13 }}>{p.hit ? `${t.hitSoFar} · ${t.rank} #${p.bestRank}${p.contrarian > 0 ? ` · ${t.rare} +${p.contrarian}` : ''}` : t.miss}</div></div>
      <div className={`pts ${p.hit ? '' : 'miss'}`}>+{p.points}</div></div>
  );
}

function Live({ me, contest, say }: { me: Me; contest: A.ContestId; say: (m: string, bad?: boolean) => void }) {
  const last = me.last;
  void say;
  return (
    <>
      {last && (
        <div className="card featured">
          <div className="row between"><span className="sec">{contest === '1d' ? t.yesterday : `${CONTEST_NAMES[contest]} · last round`} · {fmtKey(last.date)}</span>{last.score.streak > 1 && <span className="pill streak"><Icon n="flame" />{t.streak(last.score.streak)}</span>}</div>
          <div className="big" style={{ margin: '14px 0 6px' }}>{last.score.total}<small>{t.points}</small></div>
          <div className="sub">{t.trendedOf(last.score.hits, last.score.picks.length)}{last.score.perfect ? ` · ${t.perfect} +${last.score.perfect}` : ''}{last.score.streakBonus ? ` · ${t.streakBonus} +${last.score.streakBonus}` : ''}</div>
          <div style={{ marginTop: 6 }}>{last.picks.map((p) => <PickLine key={p.coinId} p={p} />)}</div>
          <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => void inviteFriends(me.referral.link)}>Invite friends</button>
          <button className="btn" style={{ marginTop: 14 }} onClick={() => shareLink(me.referral.link, `I scored ${last.score.total} points on Trend Draft (${last.score.hits}/${last.score.picks.length} coins trended). Beat me!`)}>{t.share}</button>
          {last.cardUrl && <img className="cardimg" src={last.cardUrl} alt="" loading="lazy" />}
          {last.round.commit && <div className="hr" />}
          {last.round.commit && <div className="mono">{last.round.commit.memo}</div>}
        </div>
      )}
      <div className="card">
        <div className="row between"><span className="sec">{t.liveTitle} · {fmtKey(me.live.date)}</span><span className="pill"><Icon n="lock" />{t.locked}</span></div>
        <div style={{ marginTop: 8 }}>
          {me.live.picks ? me.live.picks.map((p) => (
            <div className="pickrow" key={p.coin.id}><Av coin={p.coin} /><div className="grow"><div style={{ fontWeight: 500 }}>{p.coin.name} <span style={{ color: 'var(--mut2)', fontWeight: 400 }}>{p.coin.symbol}</span></div></div>
              <span className={`tag ${p.hit ? 'hit' : ''}`}>{p.hit ? <><Icon n="flame" />{t.hitSoFar} #{p.bestRank}</> : t.notYet}</span></div>
          )) : <div className="sub">{t.noPicksToday}</div>}
        </div>
        <div className="hr" />
        <ProofPanel round={me.live} />
      </div>
      {me.live.crowd.length > 0 && (
        <div className="card"><span className="sec">{t.crowd}</span>
          {me.live.crowd.map((c) => (<div className="pickrow" key={c.id}><Av coin={c} /><div className="grow" style={{ fontWeight: 500 }}>{c.symbol}</div><span className="pill acc">{Math.round(c.share * 100)}%</span></div>))}
        </div>)}
    </>
  );
}

function Board({ me, contest }: { me: Me; contest: A.ContestId }) {
  const [scope, setScope] = useState<'daily' | 'season'>('daily');
  const [data, setData] = useState<{ rows: A.BoardRow[]; date: string; season: Me['season']['season'] } | null>(null);
  useEffect(() => { setData(null); void A.getBoard(scope, undefined, contest).then(setData).catch(() => setData({ rows: [], date: '', season: me.season.season })); }, [scope]);
  return (
    <>
      <div className="h1">{t.tabBoard}</div>
      {contest !== '1d' && <div className="sub">{CONTEST_NAMES[contest]} contest · {me.contests?.find((c) => c.id === contest)?.boardMs ? `last ${Math.round((me.contests.find((c) => c.id === contest)!.boardMs) / 86_400_000)} days` : ''}</div>}
      {contest === '1d' && <div className="tabs"><button className={`chip ${scope === 'daily' ? 'on' : ''}`} onClick={() => setScope('daily')}>{t.today}</button><button className={`chip ${scope === 'season' ? 'on' : ''}`} onClick={() => setScope('season')}>{t.season}</button></div>}
      {contest === '1d' && scope === 'season' && <div className="sub" style={{ marginBottom: 6 }}>{t.seasonLabel(me.season.season.n, me.season.season.start, me.season.season.end)}{me.season.rank ? ` · ${t.rankLabel}: #${me.season.rank} (${me.season.total})` : ''}</div>}
      {contest === '1d' && scope === 'daily' && data?.date && <div className="sub">{data.date}</div>}
      <div className="card board">
        {data === null && <div className="sub">{t.loading}</div>}
        {data?.rows.length === 0 && <div className="sub">{t.noScores}</div>}
        {data?.rows.map((r) => (
          <div key={r.userId} className={`r ${r.userId === me.user.id ? 'me' : ''}`}><div className="n">{r.rank}</div><div className="grow" style={{ fontWeight: 500 }}>{r.name}{r.userId === me.user.id ? ` (${t.you})` : ''}</div><div className="pts">{r.total}</div></div>
        ))}
      </div>
    </>
  );
}

function Invite({ me, say }: { me: Me; say: (m: string) => void }) {
  const r = me.referral;
  const copy = async () => { try { await navigator.clipboard.writeText(r.link); say(t.copied); } catch { say(r.link); } };
  const sd = me.season;
  return (
    <>
      <div className="h1">{t.inviteTitle}</div><div className="sub">{t.inviteD(r.pointsPerInvite, r.cap)}</div>
      <div className="card"><div className="row"><div className="stat"><b>{r.invited}</b><span>{t.invited}</span></div><div className="stat"><b>+{r.earned ?? 0}</b><span>earned from invites</span></div><div className="stat"><b>{sd.total}</b><span>{t.season} · {t.points}</span></div><div className="stat"><b>{sd.rank ? `#${sd.rank}` : '—'}</b><span>{t.rankLabel}</span></div></div></div>
      <div className="card"><div className="mono" style={{ marginBottom: 12 }}>{r.link}</div>
        <button className="btn" onClick={() => void inviteFriends(r.link)}>Invite friends</button>
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => shareLink(r.link, t.inviteText)}>{t.sendInvite}</button>
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => void copy()}>{t.copy}</button></div>
    </>
  );
}
