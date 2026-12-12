/**
 * Small things, hidden. Each one is the idea again: press the mark seven
 * times and the seal comes down; move about and the inches are counted; look
 * up "inch" and the two closest players are found.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { LAYERS, Seal } from './components/Seal.tsx';
import { CloseButton } from './ui/primitives.tsx';

// ── the inches anyone has moved through here ────────────────────────────

const PITCH = 4134; // 105 metres
let inches = 0;
try { inches = Number(localStorage.getItem('inches')) || 0; } catch { /* nowhere to keep them */ }
export function useCountInches() {
  useEffect(() => {
    let y = window.scrollY;
    let at: [number, number] | null = null;
    const add = (px: number) => { inches += Math.min(px, 4000) / 96; };
    const scroll = () => { add(Math.abs(window.scrollY - y)); y = window.scrollY; };
    const move = (e: PointerEvent) => {
      if (at) add(Math.hypot(e.clientX - at[0], e.clientY - at[1]));
      at = [e.clientX, e.clientY];
    };
    const keep = setInterval(() => { try { localStorage.setItem('inches', String(Math.round(inches))); } catch { /* nowhere to keep them */ } }, 4000);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pointermove', move);
      clearInterval(keep);
    };
  }, []);
}
export function Inches() {
  const [n, setN] = useState(inches);
  useEffect(() => {
    const t = setInterval(() => setN(inches), 700);
    return () => clearInterval(t);
  }, []);
  const far = n / PITCH;
  return (
    <div className="inches">
      <div className="ruler" aria-hidden="true">
        <span className="ruler-go" style={{ width: `${Math.min(100, 100 * far)}%` }} />
        {[[0, 'own goal'], [50, 'halfway'], [100, 'their goal']].map(([x, t]) => <span key={x} className="ruler-at" style={{ left: `${x}%` }}>{t}</span>)}
      </div>
      <p><b className="inch-n">{Math.round(n).toLocaleString('en-GB')}</b> inches is how far you have moved through here. {far >= 1 ? `A pitch is 4,134 long: you have walked ${far.toFixed(1)} of them.` : `A pitch is 4,134 long, so you are ${Math.round(100 * far)}% of the way up it.`}</p>
    </div>
  );
}

// ── seven presses of the mark ───────────────────────────────────────────

/** Press it once and it is a link home. Keep pressing and it is built again, a layer a press. */
export function usePresses() {
  const [n, setN] = useState(0);
  const [down, setDown] = useState(false);
  const t = useRef(0);
  const press = useCallback(() => {
    window.clearTimeout(t.current);
    setN((k) => {
      if (k + 1 >= LAYERS) {
        setDown(true);
        return 0;
      }
      return k + 1;
    });
    t.current = window.setTimeout(() => setN(0), 2200);
  }, []);
  // one press is only a press: the layers show from the second
  return { lit: n > 1 ? n : LAYERS, press, down, lift: useCallback(() => setDown(false), []) };
}
export function Stamp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onClose, 11000);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  return (
    <div className="stamp" role="status">
      <Seal />
      <div>
        <CloseButton onClick={onClose} />
        <p className="zh" lang="zh">积微成著</p>
        <p>Seven small presses, and there it is. Small things, piled up, become plain to see.</p>
      </div>
    </div>
  );
}

// ── words the search knows ──────────────────────────────────────────────

export const WORDS: Record<string, string> = {
  wei: '微, wēi: small. The second character of the saying this is named for, and it sounds like “way”.',
  微: '微, wēi: small.',
  积: '积, jī: to pile up, to mount up.',
  mount: '积, jī: to pile up, to mount up. Also a midfielder.',
  寸: '寸, cùn: an inch. Or a leg, a boot and a ball.',
  stone: 'A stone is only layers that stayed.',
  积微成著: 'Small things, piled up, become plain to see. About has the story.',
};
