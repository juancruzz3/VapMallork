import { sql } from "@vercel/postgres";

const STORE_ID = process.env.STORE_ID || "vm-vapers-mallorca";

async function ensureTable() {
  await sql`
    create table if not exists app_state (
      store_id text primary key,
      data jsonb not null,
      updated_at timestamptz not null default now()
    )
  `;
}

export default async function handler(request, response) {
  await ensureTable();

  if (request.method === "GET") {
    const result = await sql`
      select data, updated_at
      from app_state
      where store_id = ${STORE_ID}
      limit 1
    `;

    if (!result.rows.length) {
      return response.status(200).json({ data: null, updatedAt: null });
    }

    return response.status(200).json({
      data: result.rows[0].data,
      updatedAt: result.rows[0].updated_at
    });
  }

  if (request.method === "PUT") {
    const body = typeof request.body === "string" ? JSON.parse(request.body) : request.body;
    if (!body?.data) {
      return response.status(400).json({ error: "Falta data" });
    }

    const result = await sql`
      insert into app_state (store_id, data, updated_at)
      values (${STORE_ID}, ${JSON.stringify(body.data)}::jsonb, now())
      on conflict (store_id)
      do update set data = excluded.data, updated_at = now()
      returning updated_at
    `;

    return response.status(200).json({ updatedAt: result.rows[0].updated_at });
  }

  response.setHeader("Allow", "GET, PUT");
  return response.status(405).json({ error: "Metodo no permitido" });
}
