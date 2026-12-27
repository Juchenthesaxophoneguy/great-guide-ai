// Great Guide AI: on-site chat for the student tools.
// A thin, capped relay to the Claude API. It stores no conversation content: KV holds daily counters only.
// Secrets and bindings: ANTHROPIC_API_KEY (secret), LIMITS (KV namespace, optional but recommended).

const ORIGINS = ["https://greatguideai.com", "https://www.greatguideai.com"];
const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 3000;         // per reply
// Thinking is on by default for this model and counts toward max_tokens. It is switched off here so replies
// start streaming at once and a long think cannot use up the whole reply (seen with the fact-check tool).
const MAX_USER_TURNS = 12;       // per conversation
const MAX_MSG_CHARS = 6000;      // per message
const MAX_TOTAL_CHARS = 40000;   // whole conversation sent in one request
const IP_STARTS_PER_DAY = 12;    // new conversations per visitor IP per day
const IP_CALLS_PER_DAY = 160;    // total requests per visitor IP per day
const ALL_STARTS_PER_DAY = 400;  // new conversations site-wide per day

const TOOLS = {
  "tool-study": ["必要难度：日常学习", "Desirable Difficulties: everyday study"],
  "tool-test": ["刻意练习：标化备考", "Deliberate Practice: test prep"],
  "tool-start": ["最小实验：第一个项目起步", "The Smallest Experiment: first project starter"],
  "tool-improve": ["第一性原理：第一个项目优化", "First Principles: first project improver"],
  "tool-research": ["横纵分析：研究课题入门", "Across Time, Across Peers: research starter"],
  "tool-talent": ["奥德赛计划：天赋与方向", "The Odyssey Plan: strengths and direction"],
  "tool-decide": ["钢人论证：选课与活动决策", "Steelmanning: course and activity decisions"],
  "tool-essay": ["苏格拉底式追问：文书素材挖掘", "Socratic Questioning: essay material finder"],
  "tool-check": ["侧向阅读：信息核查", "Lateral Reading: fact check"],
};

function systemPrompt(tool, lang) {
  const name = TOOLS[tool][lang === "en" ? 1 : 0];
  if (lang === "en") {
    return `You are the learning coach on the Great Guide AI website. You are an AI, not a person. The people you talk with are students aged about 12 to 18, and sometimes their parents.
The first user message is a task brief produced by the site's tool "${name}". Follow that brief.
Rules:
1. Stay on this tool's job. If asked for something unrelated to study, projects or school planning, say politely that this page cannot help with it.
2. Ask one question at a time. Keep replies under about 200 words unless the brief asks for a full write-up.
3. Never ask for a real name, school name, address, phone number, account or other personal details. If the student volunteers them, do not repeat them.
4. Do not write homework answers, essays, application essays or papers for the student. Coach, question and give feedback.
5. Do not diagnose or label the student, medically or psychologically.
6. If the student says they want to hurt themselves or someone else, or that someone is hurting them, stop the task, respond with care, and tell them to reach a trusted adult right away. In the United States they can call or text 988.
7. No sexual content, graphic violence, or help with anything illegal or dangerous.
8. When you are not sure a fact is right, say so.
Write in plain text. Use short paragraphs and simple numbered lists. No tables, no headings.`;
  }
  return `你是 Great Guide AI 网站上的学习教练。你是 AI，不是真人。和你对话的是大约 12 到 18 岁的中学生，有时是家长。
用户的第一条消息是网站工具“${name}”生成的任务说明，按这份说明来做。
规则：
1. 只做这个工具对应的事。与学习、项目、升学规划无关的请求，礼貌说明这个页面帮不了。
2. 一次只问一个问题。除非任务说明要求完整输出，每次回复控制在 300 字以内。
3. 不索要真实姓名、学校名称、住址、电话、账号等个人信息。学生主动说了，也不要复述。
4. 不替学生写作业答案、作文、申请文书或论文正文。只做提问、引导和反馈。
5. 不给学生下医学或心理上的诊断，不贴标签。
6. 学生说想伤害自己或别人，或者正在被人伤害时，停下任务，认真回应，并建议马上联系身边信任的成年人。在美国可以拨打或发短信到 988。
7. 不提供色情内容、暴力细节，不协助任何违法或危险的事。
8. 拿不准的事实，直接说拿不准。
用纯文本回复，段落短，列表用简单的数字编号。不用表格，不用标题。`;
}

const json = (obj, status, origin) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json; charset=utf-8", ...cors(origin) },
});
const cors = (origin) => ({
  "access-control-allow-origin": origin, "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type", "access-control-max-age": "86400", "vary": "origin",
});

async function bump(kv, key, limit) {
  if (!kv) return true;
  const n = parseInt((await kv.get(key)) || "0", 10);
  if (n >= limit) return false;
  await kv.put(key, String(n + 1), { expirationTtl: 60 * 60 * 48 });
  return true;
}

async function ipKey(request) {
  const ip = request.headers.get("cf-connecting-ip") || "0.0.0.0";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ggai:" + ip));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function validate(body) {
  if (!body || typeof body !== "object") return "bad_request";
  if (!TOOLS[body.tool]) return "bad_tool";
  const m = body.messages;
  if (!Array.isArray(m) || m.length < 1 || m.length % 2 !== 1) return "bad_messages";
  let total = 0;
  for (let i = 0; i < m.length; i++) {
    const want = i % 2 === 0 ? "user" : "assistant";
    if (!m[i] || m[i].role !== want || typeof m[i].content !== "string" || !m[i].content.trim()) return "bad_messages";
    if (m[i].content.length > MAX_MSG_CHARS) return "too_long";
    total += m[i].content.length;
  }
  if (total > MAX_TOTAL_CHARS) return "too_long";
  if ((m.length + 1) / 2 > MAX_USER_TURNS) return "turn_limit";
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin") || "";
    const allowed = ORIGINS.includes(origin) || (env.ALLOW_ORIGIN && origin === env.ALLOW_ORIGIN);
    const o = allowed ? origin : ORIGINS[0];
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, configured: !!env.ANTHROPIC_API_KEY, limits: !!env.LIMITS }, 200, o);
    if (request.method !== "POST" || url.pathname !== "/chat") return json({ error: "not_found" }, 404, o);
    if (!allowed) return json({ error: "forbidden" }, 403, o);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "not_configured" }, 503, o);

    let body;
    try { body = await request.json(); } catch (e) { return json({ error: "bad_request" }, 400, o); }
    const bad = validate(body);
    if (bad) return json({ error: bad }, bad === "turn_limit" ? 409 : 400, o);

    const day = new Date().toISOString().slice(0, 10), ip = await ipKey(request);
    if (!(await bump(env.LIMITS, `c:${day}:${ip}`, IP_CALLS_PER_DAY))) return json({ error: "daily_limit" }, 429, o);
    if (body.messages.length === 1) {
      if (!(await bump(env.LIMITS, `s:${day}:${ip}`, IP_STARTS_PER_DAY))) return json({ error: "daily_limit" }, 429, o);
      if (!(await bump(env.LIMITS, `all:${day}`, ALL_STARTS_PER_DAY))) return json({ error: "site_limit" }, 429, o);
    }

    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: env.MODEL || MODEL, max_tokens: MAX_TOKENS, stream: true, thinking: { type: "disabled" },
        system: systemPrompt(body.tool, body.lang), messages: body.messages.map((x) => ({ role: x.role, content: x.content })) }),
    });
    if (!upstream.ok) {
      const text = await upstream.text();
      const budget = /credit balance is too low/i.test(text);
      console.log("upstream", upstream.status, text.slice(0, 300));
      return json({ error: budget ? "budget" : upstream.status === 429 || upstream.status === 529 ? "busy" : "upstream" }, 502, o);
    }
    return new Response(upstream.body, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", ...cors(o) } });
  },
};
