export interface StateTransition<TState extends string, TEvent extends string> {
  readonly from: TState;
  readonly event: TEvent;
  readonly to: TState;
  readonly label?: string;
}

export interface StateGraphDefinition<
  TState extends string,
  TEvent extends string,
> {
  readonly name: string;
  readonly initial: TState;
  readonly states: readonly TState[];
  readonly transitions: readonly StateTransition<TState, TEvent>[];
}

export interface TransitionRecord<
  TState extends string,
  TEvent extends string,
> {
  readonly from: TState;
  readonly event: TEvent;
  readonly to: TState;
}

/**
 * 宣言的な遷移グラフに基づく型安全な有限状態機械。
 * Mermaid stateDiagram-v2 形式への出力にも対応する。
 */
export class StateGraph<TState extends string, TEvent extends string> {
  private current: TState;
  private readonly history: TransitionRecord<TState, TEvent>[] = [];
  readonly definition: StateGraphDefinition<TState, TEvent>;

  constructor(definition: StateGraphDefinition<TState, TEvent>) {
    this.definition = definition;
    this.current = definition.initial;
  }

  getState(): TState {
    return this.current;
  }

  can(event: TEvent): boolean {
    return this.definition.transitions.some(
      (t) => t.from === this.current && t.event === event,
    );
  }

  send(event: TEvent): boolean {
    const match = this.definition.transitions.find(
      (t) => t.from === this.current && t.event === event,
    );
    if (!match) {
      return false;
    }
    this.history.push({ from: this.current, event, to: match.to });
    if (this.history.length > 64) {
      this.history.shift();
    }
    this.current = match.to;
    return true;
  }

  setStateUnsafe(state: TState): boolean {
    if (!this.definition.states.includes(state)) {
      return false;
    }
    this.current = state;
    return true;
  }

  reset(): void {
    this.current = this.definition.initial;
    this.history.length = 0;
  }

  getHistory(): readonly TransitionRecord<TState, TEvent>[] {
    return this.history;
  }

  toMermaid(): string {
    const lines = ['stateDiagram-v2', `  [*] --> ${this.definition.initial}`];
    for (const tr of this.definition.transitions) {
      const label = tr.label ?? tr.event;
      lines.push(`  ${tr.from} --> ${tr.to}: ${label}`);
    }
    return lines.join('\n');
  }
}

export type SceneState = 'boot' | 'title' | 'playing' | 'paused' | 'gameover';
export type SceneEvent =
  | 'READY'
  | 'START'
  | 'PAUSE'
  | 'RESUME'
  | 'FINISH'
  | 'RESET';

export const GAME_SCENE_DEFINITION: StateGraphDefinition<
  SceneState,
  SceneEvent
> = {
  name: 'SceneGraph',
  initial: 'boot',
  states: ['boot', 'title', 'playing', 'paused', 'gameover'],
  transitions: [
    { from: 'boot', event: 'READY', to: 'title' },
    { from: 'title', event: 'START', to: 'playing' },
    { from: 'playing', event: 'PAUSE', to: 'paused' },
    { from: 'paused', event: 'RESUME', to: 'playing' },
    { from: 'playing', event: 'FINISH', to: 'gameover' },
    { from: 'gameover', event: 'RESET', to: 'title' },
    { from: 'paused', event: 'RESET', to: 'title' },
  ],
};

export type ActorAiState =
  | 'idle'
  | 'forage'
  | 'roam'
  | 'rest'
  | 'stuck'
  | 'recover';
export type ActorAiEvent =
  | 'FOUND_ITEM'
  | 'PATROL'
  | 'COLLECTED'
  | 'LOW_ENERGY'
  | 'ARRIVED'
  | 'RECOVERED'
  | 'BLOCKED'
  | 'RECOVER_STEP'
  | 'CLEARED';

export const ACTOR_AI_DEFINITION: StateGraphDefinition<
  ActorAiState,
  ActorAiEvent
> = {
  name: 'ActorAiGraph',
  initial: 'idle',
  states: ['idle', 'forage', 'roam', 'rest', 'stuck', 'recover'],
  transitions: [
    { from: 'idle', event: 'FOUND_ITEM', to: 'forage' },
    { from: 'idle', event: 'PATROL', to: 'roam' },
    { from: 'idle', event: 'LOW_ENERGY', to: 'rest' },
    { from: 'forage', event: 'COLLECTED', to: 'idle' },
    { from: 'forage', event: 'LOW_ENERGY', to: 'rest' },
    { from: 'forage', event: 'BLOCKED', to: 'stuck' },
    { from: 'roam', event: 'FOUND_ITEM', to: 'forage' },
    { from: 'roam', event: 'LOW_ENERGY', to: 'rest' },
    { from: 'roam', event: 'ARRIVED', to: 'idle' },
    { from: 'roam', event: 'BLOCKED', to: 'stuck' },
    { from: 'rest', event: 'RECOVERED', to: 'idle' },
    { from: 'stuck', event: 'RECOVER_STEP', to: 'recover' },
    { from: 'recover', event: 'CLEARED', to: 'idle' },
  ],
};
