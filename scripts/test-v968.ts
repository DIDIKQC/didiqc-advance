// ============================================================
// v9.68 — E2E test lokal (SQLite):
//   A. Guard pgDashboard (user biasa / password tambahan ditolak)
//   B. pgDashboard.inputHistory baru (tabel "D. Riwayat Input QC",
//      Dashboard PG Analisis) — daftar akun yang menginput QC +
//      jumlah data QC yang diinput, ikut filter lengkap:
//      tanpa filter / rentang tanggal (start & end) / parameter /
//      metode / alat / lot / akun.
//   I. Regresi — field pgDashboard lain tidak berubah (instruments,
//      ranking, mostUsed, accountsInfo, meta, filter).
// Jalankan: DATABASE_URL=file:/tmp/v968-test.db bun scripts/test-v968.ts
// (schema sementara SQLite — prisma/schema.prisma dipulihkan via git checkout)
// ============================================================
import { db } from "@/lib/db";
import { pgDashboard } from "@/lib/backend/peergroup";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v968",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v968", role: "superadmin" });
const SEC = mkSession({ username: "sec_v968", role: "superadmin", isSecondary: true });
const UA = mkSession({ username: "ua_v968", role: "user" });

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); }
}
function rid(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
function dISO(offsetDays: number): string {
  return new Date(Date.now() - offsetDays * 86400000).toISOString().slice(0, 10);
}

async function main() {
  // ---------- cleanup (idempotent) ----------
  const delOwners = ["ua_v968", "ub_v968", "uc_v968", "sa_v968"];
  await db.inputQC.deleteMany({ where: { ownerUsername: { in: delOwners } } });
  await db.lotQC.deleteMany({ where: { ownerUsername: { in: delOwners } } });
  await db.parameters.deleteMany({ where: { ownerUsername: { in: delOwners } } });
  await db.users.deleteMany({ where: { username: { in: delOwners } } });
  await db.users.createMany({
    data: [
      { username: "sa_v968", password: "x", fullName: "Super Admin", role: "superadmin", status: "active", approvedDate: new Date("2025-01-10") },
      { username: "ua_v968", password: "x", fullName: "Lab A (v968)", role: "user", status: "active", approvedDate: new Date("2025-02-20") },
      { username: "ub_v968", password: "x", fullName: "Lab B (v968)", role: "user", status: "active", approvedDate: new Date("2025-03-05") },
      { username: "uc_v968", password: "x", fullName: "Lab C tanpa QC (v968)", role: "user", status: "active", approvedDate: new Date("2025-04-01") },
    ],
  });

  // ---------- seed parameter + lot + inputQC ----------
  // ua: GLUKOSA LOT-P1 (ALAT A, GOD-PAP) 5 data (2-6 hari lalu)
  //     KREATININ LOT-K1 (ALAT B, JAFFE) 3 data (15-17 hari lalu)
  // ub: GLUKOSA LOT-P1 (ALAT A, GOD-PAP) 3 data (2-4 hari lalu)
  // uc: tanpa data QC
  const seedPlan: {
    owner: string; param: string; noLot: string; alat: string; metode: string;
    tea: number; mean: number; sd: number; rows: number[]; baseVal: number;
  }[] = [
    { owner: "ua_v968", param: "GLUKOSA", noLot: "LOT-P1", alat: "ALAT A", metode: "GOD-PAP", tea: 10, mean: 100, sd: 5, rows: [2, 3, 4, 5, 6], baseVal: 100 },
    { owner: "ua_v968", param: "KREATININ", noLot: "LOT-K1", alat: "ALAT B", metode: "JAFFE", tea: 15, mean: 80, sd: 4, rows: [15, 16, 17], baseVal: 80 },
    { owner: "ub_v968", param: "GLUKOSA", noLot: "LOT-P1", alat: "ALAT A", metode: "GOD-PAP", tea: 10, mean: 100, sd: 5, rows: [2, 3, 4], baseVal: 100 },
  ];
  for (const sp of seedPlan) {
    const par = await db.parameters.create({
      data: { id: rid("PAR"), ownerUsername: sp.owner, parameter: sp.param, createdBy: "seed_v968", bidang: sp.param === "GLUKOSA" ? "KimiaKlinik" : "KimiaKlinik" },
    });
    const lot = await db.lotQC.create({
      data: {
        id: rid("LOT"), ownerUsername: sp.owner, paramID: par.id, noLot: sp.noLot, namaAlat: sp.alat, methode: sp.metode, satuan: "mg/dL",
        expiredDate: "2027-12-31", sumber: "Manufaktur", tea: sp.tea,
        meanL1: sp.mean, sdL1: sp.sd, targetL1: sp.mean,
      },
    });
    for (const dOff of sp.rows) {
      await db.inputQC.create({
        data: {
          id: rid("QC"), ownerUsername: sp.owner, paramID: par.id, lotID: lot.id, parameter: sp.param,
          noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal: dISO(dOff),
          level1: sp.baseVal + (dOff % 3) - 1, inputBy: "seed_v968", validated: true, validatedBy: "seed_v968", validatedDate: new Date(),
        },
      });
    }
  }
  console.log("OK seed (3 kombinasi lot, 11 data QC)");

  // ============================================================
  // A. Guard
  // ============================================================
  const rA = await pgDashboard([{}], UA);
  check("A1 pgDashboard ditolak utk user biasa", rA.ok === false, rA);
  const rA2 = await pgDashboard([{}], SEC);
  check("A2 pgDashboard ditolak utk password tambahan", rA2.ok === false, rA2);

  // ============================================================
  // B. inputHistory tanpa filter
  // ============================================================
  const rB = await pgDashboard([{}], SA);
  check("B1 pgDashboard ok utk superadmin", rB.ok === true, rB.ok ? Object.keys(rB) : rB);
  const ihB = (rB.inputHistory || []) as any[];
  check("B2 inputHistory 2 akun (uc tanpa QC tidak tampil)", ihB.length === 2, ihB);
  check("B3 urutan nQC desc — ua (8) dulu lalu ub (3)", ihB.length === 2 && ihB[0].account === "ua_v968" && ihB[0].nQC === 8 && ihB[1].account === "ub_v968" && ihB[1].nQC === 3, ihB);
  check("B4 ua — fullName, params=2, lots=2, alats=2", ihB.length === 2 && ihB[0].fullName === "Lab A (v968)" && ihB[0].params === 2 && ihB[0].lots === 2 && ihB[0].alats === 2, ihB[0]);
  check("B5 ua — metode 'GOD-PAP, JAFFE' (urut alfabet)", ihB.length === 2 && ihB[0].metode === "GOD-PAP, JAFFE", ihB[0]);
  check("B6 ub — params=1, lots=1, alats=1, metode GOD-PAP", ihB.length === 2 && ihB[1].params === 1 && ihB[1].lots === 1 && ihB[1].alats === 1 && ihB[1].metode === "GOD-PAP", ihB[1]);
  check("B7 meta.nQC total 11", rB.meta && rB.meta.nQC === 11, rB.meta);

  // ============================================================
  // C. Filter rentang tanggal
  // ============================================================
  const rC = await pgDashboard([{ startDate: dISO(10) }], SA);
  const ihC = (rC.inputHistory || []) as any[];
  check("C1 startDate 10 hari — ua hanya 5 data GLUKOSA (1 param/1 lot/1 alat/GOD-PAP)", ihC.length === 2 && ihC[0].account === "ua_v968" && ihC[0].nQC === 5 && ihC[0].params === 1 && ihC[0].lots === 1 && ihC[0].alats === 1 && ihC[0].metode === "GOD-PAP", ihC);
  check("C2 ub tetap 3 data", ihC.length === 2 && ihC[1].account === "ub_v968" && ihC[1].nQC === 3, ihC);
  const rC2 = await pgDashboard([{ endDate: dISO(14) }], SA);
  const ihC2 = (rC2.inputHistory || []) as any[];
  check("C3 endDate 14 hari — hanya ua KREATININ 3 data (JAFFE)", ihC2.length === 1 && ihC2[0].account === "ua_v968" && ihC2[0].nQC === 3 && ihC2[0].metode === "JAFFE" && ihC2[0].params === 1 && ihC2[0].lots === 1 && ihC2[0].alats === 1, ihC2);

  // ============================================================
  // D. Filter parameter
  // ============================================================
  const rD = await pgDashboard([{ params: ["KREATININ"] }], SA);
  const ihD = (rD.inputHistory || []) as any[];
  check("D1 filter KREATININ — hanya ua 3 data", ihD.length === 1 && ihD[0].account === "ua_v968" && ihD[0].nQC === 3 && ihD[0].params === 1 && ihD[0].lots === 1 && ihD[0].alats === 1 && ihD[0].metode === "JAFFE", ihD);

  // ============================================================
  // E. Filter metode
  // ============================================================
  const rE = await pgDashboard([{ metode: ["JAFFE"] }], SA);
  const ihE = (rE.inputHistory || []) as any[];
  check("E1 filter metode JAFFE — hanya ua 3 data", ihE.length === 1 && ihE[0].account === "ua_v968" && ihE[0].nQC === 3 && ihE[0].metode === "JAFFE", ihE);

  // ============================================================
  // F. Filter alat
  // ============================================================
  const rF = await pgDashboard([{ instruments: ["ALAT A"] }], SA);
  const ihF = (rF.inputHistory || []) as any[];
  check("F1 filter ALAT A — ua 5 data + ub 3 data", ihF.length === 2 && ihF[0].account === "ua_v968" && ihF[0].nQC === 5 && ihF[1].account === "ub_v968" && ihF[1].nQC === 3, ihF);

  // ============================================================
  // G. Filter lot
  // ============================================================
  const rG = await pgDashboard([{ lots: ["LOT-P1"] }], SA);
  const ihG = (rG.inputHistory || []) as any[];
  check("G1 filter LOT-P1 — ua 5 data + ub 3 data", ihG.length === 2 && ihG[0].account === "ua_v968" && ihG[0].nQC === 5 && ihG[1].account === "ub_v968" && ihG[1].nQC === 3, ihG);

  // ============================================================
  // H. Filter akun
  // ============================================================
  const rH = await pgDashboard([{ accounts: ["ub_v968"] }], SA);
  const ihH = (rH.inputHistory || []) as any[];
  check("H1 filter akun ub — hanya ub 3 data", ihH.length === 1 && ihH[0].account === "ub_v968" && ihH[0].nQC === 3, ihH);
  check("H2 accountsInfo juga ikut filter akun (hanya ub)", (rH.accountsInfo || []).length === 1 && rH.accountsInfo[0].username === "ub_v968", rH.accountsInfo);

  // ============================================================
  // I. Regresi — field lain pgDashboard tidak berubah
  // ============================================================
  check("I1 instruments 2 alat dgn nQC benar (ALAT A 8, ALAT B 3)", (rB.instruments || []).length === 2 && rB.instruments.find((x: any) => x.namaAlat === "ALAT A").nQC === 8 && rB.instruments.find((x: any) => x.namaAlat === "ALAT B").nQC === 3, rB.instruments);
  check("I2 mostUsed 2 alat, accountCount benar (ALAT A 2 akun)", (rB.mostUsed || []).length === 2 && rB.mostUsed.find((x: any) => x.namaAlat === "ALAT A").accountCount === 2, rB.mostUsed);
  check("I3 ranking 2 alat dgn skor numerik", (rB.ranking || []).length === 2 && rB.ranking.every((x: any) => x.score === null || typeof x.score === "number"), rB.ranking);
  check("I4 accountsInfo 4 akun (semua user)", (rB.accountsInfo || []).length === 4, rB.accountsInfo);
  check("I5 meta.alat=2, meta.parameter=2, meta.lot=2, meta.akun=4", rB.meta && rB.meta.alat === 2 && rB.meta.parameter === 2 && rB.meta.lot === 2 && rB.meta.akun === 4, rB.meta);
  check("I6 filter dikembalikan", !!rB.filter, rB.filter);
  check("I7 inputHistory tidak boleh memuat akun tanpa data (uc)", !(rB.inputHistory || []).some((x: any) => x.account === "uc_v968"), rB.inputHistory);

  console.log(`\nHASIL: ${pass} PASS, ${fail} FAIL`);
  if (fail > 0) process.exit(1);
}

main()
  .catch((e) => { console.error("ERROR:", e); process.exit(1); });
