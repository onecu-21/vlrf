/** 임의 시각의 게임 상태를 리플레이 모델에서 계산한다. */
import type { Replay, ReplayEvent, Track } from "./types";

/** 표본 간격이 이보다 길거나 거리가 멀면(순간이동) 보간하지 않는다. */
const MAX_LERP_MS = 500;
const MAX_LERP_CM = 1000;

export interface Pose {
  x: number;
  y: number;
  yaw: number;
}

export interface Frame {
  /** 0 부터 시작. 첫 라운드 전이면 -1. */
  round: number;
  roundStart: number;
  dead: boolean[];
  /** 사망 위치를 표시할 시각. 살아 있으면 null. */
  diedAt: (number | null)[];
  kills: number[];
  deaths: number[];
  /** 이번 라운드에서 지금까지 일어난 이벤트. */
  log: ReplayEvent[];
  spike: { position: [number, number] | null; status: "planted" | "defused" | "exploded" } | null;
}

/** `times` 에서 `t` 이하인 마지막 원소의 인덱스. 없으면 -1. */
export function lastIndexAtOrBefore(times: number[], t: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (times[mid] <= t) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

export function poseAt(track: Track, t: number): Pose | null {
  const i = lastIndexAtOrBefore(track.t, t);
  if (i < 0) return null;
  const pose = { x: track.x[i], y: track.y[i], yaw: track.yaw[i] };
  const j = i + 1;
  if (j >= track.t.length) return pose;
  const gap = track.t[j] - track.t[i];
  const dx = track.x[j] - pose.x;
  const dy = track.y[j] - pose.y;
  if (gap <= 0 || gap > MAX_LERP_MS || Math.hypot(dx, dy) > MAX_LERP_CM) return pose;
  const k = (t - track.t[i]) / gap;
  const turn = ((track.yaw[j] - pose.yaw + 540) % 360) - 180;
  return { x: pose.x + dx * k, y: pose.y + dy * k, yaw: pose.yaw + turn * k };
}

/** 사망은 부활 이벤트나 다음 라운드 시작까지 유지된다. */
export function frameAt(replay: Replay, t: number): Frame {
  const n = replay.players.length;
  const frame: Frame = {
    round: -1,
    roundStart: 0,
    dead: Array(n).fill(false),
    diedAt: Array(n).fill(null),
    kills: Array(n).fill(0),
    deaths: Array(n).fill(0),
    log: [],
    spike: null,
  };
  for (const event of replay.events) {
    if (event.t > t) break;
    if (event.kind === "roundStart") {
      frame.round++;
      frame.roundStart = event.t;
      frame.dead.fill(false);
      frame.diedAt.fill(null);
      frame.log = [];
      frame.spike = null;
      continue;
    }
    frame.log.push(event);
    switch (event.kind) {
      case "death":
        if (event.victim !== null) {
          frame.dead[event.victim] = true;
          frame.diedAt[event.victim] = event.t;
          frame.deaths[event.victim]++;
        }
        if (event.killer !== null && event.killer !== event.victim) frame.kills[event.killer]++;
        break;
      case "revive":
        frame.dead[event.player] = false;
        frame.diedAt[event.player] = null;
        break;
      case "spikePlanted":
        frame.spike = { position: event.position, status: "planted" };
        break;
      case "spikeDefused":
        if (frame.spike) frame.spike.status = "defused";
        break;
      case "spikeExploded":
        if (frame.spike) frame.spike.status = "exploded";
        break;
    }
  }
  return frame;
}
