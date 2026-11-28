/** `crates/replay-core/src/model.rs` 와 일치해야 한다. */
export interface Replay {
  build: string;
  mapPath: string;
  durationMs: number;
  players: Player[];
  events: ReplayEvent[];
  /** 시간순. */
  shots: Shot[];
  /** 플레이어가 플레이어에게 준 피해. 시간순. */
  hits: Hit[];
  items: Item[];
  warnings: string[];
}

/** 한 번의 발사. `yaws` 는 발사체별 월드 수평 방향(도). */
export interface Shot {
  t: number;
  player: number;
  yaws: number[];
}

export interface Player {
  team: number | null;
  characterId: string | null;
  track: Track;
  /** 값은 `Replay.items` 의 인덱스. 장비가 없으면 -1. */
  equipped: Series;
  money: Series;
  assists: Series;
  score: Series;
}

/** 값이 바뀐 시점만 담은 시계열. */
export interface Series {
  t: number[];
  v: number[];
}

export interface Item {
  name: string;
  category: string;
  magazine: Series;
  reserve: Series;
}

export interface Hit {
  t: number;
  attacker: number;
  victim: number;
  damage: number;
  /** 0 몸통, 1 머리, 2 다리. */
  region: number | null;
  killed: boolean;
  item: number | null;
}

export interface Track {
  t: number[];
  x: number[];
  y: number[];
  z: number[];
  yaw: number[];
}

export type ReplayEvent =
  | { kind: "roundStart" | "switchTeams" | "spikeDefused" | "spikeExploded"; t: number }
  | { kind: "death"; t: number; killer: number | null; victim: number | null }
  | { kind: "ultimate"; t: number; player: number | null }
  | { kind: "revive"; t: number; player: number }
  | { kind: "spikePlanted"; t: number; position: [number, number] | null };
