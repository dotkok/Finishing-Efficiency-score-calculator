/**
 * Compare two players (Round R; the user's 2026-11-23 request). Both are
 * scored in the same population (named), so their numbers are comparable.
 * A tug-of-war per component (bars from the centre, the winner in gold),
 * the season stats with each row's winner marked, and both shot maps.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Meta, Shot } from '../data.ts';
import { shotsFor } from '../data.ts';
import type { Ranked } from '../model.ts';
import { fmt, LeagueTag } from '../ui/primitives.tsx';
import { ShotMap } from '../ui/ShotMap.tsx';

function Picker({ id, label, board, value, onChange }: {
  id: string; label: string; board: readonly Ranked[]; value: Ranked | null; onChange: (key: string) => void;
}) {
  const [text, setText] = useState(value ? `${value.name} — ${value.squad}` : '');
  useEffect(() => setText(value ? `${value.name} — ${value.squad}` : ''), [value?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const byText = useMemo(() => new Map(board.map((r) => [`${r.name} — ${r.squad}`, r.key])), [board]);
  return (
    <div className="field grow">
      <label htmlFor={id} className="kicker">{label}</label>
      <input id={id} className="input" type="search" list={`${id}-l`} value={text} autoComplete="off"
        placeholder="Search a player…" onChange={(e) => {
          setText(e.target.value);
          const k = byText.get(e.target.value);
          if (k) onChange(k);
        }} />
      <datalist id={`${id}-l`}>{board.map((r) => <option key={r.key} value={`${r.name} — ${r.squad}`} />)}</datalist>
    </div>
  );
}

function useShots(meta: Meta | null, r: Ranked | null) {
  const [s, setS] = useState<Shot[] | null>(null);
  useEffect(() => {
    setS(null);
    if (!meta || !r?.row) return;
    let live = true;
    shotsFor(meta, r.row).then((x) => live && setS(x));
    return () => {
      live = false;
    };
  }, [meta, r?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}

export function Compare({ board, population, a, b, setAB, meta }: {
  board: readonly Ranked[];
  population: string;
  a: string | null;
  b: string | null;
  setAB: (a: string | null, b: string | null) => void;
  meta: Meta | null;
}) {
  const A = board.find((r) => r.key === a) ?? board[0] ?? null;
  const B = board.find((r) => r.key === b && r.key !== A?.key) ?? board.find((r) => r.key !== A?.key) ?? null;
  const shotsA = useShots(meta, A);
  const shotsB = useShots(meta, B);
  if (!A || !B) return <p className="empty">Not enough players in this view to compare.</p>;

  const tug: { label: string; a: number; b: number; max: number; f: (v: number) => string }[] = [
    { label: 'FES', a: A.fes, b: B.fes, max: 10, f: fmt.fes },
    { label: 'Goal overperformance', a: A.comps.WGP, b: B.comps.WGP, max: 1, f: fmt.comp },
    { label: 'Shot selection', a: A.comps.SSQ, b: B.comps.SSQ, max: 1, f: fmt.comp },
    { label: 'Conversion', a: A.comps.CE, b: B.comps.CE, max: 1, f: fmt.comp },
    { label: 'Big-chance finishing', a: A.comps.BCC, b: B.comps.BCC, max: 1, f: fmt.comp },
  ];
  const ta = A.totals;
  const tb = B.totals;
  const stats = ta && tb ? [
    { label: 'Goals', a: ta.gls, b: tb.gls, f: (v: number) => String(v) },
    { label: 'xG', a: ta.xg, b: tb.xg, f: fmt.xg },
    { label: 'Goals − xG', a: ta.gMinusXg, b: tb.gMinusXg, f: fmt.signed },
    { label: 'Shots', a: ta.sh, b: tb.sh, f: (v: number) => String(v) },
    { label: 'Conversion', a: ta.gPerSh, b: tb.gPerSh, f: fmt.rate },
    { label: 'xG per shot', a: ta.xgPerSh, b: tb.xgPerSh, f: (v: number) => v.toFixed(2) },
    ...(ta.sot !== null && tb.sot !== null
      ? [{ label: 'On target', a: ta.sot / Math.max(1, ta.sh), b: tb.sot / Math.max(1, tb.sh), f: fmt.rate }] : []),
  ] : [];

  return (
    <div className="compare">
      <div className="plate pad cmp-pick">
        <Picker id="cmp-a" label="Player A" board={board} value={A} onChange={(k) => setAB(k, B.key === k ? null : B.key)} />
        <button type="button" className="pill swap" onClick={() => setAB(B.key, A.key)} aria-label="Swap the two players">⇄ Swap</button>
        <Picker id="cmp-b" label="Player B" board={board} value={B} onChange={(k) => setAB(A.key === k ? null : A.key, k)} />
      </div>
      <p className="population kicker">Both scored within {population.toLowerCase()}</p>

      <section className="plate pad" aria-label="Head to head">
        <div className="cmp-heads">
          {[A, B].map((r, k) => (
            <div key={r.key} className={k ? 'r' : 'l'}>
              <h2>{r.name}</h2>
              <p className="sub">{r.squad} · <LeagueTag league={r.league} /></p>
              <p className="rankline num">#{r.rank} · {fmt.pct(r.pct)}th pctl</p>
            </div>
          ))}
        </div>
        <ul className="tug">
          {tug.map((t, k) => {
            const winA = t.a > t.b;
            const winB = t.b > t.a;
            return (
              <li key={t.label} style={{ '--k': k } as React.CSSProperties}>
                <span className={`v l num${winA ? ' win' : ''}`}>{t.f(t.a)}</span>
                <span className="bars" aria-hidden="true">
                  <span className="half l"><span className={winA ? 'win' : ''} style={{ width: `${(Math.max(0, t.a) / t.max) * 100}%` }} /></span>
                  <span className="half r"><span className={winB ? 'win' : ''} style={{ width: `${(Math.max(0, t.b) / t.max) * 100}%` }} /></span>
                </span>
                <span className={`v r num${winB ? ' win' : ''}`}>{t.f(t.b)}</span>
                <span className="label">{t.label}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {stats.length > 0 && (
        <section className="plate pad" aria-label="The seasons">
          <table className="cmp-table">
            <thead><tr><th scope="col" className="r">{A.name}</th><th scope="col" /><th scope="col" className="l">{B.name}</th></tr></thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.label}>
                  <td className={`r num${s.a > s.b ? ' win' : ''}`}>{s.f(s.a)}</td>
                  <th scope="row">{s.label}</th>
                  <td className={`l num${s.b > s.a ? ' win' : ''}`}>{s.f(s.b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {A.row && B.row && (
        <section className="cmp-maps" aria-label="Shot maps">
          {[{ r: A, s: shotsA }, { r: B, s: shotsB }].map(({ r, s }) => (
            <div key={r.key} className="plate pad">
              <p className="kicker">{r.name}</p>
              {s ? <ShotMap shots={s} width={300} /> : <p className="hint">Loading the shots…</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
