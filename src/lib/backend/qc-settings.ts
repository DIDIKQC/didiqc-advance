// ============================================================
// qc-settings.ts — Pengaturan QC (superadmin, menu Pengaturan)
//
// v9.44 — Dua pengaturan yang hanya dapat diatur superadmin
// pada menu "Pengaturan":
//
//   1. te_formula — Rumus TE% (Total Error %), GLOBAL semua akun:
//        "196" → TE% = |Bias%| + 1,96 × CV%
//        "165" → TE% = |Bias%| + 1,65 × CV%   (default — perilaku lama)
//
//   2. westgard_rules — daftar aturan Westgard multirule yang AKTIF pada
//      Grafik Levey-Jennings & tabel Analisis Westgard Rules (menu
//      "Grafik & Analisis"), dipisah koma:
//        "1-2s,1-3s,2-2s,R-4s,4-1s,2of3-2s,6x,8x,10x,7T"
//      - Setting BELUM ADA / kosong → SEMUA aturan mesin tetap aktif
//        (perilaku lama tidak berubah sampai superadmin menyimpan ceklis).
//      - "none" → tidak ada aturan yang aktif (semua pelanggaran
//        disembunyikan pada menu Grafik & Analisis).
//
// v9.45 — Ceklis Westgard kini dapat ditujukan ke SEMUA akun (kunci
// global "westgard_rules", perilaku v9.44) ATAU ke AKUN TERTENTU
// (kunci per-akun "westgard_rules_user_<username>"). Urutan resolusi
// saat membuka Grafik & Analisis milik suatu akun:
//      1) override per-akun (bila ada) → 2) setting global semua akun
//      → 3) null = semua aturan mesin aktif (perilaku lama).
//
// Semua fungsi aman-gagal (fallback ke perilaku lama) supaya kesalahan DB
// tidak pernah mengubah hasil perhitungan secara diam-diam.
// ============================================================

import { db } from "@/lib/db";

export const TE_FORMULA_KEY = "te_formula";
export const WESTGARD_RULES_KEY = "westgard_rules";
// v9.45 — kunci override per-akun: westgard_rules_user_<username lowercase>
export const WESTGARD_RULES_USER_PREFIX = "westgard_rules_user_";

export function westgardUserSettingsKey(username: string): string {
  return WESTGARD_RULES_USER_PREFIX + String(username || "").trim().toLowerCase();
}

// Semua kode aturan yang dikenali mesin Westgard (termasuk 7x yang tidak
// ditampilkan pada ceklis Pengaturan — 6x selalu mendeteksi lebih dini).
export const ALL_WESTGARD_RULE_CODES = [
  "1-2s",
  "1-3s",
  "2-2s",
  "R-4s",
  "4-1s",
  "2of3-2s",
  "6x",
  "7x",
  "8x",
  "10x",
  "7T",
];

// Faktor K pada rumus TE% = |Bias%| + K × CV%.
// Bila superadmin memilih rumus "Bias % + 1,96 CV %" → 1.96; selain itu
// 1.65 (default, perilaku lama semua menu).
export async function getTeKFactor(): Promise<number> {
  try {
    const row = await db.settings.findUnique({ where: { key: TE_FORMULA_KEY } });
    return row?.value === "196" ? 1.96 : 1.65;
  } catch {
    return 1.65;
  }
}

// Parse nilai setting westgard_rules → daftar kode aturan aktif.
//   null  → setting belum ada/tidak valid → SEMUA aturan aktif (perilaku lama)
//   []    → setting "none" → tidak ada aturan aktif
export function parseWestgardRulesSetting(
  raw: string | null | undefined
): string[] | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s.toLowerCase() === "none") return [];
  const parts = s
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const valid = parts.filter((p) => ALL_WESTGARD_RULE_CODES.includes(p));
  return valid.length ? valid : null;
}

// Daftar aturan Westgard aktif untuk suatu akun — null berarti semua
// aturan mesin.
//
// v9.45 — resolusi berjenjang:
//   1) override per-akun  (kunci westgard_rules_user_<username>, bila ada)
//   2) setting global     (kunci westgard_rules — berlaku semua akun)
//   3) null               (semua aturan mesin aktif — perilaku lama)
// username kosong/null → langsung ke setting global (perilaku v9.44).
export async function getWestgardEnabledRules(
  username?: string | null
): Promise<string[] | null> {
  try {
    const uname = String(username || "").trim().toLowerCase();
    if (uname) {
      const uRow = await db.settings.findUnique({
        where: { key: westgardUserSettingsKey(uname) },
      });
      if (uRow && uRow.value !== null && uRow.value !== undefined)
        return parseWestgardRulesSetting(uRow.value);
    }
    const row = await db.settings.findUnique({
      where: { key: WESTGARD_RULES_KEY },
    });
    return parseWestgardRulesSetting(row?.value);
  } catch {
    return null;
  }
}

// ============================================================
// v9.65 — Tampilan kolom "Kinerja" & "Kinerja Sigma" (superadmin, menu
// Pengaturan) pada 4 tabel: Statistik QC (Grafik & Analisis), Statistik
// (Laporan), Rekap Statistik (Tabulasi Rekap), Rekap Statistik QC Semua
// Akun (Tabulasi QC Analisis).
//   kunci global  : "kinerja_cols"                → nilai "show" | "hide"
//   kunci per-akun: "kinerja_cols_user_<username>" (pola v9.45 Westgard)
// Resolusi: override per-akun (bila ada) → setting global → "show"
// (default — perilaku lama, kolom tetap tampil, aman kompatibilitas).
// ============================================================
export const KINERJA_COLS_KEY = "kinerja_cols";
// v9.65 — kunci override per-akun: kinerja_cols_user_<username lowercase>
export const KINERJA_COLS_USER_PREFIX = "kinerja_cols_user_";

export function kinerjaUserSettingsKey(username: string): string {
  return KINERJA_COLS_USER_PREFIX + String(username || "").trim().toLowerCase();
}

// Parse nilai setting kinerja_cols → "show" | "hide" | null (tidak valid).
export function parseKinerjaColsSetting(
  raw: string | null | undefined
): "show" | "hide" | null {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "hide") return "hide";
  if (s === "show") return "show";
  return null;
}

// Nilai tampilan kolom Kinerja & Kinerja Sigma untuk suatu akun —
// resolusi berjenjang (pola getWestgardEnabledRules):
//   1) override per-akun (kunci kinerja_cols_user_<username>, bila ada)
//   2) setting global    (kunci kinerja_cols — berlaku semua akun)
//   3) "show"            (default — kolom tampil, perilaku lama)
export async function resolveKinerjaCols(
  username?: string | null
): Promise<"show" | "hide"> {
  try {
    const uname = String(username || "").trim().toLowerCase();
    if (uname) {
      const uRow = await db.settings.findUnique({
        where: { key: kinerjaUserSettingsKey(uname) },
      });
      const parsed = parseKinerjaColsSetting(uRow?.value);
      if (parsed) return parsed;
    }
    const row = await db.settings.findUnique({
      where: { key: KINERJA_COLS_KEY },
    });
    return parseKinerjaColsSetting(row?.value) || "show";
  } catch {
    return "show";
  }
}

// ============================================================
// v9.66 — Interpretasi σ (Sigma) pada tabel "Penjelasan & Interpretasi
// Detail Statistik QC" (menu Grafik & Analisis) — fungsi tambahan pada
// pengaturan "Kolom Kinerja & Kinerja Sigma (4 Tabel Statistik)".
//   kunci global  : "sigma_interp"                → nilai "show" | "hide"
//   kunci per-akun: "sigma_interp_user_<username>" (pola v9.45/v9.65)
// Resolusi: override per-akun → setting global → "show" (default — baris
// interpretasi σ tetap tampil, perilaku lama, aman kompatibilitas).
// Nilai & aturan identik dengan kinerja_cols (show/hide).
// ============================================================
export const SIGMA_INTERP_KEY = "sigma_interp";
export const SIGMA_INTERP_USER_PREFIX = "sigma_interp_user_";

export function sigmaInterpUserSettingsKey(username: string): string {
  return SIGMA_INTERP_USER_PREFIX + String(username || "").trim().toLowerCase();
}

// ============================================================
// filterViolationsByEnabledRules — saring pelanggaran Westgard menurut
// ceklis superadmin (pure).
//
//   enabled === null  → semua aturan aktif, hasil tidak diubah (default).
//   enabled = [codes] → hanya pelanggaran dengan aturan dasar (sufiks
//                       kurung dilepas: "2-2s(across)" → "2-2s") yang ada
//                       pada daftar yang dipertahankan.
// ============================================================
export function filterViolationsByEnabledRules(
  violations: any[],
  enabled: string[] | null
): any[] {
  if (!violations || !violations.length) return violations || [];
  if (enabled === null) return violations;
  const set = new Set(enabled);
  return violations.filter((v) => {
    const base = String(v?.rule || "")
      .replace(/\s*\([^)]*\)\s*$/, "")
      .trim();
    return set.has(base);
  });
}

// Intersect daftar "aturan aktif berbasis sigma" dengan ceklis superadmin —
// untuk tampilan daftar aturan aktif di info box Sigma-Based QC Selection.
export function intersectActiveRules(
  sigmaRules: string[] | null | undefined,
  enabled: string[] | null
): string[] {
  const base = sigmaRules || [];
  if (enabled === null) return base;
  const set = new Set(enabled);
  return base.filter((r) => set.has(r));
}
