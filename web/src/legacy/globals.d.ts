/** What the legacy D3 renderers put on window (see src/legacy/*.js). */

type Theme = 'dark' | 'light';
type Players = readonly unknown[];

interface FERenderers {
  renderHRDiagram(id: string, players: Players, theme: Theme): void;
  renderBubble(id: string, players: Players, theme: Theme): void;
  renderBeeswarm(id: string, players: Players, theme: Theme): void;
  renderPerformance(id: string, players: Players, theme: Theme): void;
  renderEfficiencyScatter(id: string, players: Players, theme: Theme): void;
  renderShotsGoals(id: string, players: Players, theme: Theme): void;
  renderGlobalRanking(id: string, players: Players, theme: Theme): void;
  renderLeagueFlow(id: string, players: Players, theme: Theme): void;
  renderPlayerCard(id: string, player: unknown, all: Players, theme: Theme, shots: unknown): void;
  renderRadar(id: string, player: unknown, all: Players, theme: Theme): void;
  renderShotTimeline(id: string, shots: unknown, player: unknown, theme: Theme): void;
  renderComparison(
    id: string, a: unknown, b: unknown, all: Players, theme: Theme, shotsA: unknown, shotsB: unknown,
  ): void;
}

interface Window {
  _FE: FERenderers;
  /** Set by App: a chart point was clicked. */
  _feClickPlayer?: (d: unknown) => void;
}
