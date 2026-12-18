// Seed v9.61 (uji lokal): data QC dengan pelanggaran Westgard untuk popup hover
// L1 mean=100 sd=5 ; L2 mean=200 sd=8
// Day1-8  : +1.2SD..+1.9SD berturut (4-1s + 10x)
// Day9-10 : >+2SD berturut (2-2s), Day10 → 10x
// Day11   : L1 +2.3SD & L2 -2.3SD satu run (R-4s) ; tetap >+2SD (2-2s lanjut)
// Day12   : L1 -3.2SD (1-3s)
import { db } from "../src/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

async function main() {
  const owner = "admin";
  const param = await db.parameters.findFirst({ where: { ownerUsername: owner, parameter: "GLUKOSA" } });
  if (!param) throw new Error("param tidak ada");
  const lot = await db.lotQC.findFirst({ where: { ownerUsername: owner, paramID: param.id } });
  if (!lot) throw new Error("lot tidak ada");

  await db.inputQC.deleteMany({ where: { ownerUsername: owner, lotID: lot.id } });

  const l1 = [106, 107, 108, 109, 106.5, 107.5, 108.5, 109.5, 110.5, 111, 111.5, 84];
  const l2 = [200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 181.6, 200];

  for (let i = 0; i < l1.length; i++) {
    const d = new Date(Date.now() - (l1.length - i) * 86400000);
    const tanggal = d.toISOString().slice(0, 10);
    await db.inputQC.create({
      data: {
        id: rid("QC"), ownerUsername: owner, paramID: param.id, lotID: lot.id, parameter: "GLUKOSA",
        noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal, level1: l1[i], level2: l2[i],
        inputBy: "seed", validated: true, validatedBy: "seed", validatedDate: new Date(),
      },
    });
  }
  console.log("SEED VIOLASI DONE: 12 hari L1/L2 (4-1s, 10x, 2-2s, R-4s, 1-3s, 1-2s)");
}
main().catch((e) => { console.error("SEED ERROR:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
