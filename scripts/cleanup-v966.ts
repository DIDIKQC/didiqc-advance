// v9.66 — hapus data uji lokal (SQLite) agar DB lokal kembali kondisi awal
import { db } from "../src/lib/db";
async function main() {
  await db.pgReportRecipient.deleteMany({});
  await db.pgReport.deleteMany({});
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "sigma_interp" } } });
  await db.inputQC.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.lotQC.deleteMany({ where: { noLot: "LOT-A1" } });
  await db.parameters.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.daftarTEa.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v966" } } });
  console.log("CLEANUP V966 DONE");
}
main().catch((e) => { console.error("CLEANUP ERROR:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
