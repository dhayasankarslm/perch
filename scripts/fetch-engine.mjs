// Downloads the official scrcpy release, checks it, and keeps only the parts Perch needs.
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync, copyFileSync, rmSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const VERSION = "5.2"
const SHA = "f5f70ed1f7fa09577f1b6d79743623bfd52f325c5e4d3c37eec6771d8234e0fa"
const KEEP = ["adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll", "scrcpy-server", "LICENSE.txt"]

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, "src-tauri", "engine")
if (KEEP.every((f) => existsSync(join(out, f)))) process.exit(0)

const url = `https://github.com/Genymobile/scrcpy/releases/download/v${VERSION}/scrcpy-win64-v${VERSION}.zip`
console.log("Downloading", url)
const res = await fetch(url)
if (!res.ok) throw new Error(`Download failed: ${res.status}`)
const zip = Buffer.from(await res.arrayBuffer())
if (createHash("sha256").update(zip).digest("hex") !== SHA) throw new Error("Checksum does not match, stopping.")

const tmp = join(root, ".engine-tmp")
mkdirSync(tmp, { recursive: true })
mkdirSync(out, { recursive: true })
writeFileSync(join(tmp, "s.zip"), zip)
// Windows 10+ has its own tar that can read zip files. The full path avoids Git's tar, which cannot
if (process.platform === "win32") execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", "s.zip"], { cwd: tmp })
else execFileSync("unzip", ["-qo", "s.zip"], { cwd: tmp })
for (const f of KEEP) copyFileSync(join(tmp, `scrcpy-win64-v${VERSION}`, f), join(out, f))
rmSync(tmp, { recursive: true, force: true })
console.log("Engine ready")
