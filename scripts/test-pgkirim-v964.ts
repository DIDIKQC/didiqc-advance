// ============================================================
// v9.64 — E2E test lokal (SQLite) Mode Privat "Kirim Laporan PG Z-score IQC":
//   pgKirim (ownOnly) → pgInboxReport per penerima:
//   1. Mode normal (tanpa ownOnly): akun lain dianonimkan Peer 1, Peer 2, ...
//      — perilaku lama TIDAK berubah.
//   2. Mode Privat (ownOnly:true): penerima HANYA menerima hasil akunnya
//      sendiri — rows/zrows hanya miliknya, TANPA "Peer N", analisa
//      didegradasi per-akun-sendiri (tanpa nama/hasil akun lain).
//   3. Preview superadmin tetap melihat snapshot lengkap.
//   4. readAt terisi, akses non-penerima ditolak, summary.privat benar.
// Jalankan: bun scripts/test-pgkirim-v964.ts  (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import { pgKirim, pgInboxReport, pgZscoreAnalisa } from "@/lib/backend/peergroup";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v964",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v964", role: "superadmin", fullName: "Super Admin" });
const A = mkSession({ username: "usera_v964", role: "user", fullName: "Full A" });
const B = mkSession({ username: "userb_v964", role: "user", fullName: "Full B" });
const C = mkSession({ username: "userc_v964", role: "user", fullName: "Full C" });

let pass = 0,
  fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : "");
  }
}

function grp(z: number | null, kategori: string, ket = ""): any {
  return { n: 5, target: 100, sdpa: 5, biasPct: z === null ? null : z * 5, z, kategori, ket, nValid: 5, nExcluded: 0 };
}
function zrow(acc: string, fn: string, param: string, level: string, lot: string, gp: any, gm: any, ga: any, tea: number | null): any {
  return { account: acc, fullName: fn, parameter: param, noLot: lot, namaAlat: "DIALAB", metode: "UV", level, x: 100, nOwn: 5, tea, gPeserta: gp, gMetode: gm, gAlat: ga };
}

async function main() {
  // ---------- cleanup (idempotent) ----------
  await db.pgReportRecipient.deleteMany({ where: { username: { endsWith: "_v964" } } });
  await db.pgReport.deleteMany({ where: { ownerUsername: { endsWith: "_v964" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v964" } } });
  await db.users.createMany({
    data: [
      { username: "sa_v964", password: "x", fullName: "Super Admin", role: "superadmin", status: "active" },
      { username: "usera_v964", password: "x", fullName: "Full A", role: "user", status: "active" },
      { username: "userb_v964", password: "x", fullName: "Full B", role: "user", status: "active" },
      { username: "userc_v964", password: "x", fullName: "Full C", role: "user", status: "active" },
    ],
  });

  // ---------- data uji: 3 akun × 2 parameter × 2 level ----------
  const Z = [
    zrow("usera_v964", "Full A", "Glukosa", "L1", "LOT-A1", grp(1.2, "OK"), grp(0.8, "OK"), grp(1.0, "OK"), 10),
    zrow("usera_v964", "Full A", "Glukosa", "L2", "LOT-A1", grp(3.4, "Action", "Action"), grp(1.1, "OK"), grp(0.9, "OK"), 10),
    zrow("usera_v964", "Full A", "Kreatinin", "L1", "LOT-A2", grp(2.4, "Warning", "Warning"), grp(1.0, "OK"), grp(1.2, "OK"), 15),
    zrow("usera_v964", "Full A", "Kreatinin", "L2", "LOT-A2", grp(null, "TidakDianalisa"), grp(null, "TidakDianalisa"), grp(null, "TidakDianalisa"), 15),
    zrow("userb_v964", "Full B", "Glukosa", "L1", "LOT-A1", grp(-1.1, "OK"), grp(0.8, "OK"), grp(1.0, "OK"), 10),
    zrow("userb_v964", "Full B", "Glukosa", "L2", "LOT-A1", grp(-2.6, "Warning", "Warning"), grp(1.1, "OK"), grp(0.9, "OK"), 10),
    zrow("userb_v964", "Full B", "Kreatinin", "L1", "LOT-A2", grp(1.5, "OK"), grp(1.0, "OK"), grp(1.2, "OK"), 15),
    zrow("userb_v964", "Full B", "Kreatinin", "L2", "LOT-A2", grp(1.9, "OK"), grp(1.0, "OK"), grp(1.2, "OK"), 15),
    zrow("userc_v964", "Full C", "Glukosa", "L1", "LOT-A1", grp(0.5, "OK"), grp(0.8, "OK"), grp(1.0, "OK"), 10),
    zrow("userc_v964", "Full C", "Glukosa", "L2", "LOT-A1", grp(-4.1, "Action", "Action"), grp(1.1, "OK"), grp(0.9, "OK"), 10),
    zrow("userc_v964", "Full C", "Kreatinin", "L1", "LOT-A2", grp(-3.2, "Action", "Action"), grp(1.0, "OK"), grp(1.2, "OK"), 15),
    zrow("userc_v964", "Full C", "Kreatinin", "L2", "LOT-A2", grp(2.1, "OK"), grp(1.0, "OK"), grp(1.2, "OK"), 15),
  ];
  const rows = Z.map((z) => ({ account: z.account, fullName: z.fullName, parameter: z.parameter, noLot: z.noLot, namaAlat: z.namaAlat, nQC: 5, stats: {} }));
  const filter = { startDate: "2026-01-01", endDate: "2026-12-31" };
  const an = await pgZscoreAnalisa([{ zrows: Z, filter }], SA);
  check("pgZscoreAnalisa ok & analisaKind zscore", an.ok && an.analisa.analisaKind === "zscore" && Array.isArray(an.analisa.perAccount) && an.analisa.perAccount.length === 3, an.ok ? { n: an.analisa.perAccount.length } : an);

  // ================= A. MODE NORMAL (perilaku lama tidak berubah) =================
  const k1 = await pgKirim([{ title: "Laporan Normal v964", filter, rows, zrows: Z, analisa: an.analisa, recipients: ["usera_v964", "userc_v964"] }], SA);
  check("A1 pgKirim normal ok, sentTo=2", k1.ok && k1.sentTo === 2, k1);
  const v1 = await pgInboxReport([k1.id], A);
  check("A2 penerima A: rows mengandung label Peer 1/Peer 2", v1.ok && JSON.stringify(v1.rows).indexOf("Peer 1") > -1 && JSON.stringify(v1.rows).indexOf("Peer 2") > -1, v1.ok ? {} : v1);
  check("A3 penerima A: nama sendiri (Anda), nama asli akun lain DIHAPUS", v1.ok && JSON.stringify(v1.rows).indexOf("usera_v964 (Anda)") > -1 && JSON.stringify(v1.rows).indexOf("userb_v964") === -1 && JSON.stringify(v1.rows).indexOf("Full B") === -1, {});
  check("A4 penerima A: analisa perAccount = 3 (semua akun, anonim)", v1.ok && v1.analisa && v1.analisa.perAccount.length === 3 && v1.analisa.perParameter.length > 0, {});
  check("A5 ownOnly flag TIDAK ter-set pada mode normal", v1.ok && v1.ownOnly === undefined, { ownOnly: (v1 as any).ownOnly });
  const s1 = await db.pgReport.findUnique({ where: { id: k1.id } });
  const sum1 = JSON.parse(s1!.summaryJson!);
  check("A6 summary.privat=false pada mode normal", sum1.privat === false, sum1);

  // ================= B. MODE PRIVAT =================
  const k2 = await pgKirim([{ title: "Laporan Privat v964", filter, rows, zrows: Z, analisa: an.analisa, recipients: ["usera_v964", "userb_v964"], ownOnly: true }], SA);
  check("B1 pgKirim ownOnly ok, sentTo=2", k2.ok && k2.sentTo === 2, k2);
  const s2 = await db.pgReport.findUnique({ where: { id: k2.id } });
  const sum2 = JSON.parse(s2!.summaryJson!);
  const pay2 = JSON.parse(s2!.payloadJson!);
  check("B2 summary.privat=true tersimpan", sum2.privat === true, sum2);
  check("B3 payload.ownOnly=true tersimpan (snapshot penuh utk preview SA)", pay2.ownOnly === true && pay2.rows.length === 12 && pay2.zrows.length === 12, { rows: pay2.rows.length, zrows: pay2.zrows.length });

  const v2 = await pgInboxReport([k2.id], A);
  check("B4 penerima A: rows HANYA miliknya (4 baris, label '(Anda)')", v2.ok && v2.rows.length === 4 && v2.rows.every((x: any) => x.account === "usera_v964 (Anda)"), { n: v2.ok ? v2.rows.length : v2 });
  check("B5 penerima A: zrows HANYA miliknya (4 baris)", v2.ok && v2.zrows.length === 4 && v2.zrows.every((z: any) => z.account === "usera_v964 (Anda)"), { n: v2.ok ? v2.zrows.length : v2 });
  const blob2 = JSON.stringify(v2);
  check("B6 penerima A: TIDAK ADA string 'Peer' sama sekali", v2.ok && blob2.indexOf("Peer") === -1, {});
  check("B7 penerima A: TIDAK ADA nama/hasil akun lain", v2.ok && blob2.indexOf("userb_v964") === -1 && blob2.indexOf("userc_v964") === -1 && blob2.indexOf("Full B") === -1 && blob2.indexOf("Full C") === -1, {});
  check("B8 ownOnly:true dikembalikan ke frontend", v2.ownOnly === true, { ownOnly: (v2 as any).ownOnly });
  check("B9 analisa privat: perAccount hanya sendiri, perParameter kosong", v2.ok && v2.analisa && v2.analisa.analisaKind === "zscore" && v2.analisa.perAccount.length === 1 && v2.analisa.perAccount[0].account === "usera_v964 (Anda)" && v2.analisa.perParameter.length === 0, {});
  check("B10 analisa privat: distribusi dihitung dari baris sendiri (1 memuaskan,1 action,1 warning,1 tidak dianalisa)", v2.ok && v2.analisa.distribusi.peserta.memuaskan === 1 && v2.analisa.distribusi.peserta.tidakMemuaskan === 1 && v2.analisa.distribusi.peserta.perluPerhatian === 1 && v2.analisa.distribusi.peserta.tidakDianalisa === 1, v2.ok ? v2.analisa.distribusi.peserta : {});
  check("B11 analisa privat: interpretasi menyebut Mode privat", v2.ok && v2.analisa.interpretasi[0].indexOf("Mode privat") > -1, {});
  check("B12 analisa privat: ada analisa Action & Warning milik sendiri, tanpa nama lain", v2.ok && v2.analisa.analisa.some((t: string) => t.indexOf("Glukosa L2") > -1) && v2.analisa.analisa.some((t: string) => t.indexOf("Kreatinin L1") > -1), {});
  check("B13 analisa privat: capa tidak kosong & bebas nama lain", v2.ok && v2.analisa.capa.length >= 2 && v2.analisa.capa.join(" ").indexOf("userb_v964") === -1, {});

  const v3 = await pgInboxReport([k2.id], B);
  check("B14 penerima B juga hanya melihat 4 baris miliknya", v3.ok && v3.rows.length === 4 && v3.rows.every((x: any) => x.account === "userb_v964 (Anda)"), { n: v3.ok ? v3.rows.length : v3 });
  const blob3 = JSON.stringify(v3);
  check("B15 penerima B: tanpa Peer & tanpa nama akun lain", v3.ok && blob3.indexOf("Peer") === -1 && blob3.indexOf("usera_v964") === -1 && blob3.indexOf("Full A") === -1, {});

  // ================= C. PREVIEW SUPERADMIN tetap lengkap =================
  const vSA = await pgInboxReport([k2.id], SA);
  /* perilaku lama (sebelum v9.64): jalur pgInboxReport utk SA non-penerima tetap
     menganonimkan nama akun (Peer) — preview "nama asli" SA memakai pgReportDetail
     (pgPreviewSent); v9.64 tidak mengubah jalur ini */
  check("C1 preview SA (bukan penerima): snapshot penuh 12 baris + flag preview", vSA.ok && vSA.rows.length === 12 && vSA.isSuperadminPreview === true, { n: vSA.ok ? vSA.rows.length : vSA });
  check("C2 preview SA: analisa asli (perAccount 3, perParameter terisi)", vSA.ok && vSA.analisa && vSA.analisa.perAccount.length === 3 && vSA.analisa.perParameter.length > 0, {});

  // ================= D. readAt + akses =================
  const rec = await db.pgReportRecipient.findFirst({ where: { reportId: k2.id, username: "usera_v964" } });
  check("D1 membuka laporan privat menandai readAt", !!rec && !!rec!.readAt, {});
  const v4 = await pgInboxReport([k2.id], C);
  check("D2 non-penerima ditolak", !v4.ok && String(v4.msg).indexOf("bukan penerima") > -1, v4);
  const k3 = await pgKirim([{ title: "Tanpa penerima", filter, rows, recipients: [] }], SA);
  check("D3 pgKirim tanpa penerima ditolak", !k3.ok, k3);
  const k4 = await pgKirim([{ title: "Dari user biasa", filter, rows, recipients: ["usera_v964"], ownOnly: true }], A);
  check("D4 pgKirim oleh user biasa ditolak (deny)", !k4.ok, k4);

  // ---------- cleanup ----------
  await db.pgReportRecipient.deleteMany({ where: { username: { endsWith: "_v964" } } });
  await db.pgReport.deleteMany({ where: { ownerUsername: { endsWith: "_v964" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v964" } } });

  console.log(`\n=== HASIL: ${pass} PASS, ${fail} FAIL ===`);
  if (fail > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error("FATAL:", e);
    process.exit(1);
  })
  .finally(async () => {
    await (db as any).$disconnect();
  });
