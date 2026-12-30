import { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  api,
  type WallpaperConfig,
  type WallpaperPlaybackState,
} from "./lib/tauri";

type PresetId =
  | "sett-arena"
  | "aurora-borealis"
  | "cyber-waves"
  | "deep-starfield"
  | "emerald-matrix";

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  color: string;
  phase: number;
}

function initPresetParticles(preset: PresetId, w: number, h: number): Particle[] {
  const count = preset === "deep-starfield" ? 130 : preset === "emerald-matrix" ? 55 : 68;
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    if (preset === "sett-arena") {
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + Math.random() * 3.4,
        vx: (Math.random() - 0.5) * 18,
        vy: -(18 + Math.random() * 44),
        alpha: 0.25 + Math.random() * 0.65,
        color: Math.random() > 0.3 ? "#e5a93c" : "#c9384a",
        phase: Math.random() * Math.PI * 2,
      });
    } else if (preset === "deep-starfield") {
      list.push({
        x: (Math.random() - 0.5) * 2,
        y: (Math.random() - 0.5) * 2,
        r: 0.2 + Math.random() * 0.9,
        vx: 0,
        vy: 0,
        alpha: 0.4 + Math.random() * 0.6,
        color: Math.random() > 0.25 ? "#e2e8f0" : "#93c5fd",
        phase: Math.random() * 1.0,
      });
    } else if (preset === "emerald-matrix") {
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.5 + Math.random() * 2.5,
        vx: 0,
        vy: 45 + Math.random() * 120,
        alpha: 0.2 + Math.random() * 0.55,
        color: Math.random() > 0.2 ? "#10b981" : "#34d399",
        phase: 60 + Math.random() * 170,
      });
    } else {
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.8 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 6,
        alpha: 0.25 + Math.random() * 0.65,
        color: "#e2e8f0",
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  return list;
}

function drawPresetFrame(
  ctx: CanvasRenderingContext2D,
  preset: PresetId,
  w: number,
  h: number,
  t: number,
  dt: number,
  particles: Particle[],
) {
  if (preset === "sett-arena") {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#0b0a10");
    bg.addColorStop(0.55, "#120c14");
    bg.addColorStop(1, "#09080c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const g1 = ctx.createRadialGradient(
      w * (0.25 + 0.05 * Math.sin(t * 0.35)),
      h * 0.88,
      20,
      w * 0.25,
      h * 0.88,
      w * 0.58,
    );
    g1.addColorStop(0, "rgba(229, 169, 60, 0.28)");
    g1.addColorStop(0.45, "rgba(201, 56, 74, 0.14)");
    g1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(
      w * (0.8 + 0.04 * Math.cos(t * 0.28)),
      h * 0.18,
      20,
      w * 0.8,
      h * 0.18,
      w * 0.45,
    );
    g2.addColorStop(0, "rgba(201, 56, 74, 0.2)");
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    for (const p of particles) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * 1.4 + p.phase) * 14) * dt;
      if (p.y < -15) {
        p.y = h + 12;
        p.x = Math.random() * w;
      }
      if (p.x < -15) p.x = w + 10;
      if (p.x > w + 15) p.x = -10;

      const glow = 0.5 + 0.5 * Math.sin(t * 2.2 + p.phase);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha * (0.55 + 0.45 * glow);
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.color;
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    return;
  }

  if (preset === "aurora-borealis") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#050914");
    bg.addColorStop(0.65, "#071426");
    bg.addColorStop(1, "#040812");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (const p of particles) {
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.6 + p.phase));
      ctx.fillStyle = "#e2e8f0";
      ctx.globalAlpha = p.alpha * twinkle * 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const ribbons = [
      { yBase: h * 0.34, amp: 65, freq: 0.0022, speed: 0.55, color: "rgba(16, 185, 129, 0.24)" },
      { yBase: h * 0.42, amp: 80, freq: 0.0018, speed: -0.4, color: "rgba(56, 189, 248, 0.2)" },
      { yBase: h * 0.5, amp: 55, freq: 0.0026, speed: 0.32, color: "rgba(139, 92, 246, 0.16)" },
    ];
    for (const r of ribbons) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y =
          r.yBase +
          Math.sin(x * r.freq + t * r.speed) * r.amp +
          Math.cos(x * r.freq * 1.7 - t * r.speed * 0.6) * (r.amp * 0.35);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, r.yBase - r.amp, 0, r.yBase + h * 0.42);
      grad.addColorStop(0, r.color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fill();
    }
    return;
  }

  if (preset === "cyber-waves") {
    ctx.fillStyle = "#080811";
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.6);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.12)");
    glow.addColorStop(0.5, "rgba(139, 92, 246, 0.08)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const lines = [
      { offset: 0, color: "#38bdf8", alpha: 0.45 },
      { offset: 1.1, color: "#a78bfa", alpha: 0.4 },
      { offset: 2.2, color: "#e5a93c", alpha: 0.32 },
      { offset: 3.3, color: "#34d399", alpha: 0.28 },
      { offset: 4.4, color: "#f43f5e", alpha: 0.25 },
    ];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      ctx.beginPath();
      for (let x = 0; x <= w; x += 20) {
        const y =
          h * (0.42 + i * 0.05) +
          Math.sin(x * 0.0032 + t * 0.7 + l.offset) * 58 +
          Math.sin(x * 0.0016 - t * 0.45 + l.offset) * 34;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = l.alpha;
      ctx.lineWidth = 2.2;
      ctx.shadowBlur = 16;
      ctx.shadowColor = l.color;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    return;
  }

  if (preset === "deep-starfield") {
    ctx.fillStyle = "#05070e";
    ctx.fillRect(0, 0, w, h);

    const nebula = ctx.createRadialGradient(w * 0.3, h * 0.4, 20, w * 0.3, h * 0.4, w * 0.55);
    nebula.addColorStop(0, "rgba(59, 130, 246, 0.14)");
    nebula.addColorStop(0.5, "rgba(139, 92, 246, 0.08)");
    nebula.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    for (const p of particles) {
      p.phase -= 0.18 * dt;
      if (p.phase <= 0.03) {
        p.phase = 1.0;
        p.x = (Math.random() - 0.5) * 2;
        p.y = (Math.random() - 0.5) * 2;
      }
      const k = 0.5 / p.phase;
      const sx = cx + p.x * k * w * 0.45;
      const sy = cy + p.y * k * h * 0.45;
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
      const size = (1 - p.phase) * 2.8 + 0.4;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = (1 - p.phase) * p.alpha;
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  // emerald-matrix
  ctx.fillStyle = "rgba(5, 11, 10, 0.24)";
  ctx.fillRect(0, 0, w, h);
  for (const p of particles) {
    p.y += p.vy * dt;
    if (p.y - p.phase > h) {
      p.y = -20;
      p.x = Math.random() * w;
    }
    const grad = ctx.createLinearGradient(p.x, p.y - p.phase, p.x, p.y);
    grad.addColorStop(0, "rgba(16, 185, 129, 0)");
    grad.addColorStop(1, p.color);
    ctx.strokeStyle = grad;
    ctx.lineWidth = p.r;
    ctx.globalAlpha = p.alpha;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - p.phase);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export default function WallpaperApp() {
  const [config, setConfig] = useState<WallpaperConfig | null>(null);
  const [playback, setPlayback] = useState<WallpaperPlaybackState>({
    paused: false,
    manual_paused: false,
    reason: null,
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    void api
      .getWallpaperStatus()
      .then((st) => {
        setConfig(st.config);
        setPlayback(st.playback);
      })
      .catch(() => {});

    const unlistenCfg = listen<WallpaperConfig>(
      "settup://wallpaper-updated",
      (ev) => setConfig(ev.payload),
    );
    const unlistenPlay = listen<WallpaperPlaybackState>(
      "settup://wallpaper-playback",
      (ev) => setPlayback(ev.payload),
    );

    return () => {
      void unlistenCfg.then((u) => u());
      void unlistenPlay.then((u) => u());
    };
  }, []);

  // Controla vídeo local
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !config || config.source_kind !== "video") return;
    vid.muted = config.muted;
    vid.volume = Math.max(0, Math.min(1, config.volume / 100));
    vid.playbackRate = config.playback_rate || 1;
    if (playback.paused) {
      vid.pause();
    } else {
      void vid.play().catch(() => {});
    }
  }, [config, playback.paused]);

  // Canvas animado para presets (para completamente quando pausado!)
  useEffect(() => {
    if (!config || config.source_kind !== "preset") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const preset = (config.preset_id as PresetId) || "sett-arena";
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const particles = initPresetParticles(preset, canvas.width, canvas.height);

    // Pinta 1 frame imediato mesmo se pausado
    drawPresetFrame(ctx, preset, canvas.width, canvas.height, 0, 0.016, particles);

    if (playback.paused) {
      return () => window.removeEventListener("resize", resize);
    }

    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;

    const loop = (now: number) => {
      const rate = config.playback_rate || 1;
      const dt = Math.min(0.05, (now - last) / 1000) * rate;
      last = now;
      elapsed += dt;
      drawPresetFrame(ctx, preset, canvas.width, canvas.height, elapsed, dt, particles);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [config, playback.paused]);

  if (!config) {
    return <div className="h-screen w-screen bg-[#08080e]" />;
  }

  const fitClass =
    config.fit_mode === "contain" ? "object-contain" : "object-cover";

  if (config.source_kind === "video" && config.custom_path) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-black">
        <video
          ref={videoRef}
          src={convertFileSrc(config.custom_path)}
          autoPlay
          loop
          playsInline
          muted={config.muted}
          className={`h-full w-full ${fitClass}`}
        />
      </div>
    );
  }

  if (config.source_kind === "image" && config.custom_path) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-black">
        <img
          src={convertFileSrc(config.custom_path)}
          alt=""
          className={`h-full w-full ${fitClass}`}
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="block h-screen w-screen bg-[#08080e]"
    />
  );
}
