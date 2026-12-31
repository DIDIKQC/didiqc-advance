// ============================================================
// v9.65 — E2E test lokal (SQLite) Pengaturan tampilan kolom
// "Kinerja" & "Kinerja Sigma" (menu Pengaturan, superadmin):
//   saveKinerjaCols({value:"show"|"hide", target:"all"|"user", username})
//   deleteKinerjaUserCols({username})
//   resolveKinerjaCols(username) — resolusi override akun → global → "show"
// Yang diuji:
//   1. Guard: hanya superadmin ASLI (bukan user/password tambahan) boleh
//      menyimpan/menghapus; nilai tidak valid ditolak; akun tak dikenal ditolak.
//   2. Global hide → semua akun resolve "hide" (kinerja_cols).
//   3. Override per-akun "show" di atas global "hide" → akun tsb "show",
//      akun lain tetap "hide" (kunci kinerja_cols_user_<username lowercase>,
//      username dikirim huruf besar tetap diterima — insensitive).
//   4. Global kembali "show" + override per-akun "hide" → akun tsb "hide".
//   5. deleteKinerjaUserCols → akun kembali mengikuti Semua Akun.
//   6. getSettings mengembalikan semua kunci (sumber resolusi client
//      CD.settings) — kunci global & per-akun ikut terbawa.
// Jalankan: bun scripts/test-kinerja-cols-v965.ts (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import { saveKinerjaCols, deleteKinerjaUserCols, getSettings } from "@/lib/backend/master-data";
import { resolveKinerjaCols, KINERJA_COLS_KEY, kinerjaUserSettingsKey } from "@/lib/backend/qc-settings";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v965",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v965", role: "superadmin" });
const SEC = mkSession({ username: "sec_v965", role: "superadmin", isSecondary: true });
const UA = mkSession({ username: "ua_v965", role: "user" });

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); }
}

async function main() {
  // ---------- cleanup (idempotent) ----------
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v965" } } });
  await db.users.createMany({
    data: [
      { username: "sa_v965", password: "x", fullName: "Super Admin", role: "superadmin", status: "active" },
      { username: "ua_v965", password: "x", fullName: "Akun A", role: "user", status: "active" },
      { username: "ub_v965", password: "x", fullName: "Akun B", role: "user", status: "active" },
    ],
  });

  // ---------- A. guard & validasi ----------
  const r1 = await saveKinerjaCols([{ value: "hide", target: "all" }], UA);
  check("A1 user ditolak", r1.ok === false && String(r1.msg).includes("superadmin"), r1);
  const r2 = await saveKinerjaCols([{ value: "hide", target: "all" }], SEC);
  check("A2 password tambahan ditolak", r2.ok === false, r2);
  const r3 = await saveKinerjaCols([{ value: "bogus", target: "all" }], SA);
  check("A3 nilai tidak valid ditolak", r3.ok === false && String(r3.msg).includes("show"), r3);
  const r4 = await saveKinerjaCols([{ value: "hide", target: "user" }], SA);
  check("A4 target user tanpa username ditolak", r4.ok === false && String(r4.msg).includes("Username"), r4);
  const r5 = await saveKinerjaCols([{ value: "hide", target: "user", username: "nobody_v965" }], SA);
  check("A5 akun tak dikenal ditolak", r5.ok === false && String(r5.msg).includes("tidak ditemukan"), r5);
  const r6 = await deleteKinerjaUserCols([{ username: "ua_v965" }], UA);
  check("A6 delete oleh user ditolak", r6.ok === false && String(r6.msg).includes("superadmin"), r6);
  const r7 = await deleteKinerjaUserCols([{ username: "nobody_v965" }], SA);
  check("A7 delete akun tak dikenal ditolak", r7.ok === false && String(r7.msg).includes("tidak ditemukan"), r7);

  // ---------- B. default (belum ada setting) → show ----------
  check("B1 default show (global kosong)", (await resolveKinerjaCols("")) === "show");
  check("B2 default show (akun A)", (await resolveKinerjaCols("ua_v965")) === "show");
  check("B3 default show (akun tak dikenal — aman gagal)", (await resolveKinerjaCols("zzz")) === "show");

  // ---------- C. global hide ----------
  const g1 = await saveKinerjaCols([{ value: "hide", target: "all" }], SA);
  check("C1 global hide tersimpan", g1.ok === true && g1.key === KINERJA_COLS_KEY && g1.kinerja_cols === "hide", g1);
  check("C2 resolve akun A = hide", (await resolveKinerjaCols("ua_v965")) === "hide");
  check("C3 resolve akun B = hide", (await resolveKinerjaCols("ub_v965")) === "hide");
  check("C4 resolve kosong = hide", (await resolveKinerjaCols("")) === "hide");

  // ---------- D. override per-akun "show" di atas global "hide" ----------
  const u1 = await saveKinerjaCols([{ value: "show", target: "user", username: "UA_V965" }], SA);
  check("D1 override show tersimpan (username insensitive)", u1.ok === true && u1.key === kinerjaUserSettingsKey("ua_v965") && u1.username === "ua_v965", u1);
  check("D2 resolve akun A = show (override)", (await resolveKinerjaCols("ua_v965")) === "show");
  check("D3 resolve akun B = hide (ikuti global)", (await resolveKinerjaCols("ub_v965")) === "hide");
  check("D4 resolve kosong = hide (global)", (await resolveKinerjaCols("")) === "hide");

  // ---------- E. global kembali show + override per-akun "hide" ----------
  await saveKinerjaCols([{ value: "show", target: "all" }], SA);
  const u2 = await saveKinerjaCols([{ value: "hide", target: "user", username: "ub_v965" }], SA);
  check("E1 override hide tersimpan", u2.ok === true && u2.kinerja_cols === "hide", u2);
  check("E2 resolve akun A = show (global)", (await resolveKinerjaCols("ua_v965")) === "show");
  check("E3 resolve akun B = hide (override)", (await resolveKinerjaCols("ub_v965")) === "hide");
  check("E4 resolve sa = show (tanpa override)", (await resolveKinerjaCols("sa_v965")) === "show");

  // ---------- F. deleteKinerjaUserCols → kembali ikuti Semua Akun ----------
  const d1 = await deleteKinerjaUserCols([{ username: "UB_V965" }], SA);
  check("F1 delete override akun B", d1.ok === true && d1.deleted === kinerjaUserSettingsKey("ub_v965"), d1);
  check("F2 resolve akun B kembali show", (await resolveKinerjaCols("ub_v965")) === "show");

  // ---------- G. getSettings membawa semua kunci (sumber client CD.settings) ----------
  const gs = await getSettings([], SA);
  check("G1 getSettings berisi kunci global", gs[KINERJA_COLS_KEY] === "show");
  check("G2 getSettings berisi kunci per-akun A", gs[kinerjaUserSettingsKey("ua_v965")] === "show");
  check("G3 kunci per-akun B sudah terhapus", gs[kinerjaUserSettingsKey("ub_v965")] === undefined);

  // ---------- cleanup ----------
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v965" } } });

  console.log(`\n=== v9.65 kinerja_cols: ${pass} PASS, ${fail} FAIL ===`);
  if (fail) process.exit(1);
  process.exit(0);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
