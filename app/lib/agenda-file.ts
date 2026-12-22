import { parsePlan, type Plan } from "./plan";

const ENDPOINT = "/api/agenda";

let filePlan: Promise<Plan | null> | null = null;

/**
 * Lê o data/agenda.json uma vez por carregamento da página. A promessa fica em
 * cache no módulo para poder ser usada com `use()` sem refazer o pedido a cada render.
 */
export function getFilePlan(): Promise<Plan | null> {
  filePlan ??= fetch(ENDPOINT, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: unknown) => parsePlan(data))
    .catch(() => null);
  return filePlan;
}

/** Grava a agenda no data/agenda.json. Resolve `false` se o servidor não conseguir. */
export async function writeFilePlan(plan: Plan): Promise<boolean> {
  const body = JSON.stringify(plan);
  try {
    const res = await fetch(ENDPOINT, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
      // keepalive deixa a gravação terminar mesmo se a aba fechar (limite de 64 KB).
      keepalive: body.length < 60_000,
    });
    return res.ok;
  } catch {
    return false;
  }
}
