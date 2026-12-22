import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { parsePlan } from "../../lib/plan";

/** Arquivo versionado no git com a agenda: clone o projeto e ela volta. */
const AGENDA_FILE = path.join(process.cwd(), "data", "agenda.json");
const MAX_BYTES = 1_000_000;
const NO_STORE = { "cache-control": "no-store" };

/** Só aceita gravações vindas da própria máquina (o `next start` também escuta na rede). */
function isLocalRequest(request: Request): boolean {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

async function readAgenda(): Promise<string | null> {
  try {
    return await readFile(AGENDA_FILE, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function GET() {
  await connection();
  try {
    const raw = await readAgenda();
    return new Response(raw ?? "null", {
      headers: { "content-type": "application/json", ...NO_STORE },
    });
  } catch {
    return Response.json({ error: "Não foi possível ler data/agenda.json" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!isLocalRequest(request)) {
    return Response.json({ error: "Gravação permitida só em localhost" }, { status: 403 });
  }

  const body = await request.text();
  if (body.length > MAX_BYTES) {
    return Response.json({ error: "Agenda grande demais" }, { status: 413 });
  }

  let plan;
  try {
    plan = parsePlan(JSON.parse(body));
  } catch {
    plan = null;
  }
  if (!plan) {
    return Response.json({ error: "Agenda inválida" }, { status: 400 });
  }

  // Formatado para gerar diffs legíveis no git.
  const json = `${JSON.stringify(plan, null, 2)}\n`;
  try {
    if ((await readAgenda()) === json) {
      return Response.json({ ok: true, changed: false }, { headers: NO_STORE });
    }
    await mkdir(path.dirname(AGENDA_FILE), { recursive: true });
    await writeFile(AGENDA_FILE, json, "utf8");
    return Response.json({ ok: true, changed: true }, { headers: NO_STORE });
  } catch {
    return Response.json({ error: "Não foi possível gravar data/agenda.json" }, { status: 500 });
  }
}
