/**
 * Appwrite ساختگی برای آزمون: یک سرور HTTP محلی که Function واقعی (main.ts) با آن صحبت می‌کند.
 * فقط همان مسیرهایی را دارد که Function استفاده می‌کند؛ داده‌ها در حافظه‌اند.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type Row = Record<string, any> & { $id: string };

export async function startFakeAppwrite() {
  const tables = new Map<string, Map<string, Row>>();
  const table = (id: string) => tables.get(id) ?? tables.set(id, new Map()).get(id)!;
  const labels = new Map<string, string[]>();
  const passwords = new Map<string, string>();
  const signedOut: string[] = [];

  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const url = new URL(req.url!, "http://local");
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const fail = (code: number, type: string) => send(code, { code, type, message: type });
      const body = raw && String(req.headers["content-type"]).includes("json") ? JSON.parse(raw) : {};

      let m = /^\/v1\/tablesdb\/[^/]+\/tables\/([^/]+)\/rows(?:\/([^/]+))?$/.exec(url.pathname);
      if (m) {
        const rows = table(m[1]);
        const id = m[2];
        if (req.method === "GET" && !id) return send(200, { total: rows.size, rows: [...rows.values()] });
        if (req.method === "GET") return rows.has(id) ? send(200, rows.get(id)) : fail(404, "row_not_found");
        if (req.method === "POST") {
          if (rows.has(body.rowId)) return fail(409, "row_already_exists");
          const row = { ...body.data, $id: body.rowId, $createdAt: new Date().toISOString() };
          rows.set(body.rowId, row);
          return send(201, row);
        }
        if (!rows.has(id)) return fail(404, "row_not_found");
        if (req.method === "DELETE") {
          rows.delete(id);
          res.writeHead(204);
          return res.end();
        }
        Object.assign(rows.get(id)!, body.data ?? {});
        return send(200, rows.get(id));
      }
      if (/\/storage\/buckets\/[^/]+\/files\/[^/]+$/.test(url.pathname)) {
        return send(200, { mimeType: "image/png", sizeOriginal: 100 });
      }
      m = /^\/v1\/users\/([^/]+)\/(password|sessions)$/.exec(url.pathname);
      if (m) {
        if (m[2] === "password") passwords.set(m[1], body.password);
        else signedOut.push(m[1]);
        return send(200, { $id: m[1] });
      }
      m = /^\/v1\/users\/([^/]+)(\/labels)?$/.exec(url.pathname);
      if (m) {
        if (m[2]) labels.set(m[1], body.labels);
        return send(200, { $id: m[1], email: `${m[1]}@kimiaceram.app`, labels: labels.get(m[1]) ?? [] });
      }
      return fail(404, "route_not_found");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.APPWRITE_FUNCTION_API_ENDPOINT = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  process.env.APPWRITE_FUNCTION_PROJECT_ID = "test";
  return { tables, table, labels, passwords, signedOut, close: () => server.close() };
}
