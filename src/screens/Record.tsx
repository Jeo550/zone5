import { newBests, retests } from '../lib/lifts';
import { abilityDelta, analyze, ABILITY_UP_KEY } from '../lib/analysis';
import { FEATURES } from '../lib/features';
import { useEffect, useRef, useState } from 'react';
import { db, type Move, type Plan, type Sport, type Workout } from '../lib/db';
import { KIND, searchMoves, type MoveDef } from '../lib/movements';
import { useLive, useSession, go } from '../App';
import { TIMER_RESULT_KEY, TIMER_SETUP_KEY, type TimerSetup } from './Timer';
import { BENCHMARKS, benchMoves, findBench, type Bench } from '../lib/benchmarks';
import { WodInput, type WodText } from '../WodInput';
import type { ParsedWod } from '../lib/wodparse';
import { moveName } from '../lib/util';
import { CARDIO, MODALITIES, mmss } from '../lib/cardio';
import { findMove } from '../lib/movements';
import { addPhotos, MAX_PHOTOS } from '../lib/photos';
import { compareText, displayResult, isBetter, labelDate, wodName, sameLevel, moveText, resultLabel, resultPlaceholder, sameWod, today, setsLabel, fmtLabel, tagLabel } from '../lib/util';

const FORMATS = ['For Time', 'AMRAP', 'EMOM', 'Tabata', '근력', CARDIO];
const DRAFT_KEY = 'zone5-record-draft';
// 타이머로 갔다 올 때 사진은 sessionStorage에 넣기엔 커서 메모리에 잠깐 둠
let draftPhotos: string[] = [];
// 한 칸 입력에서 온 동작은 어느 글에서 왔는지(src) 적어 둬서, 글을 더 써도 손으로 고친 값이 남게 한다
type RMove = Move & { src?: string };
interface Snap {
  sport: Sport; format: string; sets: number; name: string; moves: RMove[]; rx: boolean; capMin: string; every: string; team: number; rm: number; tags: string[]; good: string; bad: string; next: string;
  day: string; result: string; duration: string; capped: boolean; planId?: number; photos: string[]; unread: number; strength: ParsedWod | null; strOn: boolean; strResult: string;
  cMod: string; cMode: 'dist' | 'cal' | 'time'; cAmt: string; cUnit: 'dist' | 'cal'; cSplits: string[]; wodText: WodText;
  refs: { seen: typeof BLANK | null; loadedWod: (typeof BLANK & { moves: RMove[] }) | null; wasLoaded: boolean; reordered: boolean; fromText: string[]; removed: string[]; strKey: string };
}
const plain = (ms: RMove[]): Move[] => ms.map(({ src: _s, ...m }) => { void _s; return m; });
const BLANK = { format: 'For Time', sets: 1, rm: 0, cap: '', every: '1', name: '', team: 1 };
const TAGS = ['컨디션 좋음', '컨디션 별로', '페이스 조절 성공', '초반 오버페이스', '그립 털림', '호흡 힘듦', '스케일함', '무릎·허리 불편'];

interface RecordProps { editId?: number; date?: string; sport?: string; again?: number; resume?: boolean; bench?: string; plan?: number; pre?: boolean }
const DRAFT_DAYS = 2;

// 쓰다 만 기록 이어 쓰기: 새 기록, 고치기, 다시 하기마다 따로 이 폰에 남긴다
export function Record(props: RecordProps) {
  const { profile } = useSession();
  const { editId, date, again, bench, plan, pre, resume } = props;
  const key = [profile.id, editId ? 'edit' + editId : again ? 'again' + again : plan ? 'plan' + plan : bench ? 'bench' + bench : 'new', pre ? 'pre' : '', date || ''].join(':');
  const [draft, setDraft] = useState<Snap | null | undefined>(undefined); // undefined: 아직 찾는 중
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (resume) { setDraft(null); return; }
    const old = Date.now() - DRAFT_DAYS * 86400000;
    db.drafts.filter((d) => d.at < old).delete()
      .then(() => db.drafts.get(key)).then((d) => setDraft((d?.data as Snap) || null)).catch(() => setDraft(null));
  }, [key, resume]);
  if (draft === undefined) return <main className="screen" />;
  return <RecordForm key={round} {...props} draftKey={key} saved={draft} onFresh={async () => { await db.drafts.delete(key); setDraft(null); setRound((r) => r + 1); }} />;
}

function RecordForm({ editId, date, sport: sportParam, again, resume, bench, plan, pre, draftKey, saved, onFresh }: RecordProps & { draftKey: string; saved: Snap | null; onFresh: () => void }) {
  const { profile, toast } = useSession();
  const all = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const plans = useLive(() => db.plans.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Plan[]);
  const [loaded, setLoaded] = useState(!!saved || (!editId && !again && !plan));
  const [planId, setPlanId] = useState<number | undefined>(plan);
  const [sport, setSport] = useState<Sport>(FEATURES.hyrox && sportParam === 'hyrox' ? 'hyrox' : 'crossfit');
  const [format, setFormat] = useState('For Time');
  const [sets, setSets] = useState(1);
  const [name, setName] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [moves, setMoves] = useState<RMove[]>([]);
  const [inputKey, setInputKey] = useState(0);
  const [unread, setUnread] = useState(0);
  const unreadOk = useRef(false);
  const seen = useRef<typeof BLANK | null>(null); // 글에서 마지막으로 읽은 값
  const loadedWod = useRef<(typeof BLANK & { moves: RMove[] }) | null>(null); // 글을 쓰기 전에 불러와 있던 와드
  const wasLoaded = useRef(false); // 다시 하기·넣어 둔 와드·벤치마크에서 온 동작인지
  const reordered = useRef(false);
  const fromText = useRef(new Set<string>());
  const removed = useRef(new Set<string>()); // 글에는 있지만 손으로 뺀 동작
  const [strength, setStrength] = useState<ParsedWod | null>(null); // 와드와 같이 적힌 근력
  const [strOn, setStrOn] = useState(true);
  const [strResult, setStrResult] = useState('');
  const strKey = useRef('');
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<MoveDef | null>(null);
  const [amount, setAmount] = useState('');
  const [kg, setKg] = useState('');
  const [editIdx, setEditIdx] = useState<number | null>(null); // 고치는 중인 동작 줄
  const [mvName, setMvName] = useState(''); // 직접 추가한 동작 이름 고치기
  const [result, setResult] = useState('');
  const [duration, setDuration] = useState('');
  const [rx, setRx] = useState(true);
  const [capMin, setCapMin] = useState('');
  const [every, setEvery] = useState('1');
  const [capped, setCapped] = useState(false);
  const [team, setTeam] = useState(1);
  const [rm, setRm] = useState(0);
  const [timerMode, setTimerMode] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [good, setGood] = useState('');
  const [bad, setBad] = useState('');
  const [next, setNext] = useState('');
  const [day, setDay] = useState(date || today());
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  // CARDIO: 종목, 기준(거리·칼로리·시간), 한 세트 양, 시간 기준일 때 단위, 세트별 기록
  const [cMod, setCMod] = useState('row');
  const [cMode, setCMode] = useState<'dist' | 'cal' | 'time'>('dist');
  const [cAmt, setCAmt] = useState('');
  const [cUnit, setCUnit] = useState<'dist' | 'cal'>('dist');
  const [cSplits, setCSplits] = useState<string[]>([]);
  const fromCardio = (w: Pick<Workout, 'moves' | 'capMin' | 'splits' | 'sets'>) => {
    const m = w.moves[0]; if (!m) return;
    const mo = MODALITIES.find((x) => x.dist === m.key || x.cal === m.key); if (!mo) return;
    const isCal = mo.cal === m.key;
    setCMod(mo.id);
    if (w.capMin) { setCMode('time'); setCAmt(String(w.capMin)); setCUnit(isCal ? 'cal' : 'dist'); }
    else { setCMode(isCal ? 'cal' : 'dist'); setCAmt(m.amount); }
    setCSplits((w.splits || []).map((x) => mmss(x.sec)));
  };

  const wodText = useRef<WodText>(saved?.wodText || { text: '', picks: {} });
  const snap = (): Snap => ({
    sport, format, sets, name, moves, rx, capMin, every, team, rm, tags, good, bad, next, day, result, duration, capped, planId, photos, unread, strength, strOn, strResult,
    cMod, cMode, cAmt, cUnit, cSplits, wodText: wodText.current,
    refs: { seen: seen.current, loadedWod: loadedWod.current, wasLoaded: wasLoaded.current, reordered: reordered.current, fromText: [...fromText.current], removed: [...removed.current], strKey: strKey.current }
  });
  const applySnap = (d: Snap) => {
    setSport(d.sport); setFormat(d.format); setSets(d.sets); setName(d.name); setMoves(d.moves); setRx(d.rx); setCapMin(d.capMin); setEvery(d.every); setTeam(d.team); setRm(d.rm);
    setTags(d.tags); setGood(d.good); setBad(d.bad); setNext(d.next); setDay(d.day); setResult(d.result); setDuration(d.duration); setCapped(d.capped); setPlanId(d.planId); setPhotos(d.photos);
    setUnread(d.unread); setStrength(d.strength); setStrOn(d.strOn); setStrResult(d.strResult);
    setCMod(d.cMod); setCMode(d.cMode); setCAmt(d.cAmt); setCUnit(d.cUnit); setCSplits(d.cSplits);
    const r = d.refs;
    seen.current = r.seen; loadedWod.current = r.loadedWod; wasLoaded.current = r.wasLoaded; reordered.current = r.reordered; strKey.current = r.strKey;
    fromText.current = new Set(r.fromText); removed.current = new Set(r.removed);
  };
  // 처음 상태에서 바뀐 게 있으면 잠깐 뒤에 저장하고, 화면을 떠날 때는 바로 저장
  const clean = useRef<string | null>(null); // 손대기 전 상태
  const unsaved = useRef<Snap | null>(null);
  const finished = useRef(false); // 저장을 끝냈으면 더 남기지 않음
  const flush = useRef(() => {});
  flush.current = () => { const d = unsaved.current; if (!d || finished.current) return; unsaved.current = null; db.drafts.put({ key: draftKey, at: Date.now(), data: d }).catch(() => null); };
  const dropDraft = async () => { finished.current = true; unsaved.current = null; await db.drafts.delete(draftKey).catch(() => null); };
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush.current(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); flush.current(); };
  }, []);
  useEffect(() => {
    if (!loaded || finished.current) return;
    const d = snap(), now = JSON.stringify(d);
    if (clean.current === null) { clean.current = saved ? '' : now; return; }
    if (now === clean.current) { unsaved.current = null; void db.drafts.delete(draftKey).catch(() => null); return; }
    unsaved.current = d;
    const t = setTimeout(() => flush.current(), 500);
    return () => clearTimeout(t);
  });

  useEffect(() => {
    if (saved) { applySnap(saved); return; }
    // 타이머에서 넘어온 결과
    if (!editId) {
      try {
        if (resume) {
          const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
          if (d) {
            setSport(d.sport); setFormat(d.format); setSets(d.sets); setName(d.name); setMoves(d.moves); setRx(d.rx); setCapMin(d.capMin); setEvery(d.every);
            setTeam(d.team); setRm(d.rm); setTags(d.tags); setGood(d.good); setBad(d.bad); setNext(d.next); setDay(d.day); setResult(d.result); setDuration(d.duration);
            if (d.planId) setPlanId(d.planId);
            setPhotos(draftPhotos);
          }
        }
        const t = JSON.parse(sessionStorage.getItem(TIMER_RESULT_KEY) || 'null');
        if (t) {
          sessionStorage.removeItem(TIMER_RESULT_KEY);
          setFormat(t.format); if (t.sets) setSets(t.sets); if (t.capMin) setCapMin(String(t.capMin)); if (t.every) setEvery(String(t.every));
          if (t.capped) setCapped(true); setResult(t.result || ''); if (t.durationMin) setDuration(String(t.durationMin));
          if (t.name) setName(t.name);
        }
      } catch { /* ignore */ }
    }
    if (bench) { const b = findBench(bench); if (b) pickBench(b); }
    if (plan) { db.plans.get(plan).then((p) => { if (p) loadPlan(p); setLoaded(true); }); return; }
    const src = editId || again;
    if (!src) return;
    db.workouts.get(src).then((w) => {
      if (!w) { setLoaded(true); return; }
      wasLoaded.current = true;
      setSport(w.sport); setFormat(w.format); setSets(w.sets || 1); setName(w.name); setMoves(w.moves.map((m) => ({ ...m })));
      setRx(w.rx); setCapMin(w.capMin ? String(w.capMin) : ''); setEvery(String(w.every || 1)); setTeam(w.team || 1); setRm(w.rm || 0);
      if (w.format === CARDIO) { fromCardio(w); if (!editId) setCSplits([]); }
      if (editId) {
        setResult(w.result); setCapped(!!w.capped);
        setDuration(w.durationMin ? String(w.durationMin) : ''); setTags(w.tags); setGood(w.good); setBad(w.bad); setNext(w.next); setDay(w.date);
        setPhotos(w.photos || []);
      }
      setLoaded(true);
    });
  }, [editId, again, resume]);

  useEffect(() => { if (pending) amountRef.current?.focus(); }, [pending]);

  const sugg = searchMoves(q);
  const isCardio = format === CARDIO;
  const cm = MODALITIES.find((x) => x.id === cMod) || MODALITIES[0];
  const cModes = ([['dist', '거리'], ['cal', '칼로리'], ['time', '시간']] as const).filter(([id]) => (id === 'dist' ? !!cm.dist : id === 'cal' ? !!cm.cal : true));
  const mode = cModes.some(([id]) => id === cMode) ? cMode : cModes[0][0];
  const tUnit: 'dist' | 'cal' = mode === 'time' ? (cUnit === 'cal' && cm.cal ? 'cal' : cm.dist ? 'dist' : 'cal') : mode === 'cal' ? 'cal' : 'dist';
  const cKey = (tUnit === 'cal' ? cm.cal : cm.dist) || '';
  const cAmtN = Number(cAmt) || 0;
  const toSec = (t: string) => { const ps = t.trim().split(':').map(Number); if (!t.trim() || ps.some((x) => Number.isNaN(x))) return 0; return ps.reduce((a, x) => a * 60 + x, 0) * (ps.length === 1 ? 60 : 1); };
  const splitSecs = mode !== 'time' && sets > 1 ? Array.from({ length: sets }, (_, i) => toSec(cSplits[i] || '')) : [];
  const cardioMoves: Move[] = isCardio && cKey ? [{ key: cKey, name: findMove(cKey)?.en || cm.label, kind: tUnit === 'cal' ? 'c' : 'd', amount: mode === 'time' ? '' : String(cAmtN || '') }] : [];
  const cardioName = isCardio ? `${cm.label === 'BIKEERG' ? 'BikeErg' : cm.label.charAt(0) + cm.label.slice(1).toLowerCase()} ${mode === 'time' ? `${cAmtN || '?'}분` : `${cAmtN || '?'}${tUnit === 'cal' ? 'cal' : 'm'}`}${sets > 1 ? ` × ${sets}` : ''}` : '';
  const cardioResult = !isCardio ? '' : mode === 'time' ? (result.trim() ? result.trim().replace(/\s+/g, '') + (/[a-z]$/i.test(result.trim()) ? '' : tUnit === 'cal' ? 'cal' : 'm') : '')
    : splitSecs.length ? (splitSecs.every((x) => x > 0) ? mmss(splitSecs.reduce((a, b) => a + b, 0)) : '') : result.trim();
  const cardioPace = (() => {
    if (!isCardio || !cAmtN) return '';
    if (mode === 'time') { const v = parseFloat(result); if (!v) return ''; return tUnit === 'cal' ? `${(v / sets / cAmtN).toFixed(1)} cal/min` : cm.per ? `${mmss((cAmtN * 60 * sets) / v * cm.per)} /${cm.per >= 1000 ? 'km' : cm.per + 'm'}` : ''; }
    const tot = splitSecs.length ? (splitSecs.every((x) => x > 0) ? splitSecs.reduce((a, b) => a + b, 0) : 0) : toSec(result);
    if (!tot) return '';
    return tUnit === 'cal' ? `${((cAmtN * (splitSecs.length || 1)) / tot * 60).toFixed(1)} cal/min` : cm.per ? `${mmss((tot / (cAmtN * (splitSecs.length || 1))) * cm.per)} /${cm.per >= 1000 ? 'km' : cm.per + 'm'}` : '';
  })();
  const autoName = format === '근력' && moves[0] ? moves[0].name + (rm ? ` ${rm}RM` : '') : format;
  const draft = { format, name: isCardio && !name.trim() ? cardioName : name.trim() ? name : autoName, sets, rm, team, rx, moves: isCardio ? cardioMoves : plain(moves), capMin: Number(capMin) || undefined, every: Number(every) || undefined } as Workout;
  const finalResult = isCardio ? cardioResult : capped && format === 'For Time' ? (result.trim() ? 'CAP ' + result.trim().replace(/^CAP\s*/i, '') : '') : result.trim();
  const history = all.filter((w) => w.id !== editId && sameWod(w, draft)).sort((a, b) => b.date.localeCompare(a.date));
  const peers = history.filter((w) => sameLevel(w, draft)); // 비교는 Rx끼리, Scaled끼리
  const last = peers[0] || history[0];
  const best = peers.reduce<Workout | undefined>((b, w) => (!b || isBetter(format, w.result, b.result) ? w : b), undefined);
  const cmp = last && sameLevel(last, draft) && finalResult && last.result ? compareText(format, finalResult, last.result) : null;

  // 내가 만든 WOD 이름 목록 (불러오기용)
  const names = Array.from(new Map(all.filter((w) => w.name.trim()).sort((a, b) => a.date.localeCompare(b.date)).map((w) => [w.format + '|' + w.name.trim().toLowerCase(), w])).values());
  const nq = name.trim().toLowerCase();
  const nameSugg = nameFocus && nq ? names.filter((w) => w.name.toLowerCase().includes(nq) && w.name !== name).slice(0, 4) : [];
  const benchSugg = nameFocus && nq && sport === 'crossfit' ? BENCHMARKS.filter((b) => b.name.toLowerCase().startsWith(nq) && b.name !== name && !nameSugg.some((w) => w.name.toLowerCase() === b.name.toLowerCase())).slice(0, 4) : [];
  const [benchOpen, setBenchOpen] = useState(false);
  const benchBest = (n: string) => all.filter((w) => w.sport === 'crossfit' && w.name.trim().toLowerCase() === n.toLowerCase() && w.result).reduce<Workout | undefined>((b, w) => (!b || isBetter(w.format, w.result, b.result) ? w : b), undefined);
  const pickBench = (b: Bench) => {
    setBenchOpen(false); resetInput(); wasLoaded.current = true;
    setName(b.name); setFormat(b.format); setSets(b.sets || 1); setSport('crossfit'); setRm(0); setTeam(1);
    setMoves(benchMoves(b, profile.gender)); setNameFocus(false);
  };

  // 한 칸 입력으로 읽은 와드 채우기. 글에서 바뀐 것만 고쳐서 손으로 바꾼 값을 덮지 않는다
  const applyParsed = (p: ParsedWod | null) => {
    setUnread(p ? p.unread.length + (p.strength?.unread.length || 0) : 0); unreadOk.current = false;
    const now = p ? { format: p.format as string, sets: p.sets || 1, rm: p.rm || 0, cap: p.capMin ? String(p.capMin) : '', every: String(p.every || 1), name: p.name, team: p.team || 1 } : BLANK;
    // 불러온 와드(다시 하기, 넣어 둔 와드)에 새로 쓰기 시작하면 통째로 바꾸고, 글을 다 지우면 되돌린다
    if (p && !seen.current && wasLoaded.current) loadedWod.current = { format, sets, rm, cap: capMin, every, name, team, moves };
    const back = loadedWod.current;
    const prev = seen.current || BLANK, to = !p && back ? back : now, all = (p && !seen.current && !!back) || (!p && !!back);
    if (all || prev.format !== to.format || (isCardio && p?.moves.length)) setFormat(to.format);
    if (all || prev.sets !== to.sets) setSets(to.sets);
    if (all || prev.rm !== to.rm) setRm(to.rm);
    if (all || prev.cap !== to.cap) setCapMin(to.cap);
    if (all || prev.every !== to.every) setEvery(to.every);
    if (all || prev.name !== to.name) setName(to.name);
    if (all || prev.team !== to.team) setTeam(to.team);
    seen.current = p ? now : null;
    if (p) setSport('crossfit');
    cancelMove();
    const count = new Map<string, number>();
    const fresh: RMove[] = (p?.moves || []).map((m) => { const k = JSON.stringify(m), n = (count.get(k) || 0) + 1; count.set(k, n); return { ...m, src: k + '#' + n }; });
    fresh.forEach((m) => { if (!fromText.current.has(m.src!)) removed.current.delete(m.src!); });
    fromText.current = new Set(fresh.map((m) => m.src!));
    if (!p && back) { setMoves(back.moves); loadedWod.current = null; }
    else {
      const manual = back ? [] : moves.filter((m) => !m.src);
      const next = fresh.filter((m) => !removed.current.has(m.src!)).map((m) => moves.find((x) => x.src === m.src) || m);
      const at = (m: RMove) => { const i = moves.indexOf(m); return i < 0 ? moves.length : i; };
      if (reordered.current) next.sort((a, b) => at(a) - at(b)); // 손으로 바꾼 순서는 지킨다
      setMoves([...next, ...manual]);
    }
    const st = p?.strength || null, sk = st ? JSON.stringify([st.sets, st.rm, st.moves]) : '';
    if (sk !== strKey.current) {
      strKey.current = sk; setStrOn(true);
      const top = Math.max(0, ...((st?.moves[0]?.kg || '').match(/\d+(\.\d+)?/g) || []).map(Number));
      setStrResult(top ? String(top) : '');
    }
    setStrength(st);
  };
  // 목록에서 와드를 통째로 고르면 쓰던 글은 비운다
  const resetInput = () => { wodText.current = { text: '', picks: {} }; seen.current = null; loadedWod.current = null; reordered.current = false; fromText.current = new Set(); removed.current = new Set(); strKey.current = ''; setStrength(null); setUnread(0); setInputKey((k) => k + 1); };
  const stopForUnread = () => {
    if (!unread || unreadOk.current) return false;
    unreadOk.current = true;
    toast(`못 읽은 줄 ${unread}개가 있어요. 한 번 더 누르면 빼고 저장해요`);
    document.getElementById('wod-unread')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return true;
  };

  const pickWod = (w: Workout) => {
    setName(w.name); setFormat(w.format); setSets(w.sets || 1); setSport(w.sport); setRx(w.rx); setRm(w.rm || 0); setTeam(w.team || 1); setCapMin(w.capMin ? String(w.capMin) : '');
    if (!moves.length) setMoves(w.moves.map((m) => ({ ...m })));
    setNameFocus(false);
  };

  // 미리 넣어 둔 WOD 불러오기
  const loadPlan = (p: Plan) => {
    resetInput(); wasLoaded.current = true;
    setPlanId(p.id); setSport(p.sport); setFormat(p.format); setSets(p.sets || 1); setName(p.name); setMoves(p.moves.map((m) => ({ ...m })));
    setRx(p.rx); setCapMin(p.capMin ? String(p.capMin) : ''); setEvery(String(p.every || 1)); setTeam(p.team || 1); setRm(p.rm || 0);
    if (p.format === CARDIO) fromCardio(p);
    setDay(p.date > today() ? today() : p.date);
  };
  const t0 = today();
  const waiting = !editId && !again && !planId && !pre && !bench ? plans.filter((p) => p.date <= t0).sort((a, b) => b.date.localeCompare(a.date)) : [];

  const strName = strength?.moves[0] ? strength.moves[0].name + (strength.rm ? ` ${strength.rm}RM` : '') : '';
  const savePlan = async () => {
    if (saving) return;
    if (isCardio ? !cAmtN : !name.trim() && !moves.length) { toast(isCardio ? '거리·칼로리·시간을 넣어 주세요' : 'WOD 이름이나 동작을 하나 이상 넣어 주세요'); return; }
    if (stopForUnread()) return;
    setSaving(true);
    const p: Plan = {
      profileId: profile.id!, date: day, sport, format, name: isCardio ? name.trim() || cardioName : name.trim() || (format === '근력' && moves[0] ? moves[0].name : format), sets: sport === 'crossfit' ? sets : undefined,
      capMin: (format === 'For Time' || format === 'AMRAP') && Number(capMin) ? Number(capMin) : isCardio && mode === 'time' ? cAmtN : undefined,
      every: format === 'EMOM' && Number(every) > 1 ? Number(every) : undefined,
      team: team > 1 ? team : undefined, rm: format === '근력' && rm ? rm : undefined, rx, moves: isCardio ? cardioMoves : plain(moves), createdAt: Date.now()
    };
    if (strength && strOn) await db.plans.add({ profileId: profile.id!, date: day, sport: 'crossfit', format: '근력', name: strName, sets: strength.sets, rm: strength.rm, rx: true, moves: strength.moves, createdAt: Date.now() - 1 });
    if (planId) await db.plans.update(planId, p); else await db.plans.add(p);
    await dropDraft();
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    toast('와드를 넣어 뒀어요. 운동 끝나고 홈에서 기록을 넣어 주세요');
    go('home');
  };

  const startTimer = () => {
    const snap = { sport, format, sets, name, moves, rx, capMin, every, team, rm, tags, good, bad, next, day, result, duration, planId };
    const lines = [sets > 1 && format !== 'EMOM' ? `${sets} Rounds` : '', ...moves.map(moveText)].filter(Boolean);
    const setup: TimerSetup = {
      mode: format as TimerSetup['mode'], name: name.trim() || format, lines, fromRecord: true,
      cap: format === 'For Time' ? Number(capMin) || undefined : undefined,
      minutes: format === 'AMRAP' ? Number(capMin) || 12 : undefined,
      every: format === 'EMOM' ? Number(every) || 1 : undefined,
      rounds: format === 'EMOM' ? sets : format === 'Tabata' ? (sets > 1 ? sets : 8) : undefined
    };
    draftPhotos = photos;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(snap)); sessionStorage.setItem(TIMER_SETUP_KEY, JSON.stringify(setup)); } catch { /* ignore */ }
    go('timer');
  };

  const pick = (m: MoveDef) => { setPending(m); setAmount(''); setKg(''); setQ(''); setEditIdx(null); setMvName(m.ko); };
  const isCustom = (key: string) => key.startsWith('custom-');
  // 저장된 동작 줄 고치기: 눌러서 횟수·무게(직접 추가한 동작은 이름도)를 바꿈
  const editMove = (i: number) => {
    const mv = moves[i];
    const def = findMove(mv.key);
    setPending(def ? { ...def, kind: mv.kind } : { key: mv.key, en: '', ko: mv.name, kind: mv.kind, muscles: [] });
    setAmount(mv.amount); setKg(mv.kg || ''); setMvName(mv.name); setEditIdx(i); setQ('');
  };
  const cancelMove = () => { setPending(null); setEditIdx(null); };
  const addMove = () => {
    if (!pending) return;
    const custom = isCustom(pending.key) && mvName.trim();
    const mv: Move = { key: pending.key, name: custom ? mvName.trim() : pending.en || pending.ko, kind: pending.kind, amount: amount.trim(), kg: KIND[pending.kind].weight && kg.trim() ? kg.trim() : undefined };
    if (editIdx !== null && moves[editIdx]) setMoves(moves.map((m, j) => (j === editIdx ? { ...mv, src: m.src } : m)));
    else setMoves([...moves, mv]);
    setPending(null); setEditIdx(null);
  };
  const moveUp = (i: number) => { if (i <= 0) return; reordered.current = true; const next = [...moves]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; setMoves(next); if (editIdx === i) setEditIdx(i - 1); else if (editIdx === i - 1) setEditIdx(i); };
  const removeMove = (i: number) => { if (moves[i].src) removed.current.add(moves[i].src!); setMoves(moves.filter((_, j) => j !== i)); if (editIdx !== null) cancelMove(); };
  const toggleTag = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);

  const save = async () => {
    if (saving) return;
    if (isCardio ? !cAmtN : !name.trim() && !moves.length) { toast(isCardio ? '거리·칼로리·시간을 넣어 주세요' : 'WOD 이름이나 동작을 하나 이상 넣어 주세요'); return; }
    if (stopForUnread()) return;
    setSaving(true);
    const prev = all.filter((w) => w.id !== editId && sameWod(w, draft) && sameLevel(w, draft) && w.date <= day);
    const pr = prev.length > 0 && finalResult !== '' && prev.every((w) => !w.result || isBetter(format, finalResult, w.result));
    const w: Workout = {
      profileId: profile.id!, date: day, sport, format, sets: sport === 'crossfit' ? sets : undefined, name: isCardio ? draft.name.trim() : name.trim() || autoName, result: finalResult,
      capMin: (format === 'For Time' || format === 'AMRAP') && Number(capMin) ? Number(capMin) : isCardio && mode === 'time' ? cAmtN : undefined, capped: format === 'For Time' && capped ? true : undefined,
      every: format === 'EMOM' && Number(every) > 1 ? Number(every) : undefined,
      team: team > 1 ? team : undefined, rm: format === '근력' && rm ? rm : undefined,
      durationMin: Number(duration) || undefined, rx, moves: isCardio ? cardioMoves : plain(moves), ...(isCardio ? { splits: splitSecs.length && splitSecs.every((x) => x > 0) ? splitSecs.map((sec, i) => ({ label: `Set ${i + 1}`, sec })) : undefined } : {}), tags, good: good.trim(), bad: bad.trim(), next: next.trim(), pr,
      photos: photos.length ? photos : undefined,
      createdAt: Date.now()
    };
    // 와드와 같이 적힌 근력은 기록 하나로 따로 저장
    let base = all;
    if (strength && strOn && !editId) {
      const s: Workout = { profileId: profile.id!, date: day, sport: 'crossfit', format: '근력', name: strName, sets: strength.sets, rm: strength.rm, result: strResult.trim(), rx: true, moves: strength.moves, tags: [], good: '', bad: '', next: '', pr: false, createdAt: Date.now() - 1 };
      const before = all.filter((x) => sameWod(x, s) && x.date <= day);
      s.pr = before.length > 0 && s.result !== '' && before.every((x) => !x.result || isBetter('근력', s.result, x.result));
      base = [...all, { ...s, id: (await db.workouts.add(s)) as number }];
    }
    const bests = newBests(base, { ...w, id: editId || undefined }), again = retests(base, { ...w, id: editId || undefined });
    w.best = bests.length ? bests.map((b) => ({ name: b.name, lb: b.now })) : undefined;
    let id: number;
    if (editId) { const { createdAt: _c, ...rest } = w; void _c; await db.workouts.update(editId, rest); id = editId; }
    else id = (await db.workouts.add(w)) as number;
    if (planId && !editId) await db.plans.delete(planId);
    await dropDraft();
    draftPhotos = [];
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    try { // 저장 전후 능력 비교 → 공유 화면에서 보여 줌
      const up = { ...abilityDelta(analyze(all, profile.gender), analyze([...base.filter((x) => x.id !== id), { ...w, id }], profile.gender), id), bests, retest: again };
      if (up.rows.length || bests.length || again.length) sessionStorage.setItem(ABILITY_UP_KEY, JSON.stringify(up)); else sessionStorage.removeItem(ABILITY_UP_KEY);
    } catch { /* ignore */ }
    toast(pr ? '새 PR이에요!' : base !== all ? '근력과 와드를 따로 저장했어요' : '저장했어요');
    go('workout?id=' + id + '&saved=1'); // 저장하면 기록 요약 → 거기서 Share
  };

  const moveCard = pending ? (
          <div className="card col" style={{ gap: 10, border: '1px solid var(--accent-border)' }}>
            <div className="between"><span style={{ fontWeight: 600 }}>{editIdx !== null && <span className="display" style={{ color: 'var(--accent-text)', letterSpacing: 1, marginRight: 6 }}>EDIT {editIdx + 1}</span>}{isCustom(pending.key) ? mvName || pending.ko : pending.en || pending.ko} <span className="muted small">{pending.en ? pending.ko : ''}</span></span><button type="button" className="btn-ghost btn" style={{ minHeight: 32 }} onClick={cancelMove}>Cancel</button></div>
            {isCustom(pending.key) && editIdx !== null && <label className="label">동작 이름<input value={mvName} onChange={(e) => setMvName(e.target.value)} /></label>}
            <span className="small muted">{KIND[pending.kind].hint}{KIND[pending.kind].weight ? ' · 라운드마다 무게가 다르면 쉼표로 (95,115,135), 소수점도 돼요' : ''}</span>
            <div className={KIND[pending.kind].weight ? 'grid2' : ''}>
              <label className="label">{KIND[pending.kind].amountLabel}<input ref={amountRef} className="num" inputMode="text" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={KIND[pending.kind].ph} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMove(); } }} /></label>
              {KIND[pending.kind].weight && <label className="label">Weight (lb)<input className="num" inputMode="text" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="95 또는 95,115,135" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMove(); } }} /></label>}
            </div>
            <button type="button" className="btn btn-light" onClick={addMove}>{editIdx !== null ? 'Save' : 'Add'}</button>
          </div>
  ) : null;

  if (!loaded) return <main className="screen" />;

  return (
    <main className="screen">
      <div className="between">
        <span className="row" style={{ gap: 10, minWidth: 0 }}><h1 className="h1" style={{ whiteSpace: 'nowrap', fontSize: 24 }}>{editId ? 'Edit Workout' : again ? 'RUN IT BACK'  : pre ? "Plan Today's WOD" : 'Log Workout'}</h1>{!editId && !pre && FEATURES.timer && <a href="#/timer" className="tag" style={{ textDecoration: 'none', color: 'var(--text2)' }}>Timer</a>}</span>
        <label className="small muted" style={{ position: 'relative', whiteSpace: 'nowrap', flexShrink: 0 }}>
          {labelDate(day)} ▾
          <input type="date" value={day} max={pre ? undefined : today()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="날짜" style={{ position: 'absolute', inset: 0, opacity: 0, minHeight: 0 }} />
        </label>
      </div>

      {saved && (
        <div className="between" style={{ marginTop: -8 }}>
          <span className="small muted">쓰던 기록을 이어서 보여 드려요.</span>
          <button type="button" className="btn btn-ghost" style={{ minHeight: 44, padding: '0 4px', color: 'var(--accent-text)', fontSize: 13 }} onClick={() => { finished.current = true; unsaved.current = null; onFresh(); }}>{editId ? '원래대로' : '새로 쓰기'}</button>
        </div>
      )}
      {pre && <span className="small muted" style={{ marginTop: -8 }}>와드만 먼저 넣어 두고, 운동이 끝나면 홈에서 골라 기록을 넣어요.</span>}
      {planId && !pre && <div className="card-accent small" style={{ padding: '10px 14px' }}>미리 넣어 둔 와드예요. 결과만 넣고 저장하면 돼요.</div>}
      {waiting.length > 0 && (
        <div className="card-accent col" style={{ gap: 8 }}>
          <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>Log your planned WOD?</span>
          {waiting.slice(0, 3).map((p) => (
            <button key={p.id} type="button" className="btn between" style={{ minHeight: 48, textAlign: 'left' }} onClick={() => loadPlan(p)}>
              <span className="col" style={{ gap: 0, minWidth: 0 }}><b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</b><span className="small muted">{labelDate(p.date)} · {p.format}{setsLabel(p)}</span></span>
              <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600, whiteSpace: 'nowrap' }}>불러오기 ›</span>
            </button>
          ))}
        </div>
      )}

      {!editId && <WodInput key={inputKey} gender={profile.gender} startOpen={!again && !planId} initial={wodText.current.text ? wodText.current : undefined} onText={(t) => { wodText.current = t; }} onParsed={applyParsed} />}

      {strength && (
        <section className="card col" style={{ gap: 10 }}>
          <div className="between"><h2 className="h2">Strength</h2><button type="button" className="chip" aria-pressed={strOn} onClick={() => setStrOn(!strOn)}>{strOn ? '같이 저장' : '저장 안 함'}</button></div>
          {strength.moves.map((m, i) => <span key={i} style={{ opacity: strOn ? 1 : 0.4 }}>{moveText(m)}{setsLabel({ sport: 'crossfit', sets: strength.sets })}</span>)}
          {strOn && !pre && <label className="label">Best Weight (lb)<input className="num" inputMode="decimal" value={strResult} onChange={(e) => setStrResult(e.target.value.replace(/[^\d.]/g, ''))} placeholder="예: 225" /></label>}
          <span className="small muted">와드와 따로 기록돼요.</span>
        </section>
      )}

      {!isCardio && (
      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">Movements</h2>
        {moves.length > 0 && <span className="small muted" style={{ marginTop: -4 }}>동작을 누르면 횟수·무게를 고칠 수 있어요.</span>}
        {moves.map((m, i) => (
          <div key={i} className="list-row" style={editIdx === i ? { borderColor: 'var(--accent-line)', color: 'var(--accent-text)' } : undefined}>
            <span className="num muted" style={{ width: 20 }}>{i + 1}</span>
            <button type="button" onClick={() => editMove(i)} aria-label={moveName(m) + ' 고치기'} style={{ flex: 1, background: 'transparent', border: 'none', padding: '8px 0', textAlign: 'left', color: 'inherit', font: 'inherit' }}>{moveText(m)}</button>
            {i > 0 && <button type="button" className="btn-ghost btn" style={{ minHeight: 40, padding: '0 8px' }} aria-label={moveName(m) + ' 위로'} onClick={() => moveUp(i)}>↑</button>}
            <button type="button" className="btn-ghost btn" style={{ minHeight: 40, padding: '0 8px' }} aria-label={moveName(m) + ' 빼기'} onClick={() => removeMove(i)}>✕</button>
          </div>
        )).flatMap((row, i) => (editIdx === i && pending ? [row, <div key={'edit-' + i}>{moveCard}</div>] : [row]))}
        {pending && editIdx === null ? moveCard : (
          <div className="col" style={{ gap: 6 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="동작 검색 (예: ㅅ, 스, th)" aria-label="동작 검색"
              onFocus={(e) => { const el = e.currentTarget; setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 350); }} style={{ scrollMarginTop: 16 }} />
            {sugg.length > 0 && (
              <div className="suggest">
                {sugg.map((m) => <button key={m.key} type="button" onClick={() => pick(m)}><span><b>{m.en || m.ko}</b> <span className="muted small">{m.ko}</span></span><span className="tag">{KIND[m.kind].label}</span></button>)}
              </div>
            )}
            {q.trim() && sugg.length === 0 && (
              <button type="button" className="btn" onClick={() => pick({ key: 'custom-' + q.trim(), en: '', ko: q.trim(), kind: 'r', muscles: [] })}>“{q.trim()}” 직접 추가</button>
            )}
          </div>
        )}
      </section>
      )}


      {FEATURES.hyrox && <div className="seg" role="group" aria-label="종목">
        <button type="button" aria-pressed={sport === 'crossfit'} onClick={() => setSport('crossfit')}>CrossFit</button>
        <button type="button" aria-pressed={sport === 'hyrox'} onClick={() => setSport('hyrox')}>HYROX</button>
      </div>}

      <div className="chips" role="group" aria-label="형식">
        {FORMATS.map((f) => <button key={f} type="button" className="chip" aria-pressed={format === f} onClick={() => setFormat(f)}>{fmtLabel(f)}</button>)}
      </div>

      {sport === 'crossfit' && (
        <div className="between card" style={{ padding: '8px 8px 8px 16px' }}>
          <span className="col" style={{ gap: 0 }}>
            <span style={{ fontWeight: 600 }}>{format === '근력' || isCardio ? 'Sets' : 'Rounds'}</span>
            <span className="small muted">{format === 'EMOM' ? '몇 분(라운드) 동안 했는지' : format === 'AMRAP' ? '같은 AMRAP을 몇 번 했는지' : format === '근력' ? '예: 5x5면 5' : isCardio ? '인터벌이면 세트 수, 한 번이면 1' : '예: 5 Rounds For Time이면 5'}</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <button type="button" className="btn" style={{ minHeight: 44, width: 44, padding: 0, fontSize: 20 }} aria-label="세트 줄이기" disabled={sets <= 1} onClick={() => setSets(Math.max(1, sets - 1))}>−</button>
            <input className="num" inputMode="numeric" aria-label="세트 수" value={sets} onChange={(e) => setSets(Math.max(1, Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 1)))} style={{ width: 56, minHeight: 44, textAlign: 'center', fontSize: 20, padding: 0 }} />
            <button type="button" className="btn" style={{ minHeight: 44, width: 44, padding: 0, fontSize: 20 }} aria-label="세트 늘리기" onClick={() => setSets(Math.min(99, sets + 1))}>+</button>
          </span>
        </div>
      )}

      {(format === 'For Time' || format === 'AMRAP' || format === 'EMOM') && (
        <div className="grid2">
          {format === 'EMOM'
            ? <label className="label">Every<span className="row" style={{ gap: 6 }}><input className="num" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, ''))} placeholder="1" /><span className="small muted" style={{ whiteSpace: 'nowrap' }}>min</span></span></label>
            : <label className="label">{format === 'AMRAP' ? 'AMRAP (min)' : 'Time Cap (min)'}<input className="num" inputMode="numeric" value={capMin} onChange={(e) => setCapMin(e.target.value.replace(/\D/g, ''))} placeholder={format === 'AMRAP' ? '예: 20' : '예: 12'} /></label>}
          <span />
        </div>
      )}

      <div className="col" style={{ gap: 6 }}>
        <div className="between"><span className="label" style={{ margin: 0 }}>WOD Name</span>{sport === 'crossfit' && <button type="button" className="small" aria-expanded={benchOpen} onClick={() => setBenchOpen(!benchOpen)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-text)', fontWeight: 600 }}>{benchOpen ? 'Close' : 'Benchmarks ›'}</button>}</div>
        {benchOpen && (
          <div className="card" style={{ padding: 0, maxHeight: 360, overflowY: 'auto' }}>
            {BENCHMARKS.map((b) => { const best = benchBest(b.name); return (
              <button key={b.name} type="button" onClick={() => pickBench(b)} style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid var(--line)', padding: '12px 16px', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{b.name} <span className="tag" style={{ marginLeft: 4 }}>{b.kind === 'Hero' ? 'Hero' : 'Girl'}</span></span>
                  <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.desc}</span>
                </span>
                <span className="num" style={{ fontSize: 16, color: best ? 'var(--text)' : 'var(--faint)' }}>{best ? displayResult(best.format, best.result) : '—'}</span>
              </button>
            ); })}
          </div>
        )}
        <label className="label" aria-label="WOD Name"><input value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setNameFocus(true)} onBlur={() => setTimeout(() => setNameFocus(false), 150)} placeholder={isCardio ? cardioName : sport === 'hyrox' ? '예: 하이록스 시뮬레이션' : '예: Fran, 오늘의 와드'} style={{ fontWeight: 600 }} /></label>
        {(nameSugg.length > 0 || benchSugg.length > 0) && (
          <div className="suggest">
            {benchSugg.map((b) => <button key={b.name} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickBench(b)}><span className="col" style={{ gap: 0, alignItems: 'flex-start' }}><b>{b.name}</b><span className="small muted">{b.desc}</span></span><span className="tag">Benchmark</span></button>)}
            {nameSugg.map((w) => <button key={w.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickWod(w)}><span style={{ fontWeight: 600 }}>{w.name}</span><span className="tag">내 WOD · {w.format}{setsLabel(w)}</span></button>)}
          </div>
        )}
        {last && (
          <div className="card-accent col" style={{ gap: 4 }}>
            <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>지난번 {wodName(last)}{last.format === '근력' || isCardio ? '' : last.rx ? ' · Rx' : ' · Scaled'} · {labelDate(last.date)}</span>
            <span className="small">기록 {displayResult(last.format, last.result) || '-'}{best && best.result ? ` · 최고 ${displayResult(best.format, best.result)}` : ''}</span>
            {cmp && <span className="small" style={{ fontWeight: 600, color: cmp.good ? 'var(--text)' : 'var(--accent-text)' }}>지금 입력: {displayResult(format, finalResult)} · {cmp.text}</span>}
            {last.next && <span className="small muted">Next Time: {last.next}</span>}
            {!last.next && last.bad && <span className="small muted">To Improve: {last.bad}</span>}
          </div>
        )}
      </div>

      {isCardio && (
      <section className="col" style={{ gap: 10 }}>
        <h2 className="h2">Cardio</h2>
        <div className="chips" role="group" aria-label="종목">{MODALITIES.map((m) => <button key={m.id} type="button" className="chip" aria-pressed={cm.id === m.id} onClick={() => setCMod(m.id)}>{m.label}</button>)}</div>
        <div className="seg" role="group" aria-label="기준">{cModes.map(([id, l]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setCMode(id)}>{l}</button>)}</div>
        {mode === 'time' && cm.dist && cm.cal && <div className="seg" role="group" aria-label="결과 단위"><button type="button" aria-pressed={tUnit === 'dist'} onClick={() => setCUnit('dist')}>Distance</button><button type="button" aria-pressed={tUnit === 'cal'} onClick={() => setCUnit('cal')}>Calories</button></div>}
        <label className="label">{mode === 'time' ? '한 세트 시간 (분)' : mode === 'cal' ? '한 세트 칼로리' : '한 세트 거리 (m)'}<input className="num" inputMode="decimal" value={cAmt} onChange={(e) => setCAmt(e.target.value.replace(/[^\d.]/g, ''))} placeholder={mode === 'time' ? '예: 20' : mode === 'cal' ? '예: 20' : cm.id === 'run' ? '예: 400, 5000' : '예: 500, 2000'} style={{ fontSize: 20 }} /></label>
      </section>
      )}

      {pre ? null : <>
      {FEATURES.timer && !editId && format !== '근력' && !isCardio && (
        <div className="grid2">
          <button type="button" className="btn" aria-pressed={!timerMode} style={!timerMode ? { borderColor: 'var(--text)' } : undefined} onClick={() => setTimerMode(false)}>기록만 입력</button>
          <button type="button" className="btn" aria-pressed={timerMode} style={timerMode ? { borderColor: 'var(--accent-line)', color: 'var(--accent-text)' } : undefined} onClick={() => setTimerMode(true)}>혼자 수행 (타이머)</button>
        </div>
      )}

      {FEATURES.timer && timerMode && !editId && format !== '근력' && !isCardio ? (
        <div className="card-accent col" style={{ gap: 10 }}>
          <span className="small">이 WOD에 맞춰 타이머를 세팅해요. {format === 'For Time' ? (capMin ? `타임캡 ${capMin}분.` : '타임캡 없음.') : format === 'AMRAP' ? `${capMin || 12}분 AMRAP.` : format === 'EMOM' ? `${every || 1}분마다 ${sets}라운드.` : `20초 운동 · 10초 휴식 × ${sets > 1 ? sets : 8}.`} 끝나면 이 화면으로 돌아와 결과가 채워져요.</span>
          <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={startTimer}>타이머 시작</button>
        </div>
      ) : (
      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">Result</h2>
        {format === '근력' && (
          <div className="chips" role="group" aria-label="RM">
            {[[1, '1RM'], [3, '3RM'], [5, '5RM'], [0, 'Best Set']].map(([v, l]) => <button key={l} type="button" className="chip" aria-pressed={rm === v} onClick={() => setRm(v as number)}>{l}</button>)}
          </div>
        )}
        {format === 'For Time' && (
          <div className="label">Result
            <div className="seg" role="group" aria-label="타임캡 결과"><button type="button" aria-pressed={!capped} onClick={() => setCapped(false)}>Finished</button><button type="button" aria-pressed={capped} onClick={() => setCapped(true)}>Time-capped</button></div>
          </div>
        )}
        {isCardio && splitSecs.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="small muted">Splits (m:ss)</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6 }}>
              {Array.from({ length: sets }, (_, i) => <input key={i} className="num" inputMode="text" aria-label={`${i + 1}세트 기록`} value={cSplits[i] || ''} placeholder={`${i + 1}세트`} onChange={(e) => { const a = [...cSplits]; a[i] = e.target.value; setCSplits(a); }} style={{ textAlign: 'center', padding: 0 }} />)}
            </div>
          </div>
        )}
        {isCardio && (cardioPace || (splitSecs.length > 0 && cardioResult)) && (
          <div className="card-accent between" style={{ padding: '10px 14px' }}>
            <span className="small">{splitSecs.length > 0 && cardioResult ? `합계 ${cardioResult} · ` : ''}평균 페이스</span>
            <b className="num" style={{ fontSize: 18 }}>{cardioPace || '—'}</b>
          </div>
        )}
        <div className="grid2">
          {isCardio && splitSecs.length > 0 ? <span /> :
          <label className="label">{isCardio ? (mode === 'time' ? (tUnit === 'cal' ? '총 칼로리' : '총 거리 (m)') : sets > 1 ? '총 시간' : 'Time') : capped && format === 'For Time' ? '캡까지 한 개수' : resultLabel(format)}<input className="num" value={result} onChange={(e) => setResult(e.target.value)} placeholder={isCardio ? (mode === 'time' ? (tUnit === 'cal' ? '예: 250' : '예: 5000') : '예: 1:45') : capped && format === 'For Time' ? '예: 135' : resultPlaceholder(format)} style={{ fontSize: 20 }} /></label>}
          <label className="label">Duration (min)<input className="num" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))} placeholder="예: 60" /></label>
        </div>
        {!isCardio && <div className="grid2">
          <div className="seg" role="group" aria-label="Rx 또는 스케일"><button type="button" aria-pressed={rx} onClick={() => setRx(true)}>Rx</button><button type="button" aria-pressed={!rx} onClick={() => setRx(false)}>Scaled</button></div>
          <div className="seg" role="group" aria-label="개인 또는 팀"><button type="button" aria-pressed={team === 1} onClick={() => setTeam(1)}>Solo</button><button type="button" aria-pressed={team === 2} onClick={() => setTeam(2)} style={{ whiteSpace: 'nowrap', letterSpacing: 0, padding: '0 4px' }}>Team of 2</button></div>
        </div>}
      </section>
      )}

      <section className="col" style={{ gap: 10 }}>
        <div className="between"><h2 className="h2">Photos</h2><span className="small muted num">{photos.length} / {MAX_PHOTOS}</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {photos.map((p, i) => (
            <div key={i} style={{ position: 'relative', aspectRatio: '4 / 5', borderRadius: 14, overflow: 'hidden', border: '1px solid var(--line2)' }}>
              <button type="button" onClick={() => i > 0 && setPhotos([p, ...photos.filter((_, j) => j !== i)])} aria-label={i ? `${i + 1}번째 사진을 대표 사진으로` : '대표 사진'} style={{ position: 'absolute', inset: 0, padding: 0, border: 'none', background: 'none' }}>
                <img src={p} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </button>
              {i === 0 && <span className="eyebrow" style={{ position: 'absolute', left: 6, bottom: 6, background: 'rgba(0,0,0,0.7)', color: 'var(--text)', borderRadius: 999, padding: '3px 8px', fontSize: 9 }}>Cover</span>}
              <button type="button" aria-label={`${i + 1}번째 사진 빼기`} onClick={() => setPhotos(photos.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.7)', color: 'var(--text)', fontSize: 12, padding: 0 }}>✕</button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <div style={{ aspectRatio: '4 / 5', borderRadius: 14, border: '1px dashed var(--line3)', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', gap: 6, padding: 8 }}>
              <span className="eyebrow" style={{ textAlign: 'center', color: 'var(--text2)' }}>{photoBusy ? 'Loading' : 'Add Photo'}</span>
              <button type="button" className="chip" disabled={photoBusy} onClick={() => camRef.current?.click()} style={{ minHeight: 34, padding: 0 }}>Camera</button>
              <button type="button" className="chip" disabled={photoBusy} onClick={() => galRef.current?.click()} style={{ minHeight: 34, padding: 0 }}>Gallery</button>
            </div>
          )}
        </div>
        <span className="small muted">첫 사진이 대표 사진이에요. 다른 사진을 누르면 대표가 돼요. 휴대폰 안에만 저장돼요.</span>
        {[camRef, galRef].map((r, k) => (
          <input key={k} ref={r} type="file" accept="image/*" multiple={k === 1} capture={k === 0 ? 'environment' : undefined} hidden
            onChange={async (e) => { const fs = e.target.files; if (!fs?.length) return; setPhotoBusy(true); try { setPhotos(await addPhotos(photos, fs)); } finally { setPhotoBusy(false); e.target.value = ''; } }} />
        ))}
      </section>

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">Feedback</h2>
        <div className="chips">{TAGS.map((t) => <button key={t} type="button" className="chip" aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>{tagLabel(t)}</button>)}</div>
        <label className="label">Went Well<textarea value={good} onChange={(e) => setGood(e.target.value)} placeholder="예: Thruster 언브로큰 유지" /></label>
        <label className="label">To Improve<textarea value={bad} onChange={(e) => setBad(e.target.value)} placeholder="예: Pull-up 2라운드에서 끊김" /></label>
        <label className="label">Next Time<textarea value={next} onChange={(e) => setNext(e.target.value)} placeholder="같은 WOD를 다시 하면 여기 적은 게 먼저 보여요" /></label>
      </section>

      <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} disabled={saving} onClick={save}>Save Workout</button>
      {!editId && <button type="button" className="btn btn-ghost" disabled={saving} onClick={savePlan}>{planId ? '와드만 고쳐 두고 기록은 나중에' : '와드만 저장하고 기록은 나중에'}</button>}
      </>}
      {pre && <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} disabled={saving} onClick={savePlan}>{planId ? '와드 고치기' : '와드 넣어 두기'}</button>}
    </main>
  );
}
