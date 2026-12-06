/**
 * Celebration effects: a short synthesized chime (no audio files) and a confetti burst on a
 * throwaway canvas. Both respect the user: sounds follow the setting, confetti follows
 * `prefers-reduced-motion`. Neither may ever break the app: a webview without an audio
 * device (or a canvas) just stays quiet.
 */

let ctx: AudioContext | null = null;
let audioBroken = false;

function audio(): AudioContext | null {
  if (audioBroken || typeof window === "undefined" || typeof window.AudioContext === "undefined") return null;
  try {
    ctx ??= new window.AudioContext();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch {
    audioBroken = true;
    return null;
  }
}

function tone(ac: AudioContext, freq: number, at: number, length: number, gain = 0.12): void {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = "triangle";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(g).connect(ac.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** "clear": two rising notes. "levelUp": a quick major arpeggio. "log": one soft tick. */
export function chime(kind: "clear" | "levelUp" | "log"): void {
  const ac = audio();
  if (!ac) return;
  try {
    const t = ac.currentTime + 0.01;
    if (kind === "log") tone(ac, 880, t, 0.12, 0.06);
    else if (kind === "clear") {
      tone(ac, 659.25, t, 0.18);
      tone(ac, 987.77, t + 0.09, 0.32);
    } else {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ac, f, t + i * 0.08, 0.4, 0.1));
    }
  } catch (e) {
    console.warn("Couldn't play a sound", e);
  }
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
}

/** Bursts confetti from a point on screen (client coordinates) in the given colors. */
export function confetti(x: number, y: number, colors: readonly string[], count = 70): void {
  try {
    burst(x, y, colors, count);
  } catch (e) {
    console.warn("Couldn't show confetti", e);
  }
}

function burst(x: number, y: number, colors: readonly string[], count: number): void {
  if (reducedMotion() || typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "100" });
  document.body.appendChild(canvas);
  const c = canvas.getContext("2d");
  if (!c) {
    canvas.remove();
    return;
  }
  c.scale(dpr, dpr);
  const pieces: Piece[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
    const speed = 5 + Math.random() * 7;
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)] ?? "#fff",
    };
  });
  const start = performance.now();
  const frame = (t: number) => {
    const elapsed = t - start;
    c.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const fade = Math.max(0, 1 - elapsed / 1400);
    for (const p of pieces) {
      p.vy += 0.28;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      c.save();
      c.globalAlpha = fade;
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
    if (elapsed < 1400) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
