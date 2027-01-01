import { NextRequest, NextResponse } from "next/server";

// Provider payloads are intentionally open-ended: each locally installed tool
// returns a different extension-defined JSON shape.
/* eslint-disable @typescript-eslint/no-explicit-any */

type ProviderKind = "comfyui" | "automatic1111" | "forge" | "ollama" | "openai" | "wangp";

const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

function cleanEndpoint(value: unknown) {
  const raw = String(value || "").trim().replace(/\/$/, "");
  const url = new URL(raw);
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only HTTP or HTTPS endpoints are supported.");
  if (["0.0.0.0", "169.254.169.254"].includes(url.hostname)) throw new Error("This endpoint is blocked.");
  return url.toString().replace(/\/$/, "");
}

function headers(apiKey?: string) {
  return {
    "Content-Type": "application/json",
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
}

async function fetchJson(url: string, init: RequestInit = {}, timeout = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!response.ok) throw new Error(`Provider returned ${response.status}${text ? `: ${text.slice(0, 180)}` : ""}`);
    return body as Record<string, any>;
  } finally {
    clearTimeout(timer);
  }
}

function join(endpoint: string, path: string) {
  return `${endpoint}${path.startsWith("/") ? path : `/${path}`}`;
}

function replaceTokens(value: unknown, vars: Record<string, string | number>): unknown {
  if (typeof value === "string") {
    const exact = value.match(/^\{\{([A-Z_]+)\}\}$/);
    if (exact && exact[1] in vars) return vars[exact[1]];
    return value.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => String(vars[key] ?? `{{${key}}}`));
  }
  if (Array.isArray(value)) return value.map((item) => replaceTokens(item, vars));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceTokens(item, vars)]));
  }
  return value;
}

async function testProvider(kind: ProviderKind, endpoint: string, apiKey?: string) {
  const paths: Record<ProviderKind, string[]> = {
    comfyui: ["/system_stats"],
    automatic1111: ["/sdapi/v1/sd-models"],
    forge: ["/sdapi/v1/sd-models"],
    ollama: ["/api/tags"],
    openai: ["/models"],
    wangp: ["/api/status", "/"],
  };
  let lastError: Error | null = null;
  for (const path of paths[kind]) {
    try {
      const data = await fetchJson(join(endpoint, path), { headers: headers(apiKey) });
      const models = Array.isArray(data) ? data.length : Array.isArray(data?.data) ? data.data.length : Array.isArray(data?.models) ? data.models.length : undefined;
      return { ok: true, message: models !== undefined ? `Connected · ${models} model${models === 1 ? "" : "s"} found` : "Connected and responding", details: data };
    } catch (error) { lastError = error as Error; }
  }
  throw lastError || new Error("Connection failed.");
}

async function generateImage(body: Record<string, any>, endpoint: string) {
  const { kind, apiKey, prompt, negativePrompt = "", seed = -1, width = 1024, height = 576, steps = 24 } = body;
  if (kind === "automatic1111" || kind === "forge") {
    const result = await fetchJson(join(endpoint, "/sdapi/v1/txt2img"), {
      method: "POST",
      headers: headers(apiKey),
      body: JSON.stringify({
        prompt, negative_prompt: negativePrompt, seed, width, height, steps, batch_size: 1,
        ...(body.model ? { override_settings: { sd_model_checkpoint: body.model } } : {}),
      }),
    }, 120000);
    const image = result.images?.[0];
    if (!image) throw new Error("The provider completed without returning an image.");
    return { ok: true, state: "completed", image: `data:image/png;base64,${image}` };
  }

  if (kind === "comfyui") {
    return queueComfyWorkflow(body, endpoint);
  }
  throw new Error("Choose ComfyUI, Automatic1111 or Forge for image generation.");
}

async function queueComfyWorkflow(body: Record<string, any>, endpoint: string) {
  if (!body.workflow) throw new Error("Add a ComfyUI API workflow JSON to this connection first.");
  let workflow: unknown;
  try { workflow = typeof body.workflow === "string" ? JSON.parse(body.workflow) : body.workflow; }
  catch { throw new Error("The ComfyUI workflow is not valid JSON."); }
  const seed = Number(body.seed ?? -1);
  const duration = Math.max(1, Number(body.duration || 5));
  const fps = Math.max(1, Number(body.fps || 24));
  const rendered = replaceTokens(workflow, {
    PROMPT: body.prompt || "",
    NEGATIVE_PROMPT: body.negativePrompt || "",
    SEED: seed < 0 ? Math.floor(Math.random() * 2_147_483_647) : seed,
    WIDTH: Number(body.width || 1024),
    HEIGHT: Number(body.height || 576),
    STEPS: Number(body.steps || 24),
    DURATION: duration,
    FPS: fps,
    FRAMES: Math.max(1, Math.round(duration * fps)),
    MODEL: body.model || "",
  });
  const result = await fetchJson(join(endpoint, "/prompt"), {
    method: "POST",
    headers: headers(body.apiKey),
    body: JSON.stringify({ prompt: rendered, client_id: body.clientId || crypto.randomUUID() }),
  });
  if (!result.prompt_id) throw new Error("ComfyUI accepted the request without returning a job ID.");
  return { ok: true, state: "queued", jobId: result.prompt_id, queueNumber: result.number };
}

async function checkStatus(body: Record<string, any>, endpoint: string) {
  if (body.kind === "comfyui") {
    const history = await fetchJson(join(endpoint, `/history/${encodeURIComponent(body.jobId)}`), { headers: headers(body.apiKey) });
    const job = history[body.jobId];
    if (!job) return { ok: true, state: "processing" };
    const images: string[] = [];
    const videos: string[] = [];
    const audio: string[] = [];
    for (const output of Object.values(job.outputs || {}) as any[]) {
      for (const [key, target] of [["images", images], ["gifs", videos], ["videos", videos], ["audio", audio]] as const) {
        for (const item of output[key] || []) {
          if (!item?.filename) continue;
          const params = new URLSearchParams({ filename: item.filename, subfolder: item.subfolder || "", type: item.type || "output" });
          target.push(`${endpoint}/view?${params.toString()}`);
        }
      }
    }
    const complete = images.length + videos.length + audio.length > 0;
    return { ok: true, state: complete ? "completed" : "processing", images, videos, audio };
  }
  if (body.kind === "wangp") {
    const path = String(body.statusPath || "/api/status/{{JOB_ID}}").replace("{{JOB_ID}}", encodeURIComponent(body.jobId));
    return { ok: true, state: "processing", details: await fetchJson(join(endpoint, path), { headers: headers(body.apiKey) }) };
  }
  return { ok: true, state: "completed" };
}

async function generateVideo(body: Record<string, any>, endpoint: string) {
  if (body.kind === "comfyui") return queueComfyWorkflow(body, endpoint);
  if (body.kind !== "wangp") throw new Error("Choose ComfyUI or a WanGP connection for local video generation.");
  const path = body.generatePath || "/api/generate";
  const result = await fetchJson(join(endpoint, path), {
    method: "POST",
    headers: headers(body.apiKey),
    body: JSON.stringify({ prompt: body.prompt, negative_prompt: body.negativePrompt || "", duration: body.duration || 5, seed: body.seed ?? -1, width: body.width, height: body.height, image: body.image || undefined }),
  }, 30000);
  return { ok: true, state: "queued", jobId: result.job_id || result.id || result.task_id, details: result };
}

function storyPrompt(concept: string) {
  return `Create a concise cinematic story plan from this concept: ${concept}\nReturn only JSON with keys title, logline, and scenes. scenes must be an array of 4 objects with title, summary, prompt, duration, shot, and dialogue. Keep characters visually consistent across every scene.`;
}

async function generateStory(body: Record<string, any>, endpoint: string) {
  let content = "";
  if (body.kind === "ollama") {
    const result = await fetchJson(join(endpoint, "/api/chat"), {
      method: "POST", headers: headers(body.apiKey), body: JSON.stringify({ model: body.model || "llama3.2", stream: false, format: "json", messages: [{ role: "user", content: storyPrompt(body.concept) }] }),
    }, 120000);
    content = result.message?.content || "";
  } else if (body.kind === "openai") {
    const result = await fetchJson(join(endpoint, "/chat/completions"), {
      method: "POST", headers: headers(body.apiKey), body: JSON.stringify({ model: body.model || "gpt-4.1-mini", response_format: { type: "json_object" }, messages: [{ role: "user", content: storyPrompt(body.concept) }] }),
    }, 120000);
    content = result.choices?.[0]?.message?.content || "";
  } else {
    throw new Error("Choose Ollama or an OpenAI-compatible connection for story generation.");
  }
  try { return { ok: true, story: JSON.parse(content) }; }
  catch { throw new Error("The story model did not return valid JSON. Try another model or a clearer concept."); }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const kind = body.kind as ProviderKind;
    const endpoint = cleanEndpoint(body.endpoint);
    switch (body.action) {
      case "test": return json(await testProvider(kind, endpoint, body.apiKey));
      case "generateImage": return json(await generateImage(body, endpoint));
      case "status": return json(await checkStatus(body, endpoint));
      case "generateVideo": return json(await generateVideo(body, endpoint));
      case "generateStory": return json(await generateStory(body, endpoint));
      default: return json({ ok: false, error: "Unknown provider action." }, 400);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Provider request failed.";
    return json({ ok: false, error: message }, 400);
  }
}
