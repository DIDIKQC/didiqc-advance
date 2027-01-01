// ============================================================
// v9.66 — E2E test lokal (SQLite):
//   A. getAkunQCStats — kolom "Terakhir Login" (v9.66):
//      data berisi lastLogin ISO utk akun yang pernah login, null utk
//      yang belum; hanya superadmin asli boleh memanggil.
//   B. saveKinerjaCols({kind:"sigma_interp"}) — fungsi baru pada pengaturan
//      "Kolom Kinerja & Kinerja Sigma": interpretasi σ (Sigma) tabel
//      "Penjelasan & Interpretasi Detail Statistik QC" (Grafik & Analisis):
//      guard, global hide/show, override per-akun (username insensitive),
//      delete override, getSettings membawa kunci sigma_interp*.
//   C. Regresi v9.65 — saveKinerjaCols TANPA kind tetap menulis kunci
//      kinerja_cols / kinerja_cols_user_<username> (perilaku tidak berubah).
// Jalankan: DATABASE_URL=file:/tmp/v966-test.db bun scripts/test-v966.ts
// (schema sementara SQLite — prisma/schema.prisma dipulihkan via git checkout)
// ============================================================
import { db } from "@/lib/db";
import { getAkunQCStats } from "@/lib/backend/users";
import { saveKinerjaCols, deleteKinerjaUserCols, getSettings } from "@/lib/backend/master-data";
import { KINERJA_COLS_KEY, kinerjaUserSettingsKey, SIGMA_INTERP_KEY, sigmaInterpUserSettingsKey } from "@/lib/backend/qc-settings";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v966",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v966", role: "superadmin" });
const SEC = mkSession({ username: "sec_v966", role: "superadmin", isSecondary: true });
const UA = mkSession({ username: "ua_v966", role: "user" });

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); }
}

async function main() {
  // ---------- cleanup (idempotent) ----------
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "sigma_interp" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v966" } } });
  await db.users.createMany({
    data: [
      { username: "sa_v966", password: "x", fullName: "Super Admin", role: "superadmin", status: "active", approvedDate: new Date("2025-01-10"), lastLogin: new Date("2027-01-01T08:15:30Z") },
      { username: "ua_v966", password: "x", fullName: "Akun A", role: "user", status: "active", approvedDate: new Date("2025-02-20"), lastLogin: new Date("2026-12-31T17:45:05Z") },
      { username: "ub_v966", password: "x", fullName: "Akun B", role: "user", status: "active", approvedDate: new Date("2025-03-05"), lastLogin: null },
    ],
  });

  // ============================================================
  // A. getAkunQCStats — kolom Terakhir Login
  // ============================================================
  const rA0 = await getAkunQCStats([], UA);
  check("A0 getAkunQCStats ditolak utk user biasa", rA0.ok === false && String(rA0.msg).includes("superadmin"), rA0);
  const rA0b = await getAkunQCStats([], SEC);
  check("A0b getAkunQCStats ditolak utk password tambahan", rA0b.ok === false, rA0b);
  const rA = await getAkunQCStats([], SA);
  check("A1 getAkunQCStats ok utk superadmin", rA.ok === true && Array.isArray(rA.data), rA.ok ? (rA.data as any[]).length : rA);
  const saRow = (rA.data as any[]).find((u) => u.username === "sa_v966");
  const uaRow = (rA.data as any[]).find((u) => u.username === "ua_v966");
  const ubRow = (rA.data as any[]).find((u) => u.username === "ub_v966");
  check("A2 baris sa berisi lastLogin ISO valid", !!saRow && typeof saRow.lastLogin === "string" && !isNaN(new Date(saRow.lastLogin).getTime()), saRow);
  check("A3 lastLogin sa = 2027-01-01T08:15:30.000Z", !!saRow && saRow.lastLogin === "2027-01-01T08:15:30.000Z", saRow && saRow.lastLogin);
  check("A4 lastLogin ua terisi", !!uaRow && !!uaRow.lastLogin, uaRow);
  check("A5 lastLogin ub null (belum pernah login)", !!ubRow && ubRow.lastLogin === null, ubRow);
  check("A6 field lama tetap ada (startDate/todayCount/totalCount)", !!saRow && typeof saRow.startDate === "string" && saRow.todayCount === 0 && saRow.totalCount === 0, saRow);

  // ============================================================
  // B. saveKinerjaCols kind=sigma_interp (interpretasi σ)
  // ============================================================
  const b1 = await saveKinerjaCols([{ kind: "sigma_interp", value: "hide", target: "all" }], UA);
  check("B1 user ditolak (sigma_interp)", b1.ok === false && String(b1.msg).includes("superadmin"), b1);
  const b2 = await saveKinerjaCols([{ kind: "sigma_interp", value: "hide", target: "all" }], SEC);
  check("B2 password tambahan ditolak (sigma_interp)", b2.ok === false, b2);
  const b3 = await saveKinerjaCols([{ kind: "sigma_interp", value: "bogus", target: "all" }], SA);
  check("B3 nilai tidak valid ditolak (sigma_interp)", b3.ok === false && String(b3.msg).includes("show"), b3);
  const b4 = await saveKinerjaCols([{ kind: "sigma_interp", value: "hide", target: "user" }], SA);
  check("B4 target user tanpa username ditolak", b4.ok === false && String(b4.msg).includes("Username"), b4);
  const b5 = await saveKinerjaCols([{ kind: "sigma_interp", value: "hide", target: "user", username: "nobody_v966" }], SA);
  check("B5 akun tak dikenal ditolak (sigma_interp)", b5.ok === false && String(b5.msg).includes("tidak ditemukan"), b5);

  const g1 = await saveKinerjaCols([{ kind: "sigma_interp", value: "hide", target: "all" }], SA);
  check("B6 global hide sigma tersimpan (key sigma_interp)", g1.ok === true && g1.key === SIGMA_INTERP_KEY && g1.kind === "sigma_interp" && g1.sigma_interp === "hide", g1);
  const gRow = await db.settings.findUnique({ where: { key: SIGMA_INTERP_KEY } });
  check("B7 row DB sigma_interp=hide", gRow?.value === "hide", gRow);

  const u1 = await saveKinerjaCols([{ kind: "sigma_interp", value: "show", target: "user", username: "UA_V966" }], SA);
  check("B8 override per-akun show (username insensitive)", u1.ok === true && u1.key === sigmaInterpUserSettingsKey("ua_v966") && u1.username === "ua_v966", u1);
  const uRow = await db.settings.findUnique({ where: { key: sigmaInterpUserSettingsKey("ua_v966") } });
  check("B9 row DB sigma_interp_user_ua_v966=show", uRow?.value === "show", uRow);

  const d1 = await deleteKinerjaUserCols([{ kind: "sigma_interp", username: "UB_V966" }], SA);
  check("B10 delete override akun tanpa setting ok (idempotent deleteMany)", d1.ok === true, d1);
  const d1x = await deleteKinerjaUserCols([{ kind: "sigma_interp", username: "nobody_v966" }], SA);
  check("B11 delete akun tak dikenal ditolak", d1x.ok === false && String(d1x.msg).includes("tidak ditemukan"), d1x);
  const d2 = await deleteKinerjaUserCols([{ kind: "sigma_interp", username: "UA_V966" }], SA);
  check("B12 delete override akun A (sigma_interp)", d2.ok === true && d2.deleted === sigmaInterpUserSettingsKey("ua_v966") && d2.kind === "sigma_interp", d2);
  check("B13 row override A terhapus", (await db.settings.findUnique({ where: { key: sigmaInterpUserSettingsKey("ua_v966") } })) === null);

  // ============================================================
  // C. Regresi v9.65 — tanpa kind perilaku lama tidak berubah
  // ============================================================
  const c1 = await saveKinerjaCols([{ value: "hide", target: "all" }], SA);
  check("C1 tanpa kind → kinerja_cols (v9.65) tetap jalan", c1.ok === true && c1.key === KINERJA_COLS_KEY && c1.kinerja_cols === "hide" && c1.kind === "kinerja_cols", c1);
  const c2 = await saveKinerjaCols([{ value: "show", target: "user", username: "UA_V966" }], SA);
  check("C2 tanpa kind → override kinerja_cols_user_<username>", c2.ok === true && c2.key === kinerjaUserSettingsKey("ua_v966") && c2.kinerja_cols === "show", c2);
  const c3 = await deleteKinerjaUserCols([{ username: "UA_V966" }], SA);
  check("C3 tanpa kind → delete override kinerja per-akun", c3.ok === true && c3.deleted === kinerjaUserSettingsKey("ua_v966"), c3);
  check("C4 kunci kinerja_cols_user_ terhapus", (await db.settings.findUnique({ where: { key: kinerjaUserSettingsKey("ua_v966") } })) === null);

  // ============================================================
  // D. getSettings membawa semua kunci (sumber resolusi client CD.settings)
  // ============================================================
  const gs = await getSettings([], SA);
  check("D1 getSettings berisi sigma_interp (global)", gs[SIGMA_INTERP_KEY] === "hide", gs[SIGMA_INTERP_KEY]);
  check("D2 getSettings berisi kinerja_cols (global)", gs[KINERJA_COLS_KEY] === "hide", gs[KINERJA_COLS_KEY]);
  check("D3 getSettings tidak lagi berisi override per-akun yang dihapus", gs[sigmaInterpUserSettingsKey("ua_v966")] === undefined && gs[kinerjaUserSettingsKey("ua_v966")] === undefined);

  // ---------- cleanup ----------
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "sigma_interp" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v966" } } });

  console.log(`\n=== v9.66 backend E2E: ${pass} PASS, ${fail} FAIL ===`);
  if (fail) process.exit(1);
  process.exit(0);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
