"use client";

import { use, useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { browser } from "react-dom";
import Pomodoro from "./pomodoro";
import { getFilePlan, writeFilePlan } from "../lib/agenda-file";
import {
  PERIODS,
  SUBJECT_COLORS,
  addDays,
  choosePlan,
  createPlan,
  dayIndex,
  formatHour,
  formatMinutes,
  formatRemaining,
  keyInView,
  loadLocalPlan,
  newId,
  periodAt,
  savePlan,
  slotKey,
  type PeriodId,
  type Plan,
  type Slot,
  type Subject,
  type View,
} from "../lib/plan";

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const longDateFmt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const HOURS = Array.from({ length: 25 }, (_, h) => h);

/** Matéria cujo nome abre o texto digitado (ex.: "Cálculo – lista 3"). */
function matchSubject(text: string, subjects: Subject[]): Subject | undefined {
  const t = text.trim().toLocaleLowerCase("pt-BR");
  if (!t) return undefined;
  return subjects.find((s) => t.startsWith(s.name.toLocaleLowerCase("pt-BR")));
}

function focusCell(day: number, hour: number) {
  document.querySelector<HTMLInputElement>(`input[data-cell="${slotKey(day, hour)}"]`)?.focus();
}

const CHECK_ICON = (
  <svg viewBox="0 0 12 12" className="size-3 text-zinc-950">
    <path
      d="M2.5 6.5l2.5 2.5 4.5-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Bolinha com a cor da matéria; clicar abre a lista de matérias. */
function SubjectDot({
  slot,
  subject,
  subjects,
  onChange,
}: {
  slot: Slot;
  subject: Subject | undefined;
  subjects: Subject[];
  onChange: (subjectId: string | null) => void;
}) {
  return (
    <label
      className="relative flex size-4 shrink-0 cursor-pointer items-center justify-center"
      title="Escolher matéria"
    >
      <span
        className="size-2.5 rounded-full border"
        style={{
          backgroundColor: subject?.color ?? "transparent",
          borderColor: subject?.color ?? "#52525b",
        }}
      />
      <select
        aria-label="Matéria"
        value={slot.subjectId ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="">Sem matéria</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function DoneCheck({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? "Marcar como pendente" : "Marcar como estudado"}
      onClick={onToggle}
      className={`flex size-4 shrink-0 items-center justify-center rounded border transition ${
        done
          ? "border-emerald-400 bg-emerald-400"
          : "border-zinc-600 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
      }`}
    >
      {done && CHECK_ICON}
    </button>
  );
}

export default function Planner() {
  use(browser("O plano de estudos fica salvo no localStorage do navegador."));

  const filePlan = use(getFilePlan());

  const [plan, setPlan] = useState<Plan>(() => choosePlan(loadLocalPlan(), filePlan, Date.now()));
  const [now, setNow] = useState(() => Date.now());
  const [fileStatus, setFileStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  /** Altera o plano registrando quando foi a última mudança. */
  const update = useCallback((fn: (p: Plan) => Plan) => {
    setPlan((p) => ({ ...fn(p), updatedAt: Date.now() }));
  }, []);

  // Persiste toda alteração: na hora no localStorage, e no data/agenda.json
  // logo depois que você para de digitar.
  useEffect(() => {
    savePlan(plan);
    let cancelled = false;
    const id = setTimeout(async () => {
      setFileStatus("saving");
      const ok = await writeFilePlan(plan);
      if (!cancelled) setFileStatus(ok ? "saved" : "error");
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [plan]);

  // Relógio para "hoje", hora atual e contagem regressiva da expiração.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const today = dayIndex(plan, now);
  const currentHour = new Date(now).getHours();
  const expired = now >= plan.expiresAt;
  const subjectById = new Map(plan.subjects.map((s) => [s.id, s]));
  const view = plan.view;
  const isHours = view === "hours";
  const currentPeriod = periodAt(currentHour);

  const rows: { part: number | PeriodId; label: string; hint?: string; isCurrent: boolean }[] =
    isHours
      ? HOURS.slice(plan.startHour, plan.endHour).map((h) => ({
          part: h,
          label: formatHour(h),
          isCurrent: h === currentHour,
        }))
      : PERIODS.map((p) => ({
          part: p.id,
          label: p.label,
          hint: p.hint,
          isCurrent: p.id === currentPeriod,
        }));

  // ---------- blocos da grade ----------
  function setSlotText(day: number, part: number | PeriodId, text: string) {
    update((p) => {
      const key = slotKey(day, part);
      const slots = { ...p.slots };
      const prev = slots[key];
      if (!text.trim()) {
        delete slots[key];
      } else {
        const subjectId = prev?.subjectId ?? matchSubject(text, p.subjects)?.id ?? null;
        slots[key] = { text, subjectId, done: prev?.done ?? false };
      }
      return { ...p, slots };
    });
  }

  function updateSlot(day: number, part: number | PeriodId, patch: Partial<Slot>) {
    update((p) => {
      const key = slotKey(day, part);
      const prev = p.slots[key];
      if (!prev) return p;
      return { ...p, slots: { ...p.slots, [key]: { ...prev, ...patch } } };
    });
  }

  function clearDay(day: number, label: string) {
    const what = isHours ? "todos os horários" : "todos os períodos";
    if (!window.confirm(`Apagar ${what} de ${label}?`)) return;
    update((p) => {
      const slots = { ...p.slots };
      for (const key of Object.keys(slots)) {
        if (key.startsWith(`${day}-`) && keyInView(key, p.view)) delete slots[key];
      }
      return { ...p, slots };
    });
  }

  function onCellKeyDown(e: KeyboardEvent<HTMLInputElement>, day: number, hour: number) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      if (hour + 1 < plan.endHour) focusCell(day, hour + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (hour - 1 >= plan.startHour) focusCell(day, hour - 1);
    }
  }

  function setRange(startHour: number, endHour: number) {
    update((p) => ({ ...p, startHour, endHour }));
  }

  function setView(next: View) {
    update((p) => ({ ...p, view: next }));
  }

  // ---------- matérias ----------
  const [subjectName, setSubjectName] = useState("");
  const [subjectColor, setSubjectColor] = useState(SUBJECT_COLORS[0]);

  function addSubject(e: FormEvent) {
    e.preventDefault();
    const name = subjectName.trim();
    if (!name) return;
    update((p) => ({
      ...p,
      subjects: [...p.subjects, { id: newId(), name, color: subjectColor }],
    }));
    setSubjectName("");
    setSubjectColor(
      SUBJECT_COLORS[(SUBJECT_COLORS.indexOf(subjectColor) + 1) % SUBJECT_COLORS.length],
    );
  }

  function removeSubject(id: string) {
    update((p) => ({
      ...p,
      subjects: p.subjects.filter((s) => s.id !== id),
      slots: Object.fromEntries(
        Object.entries(p.slots).map(([k, s]) => [
          k,
          s.subjectId === id ? { ...s, subjectId: null } : s,
        ]),
      ),
    }));
  }

  // ---------- plano ----------
  function resetPlan() {
    if (
      !expired &&
      !window.confirm("Apagar todo o plano e começar uma nova semana a partir de hoje?")
    ) {
      return;
    }
    setPlan(createPlan());
    setNow(Date.now());
  }

  const onFocusComplete = useCallback(() => {
    update((p) => ({ ...p, pomodoros: p.pomodoros + 1 }));
  }, [update]);

  // ---------- estatísticas (só do modo atual) ----------
  const viewKeys = Object.keys(plan.slots).filter((k) => keyInView(k, view));
  const allSlots = viewKeys.map((k) => plan.slots[k]);
  const doneCount = allSlots.filter((s) => s.done).length;
  const pct = allSlots.length ? Math.round((doneCount / allSlots.length) * 100) : 0;
  /** Horários valem 1h cada; períodos são contados como blocos. */
  const unit = (n: number) => (isHours ? `${n}h` : String(n));

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(plan.startDay, i);
    const filled = viewKeys.filter((k) => k.startsWith(`${i}-`)).length;
    return {
      index: i,
      weekday: weekdayFmt.format(date).replace(".", ""),
      date: dateFmt.format(date),
      filled,
    };
  });

  const inputClass =
    "rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none transition-colors focus:border-violet-500";
  const smallSelectClass =
    "rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 outline-none focus:border-violet-500";

  return (
    <div className="mx-auto flex w-full max-w-[1700px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Cronos <span className="text-violet-400">·</span>{" "}
            <span className="font-normal text-zinc-400">planejador de estudos</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Semana de {dateFmt.format(plan.startDay)} a {dateFmt.format(addDays(plan.startDay, 6))}{" "}
            ·{" "}
            <span
              title="A agenda é gravada em data/agenda.json. Faça commit desse arquivo para restaurá-la ao clonar o projeto."
              className={fileStatus === "error" ? "text-amber-400" : ""}
            >
              {fileStatus === "error"
                ? "não foi possível gravar data/agenda.json (salvo só no navegador)"
                : fileStatus === "saving"
                  ? "salvando em data/agenda.json…"
                  : "salvo em data/agenda.json"}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-zinc-400">Dividir o dia em</span>
            <div
              role="radiogroup"
              aria-label="Dividir o dia em"
              className="flex gap-1 rounded-xl border border-zinc-700 bg-zinc-900 p-1"
            >
              {(
                [
                  ["hours", "Horários"],
                  ["periods", "Manhã / Tarde / Noite"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={view === value}
                  onClick={() => setView(value)}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    view === value
                      ? "bg-violet-500 text-white shadow"
                      : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <span
            title={`Os dados serão apagados em ${longDateFmt.format(plan.expiresAt)}`}
            className={`rounded-full border px-3 py-1 text-xs ${
              expired
                ? "border-red-500/40 bg-red-500/10 text-red-300"
                : "border-zinc-800 bg-zinc-900 text-zinc-400"
            }`}
          >
            {expired ? "Plano expirado" : `Expira em ${formatRemaining(plan.expiresAt - now)}`}
          </span>
          <button
            type="button"
            onClick={resetPlan}
            className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-red-500/50 hover:text-red-300"
          >
            Nova semana
          </button>
        </div>
      </header>

      {expired && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Este plano passou de 1 semana e será apagado ao recarregar a página.
          <button
            type="button"
            onClick={resetPlan}
            className="rounded-lg bg-red-500/20 px-3 py-1.5 font-medium hover:bg-red-500/30"
          >
            Começar nova semana
          </button>
        </div>
      )}

      <div className="grid flex-1 gap-6 lg:grid-cols-[280px_1fr]">
        {/* Barra lateral */}
        <aside className="flex flex-col gap-4">
          {/* Progresso */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-zinc-200">Progresso da semana</h2>
              <span className="text-2xl font-semibold text-violet-300">{pct}%</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-violet-400 transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              {isHours
                ? `${formatMinutes(doneCount * 60)} estudadas de ${formatMinutes(allSlots.length * 60)} planejadas`
                : `${doneCount} de ${allSlots.length} ${allSlots.length === 1 ? "período concluído" : "períodos concluídos"}`}
            </p>
          </section>

          {/* Matérias */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="mb-1 text-sm font-semibold text-zinc-200">Matérias</h2>
            <p className="mb-3 text-xs text-zinc-500">
              Se o texto de um bloco começar pelo nome da matéria, ele ganha a cor dela.
            </p>

            {plan.subjects.length > 0 && (
              <ul className="mb-4 flex flex-col gap-3">
                {plan.subjects.map((subject) => {
                  const list = allSlots.filter((s) => s.subjectId === subject.id);
                  const done = list.filter((s) => s.done).length;
                  return (
                    <li key={subject.id} className="group">
                      <div className="flex items-center gap-2 text-sm">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: subject.color }}
                        />
                        <span className="min-w-0 flex-1 truncate text-zinc-200">
                          {subject.name}
                        </span>
                        <span className="text-xs tabular-nums text-zinc-500">
                          {unit(done)} / {unit(list.length)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSubject(subject.id)}
                          aria-label={`Remover ${subject.name}`}
                          className="text-zinc-600 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus:opacity-100"
                        >
                          ×
                        </button>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full transition-[width] duration-500"
                          style={{
                            width: `${list.length ? (done / list.length) * 100 : 0}%`,
                            backgroundColor: subject.color,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <form onSubmit={addSubject} className="flex flex-col gap-2">
              <input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Ex.: Cálculo, Inglês…"
                maxLength={40}
                className={inputClass}
              />
              <div className="flex items-center gap-1.5">
                {SUBJECT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSubjectColor(color)}
                    aria-label={`Cor ${color}`}
                    className={`size-5 rounded-full transition-transform ${
                      subjectColor === color
                        ? "scale-110 ring-2 ring-zinc-100 ring-offset-2 ring-offset-zinc-900"
                        : "hover:scale-110"
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <button
                  type="submit"
                  className="ml-auto rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
                >
                  Adicionar
                </button>
              </div>
            </form>
          </section>

          <Pomodoro completed={plan.pomodoros} onFocusComplete={onFocusComplete} />
        </aside>

        {/* Grade da semana */}
        <main className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-zinc-500">
                {isHours ? (
                  <>
                    <kbd className="text-zinc-400">Enter</kbd> desce uma hora,{" "}
                    <kbd className="text-zinc-400">Tab</kbd> vai para o próximo dia.
                  </>
                ) : (
                  "Escreva uma tarefa por linha em cada período."
                )}
              </p>
            </div>
            {isHours && (
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                Das
                <select
                  value={plan.startHour}
                  onChange={(e) => setRange(Number(e.target.value), plan.endHour)}
                  className={smallSelectClass}
                  aria-label="Primeiro horário"
                >
                  {HOURS.slice(0, plan.endHour).map((h) => (
                    <option key={h} value={h}>
                      {formatHour(h)}
                    </option>
                  ))}
                </select>
                às
                <select
                  value={plan.endHour}
                  onChange={(e) => setRange(plan.startHour, Number(e.target.value))}
                  className={smallSelectClass}
                  aria-label="Último horário"
                >
                  {HOURS.slice(plan.startHour + 1).map((h) => (
                    <option key={h} value={h}>
                      {formatHour(h)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
            <div
              className={`grid min-w-240 ${
                isHours
                  ? "grid-cols-[64px_repeat(7,minmax(120px,1fr))]"
                  : "grid-cols-[84px_repeat(7,minmax(120px,1fr))]"
              }`}
            >
              {/* Linha de cabeçalho com os dias */}
              <div className="sticky left-0 z-20 border-b border-zinc-800 bg-zinc-950" />
              {days.map((d) => {
                const isToday = d.index === today;
                return (
                  <div
                    key={d.index}
                    className={`group flex items-center justify-between gap-1 border-b border-l border-zinc-800 px-3 py-2.5 ${
                      isToday ? "bg-violet-500/10" : "bg-zinc-950"
                    }`}
                  >
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className={`text-sm font-semibold capitalize ${
                          isToday ? "text-violet-300" : "text-zinc-200"
                        }`}
                      >
                        {d.weekday}
                      </span>
                      <span className="text-xs text-zinc-500">{d.date}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {d.filled > 0 && (
                        <span className="text-[11px] tabular-nums text-zinc-500">
                          {isHours ? `${d.filled}h` : `${d.filled}/${PERIODS.length}`}
                        </span>
                      )}
                      {d.filled > 0 && (
                        <button
                          type="button"
                          onClick={() => clearDay(d.index, `${d.weekday} ${d.date}`)}
                          aria-label={`Limpar ${d.weekday}`}
                          title="Limpar o dia"
                          className="text-zinc-600 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus:opacity-100"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Uma linha por hora ou por período */}
              {rows.map((row) => (
                <div key={row.part} className="contents">
                  <div
                    className={`sticky left-0 z-10 flex flex-col border-b border-zinc-800/70 bg-zinc-950 px-2 py-2 text-right text-xs tabular-nums ${
                      row.isCurrent ? "font-semibold text-violet-300" : "text-zinc-500"
                    }`}
                  >
                    <span className={isHours ? "" : "text-sm"}>{row.label}</span>
                    {row.hint && (
                      <span className="mt-0.5 text-[10px] font-normal text-zinc-600">
                        {row.hint}
                      </span>
                    )}
                  </div>
                  {days.map((d) => {
                    const slot = plan.slots[slotKey(d.index, row.part)];
                    const subject = slot?.subjectId ? subjectById.get(slot.subjectId) : undefined;
                    const isToday = d.index === today;
                    const isNow = isToday && row.isCurrent;
                    const cellLabel = `${d.weekday} ${d.date}, ${row.label}`;
                    const dot = slot && (
                      <SubjectDot
                        slot={slot}
                        subject={subject}
                        subjects={plan.subjects}
                        onChange={(subjectId) => updateSlot(d.index, row.part, { subjectId })}
                      />
                    );
                    const check = slot && (
                      <DoneCheck
                        done={slot.done}
                        onToggle={() => updateSlot(d.index, row.part, { done: !slot.done })}
                      />
                    );
                    const textClass = slot?.done ? "text-zinc-500 line-through" : "text-zinc-100";
                    return (
                      <div
                        key={d.index}
                        className={`group relative flex border-b border-l border-zinc-800/70 px-2 transition-colors focus-within:bg-zinc-800/60 ${
                          isHours ? "items-center gap-1.5" : "flex-col gap-1 py-2"
                        } ${
                          isNow
                            ? "bg-violet-500/15 ring-1 ring-inset ring-violet-500/60"
                            : isToday
                              ? "bg-violet-500/4"
                              : d.index < today
                                ? "bg-zinc-950/40"
                                : ""
                        }`}
                        style={
                          subject
                            ? {
                                backgroundColor: `${subject.color}1f`,
                                // Mantém o contorno do bloco atual, que também usa box-shadow.
                                boxShadow: `inset 3px 0 0 ${subject.color}${
                                  isNow ? ", inset 0 0 0 1px rgb(139 92 246 / 0.6)" : ""
                                }`,
                              }
                            : undefined
                        }
                      >
                        {isHours ? (
                          <>
                            {dot}
                            <input
                              data-cell={slotKey(d.index, row.part)}
                              value={slot?.text ?? ""}
                              onChange={(e) => setSlotText(d.index, row.part, e.target.value)}
                              onKeyDown={(e) => onCellKeyDown(e, d.index, row.part as number)}
                              aria-label={cellLabel}
                              maxLength={80}
                              title={slot?.text}
                              className={`min-w-0 flex-1 bg-transparent py-2 text-sm outline-none ${textClass}`}
                            />
                            {check}
                          </>
                        ) : (
                          <>
                            <div className="flex h-4 items-center justify-between">
                              {dot}
                              <span className="flex-1" />
                              {check}
                            </div>
                            <textarea
                              value={slot?.text ?? ""}
                              onChange={(e) => setSlotText(d.index, row.part, e.target.value)}
                              aria-label={cellLabel}
                              maxLength={600}
                              placeholder={d.index >= today ? "…" : ""}
                              className={`field-sizing-content min-h-28 w-full flex-1 resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-zinc-700 ${textClass}`}
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
