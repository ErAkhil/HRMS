import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import Groq from "groq-sdk";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AiTool = { name: string; description: string; parameters: { type: "object"; properties: Record<string, unknown>; required: string[] } };
export type ToolDecision = { kind: "text"; text: string } | { kind: "call"; args: unknown };

type Provider = {
  stream: (system: string, messages: ChatMessage[]) => Promise<AsyncIterable<string>>;
  decide: (system: string, messages: ChatMessage[], tool: AiTool) => Promise<ToolDecision>;
};
type ProviderName = "groq" | "gemini" | "claude";

// Hidden reasoning counts against the limit, so a tight one can leave no room for the answer.
const MAX_TOKENS = 2_000;
const TIMEOUT_MS = 30_000;
// A wrong key or a retired model stays broken until someone changes it; other failures usually pass quickly.
const BROKEN_COOLDOWN_MS = 10 * 60_000;
const BUSY_COOLDOWN_MS = 30_000;
const GROQ_MODEL = process.env.AI_MODEL || "openai/gpt-oss-120b";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const CLAUDE_MODEL = "claude-haiku-5-5";

async function* mapText<T>(source: AsyncIterable<T>, text: (chunk: T) => string) {
  for await (const chunk of source) {
    const part = text(chunk);
    if (part) yield part;
  }
}

function groqProvider(apiKey: string): Provider {
  const client = new Groq({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const base = (system: string, messages: ChatMessage[]) => ({
    model: GROQ_MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: "system" as const, content: system }, ...messages],
  });
  return {
    async stream(system, messages) {
      const stream = await client.chat.completions.create({ ...base(system, messages), stream: true });
      return mapText(stream, (chunk) => chunk.choices[0]?.delta?.content ?? "");
    },
    async decide(system, messages, tool) {
      const res = await client.chat.completions.create({
        ...base(system, messages),
        tools: [{ type: "function", function: tool }],
        tool_choice: "auto",
      });
      const message = res.choices[0].message;
      const call = message.tool_calls?.[0];
      return call ? { kind: "call", args: JSON.parse(call.function.arguments) as unknown } : { kind: "text", text: message.content ?? "" };
    },
  };
}

type GeminiReply = { candidates?: { content?: { parts?: { text?: string; thought?: boolean; functionCall?: { args?: unknown } }[] } }[] };

class GeminiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message.replace(/\s+/g, " "));
  }
}

const geminiParts = (reply: GeminiReply) => reply.candidates?.[0]?.content?.parts ?? [];
const geminiText = (reply: GeminiReply) => geminiParts(reply).map((part) => (part.thought ? "" : part.text ?? "")).join("");

async function* geminiEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<GeminiReply> {
  const decoder = new TextDecoder();
  let buffer = "";
  let stray = "";
  const parse = (line: string) => {
    if (line.startsWith("data:")) return JSON.parse(line.slice(5)) as GeminiReply;
    stray += line;
    return null;
  };
  const reader = body.getReader();
  try {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      buffer += decoder.decode(read.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const reply = parse(line);
        if (reply) yield reply;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const last = parse(buffer);
  if (last) yield last;
  // An error halfway through arrives as plain JSON instead of an event.
  if (stray.trim()) throw new GeminiError(stray);
}

// Plain HTTP because Google's old SDK sometimes breaks off a streamed answer with "Failed to parse stream".
function geminiProvider(apiKey: string): Provider {
  const request = async (method: string, system: string, messages: ChatMessage[], extra?: object) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: MAX_TOKENS },
        ...extra,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new GeminiError(await res.text(), res.status);
    return res;
  };
  return {
    async stream(system, messages) {
      const { body } = await request("streamGenerateContent?alt=sse", system, messages);
      if (!body) throw new GeminiError("empty response");
      return mapText(geminiEvents(body), geminiText);
    },
    async decide(system, messages, tool) {
      const res = await request("generateContent", system, messages, {
        // `parameters` expects Google's own schema with upper-case types; this field takes ordinary JSON Schema.
        tools: [{ functionDeclarations: [{ name: tool.name, description: tool.description, parametersJsonSchema: tool.parameters }] }],
      });
      const reply = (await res.json()) as GeminiReply;
      const call = geminiParts(reply).find((part) => part.functionCall)?.functionCall;
      return call ? { kind: "call", args: call.args ?? {} } : { kind: "text", text: geminiText(reply) };
    },
  };
}

function claudeProvider(apiKey: string): Provider {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const base = (system: string, messages: ChatMessage[]) => ({ model: CLAUDE_MODEL, max_tokens: MAX_TOKENS, system, messages });
  return {
    async stream(system, messages) {
      const stream = await client.messages.create({ ...base(system, messages), stream: true });
      return mapText(stream, (chunk) => (chunk.type === "content_block_delta" && chunk.delta.type === "text_delta" ? chunk.delta.text : ""));
    },
    async decide(system, messages, tool) {
      const res = await client.messages.create({
        ...base(system, messages),
        tools: [{ name: tool.name, description: tool.description, input_schema: tool.parameters }],
      });
      const call = res.content.find((block) => block.type === "tool_use");
      if (call) return { kind: "call", args: call.input };
      return { kind: "text", text: res.content.map((block) => (block.type === "text" ? block.text : "")).join("") };
    },
  };
}

const FACTORIES: Record<ProviderName, { key: string | undefined; create: (key: string) => Provider }> = {
  gemini: { key: process.env.GEMINI_API_KEY, create: geminiProvider },
  groq: { key: process.env.GROQ_API_KEY, create: groqProvider },
  claude: { key: process.env.ANTHROPIC_API_KEY, create: claudeProvider },
};

/** Every provider with a key: the one named in AI_PROVIDER first, then in the order above. */
const PROVIDERS = (Object.keys(FACTORIES) as ProviderName[])
  .sort((a, b) => Number(b === process.env.AI_PROVIDER) - Number(a === process.env.AI_PROVIDER))
  .flatMap((name) => {
    const { key, create } = FACTORIES[name];
    return key ? [{ name, provider: create(key) }] : [];
  });

export class AiUnavailableError extends Error {}

const retryAt = new Map<ProviderName, number>();

function cooldownFor(err: unknown): number {
  const status = err instanceof Error && "status" in err ? err.status : undefined;
  return status === 400 || status === 401 || status === 403 || status === 404 ? BROKEN_COOLDOWN_MS : BUSY_COOLDOWN_MS;
}

/** Tries each provider in turn. Ones that failed recently go last, so they are only used when nothing else works. */
async function firstWorking<T>(run: (provider: Provider) => Promise<T>): Promise<T> {
  const now = Date.now();
  const resting = (name: ProviderName) => (retryAt.get(name) ?? 0) > now;
  const ordered = [...PROVIDERS.filter((p) => !resting(p.name)), ...PROVIDERS.filter((p) => resting(p.name))];
  for (const { name, provider } of ordered) {
    try {
      const result = await run(provider);
      retryAt.delete(name);
      return result;
    } catch (err) {
      retryAt.set(name, Date.now() + cooldownFor(err));
      console.error(`AI provider ${name} failed:`, err instanceof Error ? err.message.slice(0, 200) : "unknown error");
    }
  }
  throw new AiUnavailableError(PROVIDERS.length ? "Every AI provider failed" : "No AI provider key is set");
}

// Claude and Gemini expect a conversation to open with the user.
const fromFirstUser = (messages: ChatMessage[]) => messages.slice(Math.max(0, messages.findIndex((m) => m.role === "user")));

/** Waits for the first words, so a provider that fails or answers nothing can still be replaced by the next one. */
export const streamChat = (system: string, messages: ChatMessage[]) =>
  firstWorking(async (provider) => {
    const chunks = (await provider.stream(system, fromFirstUser(messages)))[Symbol.asyncIterator]();
    const first = await chunks.next();
    if (first.done) throw new Error("empty answer");
    return (async function* () {
      yield first.value;
      yield* { [Symbol.asyncIterator]: () => chunks };
    })();
  });

export const decideTool = (system: string, messages: ChatMessage[], tool: AiTool) =>
  firstWorking(async (provider) => {
    const decision = await provider.decide(system, fromFirstUser(messages), tool);
    if (decision.kind === "text" && !decision.text.trim()) throw new Error("empty answer");
    return decision;
  });
