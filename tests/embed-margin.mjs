// beta.28 margin 门验证——夹具=生产实测分布（VL-2B 远端 + bge 内置，7 查询×2模型）
import { filterEmbedHits } from "../lib/recall.js"

let pass = 0, fail = 0
function check(label, cond) {
  if (cond) { pass++; console.log("PASS " + label) }
  else { fail++; console.log("FAIL " + label) }
}

// 生产实测 VL-2B 分布重构（top3+均值足够重构近似分布——用实测原值）
function dist(pairs) { return pairs.map(([name, score]) => ({ name, score })) }

// —— VL-2B 实测 ——
// 真命中「在测试环境下测试」：test-workflow 0.654 应过门
{
  const d = dist([["dsh-plugin-test-workflow",0.654],["run-code-script-discipline",0.574],["browser-fetch-hang-diagnose",0.562],["a",0.53],["b",0.52],["c",0.51],["d",0.50],["e",0.49],["f",0.48],["g",0.47]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-真命中测试: test-workflow 注入", out.some(s => s.name === "dsh-plugin-test-workflow"))
  check("vl2b-真命中测试: 次近邻不注入", !out.some(s => s.name === "run-code-script-discipline"))
}
// 真命中「发布beta」：release-flow 0.778 强信号
{
  const d = dist([["dsh-plugin-release-flow",0.778],["dsh-plugin-test-workflow",0.603],["electron-plugin-native-dep-isolation",0.564],["a",0.5],["b",0.5],["c",0.49],["d",0.48],["e",0.47],["f",0.46],["g",0.45]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-真命中发布: release-flow 注入", out.some(s => s.name === "dsh-plugin-release-flow"))
}
// 无关「茅台行情」：top1 0.449 全灭
{
  const d = dist([["llm-api-422-param-compat-troubleshoot",0.449],["browser-fetch-hang-diagnose",0.428],["run-code-script-discipline",0.422],["a",0.4],["b",0.39],["c",0.38],["d",0.37],["e",0.36],["f",0.35],["g",0.34]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-无关股票: 零注入", out.length === 0)
}
// 无关「你觉得这个怎么样」：top1 0.506 过地板但 margin 不够
{
  const d = dist([["dsh-session-orchestration-audit",0.506],["dsh-plugin-test-workflow",0.482],["llm-api-422-param-compat-troubleshoot",0.480],["a",0.46],["b",0.45],["c",0.44],["d",0.43],["e",0.42],["f",0.41],["g",0.40]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-无关闲聊: 零注入（margin 门拦截）", out.length === 0)
}
// 本轮原句（0.657 高分但挤压分布）——margin 门拦截
{
  const d = dist([["local-embedding-transformersjs",0.657],["dsh-loreskill-skill-distillation",0.652],["llm-api-422-param-compat-troubleshoot",0.651],["a",0.6],["b",0.59],["c",0.58],["d",0.57],["e",0.56],["f",0.55],["g",0.54]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-本轮原句: 零注入（高分噪音被 margin 拦截）", out.length === 0)
}
// 弱相关「帮我看看报错」——排障技能该注入（用户认可的真命中）
{
  const d = dist([["llm-api-422-param-compat-troubleshoot",0.685],["browser-fetch-hang-diagnose",0.614],["electron-plugin-native-dep-isolation",0.614],["a",0.55],["b",0.54],["c",0.53],["d",0.52],["e",0.51],["f",0.5],["g",0.49]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("vl2b-弱相关报错: 422 技能注入", out.some(s => s.name === "llm-api-422-param-compat-troubleshoot"))
}

// —— bge-small-zh 实测 ——
// 「晚上吃什么」全体贴地：绝对地板杀
{
  const d = dist([["dsh-session-orchestration-audit",0.242],["llm-api-422-param-compat-troubleshoot",0.2],["last-session-distill",0.2],["a",0.15],["b",0.14],["c",0.13],["d",0.12],["e",0.11],["f",0.1],["g",0.09]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("bge-无关生活: 零注入（绝对地板拦截）", out.length === 0)
}
// bge 真命中测试 0.561
{
  const d = dist([["dsh-plugin-test-workflow",0.561],["dsh-session-orchestration-audit",0.508],["dsh-loreskill-skill-distillation",0.469],["a",0.45],["b",0.44],["c",0.43],["d",0.42],["e",0.41],["f",0.4],["g",0.39]])
  const out = filterEmbedHits(d, 0.42, 0.09)
  check("bge-真命中测试: test-workflow 注入", out.some(s => s.name === "dsh-plugin-test-workflow"))
}

// —— 边界 ——
check("空输入零注入", filterEmbedHits([], 0.42, 0.09).length === 0)
{
  const out = filterEmbedHits(dist([["only",0.6]]), 0.42, 0.09)
  check("单候选: margin 跳过只走地板（0.6 注入）", out.length === 1)
}
{
  const out = filterEmbedHits(dist([["only",0.3]]), 0.42, 0.09)
  check("单候选低分: 地板拦截", out.length === 0)
}
{
  // margin=0 退化行为=纯地板（向后兼容）
  const d = dist([["x",0.5],["y",0.49]])
  check("margin=0 退化为纯地板", filterEmbedHits(d, 0.42, 0).length === 2)
}

console.log("\n" + pass + "/" + (pass + fail) + " PASS")
process.exit(fail > 0 ? 1 : 0)