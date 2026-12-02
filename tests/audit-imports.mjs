// 全模块 import 审计——transpile-only 构建抓不到引用错误，靠运行时真 import
import { readdirSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
const dir = fileURLToPath(new URL("../lib", import.meta.url))
const files = readdirSync(dir).filter(f => f.endsWith(".js") && !f.startsWith("embed-worker"))
let bad = 0
for (const f of files) {
  try {
    execFileSync(process.execPath, ["-e", "import(\"" + dir + "/" + f + "\").then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)})"], { stdio: ["ignore","ignore","pipe"], timeout: 15000 })
    console.log("OK   " + f)
  } catch (e) {
    bad++
    console.log("FAIL " + f + " :: " + String(e.stderr).slice(0, 120))
  }
}
console.log(bad === 0 ? "AUDIT-CLEAN " + files.length + " modules" : "AUDIT-FAIL " + bad)
process.exit(bad > 0 ? 1 : 0)