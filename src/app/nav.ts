import type { Difficulty } from '../engine/types'
import type { GameConfig } from '../ui/game/GameScreen'

/** Screen navigation, implemented in main.ts and passed to every screen. */
export interface Nav {
  /** The title screen (homepage). */
  home(): void
  /** The atlas: your discovered countries on the full map. */
  atlas(): void
  play(config: GameConfig): void
  /** A Border Run at this difficulty. */
  borderRun(difficulty: Difficulty): void
}
