// Load generator. Usage: node run.mjs  (env: TEST_DATABASE_URL, LOAD_STAGES)
// Starts server.ts as a child, drives it over keep-alive HTTP, samples the
// server's CPU and memory from /proc, and prints one JSON result per stage.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

const players = Number(process.env.LOAD_PLAYERS ?? 600);
// LOAD_CPU_QUOTA=10 caps the server at 10% of one core (and 512 MB) through
// systemd-run, to approximate a Render Free instance (0.1 CPU, 512 MB).
const serverArgs = [
  "--import",
  "tsx",
  new URL("./server.ts", import.meta.url).pathname,
];
const limited = process.env.LOAD_CPU_QUOTA;
const child = spawn(
  limited ? "systemd-run" : process.execPath,
  limited
    ? [
        "--user",
        "--scope",
        "-q",
        "-p",
        `CPUQuota=${limited}%`,
        "-p",
        "MemoryMax=512M",
        process.execPath,
        ...serverArgs,
      ]
    : serverArgs,
  {
    env: { ...process.env, LOAD_PLAYERS: String(players) },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const port = await new Promise((resolve, reject) => {
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    const m = /READY (\d+)/.exec(buf);
    if (m) resolve(Number(m[1]));
  });
  child.on("exit", (c) => reject(new Error(`server exited ${c}`)));
});
const pid = child.pid;
const clk = Number(process.env.CLK_TCK ?? 100);
const cpuTicks = () => {
  const f = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
  return Number(f[11]) + Number(f[12]);
};
const rssMb = () =>
  Number(
    /VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1],
  ) / 1024;

const agent = new http.Agent({ keepAlive: true, maxSockets: 1000 });
const request = (method, path, token, body) =>
  new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const payload = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        agent,
        headers: {
          authorization: `Bearer ${token}`,
          ...(payload
            ? {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        res.resume();
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            ms: Number(process.hrtime.bigint() - t0) / 1e6,
          }),
        );
      },
    );
    req.on("error", () =>
      resolve({ status: 0, ms: Number(process.hrtime.bigint() - t0) / 1e6 }),
    );
    if (payload) req.write(payload);
    req.end();
  });

const probe = (method, path, body) =>
  new Promise((resolve) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          authorization: "Bearer t_1",
          ...(payload
            ? {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        let b = "";
        res.on("data", (d) => (b += d));
        res.on("end", () =>
          resolve({ status: res.statusCode, body: b.slice(0, 140) }),
        );
      },
    );
    if (payload) req.write(payload);
    req.end();
  });
const READS = [
  "/v1/me",
  "/v1/item-catalogue",
  "/v1/inventory",
  "/v1/quests/today",
  "/v1/me/level",
  "/v1/me/cottage",
  "/v1/activities",
  "/v1/me/purchases",
];
let itemId = null;
{
  const r = await new Promise((resolve) => {
    http.get(
      {
        host: "127.0.0.1",
        port,
        path: "/v1/item-catalogue",
        headers: { authorization: "Bearer t_0" },
      },
      (res) => {
        let b = "";
        res.on("data", (d) => (b += d));
        res.on("end", () => resolve(JSON.parse(b)));
      },
    );
  });
  const list = r.data.items ?? r.data;
  itemId =
    list.find((i) => i.available !== false && (i.snowflakePrice ?? 0) > 0)
      ?.id ?? null;
}
// Only measure endpoints that answer 2xx for a funded player; report the rest.
const working = [];
for (const path of READS) {
  const r = await probe("GET", path);
  if (r.status >= 200 && r.status < 300) working.push(path);
  else
    console.log(
      JSON.stringify({ excluded: path, status: r.status, body: r.body }),
    );
}
READS.length = 0;
READS.push(...working);
let canBuy = false;
if (itemId) {
  const r = await probe("POST", "/v1/me/cottage/decoration-purchases", {
    itemId,
    idempotencyKey: `probe_${Date.now()}`,
  });
  canBuy = r.status >= 200 && r.status < 300;
  if (!canBuy)
    console.log(
      JSON.stringify({ excluded: "purchase", status: r.status, body: r.body }),
    );
}
if (READS.length === 0)
  throw new Error("No endpoint answered 2xx; the workload is invalid");
let seq = 0;
const pick = (user) => {
  const roll = Math.random();
  if (roll < 0.03 && canBuy)
    return [
      "POST",
      "/v1/me/cottage/decoration-purchases",
      { itemId, idempotencyKey: `k${user}_${seq++}_${Date.now()}` },
    ];
  return ["GET", READS[Math.floor(Math.random() * READS.length)]];
};
const pct = (s, p) =>
  s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];

async function stage({ label, users, seconds, think }) {
  const lat = [];
  const byStatus = {};
  let stop = false;
  const cpu0 = cpuTicks();
  const t0 = Date.now();
  let peak = rssMb();
  const sampler = setInterval(() => {
    peak = Math.max(peak, rssMb());
  }, 500);
  const worker = async (u) => {
    const token = `t_${u % players}`;
    if (think) await sleep(Math.random() * think);
    while (!stop) {
      const [m, p, b] = pick(u);
      const r = await request(m, p, token, b);
      lat.push(r.ms);
      const k = r.status === 0 ? "neterr" : `${Math.floor(r.status / 100)}xx`;
      byStatus[k] = (byStatus[k] ?? 0) + 1;
      if (think) await sleep(think * (0.5 + Math.random()));
    }
  };
  const ws = Array.from({ length: users }, (_, u) => worker(u));
  await sleep(seconds * 1000);
  stop = true;
  await Promise.all(ws);
  clearInterval(sampler);
  const secs = (Date.now() - t0) / 1000;
  lat.sort((a, b) => a - b);
  const cpuPct = ((cpuTicks() - cpu0) / clk / secs) * 100;
  return {
    label,
    users,
    think_ms: think,
    requests: lat.length,
    rps: +(lat.length / secs).toFixed(1),
    p50: +pct(lat, 50).toFixed(1),
    p95: +pct(lat, 95).toFixed(1),
    p99: +pct(lat, 99).toFixed(1),
    max: +lat[lat.length - 1].toFixed(1),
    status: byStatus,
    server_cpu_pct_of_one_core: +cpuPct.toFixed(0),
    server_rss_mb_peak: +peak.toFixed(0),
  };
}

const stages = JSON.parse(
  process.env.LOAD_STAGES ??
    JSON.stringify([
      { label: "warmup", users: 20, seconds: 5, think: 0 },
      { label: "saturation-64", users: 64, seconds: 20, think: 0 },
      { label: "users-300-think-1s", users: 300, seconds: 30, think: 1000 },
      { label: "users-500-think-1s", users: 500, seconds: 30, think: 1000 },
    ]),
);
console.log(JSON.stringify({ rss_idle_mb: +rssMb().toFixed(0), players }));
for (const s of stages) console.log(JSON.stringify(await stage(s)));
child.kill("SIGTERM");
await new Promise((r) => child.on("exit", r));
