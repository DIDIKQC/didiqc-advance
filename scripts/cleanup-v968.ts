// ============================================================
// v9.68 — Cleanup data uji lokal (SQLite db/custom.db):
// hapus users/param/lot/inputQC _v968, lot LOT-X9, equipment
// "ALAT UJI CHEMISTRY" + reagen "Reagen Uji GLUKOSA".
// ============================================================
import { db } from "../src/lib/db";

async function main() {
  const owners = ["ua_v968", "ub_v968", "uc_v968"];
  await db.inputQC.deleteMany({ where: { ownerUsername: { in: owners } } });
  await db.lotQC.deleteMany({ where: { ownerUsername: { in: owners } } });
  await db.parameters.deleteMany({ where: { ownerUsername: { in: owners } } });
  await db.inputQC.deleteMany({ where: { ownerUsername: "admin", parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.lotQC.deleteMany({ where: { ownerUsername: "admin", noLot: { in: ["LOT-X9"] } } });
  await db.parameters.deleteMany({ where: { ownerUsername: "admin", parameter: "GLUKOSA", createdBy: "seed" } });
  await db.equipmentReagent.deleteMany({ where: { name: { startsWith: "Reagen Uji" } } });
  await db.equipment.deleteMany({ where: { nama: { startsWith: "ALAT UJI" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v968" } } });
  console.log("OK cleanup v968 — data uji dihapus");
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
