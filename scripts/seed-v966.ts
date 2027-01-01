// ============================================================
// v9.66 — Seed lokal (SQLite db/custom.db) utk UI E2E:
//   admin (superadmin) + usera_v966 + userb_v966 + akun filler peer
//   (peer01_v966..peer09_v966), GLUKOSA + KREATININ lot LOT-A1 alat
//   DIALAB (peer group sama):
//     • GLUKOSA 8 akun peer, usera shift +18 → z ≈ +2.36 → WARNING
//     • KREATININ 12 akun peer, usera shift +30 → z ≈ +3.18 → ACTION
//   sehingga tabel Rekap Z-score & Bias% IQC — Konsensus PME memuat
//   kelas OK + Warning + Action (lengkap utk Analisa IQC PG fishbone).
//   lastLogin: admin & usera terisi; userb & filler null
//   ("Belum pernah login" di kolom Terakhir Login).
// Membersihkan kunci kinerja_cols* & sigma_interp* + laporan PG lama.
// Jalankan: bun scripts/seed-v966.ts
// ============================================================
import { db } from "../src/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

async function main() {
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "sigma_interp" } } });
  await db.pgReportRecipient.deleteMany({});
  await db.pgReport.deleteMany({});
  await db.inputQC.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.lotQC.deleteMany({ where: { noLot: "LOT-A1" } });
  await db.parameters.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.daftarTEa.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v966" } } });

  const yest = new Date(Date.now() - 86400000); yest.setHours(9, 30, 15, 0);
  const mk = (username: string, fullName: string, role: string, lastLogin: Date | null) =>
    db.users.create({ data: { username, password: "didikqc123", fullName, email: username + "@didiqc.local", role, status: "active", approvedBy: "admin", approvedDate: new Date(), ...(lastLogin ? { lastLogin } : {}) } });

  // admin: pertahankan akun berjalan (password & role uji), lastLogin = sekarang
  const admin = await db.users.findUnique({ where: { username: "admin" } });
  if (admin) await db.users.update({ where: { username: "admin" }, data: { password: "didikqc123", role: "superadmin", status: "active", lastLogin: new Date() } });
  else await mk("admin", "Administrator", "superadmin", new Date());
  await mk("usera_v966", "Lab A (v966)", "user", yest);   // terakhir login kemarin
  await mk("userb_v966", "Lab B (v966)", "user", null);   // belum pernah login
  for (let i = 1; i <= 9; i++) await mk("peer0" + i + "_v966", "Peer 0" + i + " (v966)", "user", null);
  console.log("OK users (13 akun uji + admin)");

  // (param, owner set, shift usera, level dasar, TEa, metode)
  // jitter per owner ((idx%5)-2 × 1.0) → peer means menyebar (SDPA > 0),
  // usera shift besar → diisolasi Hampel → |Z| besar (ACTION),
  // userb KREATININ +6 → tetap valid → z ≈ +2.3 (WARNING).
  const PLAN = [
    { p: "GLUKOSA", owners: ["admin", "usera_v966", "userb_v966", "peer01_v966", "peer02_v966", "peer03_v966", "peer04_v966", "peer05_v966"], shifts: { "usera_v966": 18, "userb_v966": -6 }, base: [100, 200], tea: 10, metode: "GOD-PAP" },
    { p: "KREATININ", owners: ["admin", "usera_v966", "userb_v966", "peer01_v966", "peer02_v966", "peer03_v966", "peer04_v966", "peer05_v966", "peer06_v966", "peer07_v966", "peer08_v966", "peer09_v966"], shifts: { "usera_v966": 30, "userb_v966": 6 }, base: [80, 160], tea: 15, metode: "Jaffe" },
  ];
  for (const cfg of PLAN) {
    for (let oi = 0; oi < cfg.owners.length; oi++) {
      const owner = cfg.owners[oi];
      const jitter = ((oi % 5) - 2) * 1.0;
      const shift = cfg.shifts[owner] || 0;
      const param = await db.parameters.create({ data: { id: rid("PAR"), ownerUsername: owner, parameter: cfg.p, createdBy: "seed", bidang: "KimiaKlinik" } });
      const lot = await db.lotQC.create({
        data: {
          id: rid("LOT"), ownerUsername: owner, paramID: param.id, noLot: "LOT-A1", namaAlat: "DIALAB", methode: cfg.metode, satuan: "mg/dL",
          expiredDate: "2027-12-31", sumber: "Manufaktur", tea: cfg.tea,
          meanL1: cfg.base[0], sdL1: 5, targetL1: cfg.base[0], meanL2: cfg.base[1], sdL2: 8, targetL2: cfg.base[1],
        },
      });
      const vals: number[] = [];
      for (let i = 0; i < 8; i++) vals.push(cfg.base[0] + shift + jitter + (i % 3) - 1);
      for (let i = 0; i < 8; i++) {
        const d = new Date(Date.now() - (8 - i) * 86400000);
        await db.inputQC.create({
          data: {
            id: rid("QC"), ownerUsername: owner, paramID: param.id, lotID: lot.id, parameter: cfg.p,
            noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal: d.toISOString().slice(0, 10),
            level1: vals[i], level2: cfg.base[1] + shift / 2 + jitter + (i % 2), inputBy: "seed", validated: true, validatedBy: "seed", validatedDate: new Date(),
          },
        });
      }
    }
    for (const owner of cfg.owners) {
      await db.daftarTEa.create({ data: { id: rid("TEA"), paramID: null, parameter: cfg.p, nilaiTEa: cfg.tea, referensi: cfg.p === "GLUKOSA" ? "CLIA 2024" : "Ricos Desirable", ownerUsername: owner } });
    }
    console.log("OK peer data", cfg.p, cfg.owners.length, "akun");
  }
  console.log("SEED V966 DONE");
}
main().catch((e) => { console.error("SEED ERROR:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
