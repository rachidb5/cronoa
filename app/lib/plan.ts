export const STORAGE_KEY = "cronos:plan:v1";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;

export type Subject = {
  id: string;
  name: string;
  color: string;
};

export type View = "hours" | "periods";

/** Um bloco da grade: 1 hora (modo horários) ou um período do dia. */
export type Slot = {
  text: string;
  subjectId: string | null;
  done: boolean;
};

export type Plan = {
  version: 2;
  createdAt: number;
  /** Meia-noite (horário local) do dia em que o plano foi criado. */
  startDay: number;
  /** O plano é apagado do localStorage a partir deste instante. */
  expiresAt: number;
  subjects: Subject[];
  /**
   * Chave `${dia}-${hora}` (modo horários, hora de 0 a 23) ou
   * `${dia}-${período}` (modo períodos). Os dois modos convivem sem conflito.
   */
  slots: Record<string, Slot>;
  /** Como a grade divide cada dia. */
  view: View;
  /** Primeira hora exibida na grade (0–23). */
  startHour: number;
  /** Hora em que a grade termina (1–24, exclusiva). */
  endHour: number;
  pomodoros: number;
  /** Última alteração; decide quem vence entre o navegador e o data/agenda.json. */
  updatedAt?: number;
};

/** Formato antigo (sessões em lista), convertido ao carregar. */
type LegacySession = {
  title: string;
  subjectId: string | null;
  day: number;
  time: string;
  done: boolean;
};

export const DEFAULT_START_HOUR = 7;
export const DEFAULT_END_HOUR = 23;

export const PERIODS = [
  { id: "manha", label: "Manhã", hint: "06h–12h", from: 6, to: 12 },
  { id: "tarde", label: "Tarde", hint: "12h–18h", from: 12, to: 18 },
  { id: "noite", label: "Noite", hint: "18h–00h", from: 18, to: 24 },
] as const;

export type PeriodId = (typeof PERIODS)[number]["id"];

export function slotKey(day: number, part: number | PeriodId): string {
  return `${day}-${part}`;
}

/** Diz se a chave pertence ao modo informado. */
export function keyInView(key: string, view: View): boolean {
  const isHour = /^\d+-\d+$/.test(key);
  return view === "hours" ? isHour : !isHour;
}

export function periodAt(hour: number): PeriodId | null {
  return PERIODS.find((p) => hour >= p.from && hour < p.to)?.id ?? null;
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export const SUBJECT_COLORS = [
  "#a78bfa", // violeta
  "#60a5fa", // azul
  "#34d399", // verde
  "#fbbf24", // âmbar
  "#f87171", // vermelho
  "#f472b6", // rosa
  "#22d3ee", // ciano
  "#fb923c", // laranja
];

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Soma dias respeitando o calendário local (seguro em horário de verão). */
export function addDays(ts: number, days: number): Date {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d;
}

/** Índice do dia do plano correspondente a `now` (pode ficar fora de 0..6). */
export function dayIndex(plan: Plan, now: number): number {
  return Math.round((startOfDay(now) - plan.startDay) / DAY_MS);
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createPlan(now: number = Date.now()): Plan {
  return {
    version: 2,
    createdAt: now,
    startDay: startOfDay(now),
    expiresAt: now + WEEK_MS,
    subjects: [],
    slots: {},
    view: "hours",
    startHour: DEFAULT_START_HOUR,
    endHour: DEFAULT_END_HOUR,
    pomodoros: 0,
    updatedAt: now,
  };
}

function hasBase(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.createdAt === "number" &&
    typeof p.startDay === "number" &&
    typeof p.expiresAt === "number" &&
    Array.isArray(p.subjects)
  );
}

/** Converte o formato v1 (lista de sessões) para a grade de horários. */
function migrateV1(p: Record<string, unknown>): Plan {
  const plan: Plan = {
    ...createPlan(p.createdAt as number),
    startDay: p.startDay as number,
    expiresAt: p.expiresAt as number,
    subjects: p.subjects as Subject[],
    pomodoros: typeof p.pomodoros === "number" ? p.pomodoros : 0,
  };
  const sessions = Array.isArray(p.sessions) ? (p.sessions as LegacySession[]) : [];
  for (const s of sessions) {
    const slot: Slot = { text: s.title, subjectId: s.subjectId, done: s.done };
    let hour = s.time ? parseInt(s.time, 10) : plan.startHour;
    // Sem horário (ou horário ocupado): vai para o próximo horário livre do dia.
    while (hour < 24 && plan.slots[slotKey(s.day, hour)]) hour++;
    if (hour < 24) plan.slots[slotKey(s.day, hour)] = slot;
  }
  return plan;
}

export function parsePlan(value: unknown): Plan | null {
  if (!hasBase(value)) return null;
  if (value.version === 2 && value.slots && typeof value.slots === "object") {
    const plan = value as unknown as Plan;
    return { ...plan, view: plan.view === "periods" ? "periods" : "hours" };
  }
  if (value.version === 1) return migrateV1(value);
  return null;
}

/** Plano do localStorage, se existir e ainda estiver dentro da semana. */
export function loadLocalPlan(now: number = Date.now()): Plan | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const plan = parsePlan(JSON.parse(raw));
      if (plan && plan.expiresAt > now) return plan;
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // localStorage indisponível ou JSON inválido.
  }
  return null;
}

/**
 * Leva um plano vencido para a semana atual, mantendo cada bloco no mesmo dia
 * da semana (o que era terça continua na terça). As marcações de "estudado"
 * são zeradas, já que é uma semana nova.
 */
export function rebaseToCurrentWeek(plan: Plan, now: number = Date.now()): Plan {
  if (plan.expiresAt > now) return plan;
  const weeks = Math.floor(dayIndex(plan, now) / 7);
  if (weeks <= 0) return plan;
  return {
    ...plan,
    startDay: addDays(plan.startDay, weeks * 7).getTime(),
    expiresAt: addDays(plan.expiresAt, weeks * 7).getTime(),
    slots: Object.fromEntries(
      Object.entries(plan.slots).map(([k, slot]) => [k, { ...slot, done: false }]),
    ),
    updatedAt: now,
  };
}

const stamp = (p: Plan) => p.updatedAt ?? p.createdAt;

/**
 * Decide o plano inicial: o mais recente entre o do navegador e o do
 * data/agenda.json. O do arquivo é trazido para a semana atual se tiver vencido;
 * sem nenhum dos dois, começa um plano vazio.
 */
export function choosePlan(local: Plan | null, file: Plan | null, now: number = Date.now()): Plan {
  if (local && (!file || stamp(local) >= stamp(file))) return local;
  if (file) return rebaseToCurrentWeek(file, now);
  return createPlan(now);
}

export function savePlan(plan: Plan): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
  } catch {
    // Cota cheia ou modo privado: segue só em memória.
  }
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return "expirado";
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.floor((ms % DAY_MS) / (60 * 60 * 1000));
  if (days > 0) return `${days}d ${hours}h`;
  const minutes = Math.floor((ms % (60 * 60 * 1000)) / 60000);
  return hours > 0 ? `${hours}h ${minutes}min` : `${minutes}min`;
}
