/**
 * Find a player by typing (a native datalist: keyboard, screen readers and
 * phones all handle it). Shared by Compare and Shots.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';

export function Picker({ id, label, board, value, onChange }: {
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
