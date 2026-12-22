"use client";

import { useEffect, useRef, useState } from "react";

const MODES = {
  focus: { label: "Foco", minutes: 25 },
  short: { label: "Pausa", minutes: 5 },
  long: { label: "Pausa longa", minutes: 15 },
} as const;

type Mode = keyof typeof MODES;

export default function Pomodoro({
  completed,
  onFocusComplete,
}: {
  completed: number;
  onFocusComplete: () => void;
}) {
  const [mode, setMode] = useState<Mode>("focus");
  const [remaining, setRemaining] = useState(MODES.focus.minutes * 60_000);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const onCompleteRef = useRef(onFocusComplete);

  useEffect(() => {
    onCompleteRef.current = onFocusComplete;
  }, [onFocusComplete]);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const left = endsAt - Date.now();
      if (left <= 0) {
        setRemaining(0);
        setEndsAt(null);
        if (mode === "focus") onCompleteRef.current();
        return;
      }
      setRemaining(left);
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt, mode]);

  const running = endsAt !== null;
  const totalSeconds = Math.ceil(remaining / 1000);
  const mm = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const ss = String(totalSeconds % 60).padStart(2, "0");
  const progress = 1 - remaining / (MODES[mode].minutes * 60_000);

  function switchMode(next: Mode) {
    setMode(next);
    setEndsAt(null);
    setRemaining(MODES[next].minutes * 60_000);
  }

  function toggle() {
    if (running) {
      setEndsAt(null);
    } else {
      const left = remaining > 0 ? remaining : MODES[mode].minutes * 60_000;
      setRemaining(left);
      setEndsAt(Date.now() + left);
    }
  }

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-zinc-200">Pomodoro</h2>
        <span className="text-xs text-zinc-500">
          {completed} {completed === 1 ? "ciclo" : "ciclos"} na semana
        </span>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-zinc-950 p-1">
        {(Object.keys(MODES) as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => switchMode(m)}
            className={`rounded-md px-2 py-1 text-xs transition-colors ${
              mode === m
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {MODES[m].label}
          </button>
        ))}
      </div>

      <p className="text-center font-mono text-4xl font-semibold tabular-nums text-zinc-100">
        {mm}:{ss}
      </p>

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full rounded-full bg-violet-400 transition-[width] duration-300"
          style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
        />
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={toggle}
          className="flex-1 rounded-lg bg-violet-500 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-400"
        >
          {running ? "Pausar" : "Iniciar"}
        </button>
        <button
          type="button"
          onClick={() => switchMode(mode)}
          className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          Zerar
        </button>
      </div>
    </section>
  );
}
