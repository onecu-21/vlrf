import type { Agent, MapAsset } from "./assets";
import { type Frame, lastIndexAtOrBefore, poseAt } from "./state";
import type { Replay } from "./types";

const TRAIL_MS = 3000;
const DEATH_MARK_MS = 6000;
/** 사격선이 남는 시간. 빠른 배속에서도 보이도록 배속에 비례해 늘린다. */
const SHOT_MS = 200;
/** 탄착 지점을 모르므로 고정 길이로 긋는다 (cm). */
const SHOT_LENGTH_CM = 3500;
/** Carbon 팔레트. 팀·스파이크 색은 `style.scss` 와 같아야 한다. */
const COLORS = { 0: "#08bdba", 1: "#fa4d56", unknown: "#8d8d8d", spike: "#f1c21b" };

export interface Scene {
  replay: Replay;
  map: MapAsset;
  agents: Map<string, Agent>;
  /** 무기 이름(소문자) → 아이콘. */
  weapons: Map<string, HTMLImageElement>;
}

export interface View {
  trails: boolean;
  shots: boolean;
  speed: number;
  selected: number | null;
}

export const teamColor = (team: number | null) =>
  team === 0 || team === 1 ? COLORS[team] : COLORS.unknown;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  /** 맵 이미지가 없을 때 쓰는 배경: 모든 이동 위치의 점묘. */
  private footprint: { scene: Scene; canvas: HTMLCanvasElement } | null = null;

  constructor(private canvas: HTMLCanvasElement, onChange: () => void) {
    this.ctx = canvas.getContext("2d")!;

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const next = Math.min(8, Math.max(0.5, this.zoom * Math.exp(-e.deltaY * 0.0015)));
        const scale = next / this.zoom;
        // 커서 아래 지점이 고정되도록 확대한다.
        const dx = e.offsetX - canvas.clientWidth / 2;
        const dy = e.offsetY - canvas.clientHeight / 2;
        this.panX = dx - (dx - this.panX) * scale;
        this.panY = dy - (dy - this.panY) * scale;
        this.zoom = next;
        onChange();
      },
      { passive: false },
    );
    canvas.addEventListener("pointerdown", (e) => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener("pointermove", (e) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      this.panX += e.movementX;
      this.panY += e.movementY;
      onChange();
    });
    new ResizeObserver(onChange).observe(canvas);
  }

  resetView() {
    this.zoom = 1;
    this.panX = this.panY = 0;
  }

  draw(scene: Scene | null, frame: Frame | null, t: number, view: View) {
    const { canvas, ctx } = this;
    const { trails, selected } = view;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!scene || !frame) return;

    const size = Math.min(width, height) * this.zoom;
    const left = width / 2 + this.panX - size / 2;
    const top = height / 2 + this.panY - size / 2;
    const toScreen = (x: number, y: number): [number, number] => {
      const [u, v] = scene.map.project(x, y);
      return [left + u * size, top + v * size];
    };

    ctx.drawImage(scene.map.image ?? this.footprintFor(scene), left, top, size, size);

    if (frame.spike?.position) {
      const [sx, sy] = toScreen(...frame.spike.position);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = frame.spike.status === "defused" ? COLORS.unknown : COLORS.spike;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
      if (frame.spike.status === "planted") {
        ctx.beginPath();
        ctx.arc(sx, sy, 12 + ((t % 1000) / 1000) * 10, 0, Math.PI * 2);
        ctx.strokeStyle = COLORS.spike;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    if (view.shots) {
      const life = SHOT_MS * Math.max(1, view.speed);
      const { shots } = scene.replay;
      // `t - life` 이후의 첫 발사부터 현재까지.
      let low = 0;
      let high = shots.length;
      const from = Math.max(t - life, frame.roundStart);
      while (low < high) {
        const mid = (low + high) >> 1;
        if (shots[mid].t < from) low = mid + 1;
        else high = mid;
      }
      for (let s = low; s < shots.length && shots[s].t <= t; s++) {
        const shot = shots[s];
        const player = scene.replay.players[shot.player];
        const origin = poseAt(player.track, shot.t);
        if (!origin) continue;
        const start = toScreen(origin.x, origin.y);
        ctx.beginPath();
        for (const yaw of shot.yaws) {
          const radians = (yaw * Math.PI) / 180;
          ctx.moveTo(...start);
          ctx.lineTo(
            ...toScreen(
              origin.x + Math.cos(radians) * SHOT_LENGTH_CM,
              origin.y + Math.sin(radians) * SHOT_LENGTH_CM,
            ),
          );
        }
        ctx.globalAlpha = Math.max(0.15, 1 - (t - shot.t) / life);
        ctx.strokeStyle = teamColor(player.team);
        ctx.lineWidth = shot.player === selected ? 3 : 1.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    scene.replay.players.forEach((player, i) => {
      const color = teamColor(player.team);
      const diedAt = frame.diedAt[i];
      if (diedAt !== null) {
        const pose = poseAt(player.track, diedAt);
        if (!pose || t - diedAt > DEATH_MARK_MS) return;
        const [px, py] = toScreen(pose.x, pose.y);
        ctx.globalAlpha = 1 - (t - diedAt) / DEATH_MARK_MS;
        ctx.beginPath();
        ctx.moveTo(px - 7, py - 7);
        ctx.lineTo(px + 7, py + 7);
        ctx.moveTo(px + 7, py - 7);
        ctx.lineTo(px - 7, py + 7);
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
      const pose = poseAt(player.track, t);
      if (!pose) return;
      const [px, py] = toScreen(pose.x, pose.y);

      if (trails) {
        const { track } = player;
        const from = Math.max(t - TRAIL_MS, frame.roundStart);
        ctx.beginPath();
        let previous: [number, number] | null = null;
        for (
          let j = lastIndexAtOrBefore(track.t, from) + 1;
          j < track.t.length && track.t[j] <= t;
          j++
        ) {
          const jump =
            previous !== null &&
            Math.hypot(track.x[j] - previous[0], track.y[j] - previous[1]) > 1000;
          const point = toScreen(track.x[j], track.y[j]);
          if (previous === null || jump) ctx.moveTo(...point);
          else ctx.lineTo(...point);
          previous = [track.x[j], track.y[j]];
        }
        if (previous !== null) ctx.lineTo(px, py);
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 시선 방향: 월드에서 바라보는 지점을 투영해 화면 각도를 구한다.
      const radians = (pose.yaw * Math.PI) / 180;
      const [ax, ay] = toScreen(
        pose.x + Math.cos(radians) * 100,
        pose.y + Math.sin(radians) * 100,
      );
      const angle = Math.atan2(ay - py, ax - px);
      const radius = i === selected ? 15 : 11;

      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, radius * 2.8, angle - 0.5, angle + 0.5);
      ctx.closePath();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#262626";
      ctx.fill();
      ctx.clip();
      const icon = player.characterId ? scene.agents.get(player.characterId)?.icon : null;
      if (icon) {
        ctx.drawImage(icon, px - radius, py - radius, radius * 2, radius * 2);
      } else {
        ctx.fillStyle = color;
        ctx.font = "600 11px 'IBM Plex Sans'";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), px, py);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.strokeStyle = i === selected ? "#ffffff" : color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
  }

  private footprintFor(scene: Scene): HTMLCanvasElement {
    if (this.footprint?.scene === scene) return this.footprint.canvas;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgba(198, 198, 198, 0.12)";
    for (const { track } of scene.replay.players) {
      for (let i = 0; i < track.t.length; i++) {
        const [u, v] = scene.map.project(track.x[i], track.y[i]);
        ctx.fillRect(u * 1024 - 2, v * 1024 - 2, 4, 4);
      }
    }
    this.footprint = { scene, canvas };
    return canvas;
  }
}
