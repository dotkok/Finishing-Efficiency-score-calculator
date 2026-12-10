/**
 * A shot in words: one vocabulary for the maps, the season's lines, the goal
 * mouth and the breakdowns (Understat's names are codes), and the note that
 * appears beside whichever mark is pointed at.
 */
import type { Shot } from '../data.ts';

export const SIT: Record<string, string> = {
  OpenPlay: 'Open play', FromCorner: 'From a corner', SetPiece: 'Set piece', DirectFreekick: 'Direct free kick', Penalty: 'Penalty',
};
export const SIT_ORDER = ['Open play', 'From a corner', 'Set piece', 'Direct free kick', 'Penalty', 'Other'];
export const BODY: Record<string, string> = { RightFoot: 'Right foot', LeftFoot: 'Left foot', Head: 'Head', OtherBodyPart: 'Other' };
export const BODY_ORDER = ['Right foot', 'Left foot', 'Head', 'Other'];
export const DIST = ['Under 6 m', '6-12 m', '12-18 m', '18-25 m', '25 m and over'];
export const MINS = ['0–15′', '15–30′', '30–45′+', '45–60′', '60–75′', '75–90′+'];
const OUT: Record<string, string> = { goal: 'Goal', saved: 'Saved', miss: 'Off target', post: 'Hit the post', blocked: 'Blocked' };

export const sitOf = (s: Shot) => SIT[s.situation] ?? 'Other';
export const bodyOf = (s: Shot) => BODY[s.shot_type] ?? 'Other';
export const metres = (s: Shot) => Math.hypot((0.5 - s.y) * 68, Math.max(0, (1 - s.x) * 105));
export const distOf = (s: Shot) => {
  const d = metres(s);
  return DIST[d < 6 ? 0 : d < 12 ? 1 : d < 18 ? 2 : d < 25 ? 3 : 4];
};
export const minOf = (s: Shot) => MINS[Math.min(5, Math.floor(Math.max(0, s.minute) / 15))];
export const outOf = (s: Shot) => OUT[s.outcome] ?? s.outcome;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "30 Aug 2026" from "2026-08-30 18:45:00", without a time zone to move the day. */
export const dayOf = (s: Shot) => {
  const [y, m, d] = s.date.slice(0, 10).split('-');
  return `${Number(d)} ${MON[Number(m) - 1] ?? m} ${y}`;
};

export function ShotNote({ s, who }: { s: Shot; who?: string }) {
  const got = s.xGOT !== null && s.xGOT !== undefined && s.on_target;
  return (
    <>
      <p className="tip-name">{outOf(s)}, {s.minute}′</p>
      {who && <p className="tip-sub">{who}</p>}
      <p className="tip-sub">{dayOf(s)} · {sitOf(s).toLowerCase()} · {bodyOf(s).toLowerCase()}</p>
      <p className="tip-nums num">xG {Number(s.xG).toFixed(2)}{got ? ` → on target ${Number(s.xGOT).toFixed(2)}` : ''} · {Math.round(metres(s))} m</p>
    </>
  );
}
