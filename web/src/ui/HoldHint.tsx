/** On a phone, where nothing hovers: how to see the cards. It goes for good once one has been opened, or it is closed. */
import { useEffect, useState } from 'react';
import { onAnswer } from '../spatial/core/hold.ts';

const KEY = 'inchstone-held';
const knows = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function HoldHint() {
  const [on, setOn] = useState(() => window.matchMedia('(hover: none), (pointer: coarse)').matches && !knows());
  useEffect(() => {
    if (!on) return;
    return onAnswer(() => { try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it says so again next time */ } });
  }, [on]);
  if (!on) return null;
  return (
    <p className="hold-hint">
      <span><b>Press and hold</b> a player, a score or a dot to see its card. Where a chart says “point at”, hold a finger there.</span>
      <button type="button" className="link" onClick={() => { setOn(false); try { localStorage.setItem(KEY, '1'); } catch { /* as above */ } }}>Got it</button>
    </p>
  );
}
