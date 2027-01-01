// v9.67 — cleanup data uji lokal (SQLite db/custom.db) pasca E2E:
// hapus akun *_v966 + data QC peer (GLUKOSA/KREATININ LOT-A1), laporan PG
// & penerima, serta kunci settings sigma_interp*/kinerja_cols*.
import { db } from "../src/lib/db";

async function main() {
  await db.pgReportRecipient.deleteMany({});
  await db.pgReport.deleteMany({});
  await db.inputQC.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.lotQC.deleteMany({ where: { noLot: "LOT-A1" } });
  await db.parameters.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.daftarTEa.deleteMany({ where: { parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.settings.deleteMany({ where: { key: { startsWith: "sigma_interp" } } });
  const delU = await db.users.deleteMany({ where: { username: { endsWith: "_v966" } } });
  console.log("CLEANUP V967 DONE — users deleted:", delU.count);
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
