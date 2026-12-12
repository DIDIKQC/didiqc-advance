// v9.58 — parse semua blok <script> di public/app.html (tanpa eksternal src)
import fs from "fs";
const path = "/home/z/my-project/public/app.html";
const html = fs.readFileSync(path, "utf8");
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let m, i = 0, fail = 0;
while ((m = re.exec(html)) !== null) {
  i++;
  const code = m[1];
  if (!code.trim()) continue;
  try {
    new Function(code);
    console.log("blok", i, "OK", "(" + code.length + " chars)");
  } catch (e) {
    fail++;
    console.log("blok", i, "GAGAL:", e.message);
  }
}
console.log(fail === 0 ? "SEMUA BLOK OK" : fail + " BLOK GAGAL");
process.exit(fail === 0 ? 0 : 1);
