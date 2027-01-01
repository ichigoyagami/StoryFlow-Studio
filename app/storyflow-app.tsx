"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpenText,
  Boxes,
  CheckCircle2,
  ChevronRight,
  CirclePlay,
  Clock3,
  Copy,
  Film,
  FolderOpen,
  HardDrive,
  ImageIcon,
  MapPin,
  Moon,
  Network,
  PanelRight,
  Plus,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
  WandSparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type NodeType = "idea" | "character" | "location" | "scene" | "dialogue" | "choice" | "image" | "video" | "audio" | "ending";
type ProviderKind = "comfyui" | "automatic1111" | "forge" | "ollama" | "openai" | "wangp";
type WorkspaceId = "canvas" | "screenplay" | "characters" | "locations" | "media" | "timeline" | "continuity" | "queue";
type ScriptElementKind = "scene_heading" | "action" | "character" | "parenthetical" | "dialogue" | "transition" | "shot" | "general";
type ScriptElement = { id: string; kind: ScriptElementKind; text: string };
type ThemeName = "standard" | "dark";

type FlowNode = {
  id: string;
  type: NodeType;
  title: string;
  x: number;
  y: number;
  description?: string;
  prompt?: string;
  negativePrompt?: string;
  provider?: string;
  model?: string;
  width?: number;
  height?: number;
  seed?: number;
  duration?: number;
  image?: string;
  mediaUrl?: string;
  approved?: boolean;
  status?: "idle" | "queued" | "processing" | "completed" | "failed";
  jobId?: string;
  script?: ScriptElement[];
};

type Connection = {
  id: string;
  name: string;
  kind: ProviderKind;
  endpoint: string;
  apiKey?: string;
  model?: string;
  workflow?: string;
  generatePath?: string;
  statusPath?: string;
  connected?: boolean;
  message?: string;
};

type Job = { id: string; nodeId: string; title: string; provider: string; state: string; created: number };
type ScenePlan = { title?: string; summary?: string; description?: string; prompt?: string; duration?: number; script?: ScriptElement[] };
type DesktopInfo = { name: string; version: string; author: string; dataFolder: string; installFolder: string; executable: string; isPackaged: boolean; rendererMode: string };
type DiagnosticReport = Record<string, unknown>;

const TYPE_META: Record<NodeType, { label: string; glyph: string; family: "story" | "media" | "logic" }> = {
  idea: { label: "Story idea", glyph: "✦", family: "story" },
  character: { label: "Character bible", glyph: "C", family: "story" },
  location: { label: "Location bible", glyph: "L", family: "story" },
  scene: { label: "Scene", glyph: "S", family: "story" },
  dialogue: { label: "Dialogue", glyph: "“", family: "story" },
  choice: { label: "Choice / branch", glyph: "◇", family: "logic" },
  image: { label: "Image generation", glyph: "▧", family: "media" },
  video: { label: "Video generation", glyph: "▶", family: "media" },
  audio: { label: "Voice / audio", glyph: "∿", family: "media" },
  ending: { label: "Ending", glyph: "◎", family: "logic" },
};

const DEFAULT_WORKFLOW = `{
  "3": {
    "class_type": "KSampler",
    "inputs": {
      "seed": "{{SEED}}",
      "steps": "{{STEPS}}"
    }
  },
  "6": {
    "class_type": "CLIPTextEncode",
    "inputs": { "text": "{{PROMPT}}" }
  },
  "7": {
    "class_type": "CLIPTextEncode",
    "inputs": { "text": "{{NEGATIVE_PROMPT}}" }
  }
}`;

const DEFAULT_CONNECTIONS: Connection[] = [
  { id: "comfy", name: "ComfyUI", kind: "comfyui", endpoint: "http://127.0.0.1:8188", workflow: DEFAULT_WORKFLOW },
  { id: "a1111", name: "Stable Diffusion WebUI", kind: "automatic1111", endpoint: "http://127.0.0.1:7860" },
  { id: "forge", name: "Forge", kind: "forge", endpoint: "http://127.0.0.1:7860" },
  { id: "ollama", name: "Ollama · story only", kind: "ollama", endpoint: "http://127.0.0.1:11434", model: "llama3.2" },
  { id: "openai", name: "OpenAI-compatible · story only", kind: "openai", endpoint: "http://127.0.0.1:1234/v1", model: "local-model" },
  { id: "wangp", name: "WanGP · video", kind: "wangp", endpoint: "http://127.0.0.1:7861", generatePath: "/api/generate", statusPath: "/api/status/{{JOB_ID}}" },
];

const initialNodes: FlowNode[] = [
  { id: "idea_1", type: "idea", title: "The Last Signal", x: 35, y: 170, description: "A lone radio operator hears tomorrow's emergency broadcast." },
  { id: "char_1", type: "character", title: "Mara Venn", x: 275, y: 45, description: "Thirty-two, observant radio engineer, weathered navy coat, copper headphones, cautious but relentless." },
  { id: "loc_1", type: "location", title: "Northpoint Station", x: 275, y: 275, description: "Remote coastal radio tower at blue hour, rain-lashed windows, analogue equipment, amber practical lights." },
  { id: "scene_1", type: "scene", title: "INT. NORTHPOINT STATION – NIGHT", x: 525, y: 170, description: "Mara tunes through static and hears her own voice issuing a warning dated tomorrow.", duration: 8, script: [
    { id: "script_1_heading", kind: "scene_heading", text: "INT. NORTHPOINT STATION – NIGHT" },
    { id: "script_1_action", kind: "action", text: "Rain needles the windows of the empty radio station. MARA VENN, headphones pressed tight, rolls the tuning dial through a bed of static." },
    { id: "script_1_character", kind: "character", text: "MARA" },
    { id: "script_1_dialogue", kind: "dialogue", text: "Northpoint listening. Is anyone there?" },
    { id: "script_1_action_2", kind: "action", text: "The static clears. Her own voice answers from the receiver." },
  ] },
  { id: "image_1", type: "image", title: "Opening frame", x: 765, y: 65, description: "Storyboard frame for the opening scene.", prompt: "Wide cinematic frame, restrained tension, detailed production design", negativePrompt: "text, watermark, distorted hands", provider: "comfy", width: 1024, height: 576, seed: -1, status: "idle" },
  { id: "video_1", type: "video", title: "Signal reveal clip", x: 765, y: 285, description: "Slow push-in as the radio display begins to pulse.", prompt: "Slow controlled dolly in, rain travelling across glass, subtle radio light flicker", provider: "wangp", width: 1024, height: 576, duration: 5, seed: -1, status: "idle" },
];

const initialEdges = [
  { id: "e1", from: "idea_1", to: "scene_1" },
  { id: "e2", from: "char_1", to: "scene_1" },
  { id: "e3", from: "loc_1", to: "scene_1" },
  { id: "e4", from: "scene_1", to: "image_1" },
  { id: "e5", from: "scene_1", to: "video_1" },
];

const uid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
const deepCopy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const SCRIPT_ELEMENT_META: Record<ScriptElementKind, { label: string; shortcut: string }> = {
  scene_heading: { label: "Scene heading", shortcut: "Ctrl+1" },
  action: { label: "Action", shortcut: "Ctrl+2" },
  character: { label: "Character", shortcut: "Ctrl+3" },
  parenthetical: { label: "Parenthetical", shortcut: "Ctrl+4" },
  dialogue: { label: "Dialogue", shortcut: "Ctrl+5" },
  transition: { label: "Transition", shortcut: "Ctrl+6" },
  shot: { label: "Shot", shortcut: "Ctrl+7" },
  general: { label: "General", shortcut: "Ctrl+8" },
};

const SCRIPT_ELEMENT_ORDER = Object.keys(SCRIPT_ELEMENT_META) as ScriptElementKind[];

function fallbackScript(scene: FlowNode): ScriptElement[] {
  return [
    { id: `${scene.id}_heading`, kind: "scene_heading", text: scene.title || "INT. LOCATION – DAY" },
    { id: `${scene.id}_action`, kind: "action", text: scene.description || "" },
  ];
}

function sceneScript(scene: FlowNode) {
  return scene.script?.length ? scene.script : fallbackScript(scene);
}

function scriptSummary(elements: ScriptElement[]) {
  return elements
    .filter((element) => element.kind !== "scene_heading")
    .map((element) => element.text.trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 900);
}

function nextScriptKind(kind: ScriptElementKind) {
  if (kind === "scene_heading") return "action" as const;
  if (kind === "character" || kind === "parenthetical") return "dialogue" as const;
  if (kind === "dialogue") return "character" as const;
  if (kind === "transition") return "scene_heading" as const;
  return "action" as const;
}

const WORKSPACE_COPY: Record<WorkspaceId, { label: string; eyebrow: string; description: string }> = {
  canvas: { label: "Story canvas", eyebrow: "NARRATIVE GRAPH", description: "Shape the narrative visually, then generate only the images and video you choose." },
  screenplay: { label: "Screenplay", eyebrow: "WRITING WORKSPACE", description: "Write and order scene headings, action and story beats without calling AI." },
  characters: { label: "Characters", eyebrow: "CONTINUITY BIBLE", description: "Keep identity, appearance, wardrobe, personality and voice consistent across scenes." },
  locations: { label: "Locations", eyebrow: "WORLD BIBLE", description: "Define reusable environments, lighting, weather, palette and production details." },
  media: { label: "Media assets", eyebrow: "PRODUCTION LIBRARY", description: "Review, generate and approve storyboard frames, video clips and audio assets." },
  timeline: { label: "Timeline", eyebrow: "EDIT WORKSPACE", description: "Arrange scenes and approved media into the selected story path." },
  continuity: { label: "Continuity", eyebrow: "DETERMINISTIC CHECKS", description: "Find missing character and location context without spending AI tokens." },
  queue: { label: "Generation queue", eyebrow: "LOCAL JOB MONITOR", description: "Monitor image and video jobs submitted to your configured generation tools." },
};

function providerFamily(kind: ProviderKind) {
  if (["comfyui", "automatic1111", "forge"].includes(kind)) return "image";
  if (["ollama", "openai"].includes(kind)) return "story";
  return "video";
}

function compilePrompt(node: FlowNode, nodes: FlowNode[], edges: { from: string; to: string }[]) {
  const byId = new Map(nodes.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const upstream: FlowNode[] = [];
  const walk = (id: string) => {
    for (const edge of edges.filter((item) => item.to === id)) {
      if (seen.has(edge.from)) continue;
      seen.add(edge.from);
      const found = byId.get(edge.from);
      if (found) { upstream.push(found); walk(found.id); }
    }
  };
  walk(node.id);
  const sections: string[] = [];
  const scene = upstream.find((item) => item.type === "scene");
  const idea = upstream.find((item) => item.type === "idea");
  const characters = upstream.filter((item) => item.type === "character");
  const locations = upstream.filter((item) => item.type === "location");
  if (scene) sections.push(`SCENE: ${scene.title}. ${scene.description || ""}`);
  else if (idea) sections.push(`STORY: ${idea.title}. ${idea.description || ""}`);
  if (characters.length) sections.push(`CHARACTER CONTINUITY: ${characters.map((item) => `${item.title} — ${item.description}`).join("; ")}`);
  if (locations.length) sections.push(`LOCATION CONTINUITY: ${locations.map((item) => `${item.title} — ${item.description}`).join("; ")}`);
  if (node.prompt) sections.push(`SHOT DIRECTION: ${node.prompt}`);
  sections.push("Maintain identical character identity, wardrobe, props, time of day and visual language across connected shots. Cinematic composition, production-ready detail.");
  return sections.join("\n\n");
}

function parseImportedStory(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const heading = /^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i;
  const starts = lines.map((line, index) => heading.test(line) ? index : -1).filter((index) => index >= 0);
  if (starts.length) {
    return starts.map((start, index) => {
      const end = starts[index + 1] ?? lines.length;
      const sceneLines = lines.slice(start, end);
      const script: ScriptElement[] = sceneLines.map((line, lineIndex) => {
        let kind: ScriptElementKind = "action";
        const previous = sceneLines[lineIndex - 1] || "";
        if (lineIndex === 0) kind = "scene_heading";
        else if (/^(CUT TO:|FADE (IN|OUT):|DISSOLVE TO:|SMASH CUT TO:)/i.test(line)) kind = "transition";
        else if (/^\(.+\)$/.test(line)) kind = "parenthetical";
        else if (/^[A-Z][A-Z0-9 ._'()\-]{1,38}$/.test(line) && !/[.!?]$/.test(line)) kind = "character";
        else if (/^[A-Z][A-Z0-9 ._'()\-]{1,38}$/.test(previous) || /^\(.+\)$/.test(previous)) kind = "dialogue";
        return { id: uid("script"), kind, text: line };
      });
      return { title: lines[start], summary: scriptSummary(script), script };
    });
  }
  const paragraphs = text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return (paragraphs.length ? paragraphs : [text]).slice(0, 12).map((paragraph, index) => {
    const title = `INT. LOCATION ${String(index + 1).padStart(2, "0")} – DAY`;
    const script: ScriptElement[] = [
      { id: uid("script"), kind: "scene_heading", text: title },
      { id: uid("script"), kind: "action", text: paragraph },
    ];
    return { title, summary: paragraph.slice(0, 650), script };
  });
}

function buildSceneGraph(title: string, logline: string, scenes: ScenePlan[]) {
  const ideaId = uid("idea");
  const nodes: FlowNode[] = [{ id: ideaId, type: "idea", title: title || "Untitled story", description: logline || "Imported story", x: 55, y: 150 }];
  const edges: { id: string; from: string; to: string }[] = [];
  scenes.slice(0, 12).forEach((scene, index) => {
    const sceneId = uid("scene");
    const imageId = uid("image");
    const column = index % 4;
    const row = Math.floor(index / 4);
    const title = scene.title || `INT. LOCATION ${String(index + 1).padStart(2, "0")} – DAY`;
    const script = scene.script?.length ? scene.script : [
      { id: uid("script"), kind: "scene_heading" as const, text: title },
      { id: uid("script"), kind: "action" as const, text: scene.summary || scene.description || "" },
    ];
    nodes.push({ id: sceneId, type: "scene", title, description: scriptSummary(script), script, x: 350 + column * 310, y: 45 + row * 230, duration: Number(scene.duration) || 8 });
    nodes.push({ id: imageId, type: "image", title: `${scene.title || `Scene ${index + 1}`} · frame`, description: "AI storyboard frame", prompt: scene.prompt || scene.summary || "", provider: "comfy", width: 1024, height: 576, seed: -1, status: "idle", x: 350 + column * 310, y: 155 + row * 230 });
    edges.push({ id: uid("e"), from: index === 0 ? ideaId : nodes.filter((n) => n.type === "scene")[index - 1].id, to: sceneId });
    edges.push({ id: uid("e"), from: sceneId, to: imageId });
  });
  return { nodes, edges };
}

function glyphForStatus(status?: string) {
  if (status === "completed") return "✓";
  if (status === "failed") return "!";
  if (status === "queued" || status === "processing") return "•••";
  return "";
}

export default function StoryFlowApp() {
  const [nodes, setNodes] = useState<FlowNode[]>(initialNodes);
  const [edges, setEdges] = useState(initialEdges);
  const [connections, setConnections] = useState<Connection[]>(DEFAULT_CONNECTIONS);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedId, setSelectedId] = useState("scene_1");
  const [connectionModal, setConnectionModal] = useState(false);
  const [storyModal, setStoryModal] = useState(false);
  const [diagnosticModal, setDiagnosticModal] = useState(false);
  const [diagnosticReport, setDiagnosticReport] = useState<DiagnosticReport | null>(null);
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [activeConnection, setActiveConnection] = useState("comfy");
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>("canvas");
  const [inspectorTab, setInspectorTab] = useState("properties");
  const [timelineTab, setTimelineTab] = useState("timeline");
  const [concept, setConcept] = useState("");
  const [storyMode, setStoryMode] = useState<"idea" | "import" | "blank">("idea");
  const [storyProvider, setStoryProvider] = useState("ollama");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [zoom, setZoom] = useState(.78);
  const [viewport, setViewport] = useState({ x: 36, y: 28 });
  const [theme, setTheme] = useState<ThemeName>("standard");
  const [saved, setSaved] = useState(true);
  const [nodeSearch, setNodeSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; x: number; y: number } | null>(null);
  const pan = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const interactionCount = useRef(0);
  const lastInteraction = useRef("Application started");

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem("storyflow-standalone-v1");
        if (stored) {
          const project = JSON.parse(stored);
          if (project.nodes?.length) {
            setNodes(project.nodes);
            setSelectedId(project.nodes[0].id);
          }
          if (project.edges) setEdges(project.edges);
          if (project.connections) setConnections(project.connections);
          if (project.jobs) setJobs(project.jobs);
          if (Number.isFinite(project.zoom)) setZoom(Math.max(.4, Math.min(1.8, project.zoom)));
          if (Number.isFinite(project.viewport?.x) && Number.isFinite(project.viewport?.y)) setViewport(project.viewport);
        }
        const storedTheme = localStorage.getItem("storyflow-theme");
        if (storedTheme === "dark" || storedTheme === "standard") setTheme(storedTheme);
      } catch { /* a corrupt local draft should not block the app */ }
    });
  }, []);

  useEffect(() => {
    window.storyflowDesktop?.getAppInfo().then(setDesktopInfo).catch(() => setDesktopInfo(null));
    document.documentElement.dataset.storyflowHydrated = "true";
    void window.storyflowDesktop?.logEvent({ level: "info", source: "renderer", message: "React interaction layer attached" });
    return () => { delete document.documentElement.dataset.storyflowHydrated; };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("storyflow-theme", theme);
  }, [theme]);

  useEffect(() => {
    queueMicrotask(() => setSaved(false));
    const timer = setTimeout(() => {
      localStorage.setItem("storyflow-standalone-v1", JSON.stringify({ nodes, edges, connections, jobs, zoom, viewport }));
      setSaved(true);
    }, 450);
    return () => clearTimeout(timer);
  }, [nodes, edges, connections, jobs, viewport, zoom]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const selected = nodes.find((node) => node.id === selectedId) || null;
  const selectedConnection = connections.find((item) => item.id === activeConnection) || connections[0];
  const connectedCount = connections.filter((item) => item.connected).length;
  const warnings = useMemo(() => {
    const list: string[] = [];
    for (const scene of nodes.filter((node) => node.type === "scene")) {
      const incoming = edges.filter((edge) => edge.to === scene.id).map((edge) => nodes.find((node) => node.id === edge.from));
      if (!incoming.some((node) => node?.type === "character")) list.push(`${scene.title} has no character bible connected.`);
      if (!incoming.some((node) => node?.type === "location")) list.push(`${scene.title} has no location bible connected.`);
    }
    return list;
  }, [nodes, edges]);

  const updateNode = (id: string, patch: Partial<FlowNode>) => setNodes((all) => all.map((node) => {
    if (node.id !== id) return node;
    const next = { ...node, ...patch };
    if (node.type !== "scene" || patch.script) return next;
    if (!node.script?.length) return next;
    let script = node.script;
    if (patch.title !== undefined) {
      const headingIndex = script.findIndex((element) => element.kind === "scene_heading");
      script = headingIndex >= 0
        ? script.map((element, index) => index === headingIndex ? { ...element, text: patch.title || "" } : element)
        : [{ id: uid("script"), kind: "scene_heading", text: patch.title || "" }, ...script];
    }
    if (patch.description !== undefined) {
      const actionIndex = script.findIndex((element) => element.kind === "action");
      script = actionIndex >= 0
        ? script.map((element, index) => index === actionIndex ? { ...element, text: patch.description || "" } : element)
        : [...script, { id: uid("script"), kind: "action", text: patch.description || "" }];
    }
    return { ...next, script };
  }));
  const updateConnection = (id: string, patch: Partial<Connection>) => setConnections((all) => all.map((item) => item.id === id ? { ...item, ...patch } : item));

  const rendererDiagnosticSnapshot = useCallback(() => {
    let storage = { available: true, error: "" };
    try {
      const key = "storyflow-diagnostic-probe";
      localStorage.setItem(key, "ok");
      localStorage.removeItem(key);
    } catch (error) {
      storage = { available: false, error: error instanceof Error ? error.message : String(error) };
    }
    const centre = document.elementFromPoint(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2));
    const fixedLayers = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.position === "fixed" && style.pointerEvents !== "none" && element.offsetWidth > window.innerWidth * .75 && element.offsetHeight > window.innerHeight * .75;
      })
      .slice(0, 10)
      .map((element) => ({ tag: element.tagName, className: element.className, zIndex: getComputedStyle(element).zIndex }));
    return {
      available: true,
      hydrated: document.documentElement.dataset.storyflowHydrated === "true",
      bootstrap: document.documentElement.dataset.storyflowBootstrap || null,
      readyState: document.readyState,
      url: location.href,
      viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
      interactions: { count: interactionCount.current, last: lastInteraction.current, preloadLastClick: document.documentElement.dataset.storyflowLastClick || null },
      project: {
        nodes: nodes.length,
        edges: edges.length,
        jobs: jobs.length,
        selectedId,
        selectedType: selected?.type || null,
        activeWorkspace,
        workspaceCounts: {
          screenplay: nodes.filter((node) => node.type === "scene").length,
          characters: nodes.filter((node) => node.type === "character").length,
          locations: nodes.filter((node) => node.type === "location").length,
          media: nodes.filter((node) => ["image", "video", "audio"].includes(node.type)).length,
          timeline: nodes.filter((node) => node.type === "scene").length,
        },
      },
      interface: {
        buttons: document.querySelectorAll("button").length,
        enabledButtons: [...document.querySelectorAll<HTMLButtonElement>("button")].filter((button) => !button.disabled).length,
        formControls: document.querySelectorAll("input, textarea, select").length,
        bodyPointerEvents: getComputedStyle(document.body).pointerEvents,
        centreElement: centre ? `${centre.tagName}.${String((centre as HTMLElement).className)}` : null,
        fullScreenFixedLayers: fixedLayers,
        activeElement: document.activeElement ? `${document.activeElement.tagName}.${String((document.activeElement as HTMLElement).className)}` : null,
        activeWorkspace,
        theme,
        canvasViewport: { zoom, ...viewport },
        workspaceCount: Object.keys(WORKSPACE_COPY).length,
        workspaceModules: Object.keys(WORKSPACE_COPY),
        modals: { story: storyModal, connections: connectionModal, diagnostics: diagnosticModal },
      },
      storage,
      providers: connections.map(({ id, name, kind, endpoint, connected, message, workflow }) => ({ id, name, kind, endpoint, connected: Boolean(connected), message: message || null, workflowCharacters: workflow?.length || 0 })),
    };
  }, [activeWorkspace, connectionModal, connections, diagnosticModal, edges.length, jobs.length, nodes, selected?.type, selectedId, storyModal, theme, viewport, zoom]);

  useEffect(() => {
    window.__storyflowDiagnosticsSnapshot = rendererDiagnosticSnapshot;
    return () => { delete window.__storyflowDiagnosticsSnapshot; };
  }, [rendererDiagnosticSnapshot]);

  const refreshDiagnostics = useCallback(async () => {
    setDiagnosticBusy(true);
    try {
      const renderer = rendererDiagnosticSnapshot();
      const report = window.storyflowDesktop
        ? await window.storyflowDesktop.getDiagnostics(renderer)
        : { reportFormat: "storyflow-browser-diagnostic-v1", createdAt: new Date().toISOString(), renderer };
      setDiagnosticReport(report);
      return report;
    } catch (error) {
      const report = { reportFormat: "storyflow-diagnostic-error", createdAt: new Date().toISOString(), error: error instanceof Error ? error.message : String(error), renderer: rendererDiagnosticSnapshot() };
      setDiagnosticReport(report);
      return report;
    } finally {
      setDiagnosticBusy(false);
    }
  }, [rendererDiagnosticSnapshot]);

  const openDiagnostics = useCallback(() => {
    setDiagnosticModal(true);
    void refreshDiagnostics();
  }, [refreshDiagnostics]);

  const exportDiagnostics = async () => {
    const renderer = rendererDiagnosticSnapshot();
    if (window.storyflowDesktop) {
      const result = await window.storyflowDesktop.saveDiagnostics(renderer);
      if (result) setToast({ text: `Diagnostic report saved as ${result.filePath.split(/[\\/]/).pop()}.` });
      return;
    }
    const report = diagnosticReport || await refreshDiagnostics();
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "StoryFlow-Diagnostic.json";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };

  const copyDiagnostics = async () => {
    const report = diagnosticReport || await refreshDiagnostics();
    const value = JSON.stringify(report, null, 2);
    if (window.storyflowDesktop) await window.storyflowDesktop.copyText(value);
    else await navigator.clipboard.writeText(value);
    setToast({ text: "Diagnostic report copied." });
  };

  const addNode = (type: NodeType, options: { connect?: boolean; fromId?: string } = {}) => {
    const meta = TYPE_META[type];
    const count = nodes.filter((node) => node.type === type).length + 1;
    const node: FlowNode = {
      id: uid(type), type, title: `${meta.label} ${String(count).padStart(2, "0")}`,
      x: 80 + (nodes.length % 4) * 255, y: 80 + (Math.floor(nodes.length / 4) % 3) * 175,
      description: type === "character" ? "Describe appearance, wardrobe, personality and voice." : type === "location" ? "Describe architecture, time, weather, palette and mood." : "Add story or production detail.",
      ...(type === "scene" ? {
        title: "INT. LOCATION – DAY",
        description: "Write the scene action.",
        duration: 8,
        script: [
          { id: uid("script"), kind: "scene_heading" as const, text: "INT. LOCATION – DAY" },
          { id: uid("script"), kind: "action" as const, text: "" },
        ],
      } : {}),
      ...(type === "image" ? { provider: "comfy", prompt: "", negativePrompt: "text, watermark, distortion", width: 1024, height: 576, seed: -1, status: "idle" as const } : {}),
      ...(type === "video" ? { provider: "wangp", prompt: "", duration: 5, width: 1024, height: 576, seed: -1, status: "idle" as const } : {}),
    };
    setNodes((all) => [...all, node]);
    const sourceId = options.fromId ?? selectedId;
    if (options.connect !== false && sourceId) setEdges((all) => [...all, { id: uid("e"), from: sourceId, to: node.id }]);
    setSelectedId(node.id);
  };

  const deleteNode = (id: string) => {
    setNodes((all) => all.filter((node) => node.id !== id));
    setEdges((all) => all.filter((edge) => edge.from !== id && edge.to !== id));
    if (selectedId === id) setSelectedId("");
  };

  const deleteSelected = () => { if (selected) deleteNode(selected.id); };

  const moveNode = (id: string, direction: -1 | 1, types: NodeType[]) => {
    if (types.length === 1 && types[0] === "scene") {
      const orderedSceneIds = nodes.filter((node) => node.type === "scene").map((node) => node.id);
      const current = orderedSceneIds.indexOf(id);
      const next = current + direction;
      if (current < 0 || next < 0 || next >= orderedSceneIds.length) return;
      [orderedSceneIds[current], orderedSceneIds[next]] = [orderedSceneIds[next], orderedSceneIds[current]];
      const sceneIdSet = new Set(orderedSceneIds);
      const ideaId = nodes.find((node) => node.type === "idea")?.id;
      setEdges((all) => {
        const preserved = all.filter((edge) => !(sceneIdSet.has(edge.from) && sceneIdSet.has(edge.to)) && !(ideaId && edge.from === ideaId && sceneIdSet.has(edge.to)));
        const pathEdges: { id: string; from: string; to: string }[] = [];
        orderedSceneIds.forEach((sceneId, index) => {
          const from = index === 0 ? ideaId : orderedSceneIds[index - 1];
          if (from) pathEdges.push({ id: uid("e"), from, to: sceneId });
        });
        return [...preserved, ...pathEdges];
      });
    }
    setNodes((all) => {
      const eligible = all.filter((node) => types.includes(node.type));
      const current = eligible.findIndex((node) => node.id === id);
      const next = current + direction;
      if (current < 0 || next < 0 || next >= eligible.length) return all;
      const firstIndex = all.findIndex((node) => node.id === eligible[current].id);
      const secondIndex = all.findIndex((node) => node.id === eligible[next].id);
      const reordered = [...all];
      [reordered[firstIndex], reordered[secondIndex]] = [reordered[secondIndex], reordered[firstIndex]];
      return reordered;
    });
  };

  const addWorkspaceNode = (type: NodeType) => {
    if (type === "scene") {
      const scenes = nodes.filter((node) => node.type === "scene");
      const idea = nodes.find((node) => node.type === "idea");
      addNode(type, { fromId: scenes.at(-1)?.id || idea?.id, connect: Boolean(scenes.length || idea) });
      return;
    }
    if (["image", "video", "audio"].includes(type)) {
      const scene = selected?.type === "scene" ? selected : nodes.filter((node) => node.type === "scene").at(-1);
      addNode(type, { fromId: scene?.id, connect: Boolean(scene) });
      return;
    }
    addNode(type, { connect: false });
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy = { ...deepCopy(selected), id: uid(selected.type), title: `${selected.title} copy`, x: selected.x + 28, y: selected.y + 28 };
    setNodes((all) => [...all, copy]);
    setSelectedId(copy.id);
  };

  const onNodePointerDown = (event: React.PointerEvent, node: FlowNode) => {
    if ((event.target as HTMLElement).classList.contains("port")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: node.id, startX: event.clientX, startY: event.clientY, x: node.x, y: node.y };
    setSelectedId(node.id);
  };

  const onNodePointerMove = (event: React.PointerEvent) => {
    if (!drag.current) return;
    const dx = (event.clientX - drag.current.startX) / zoom;
    const dy = (event.clientY - drag.current.startY) / zoom;
    updateNode(drag.current.id, { x: Math.max(0, drag.current.x + dx), y: Math.max(0, drag.current.y + dy) });
  };

  const onNodePointerUp = () => { drag.current = null; };

  const onCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.button !== 0 || target.closest(".flow-node, button, input, textarea, select")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pan.current = { startX: event.clientX, startY: event.clientY, x: viewport.x, y: viewport.y };
    event.currentTarget.classList.add("panning");
  };

  const onCanvasPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pan.current) return;
    setViewport({
      x: pan.current.x + event.clientX - pan.current.startX,
      y: pan.current.y + event.clientY - pan.current.startY,
    });
  };

  const onCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pan.current = null;
    event.currentTarget.classList.remove("panning");
  };

  const zoomCanvas = useCallback((nextZoom: number, anchor?: { x: number; y: number }) => {
    const clamped = Math.max(.4, Math.min(1.8, nextZoom));
    if (clamped === zoom) return;
    const point = anchor || { x: 280, y: 220 };
    setViewport((current) => ({
      x: point.x - (point.x - current.x) * (clamped / zoom),
      y: point.y - (point.y - current.y) * (clamped / zoom),
    }));
    setZoom(clamped);
  }, [zoom]);

  const onCanvasWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const factor = event.deltaY < 0 ? 1.1 : .9;
    zoomCanvas(zoom * factor, { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };

  const resetCanvasView = () => {
    setZoom(.78);
    setViewport({ x: 36, y: 28 });
  };

  const edgePath = (from: FlowNode, to: FlowNode) => {
    const x1 = from.x + 220, y1 = from.y + 31, x2 = to.x, y2 = to.y + 31;
    const bend = Math.max(55, Math.abs(x2 - x1) * .48);
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
  };

  const callProvider = async (payload: Record<string, unknown>) => {
    const action = String(payload.action || "unknown");
    void window.storyflowDesktop?.logEvent({ level: "info", source: "provider", message: `Provider action started: ${action}` });
    try {
      const response = await fetch("/api/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "Provider request failed.");
      void window.storyflowDesktop?.logEvent({ level: "info", source: "provider", message: `Provider action completed: ${action}` });
      return result;
    } catch (error) {
      void window.storyflowDesktop?.logEvent({ level: "error", source: "provider", message: `Provider action failed: ${action}`, detail: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  };

  const testConnection = async (connection: Connection) => {
    updateConnection(connection.id, { message: "Testing…", connected: false });
    try {
      const result = await callProvider({ action: "test", ...connection });
      updateConnection(connection.id, { connected: true, message: result.message });
    } catch (error) {
      updateConnection(connection.id, { connected: false, message: error instanceof Error ? error.message : "Connection failed" });
    }
  };

  const pollJob = useCallback(async (nodeId: string, jobId: string, connection: Connection) => {
    let attempts = 0;
    const tick = async () => {
      attempts += 1;
      try {
        const result = await callProvider({ action: "status", jobId, ...connection });
        setJobs((all) => all.map((job) => job.nodeId === nodeId ? { ...job, state: result.state } : job));
        if (result.state === "completed") {
          updateNode(nodeId, { status: "completed", image: result.images?.[0], mediaUrl: result.videos?.[0] || result.audio?.[0] || result.images?.[0] });
          setToast({ text: "Generation completed." });
          return;
        }
        updateNode(nodeId, { status: "processing" });
        if (attempts < 150) setTimeout(tick, 2000);
      } catch (error) {
        updateNode(nodeId, { status: "failed" });
        setJobs((all) => all.map((job) => job.nodeId === nodeId ? { ...job, state: "failed" } : job));
        setToast({ text: error instanceof Error ? error.message : "Job polling failed.", error: true });
      }
    };
    setTimeout(tick, 1800);
  }, []);

  const runNode = async (target: FlowNode | null) => {
    if (!target || !["image", "video"].includes(target.type)) {
      setToast({ text: "Select an Image or Video node to generate media.", error: true });
      return;
    }
    setSelectedId(target.id);
    const connection = connections.find((item) => item.id === target.provider);
    if (!connection?.connected) {
      setConnectionModal(true);
      if (connection) setActiveConnection(connection.id);
      setToast({ text: "Connect and test the selected provider first.", error: true });
      return;
    }
    const compiled = compilePrompt(target, nodes, edges);
    updateNode(target.id, { status: "queued" });
    const job: Job = { id: uid("job"), nodeId: target.id, title: target.title, provider: connection.name, state: "queued", created: Date.now() };
    setJobs((all) => [job, ...all].slice(0, 30));
    try {
      const action = target.type === "image" ? "generateImage" : "generateVideo";
      const result = await callProvider({ action, ...connection, prompt: compiled, negativePrompt: target.negativePrompt, seed: target.seed, width: target.width, height: target.height, duration: target.duration });
      if (result.state === "completed") {
        updateNode(target.id, { status: "completed", image: result.image, mediaUrl: result.video || result.audio || result.image });
        setJobs((all) => all.map((item) => item.id === job.id ? { ...item, state: "completed" } : item));
        setToast({ text: `${target.title} completed.` });
      } else {
        updateNode(target.id, { status: "queued", jobId: result.jobId });
        setJobs((all) => all.map((item) => item.id === job.id ? { ...item, state: "processing" } : item));
        if (result.jobId) pollJob(target.id, result.jobId, connection);
      }
    } catch (error) {
      updateNode(target.id, { status: "failed" });
      setJobs((all) => all.map((item) => item.id === job.id ? { ...item, state: "failed" } : item));
      setToast({ text: error instanceof Error ? error.message : "Generation failed.", error: true });
    }
  };

  const runSelected = () => runNode(selected);

  const createStory = async () => {
    setBusy(true);
    try {
      if (storyMode === "blank") {
        const start: FlowNode = { id: uid("idea"), type: "idea", title: "Untitled story", description: "Write your premise here.", x: 80, y: 120 };
        setNodes([start]); setEdges([]); setSelectedId(start.id); setStoryModal(false); return;
      }
      if (!concept.trim()) throw new Error(storyMode === "idea" ? "Enter a story idea first." : "Paste a story or screenplay first.");
      if (storyMode === "import") {
        const graph = buildSceneGraph("Imported story", "Parsed locally — no AI rewrite", parseImportedStory(concept));
        setNodes(graph.nodes); setEdges(graph.edges); setSelectedId(graph.nodes[0].id); setStoryModal(false);
        setToast({ text: "Story parsed locally and converted to nodes." });
        return;
      }
      const connection = connections.find((item) => item.id === storyProvider);
      if (!connection?.connected) throw new Error("Connect and test the selected story provider first.");
      const result = await callProvider({ action: "generateStory", concept, ...connection });
      const graph = buildSceneGraph(result.story.title, result.story.logline, result.story.scenes || []);
      setNodes(graph.nodes); setEdges(graph.edges); setSelectedId(graph.nodes[0].id); setStoryModal(false);
      setToast({ text: "AI story outline generated and converted to editable nodes." });
    } catch (error) {
      setToast({ text: error instanceof Error ? error.message : "Could not create story.", error: true });
    } finally { setBusy(false); }
  };

  const projectDocument = () => {
    const exportableConnections = connections.map(({ id, name, kind, endpoint, model, workflow, generatePath, statusPath, connected, message }) => ({ id, name, kind, endpoint, model, workflow, generatePath, statusPath, connected, message }));
    return JSON.stringify({ format: "storyflow-standalone-v1", author: "Rifat.Echo", nodes, edges, connections: exportableConnections, jobs }, null, 2);
  };

  const saveProject = async () => {
    const content = projectDocument();
    const title = nodes.find((node) => node.type === "idea")?.title || "storyflow-project";
    if (window.storyflowDesktop) {
      try {
        const result = await window.storyflowDesktop.saveProject(content, title);
        if (result) setToast({ text: `Project saved as ${result.filePath.split(/[\\/]/).pop()}.` });
      } catch (error) {
        setToast({ text: error instanceof Error ? error.message : "Could not save the project.", error: true });
      }
      return;
    }
    const blob = new Blob([content], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob); anchor.download = "storyflow-project.json"; anchor.click(); URL.revokeObjectURL(anchor.href);
  };

  const loadProjectDocument = (content: string) => {
    const project = JSON.parse(content);
    if (project.format !== "storyflow-standalone-v1" || !Array.isArray(project.nodes) || !Array.isArray(project.edges)) {
      throw new Error("This is not a valid StoryFlow project file.");
    }
    if (!project.nodes.length || project.nodes.length > 1000 || project.edges.length > 5000) {
      throw new Error("The project has an invalid or unsafe graph size.");
    }
    setNodes(project.nodes);
    setEdges(project.edges);
    if (Array.isArray(project.connections)) {
      setConnections(project.connections.map((item: Connection) => ({ ...item, apiKey: "", connected: false, message: "Imported · test this connection" })));
    }
    setJobs(Array.isArray(project.jobs) ? project.jobs.slice(0, 100) : []);
    setSelectedId(project.nodes[0].id);
    setToast({ text: "Project opened. Provider keys were not imported; test connections before generation." });
  };

  const openProject = async () => {
    try {
      if (window.storyflowDesktop) {
        const result = await window.storyflowDesktop.openProject();
        if (result) loadProjectDocument(result.content);
        return;
      }
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = ".storyflow,.json,application/json";
      picker.onchange = async () => {
        try {
          const file = picker.files?.[0];
          if (file) loadProjectDocument(await file.text());
        } catch (error) {
          setToast({ text: error instanceof Error ? error.message : "Could not open the project.", error: true });
        }
      };
      picker.click();
    } catch (error) {
      setToast({ text: error instanceof Error ? error.message : "Could not open the project.", error: true });
    }
  };

  const clearLocalDraft = () => {
    localStorage.removeItem("storyflow-standalone-v1");
    setNodes(deepCopy(initialNodes));
    setEdges(deepCopy(initialEdges));
    setConnections(deepCopy(DEFAULT_CONNECTIONS));
    setJobs([]);
    setSelectedId("scene_1");
    setToast({ text: "The local draft and provider settings were cleared." });
  };

  useEffect(() => {
    const desktop = window.storyflowDesktop;
    if (!desktop) return;
    const removeMenu = desktop.onMenuAction((action) => {
      if (action === "new") setStoryModal(true);
      if (action === "open") void openProject();
      if (action === "save") void saveProject();
      if (action === "diagnostics") openDiagnostics();
      if (action === "theme-standard") setTheme("standard");
      if (action === "theme-dark") setTheme("dark");
    });
    const removeClear = desktop.onClearConfirmed(clearLocalDraft);
    return () => { removeMenu(); removeClear(); };
  });

  const projectTitle = nodes.find((node) => node.type === "idea")?.title || "Untitled project";
  const visibleNodeTypes = (Object.keys(TYPE_META) as NodeType[]).filter((type) =>
    TYPE_META[type].label.toLowerCase().includes(nodeSearch.trim().toLowerCase()),
  );
  const workspaceCopy = WORKSPACE_COPY[activeWorkspace];
  const openWorkspace = (workspace: WorkspaceId) => {
    setActiveWorkspace(workspace);
    if (workspace === "continuity") setInspectorTab("continuity");
    if (workspace === "queue") setTimelineTab("jobs");
    if (workspace === "timeline") setTimelineTab("timeline");
  };

  return (
    <main className="studio" onClickCapture={(event) => {
      interactionCount.current += 1;
      const target = event.target as HTMLElement;
      const interactive = target.closest("button, input, textarea, select, article, [role='button']") as HTMLElement | null;
      lastInteraction.current = `${new Date().toISOString()} · ${interactive?.getAttribute("aria-label") || interactive?.textContent?.trim().replace(/\s+/g, " ").slice(0, 100) || target.tagName}`;
    }}>
      <aside className="app-sidebar">
        <div className="brand">
          <div className="brand-mark"><Sparkles size={20} strokeWidth={2.2} /></div>
          <div><div className="brand-title">Story<span>Flow</span></div><div className="brand-sub">Studio · Rifat.Echo</div></div>
        </div>

        <button className="primary sidebar-create" onClick={() => setStoryModal(true)}><Plus size={18} /> Create story</button>

        <nav className="sidebar-nav" aria-label="Story workspace">
          <button className={`nav-item ${activeWorkspace === "canvas" ? "active" : ""}`} onClick={() => openWorkspace("canvas")}><Network size={17} /><span>Story canvas</span></button>
          <button className={`nav-item ${activeWorkspace === "screenplay" ? "active" : ""}`} onClick={() => openWorkspace("screenplay")}><BookOpenText size={17} /><span>Screenplay</span></button>
          <button className={`nav-item ${activeWorkspace === "characters" ? "active" : ""}`} onClick={() => openWorkspace("characters")}><UserRound size={17} /><span>Characters</span><span className="nav-count">{nodes.filter((node) => node.type === "character").length}</span></button>
          <button className={`nav-item ${activeWorkspace === "locations" ? "active" : ""}`} onClick={() => openWorkspace("locations")}><MapPin size={17} /><span>Locations</span><span className="nav-count">{nodes.filter((node) => node.type === "location").length}</span></button>
          <button className={`nav-item ${activeWorkspace === "media" ? "active" : ""}`} onClick={() => openWorkspace("media")}><ImageIcon size={17} /><span>Media assets</span><span className="nav-count">{nodes.filter((node) => ["image", "video", "audio"].includes(node.type)).length}</span></button>
          <button className={`nav-item ${activeWorkspace === "timeline" ? "active" : ""}`} onClick={() => openWorkspace("timeline")}><Film size={17} /><span>Timeline</span></button>
          <button className={`nav-item ${activeWorkspace === "continuity" ? "active" : ""}`} onClick={() => openWorkspace("continuity")}><ShieldCheck size={17} /><span>Continuity</span><span className="nav-count">{warnings.length}</span></button>
          <button className={`nav-item ${activeWorkspace === "queue" ? "active" : ""}`} onClick={() => openWorkspace("queue")}><Activity size={17} /><span>Generation queue</span><span className="nav-count">{jobs.filter((job) => ["queued", "processing"].includes(job.state)).length}</span></button>
          <button className="nav-item" onClick={() => setConnectionModal(true)}><Settings2 size={17} /><span>Connections</span></button>
          <button className="nav-item" onClick={openDiagnostics}><Activity size={17} /><span>Diagnostics</span></button>
        </nav>

        <section className="node-kit">
          <div className="node-kit-head"><span><Boxes size={15} /> Add nodes</span><span>{visibleNodeTypes.length}</span></div>
          <label className="sidebar-search"><Search size={14} /><input value={nodeSearch} onChange={(event) => setNodeSearch(event.target.value)} placeholder="Search nodes…" aria-label="Search nodes" /></label>
          <div className="node-kit-list">
            {visibleNodeTypes.map((type) => <PaletteButton key={type} type={type} onClick={() => addNode(type)} />)}
          </div>
        </section>

        <div className="sidebar-footer">
          <button className="local-status" onClick={() => setConnectionModal(true)}>
            <span><HardDrive size={15} /> Local studio</span><strong>{connectedCount ? `${connectedCount} online` : "Ready"}</strong>
            <i><span style={{ width: `${Math.max(12, connectedCount / connections.length * 100)}%` }} /></i>
            <small>{nodes.length} nodes · {jobs.length} jobs</small>
          </button>
          <div className="author-card"><span className="avatar">RE</span><span><strong>Rifat.Echo</strong><small>Author &amp; creator</small></span><button aria-label="Application settings" onClick={() => setConnectionModal(true)}>•••</button></div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <label className="top-search"><Search size={17} /><input value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} placeholder="Search this workspace…" aria-label="Search project" /><span className="kbd">Ctrl K</span></label>
          <div className="top-spacer" />
          <div className="theme-switch" role="group" aria-label="Application theme">
            <button className={theme === "standard" ? "active" : ""} onClick={() => setTheme("standard")} title="Standard theme"><Sun size={14} /><span>Standard</span></button>
            <button className={theme === "dark" ? "active" : ""} onClick={() => setTheme("dark")} title="Dark theme"><Moon size={14} /><span>Dark</span></button>
          </div>
          <button className="top-action" onClick={() => setConnectionModal(true)}><span className={`status-dot ${connectedCount ? "live" : "warn"}`} /><span>{connectedCount ? `${connectedCount} AI tools` : "Connect AI"}</span></button>
          <button className="top-action icon-only" onClick={openProject} title="Open project"><FolderOpen size={17} /></button>
          <button className="top-action" onClick={saveProject}><Save size={17} /><span>Save</span><span className={`save-pip ${saved ? "saved" : ""}`} /></button>
          <button className="top-action icon-only" onClick={openDiagnostics} title="Diagnostics centre" aria-label="Diagnostics centre"><Activity size={17} /></button>
          <button className="primary run-button" onClick={runSelected} disabled={busy}><WandSparkles size={17} /> Generate</button>
        </header>

        <section className="project-header">
          <div>
            <div className="eyebrow">{workspaceCopy.eyebrow} <ChevronRight size={11} /> {projectTitle.toUpperCase()}</div>
            <h1>{workspaceCopy.label}<Sparkles size={21} /></h1>
            <p>{workspaceCopy.description}</p>
          </div>
          <div className="project-stats">
            <span><Network size={15} /><strong>{nodes.length}</strong> nodes</span>
            <span><Clock3 size={15} /><strong>{nodes.filter((node) => node.type === "scene").reduce((sum, node) => sum + (node.duration || 8), 0)}s</strong> runtime</span>
            <span><CheckCircle2 size={15} /><strong>{warnings.length ? warnings.length : "Clear"}</strong> checks</span>
          </div>
        </section>

        {activeWorkspace === "canvas" ? <section className="workspace">
          <section className="canvas-wrap">
            <div className="canvas-heading"><div><Network size={16} /><strong>Narrative graph</strong><span>Drag empty space to pan · wheel to zoom · drag nodes to arrange</span></div><button className="canvas-view"><PanelRight size={15} /> Inspector open</button></div>
            <div className="canvas-toolbar">
              <button className="tool-btn active"><CirclePlay size={14} /> Select</button>
              <button className="tool-btn" onClick={duplicateSelected}><Copy size={14} /> Duplicate</button>
              <button className="tool-btn danger" onClick={deleteSelected}><Trash2 size={14} /> Delete</button>
              <button className="tool-btn" onClick={() => setStoryModal(true)}><Plus size={14} /> Create story</button>
            </div>
            <div className="canvas-viewport" onPointerDown={onCanvasPointerDown} onPointerMove={onCanvasPointerMove} onPointerUp={onCanvasPointerUp} onPointerCancel={onCanvasPointerUp} onWheel={onCanvasWheel}>
              <div className="canvas" style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${zoom})` }}>
                <svg className="edge-layer" viewBox="0 0 2200 1200" aria-hidden="true">
                  {edges.map((edge) => {
                    const from = nodes.find((node) => node.id === edge.from), to = nodes.find((node) => node.id === edge.to);
                    return from && to ? <path key={edge.id} d={edgePath(from, to)} fill="none" stroke="rgba(101,86,215,.3)" strokeWidth="1.7" /> : null;
                  })}
                </svg>
                {nodes.map((node) => {
                  const meta = TYPE_META[node.type];
                  return <article key={node.id} data-family={meta.family} className={`flow-node ${selectedId === node.id ? "selected" : ""}`} style={{ left: node.x, top: node.y }} onPointerDown={(event) => onNodePointerDown(event, node)} onPointerMove={onNodePointerMove} onPointerUp={onNodePointerUp}>
                    <span className="port in" /><span className="port out" />
                    <div className="node-top"><span className={`node-icon ${meta.family}`}>{meta.glyph}</span><strong>{node.title}</strong><span className="node-kind">{node.type}</span></div>
                    <div className="node-content">
                      {node.type === "image" && <div className="scene-thumb">{node.image ? <span className="generated-image" role="img" aria-label={node.title} style={{ backgroundImage: `url(${node.image})` }} /> : <span><ImageIcon size={18} /> AI frame appears here</span>}</div>}
                      <p>{node.description || node.prompt || "Configure this node in the inspector."}</p>
                      <div className="node-meta">{node.duration ? <span className="tag">{node.duration}s</span> : null}{node.provider ? <span className="tag">{connections.find((item) => item.id === node.provider)?.name || node.provider}</span> : null}{node.status && node.status !== "idle" ? <span className="tag">{glyphForStatus(node.status)} {node.status}</span> : null}</div>
                    </div>
                    {(node.status === "queued" || node.status === "processing") && <div className="node-progress"><span /></div>}
                  </article>;
                })}
              </div>
            </div>
            <div className="zoom"><button className="tool-btn icon-only" aria-label="Zoom in" onClick={() => zoomCanvas(zoom + .1)}><ZoomIn size={15} /></button><button className="tool-btn zoom-value" onClick={resetCanvasView} title="Reset canvas view">{Math.round(zoom * 100)}%</button><button className="tool-btn icon-only" aria-label="Zoom out" onClick={() => zoomCanvas(zoom - .1)}><ZoomOut size={15} /></button></div>
          </section>

          <aside className="inspector">
            <div className="panel-head"><span><PanelRight size={16} /><h2>Inspector</h2></span><span className="node-kind">{selected?.type || "No node"}</span></div>
            <div className="tabs"><button className={`tab ${inspectorTab === "properties" ? "active" : ""}`} onClick={() => setInspectorTab("properties")}>Properties</button><button className={`tab ${inspectorTab === "prompt" ? "active" : ""}`} onClick={() => setInspectorTab("prompt")}>Prompt</button><button className={`tab ${inspectorTab === "continuity" ? "active" : ""}`} onClick={() => setInspectorTab("continuity")}>Checks <span>{warnings.length}</span></button></div>
            {!selected ? <div className="empty">Select a node to edit it.</div> : inspectorTab === "continuity" ? <div className="panel-body"><div className="section-label">Deterministic checks</div>{warnings.length ? warnings.map((warning) => <div key={warning} className="workflow-help warning" style={{ marginBottom: 7 }}>△ {warning}</div>) : <div className="workflow-help success">✓ No continuity gaps detected.</div>}<div className="workflow-help">These checks are code-based. They do not spend AI tokens and never alter your story.</div></div> : inspectorTab === "prompt" ? <div className="panel-body"><div className="field"><label>Smart compiled prompt</label><textarea className="textarea prompt-output" readOnly value={compilePrompt(selected, nodes, edges)} /></div><div className="workflow-help">The compiler walks upstream nodes and injects only connected story, character and location context. Edit source nodes to update every downstream generation prompt.</div></div> : <div className="panel-body">
              <div className="selected-summary"><span className={`node-icon ${TYPE_META[selected.type].family}`}>{TYPE_META[selected.type].glyph}</span><span><strong>{TYPE_META[selected.type].label}</strong><small>Local editable node</small></span></div>
              <div className="field"><label>Node title</label><input className="input" value={selected.title} onChange={(event) => updateNode(selected.id, { title: event.target.value })} /></div>
              <div className="field"><label>Description</label><textarea className="textarea" value={selected.description || ""} onChange={(event) => updateNode(selected.id, { description: event.target.value })} /></div>
              {["image", "video"].includes(selected.type) && <>
                <div className="field"><label>Shot direction</label><textarea className="textarea" value={selected.prompt || ""} onChange={(event) => updateNode(selected.id, { prompt: event.target.value })} /></div>
                <div className="field"><label>Generation provider</label><select className="select" value={selected.provider || ""} onChange={(event) => updateNode(selected.id, { provider: event.target.value })}>{connections.filter((item) => providerFamily(item.kind) === selected.type).map((item) => <option key={item.id} value={item.id}>{item.connected ? "● " : "○ "}{item.name}</option>)}</select></div>
                <div className="field-row"><div className="field"><label>Width</label><input className="input" type="number" value={selected.width || 1024} onChange={(event) => updateNode(selected.id, { width: Number(event.target.value) })} /></div><div className="field"><label>Height</label><input className="input" type="number" value={selected.height || 576} onChange={(event) => updateNode(selected.id, { height: Number(event.target.value) })} /></div></div>
                <div className="field-row"><div className="field"><label>Seed</label><input className="input" type="number" value={selected.seed ?? -1} onChange={(event) => updateNode(selected.id, { seed: Number(event.target.value) })} /></div>{selected.type === "video" ? <div className="field"><label>Duration</label><input className="input" type="number" value={selected.duration || 5} onChange={(event) => updateNode(selected.id, { duration: Number(event.target.value) })} /></div> : <div className="field"><label>Status</label><input className="input" readOnly value={selected.status || "idle"} /></div>}</div>
                <button className="primary inspector-generate" onClick={runSelected}><Sparkles size={15} /> Generate {selected.type}</button>
              </>}
            </div>}
          </aside>

          <section className="timeline">
            <div className="timeline-head"><span><Film size={15} /></span><button className={timelineTab === "timeline" ? "active" : ""} onClick={() => setTimelineTab("timeline")}>Story timeline</button><button className={timelineTab === "jobs" ? "active" : ""} onClick={() => setTimelineTab("jobs")}>Generation queue <i>{jobs.filter((job) => ["queued", "processing"].includes(job.state)).length}</i></button><span>{nodes.filter((node) => node.type === "scene").length} scenes · local project</span></div>
            <div className="track">{timelineTab === "timeline" ? nodes.filter((node) => node.type === "scene").map((scene, index) => <button key={scene.id} className={`clip ${scene.id === selectedId ? "active" : ""}`} onClick={() => setSelectedId(scene.id)}><span className="clip-number">{String(index + 1).padStart(2, "0")}</span><b>{scene.title}</b><small>{scene.duration || 8}s · {edges.filter((edge) => edge.from === scene.id).length} connected outputs</small><span className="clip-bar" /></button>) : jobs.length ? jobs.map((job) => <button key={job.id} className={`clip ${job.nodeId === selectedId ? "active" : ""}`} onClick={() => setSelectedId(job.nodeId)}><span className="clip-number"><Activity size={12} /></span><b>{job.title}</b><small>{job.provider} · {job.state}</small><span className="clip-bar" /></button>) : <div className="empty">No generation jobs yet.</div>}</div>
          </section>
        </section> : <ProductionWorkspace
          workspace={activeWorkspace}
          nodes={nodes}
          edges={edges}
          jobs={jobs}
          warnings={warnings}
          connections={connections}
          selectedId={selectedId}
          projectTitle={projectTitle}
          search={projectSearch}
          selectNode={setSelectedId}
          updateNode={updateNode}
          addNode={addWorkspaceNode}
          deleteNode={deleteNode}
          moveNode={moveNode}
          runNode={runNode}
          openCanvas={() => openWorkspace("canvas")}
        />}
      </div>

      {connectionModal && <ConnectionCentre connections={connections} activeId={activeConnection} setActiveId={setActiveConnection} selected={selectedConnection} update={updateConnection} test={testConnection} desktopInfo={desktopInfo} showInstallFolder={() => window.storyflowDesktop?.showInstallFolder()} showDataFolder={() => window.storyflowDesktop?.showDataFolder()} copyPath={(value) => window.storyflowDesktop?.copyText(value)} clearLocalDraft={() => window.storyflowDesktop?.clearLocalDraft()} close={() => setConnectionModal(false)} />}
      {storyModal && <StoryCreator mode={storyMode} setMode={setStoryMode} concept={concept} setConcept={setConcept} connections={connections} provider={storyProvider} setProvider={setStoryProvider} busy={busy} create={createStory} close={() => setStoryModal(false)} />}
      {diagnosticModal && <DiagnosticsCentre report={diagnosticReport} busy={diagnosticBusy} refresh={refreshDiagnostics} copy={copyDiagnostics} exportReport={exportDiagnostics} close={() => setDiagnosticModal(false)} />}
      {toast && <div className={`toast ${toast.error ? "error" : ""}`}>{toast.error ? "! " : "✓ "}{toast.text}</div>}
    </main>
  );
}

type ProductionWorkspaceProps = {
  workspace: Exclude<WorkspaceId, "canvas">;
  nodes: FlowNode[];
  edges: { id: string; from: string; to: string }[];
  jobs: Job[];
  warnings: string[];
  connections: Connection[];
  selectedId: string;
  projectTitle: string;
  search: string;
  selectNode: (id: string) => void;
  updateNode: (id: string, patch: Partial<FlowNode>) => void;
  addNode: (type: NodeType) => void;
  deleteNode: (id: string) => void;
  moveNode: (id: string, direction: -1 | 1, types: NodeType[]) => void;
  runNode: (node: FlowNode | null) => Promise<void>;
  openCanvas: () => void;
};

function ProductionWorkspace({ workspace, nodes, edges, jobs, warnings, connections, selectedId, projectTitle, search, selectNode, updateNode, addNode, deleteNode, moveNode, runNode, openCanvas }: ProductionWorkspaceProps) {
  const query = search.trim().toLowerCase();
  const matches = (node: FlowNode) => !query || [node.title, node.description, node.prompt, node.type, node.script?.map((element) => element.text).join(" ")].some((value) => value?.toLowerCase().includes(query));
  const scenes = nodes.filter((node) => node.type === "scene");
  const media = nodes.filter((node) => ["image", "video", "audio"].includes(node.type));
  const sceneOutputs = (sceneId: string) => edges
    .filter((edge) => edge.from === sceneId)
    .map((edge) => nodes.find((node) => node.id === edge.to))
    .filter((node): node is FlowNode => Boolean(node && ["image", "video", "audio"].includes(node.type)));
  const selectAndOpen = (id: string) => { selectNode(id); openCanvas(); };

  if (workspace === "screenplay") {
    return <ScreenplayEditor
      projectTitle={projectTitle}
      scenes={scenes}
      visibleScenes={scenes.filter(matches)}
      selectedId={selectedId}
      sceneOutputs={sceneOutputs}
      selectScene={selectNode}
      updateScene={updateNode}
      addScene={() => addNode("scene")}
      deleteScene={deleteNode}
      moveScene={(id, direction) => moveNode(id, direction, ["scene"])}
      openCanvas={(id) => selectAndOpen(id)}
      searching={Boolean(query)}
    />;
  }

  if (workspace === "characters" || workspace === "locations") {
    const type: NodeType = workspace === "characters" ? "character" : "location";
    const records = nodes.filter((node) => node.type === type).filter(matches);
    const isCharacter = type === "character";
    return <section className="production-workspace" data-workspace={workspace}>
      <WorkspaceToolbar icon={isCharacter ? <UserRound size={17} /> : <MapPin size={17} />} title={isCharacter ? "Character bible" : "Location bible"} detail={`${records.length} visible · local editable records`} actionLabel={isCharacter ? "Add character" : "Add location"} action={() => addNode(type)} />
      <div className="bible-grid">
        {records.length ? records.map((record) => <article className={`bible-card ${selectedId === record.id ? "selected" : ""}`} key={record.id} onClick={() => selectNode(record.id)}>
          <div className={`bible-avatar ${isCharacter ? "character" : "location"}`}>{isCharacter ? record.title.slice(0, 2).toUpperCase() : <MapPin size={20} />}</div>
          <div className="bible-content"><span className="node-kind">{isCharacter ? "CHARACTER IDENTITY" : "PRODUCTION LOCATION"}</span><input value={record.title} onChange={(event) => updateNode(record.id, { title: event.target.value })} aria-label={`${type} name`} /><textarea value={record.description || ""} onChange={(event) => updateNode(record.id, { description: event.target.value })} placeholder={isCharacter ? "Appearance, wardrobe, personality, voice and non-negotiable identity details…" : "Architecture, lighting, weather, palette, props and atmosphere…"} aria-label={`${type} description`} /></div>
          <div className="card-actions"><button className="tool-btn" onClick={(event) => { event.stopPropagation(); selectAndOpen(record.id); }}>Open on canvas</button><button className="tool-btn danger" onClick={(event) => { event.stopPropagation(); deleteNode(record.id); }}>Delete</button></div>
        </article>) : <WorkspaceEmpty title={`No ${workspace} found`} detail={query ? "Clear the search or add a new record." : `Create a ${type} bible to provide reusable continuity context.`} action={() => addNode(type)} />}
      </div>
    </section>;
  }

  if (workspace === "media") {
    const assets = media.filter(matches);
    return <section className="production-workspace" data-workspace="media">
      <WorkspaceToolbar icon={<ImageIcon size={17} />} title="Media asset library" detail={`${media.filter((node) => node.approved).length} approved · ${media.length} total assets`} actions={<><button className="tool-btn" onClick={() => addNode("image")}><Plus size={14} /> Image</button><button className="tool-btn" onClick={() => addNode("video")}><Plus size={14} /> Video</button><button className="tool-btn" onClick={() => addNode("audio")}><Plus size={14} /> Audio</button></>} />
      <div className="media-grid">
        {assets.length ? assets.map((asset) => <article className={`asset-card ${selectedId === asset.id ? "selected" : ""}`} key={asset.id} onClick={() => selectNode(asset.id)}>
          <div className="asset-preview">{asset.type === "video" && asset.mediaUrl ? <video src={asset.mediaUrl} controls preload="metadata" /> : asset.image ? <span className="generated-image" style={{ backgroundImage: `url(${asset.image})` }} /> : asset.type === "video" ? <Film size={32} /> : asset.type === "audio" ? <Activity size={32} /> : <ImageIcon size={32} />}<span className={`asset-status ${asset.status || "idle"}`}>{asset.status || "draft"}</span></div>
          <div className="asset-body"><span className="node-kind">{asset.type} asset</span><input value={asset.title} onChange={(event) => updateNode(asset.id, { title: event.target.value })} aria-label="Asset title" /><textarea value={asset.prompt || asset.description || ""} onChange={(event) => updateNode(asset.id, asset.prompt !== undefined ? { prompt: event.target.value } : { description: event.target.value })} placeholder="Shot or asset direction…" aria-label="Asset direction" /><div className="asset-meta"><span>{connections.find((connection) => connection.id === asset.provider)?.name || "No provider"}</span><span>{asset.width && asset.height ? `${asset.width} × ${asset.height}` : asset.duration ? `${asset.duration}s` : "Local asset"}</span></div></div>
          <div className="card-actions"><button className={`tool-btn ${asset.approved ? "approved" : ""}`} onClick={(event) => { event.stopPropagation(); updateNode(asset.id, { approved: !asset.approved }); }}>{asset.approved ? "✓ Approved" : "Approve"}</button>{["image", "video"].includes(asset.type) && <button className="primary small-primary" onClick={(event) => { event.stopPropagation(); void runNode(asset); }}><Sparkles size={13} /> Generate</button>}<button className="tool-btn" onClick={(event) => { event.stopPropagation(); selectAndOpen(asset.id); }}>Canvas</button><button className="tool-btn danger" onClick={(event) => { event.stopPropagation(); deleteNode(asset.id); }}>Delete</button></div>
        </article>) : <WorkspaceEmpty title="No media assets found" detail={query ? "Clear the search or create a new asset." : "Add an image, video or audio node to start the production library."} action={() => addNode("image")} />}
      </div>
    </section>;
  }

  if (workspace === "timeline") {
    const totalDuration = scenes.reduce((sum, scene) => sum + (scene.duration || 8), 0);
    return <section className="production-workspace" data-workspace="timeline">
      <WorkspaceToolbar icon={<Film size={17} />} title="Production timeline" detail={`${totalDuration}s story path · approved media shown in colour`} actionLabel="Add scene" action={() => addNode("scene")} />
      <div className="timeline-page">
        <div className="timeline-ruler"><span>00:00</span><span>{Math.round(totalDuration * .25)}s</span><span>{Math.round(totalDuration * .5)}s</span><span>{Math.round(totalDuration * .75)}s</span><span>{totalDuration}s</span></div>
        <div className="timeline-lane"><div className="lane-label"><strong>STORY</strong><small>{scenes.length} scenes</small></div><div className="lane-track">{scenes.map((scene, index) => <button key={scene.id} className={`timeline-block story-block ${selectedId === scene.id ? "selected" : ""}`} style={{ flexGrow: Math.max(2, scene.duration || 8) }} onClick={() => selectNode(scene.id)}><b>{String(index + 1).padStart(2, "0")} · {scene.title}</b><small>{scene.duration || 8}s</small></button>)}</div></div>
        <div className="timeline-lane"><div className="lane-label"><strong>MEDIA</strong><small>scene outputs</small></div><div className="lane-track media-lane">{scenes.map((scene) => <div className="timeline-scene-media" key={scene.id} style={{ flexGrow: Math.max(2, scene.duration || 8) }}>{sceneOutputs(scene.id).length ? sceneOutputs(scene.id).map((asset) => <button key={asset.id} className={`timeline-block media-block ${asset.approved ? "approved" : ""} ${selectedId === asset.id ? "selected" : ""}`} onClick={() => selectNode(asset.id)}><span>{asset.type === "image" ? "▧" : asset.type === "video" ? "▶" : "∿"}</span><b>{asset.title}</b><small>{asset.approved ? "Approved" : asset.status || "Draft"}</small></button>) : <span className="timeline-gap">No media</span>}</div>)}</div></div>
        <div className="timeline-inspector"><strong>Timeline controls</strong><p>Select a scene to change its duration, or select an asset to approve it for export. Reorder scenes in the Screenplay workspace.</p>{nodes.find((node) => node.id === selectedId)?.type === "scene" && <label>Selected scene duration <input type="number" min="1" max="600" value={nodes.find((node) => node.id === selectedId)?.duration || 8} onChange={(event) => updateNode(selectedId, { duration: Number(event.target.value) })} /> seconds</label>}{media.some((asset) => asset.id === selectedId) && <button className="tool-btn approved" onClick={() => { const asset = media.find((item) => item.id === selectedId); if (asset) updateNode(asset.id, { approved: !asset.approved }); }}>{media.find((item) => item.id === selectedId)?.approved ? "Remove approval" : "Approve selected media"}</button>}</div>
      </div>
    </section>;
  }

  if (workspace === "continuity") {
    return <section className="production-workspace" data-workspace="continuity">
      <WorkspaceToolbar icon={<ShieldCheck size={17} />} title="Continuity report" detail={`${warnings.length} issue${warnings.length === 1 ? "" : "s"} · deterministic local analysis`} />
      <div className="continuity-page">{warnings.length ? warnings.map((warning, index) => <article className="continuity-card" key={warning}><span>{index + 1}</span><div><strong>Continuity context missing</strong><p>{warning}</p><small>Connect the relevant bible node to the scene on the Story canvas.</small></div><button className="tool-btn" onClick={openCanvas}>Open canvas</button></article>) : <WorkspaceEmpty title="Continuity is clear" detail="Every scene currently has character and location context connected." />}</div>
    </section>;
  }

  const visibleJobs = jobs.filter((job) => !query || [job.title, job.provider, job.state].some((value) => value.toLowerCase().includes(query)));
  return <section className="production-workspace" data-workspace="queue">
    <WorkspaceToolbar icon={<Activity size={17} />} title="Generation queue" detail={`${jobs.filter((job) => ["queued", "processing"].includes(job.state)).length} active · ${jobs.length} recorded jobs`} />
    <div className="queue-list">{visibleJobs.length ? visibleJobs.map((job) => <button className={`queue-row ${selectedId === job.nodeId ? "selected" : ""}`} key={job.id} onClick={() => selectNode(job.nodeId)}><span className={`queue-state ${job.state}`}><Activity size={15} /></span><span><strong>{job.title}</strong><small>{job.provider}</small></span><span>{new Date(job.created).toLocaleString()}</span><b>{job.state}</b></button>) : <WorkspaceEmpty title="No generation jobs" detail={query ? "No queue entries match this search." : "Generated image and video jobs will appear here automatically."} />}</div>
  </section>;
}

type ScreenplayEditorProps = {
  projectTitle: string;
  scenes: FlowNode[];
  visibleScenes: FlowNode[];
  selectedId: string;
  sceneOutputs: (sceneId: string) => FlowNode[];
  selectScene: (id: string) => void;
  updateScene: (id: string, patch: Partial<FlowNode>) => void;
  addScene: () => void;
  deleteScene: (id: string) => void;
  moveScene: (id: string, direction: -1 | 1) => void;
  openCanvas: (id: string) => void;
  searching: boolean;
};

function ScreenplayEditor({ projectTitle, scenes, visibleScenes, selectedId, sceneOutputs, selectScene, updateScene, addScene, deleteScene, moveScene, openCanvas, searching }: ScreenplayEditorProps) {
  const activeScene = visibleScenes.find((scene) => scene.id === selectedId) || visibleScenes[0] || null;
  const elements = useMemo(() => activeScene ? sceneScript(activeScene) : [], [activeScene]);
  const [activeElementId, setActiveElementId] = useState<string | null>(null);
  const elementRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const activeIndex = activeScene ? scenes.findIndex((scene) => scene.id === activeScene.id) : -1;
  const outputCount = activeScene ? sceneOutputs(activeScene.id).length : 0;
  const wordCount = elements.reduce((sum, element) => sum + element.text.trim().split(/\s+/).filter(Boolean).length, 0);
  const pageEstimate = Math.max(1, Math.ceil(elements.reduce((sum, element) => sum + Math.max(1, Math.ceil(element.text.length / 62)), 0) / 55));

  useEffect(() => {
    if (activeScene && activeScene.id !== selectedId) selectScene(activeScene.id);
  }, [activeScene, selectScene, selectedId]);

  const commit = (next: ScriptElement[]) => {
    if (!activeScene) return;
    const heading = next.find((element) => element.kind === "scene_heading")?.text.trim() || activeScene.title;
    updateScene(activeScene.id, { script: next, title: heading, description: scriptSummary(next) });
  };

  const focusElement = (id: string) => requestAnimationFrame(() => {
    const target = elementRefs.current[id];
    target?.focus();
    target?.setSelectionRange(target.value.length, target.value.length);
  });

  const updateElement = (id: string, patch: Partial<ScriptElement>) => commit(elements.map((element) => element.id === id ? { ...element, ...patch } : element));

  const insertElement = (afterId: string | null, kind: ScriptElementKind = "action") => {
    const nextElement = { id: uid("script"), kind, text: "" };
    const at = afterId ? elements.findIndex((element) => element.id === afterId) + 1 : elements.length;
    const next = [...elements];
    next.splice(Math.max(0, at), 0, nextElement);
    commit(next);
    focusElement(nextElement.id);
  };

  const removeElement = (id: string) => {
    if (elements.length <= 1) return;
    const index = elements.findIndex((element) => element.id === id);
    const focusId = elements[Math.max(0, index - 1)]?.id;
    commit(elements.filter((element) => element.id !== id));
    if (focusId) focusElement(focusId);
  };

  const changeElementKind = (id: string, kind: ScriptElementKind) => updateElement(id, { kind });

  const onElementKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>, element: ScriptElement) => {
    const shortcutIndex = Number(event.key) - 1;
    if ((event.ctrlKey || event.metaKey) && shortcutIndex >= 0 && shortcutIndex < SCRIPT_ELEMENT_ORDER.length) {
      event.preventDefault();
      changeElementKind(element.id, SCRIPT_ELEMENT_ORDER[shortcutIndex]);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const current = SCRIPT_ELEMENT_ORDER.indexOf(element.kind);
      const direction = event.shiftKey ? -1 : 1;
      const next = (current + direction + SCRIPT_ELEMENT_ORDER.length) % SCRIPT_ELEMENT_ORDER.length;
      changeElementKind(element.id, SCRIPT_ELEMENT_ORDER[next]);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      insertElement(element.id, nextScriptKind(element.kind));
      return;
    }
    if (event.key === "Backspace" && !element.text && elements.length > 1) {
      event.preventDefault();
      removeElement(element.id);
    }
  };

  const exportFountain = () => {
    const body = scenes.flatMap((scene) => sceneScript(scene).map((element) => {
      const text = element.text.trim();
      if (element.kind === "scene_heading") return `\n${text.toUpperCase()}\n`;
      if (element.kind === "character") return `\n${text.toUpperCase()}`;
      if (element.kind === "parenthetical") return text.startsWith("(") ? text : `(${text})`;
      if (element.kind === "transition") return `\n> ${text.toUpperCase()}`;
      if (element.kind === "shot") return `\n!! ${text.toUpperCase()}`;
      return text;
    })).join("\n");
    const content = `Title: ${projectTitle}\nCredit: Written with StoryFlow Studio\nAuthor: Rifat.Echo\n\n===\n${body.trim()}\n`;
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    anchor.download = `${projectTitle.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "screenplay"}.fountain`;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };

  return <section className="production-workspace screenplay-workspace" data-workspace="screenplay">
    <WorkspaceToolbar
      icon={<BookOpenText size={17} />}
      title="Professional screenplay editor"
      detail={`${scenes.length} scene${scenes.length === 1 ? "" : "s"} · ${wordCount} words in selected scene · autosaved locally`}
      actions={<><button className="tool-btn" onClick={exportFountain}>Export Fountain</button><button className="tool-btn" onClick={() => window.print()}>Print / PDF</button><button className="primary" onClick={addScene}><Plus size={14} /> New scene</button></>}
    />
    {!activeScene ? <WorkspaceEmpty title="No screenplay scenes found" detail={searching ? "Clear the search or create a new scene." : "Create the first scene to start writing."} action={addScene} /> : <div className="screenplay-studio">
      <aside className="script-navigator" aria-label="Scene navigator">
        <div className="script-panel-title"><span>SCENE NAVIGATOR</span><strong>{visibleScenes.length}</strong></div>
        <div className="scene-navigator-list">
          {visibleScenes.map((scene) => {
            const sceneIndex = scenes.findIndex((item) => item.id === scene.id);
            return <button key={scene.id} className={`scene-nav-card ${scene.id === activeScene.id ? "active" : ""}`} onClick={() => selectScene(scene.id)}>
              <span className="scene-nav-number">{String(sceneIndex + 1).padStart(2, "0")}</span>
              <span><strong>{scene.title}</strong><small>{scriptSummary(sceneScript(scene)).slice(0, 86) || "Empty scene"}</small></span>
              <i>{scene.duration || 8}s</i>
            </button>;
          })}
        </div>
        <button className="script-add-scene" onClick={addScene}><Plus size={14} /> Add scene node</button>
      </aside>

      <section className="script-editor-shell">
        <div className="script-formatbar" role="toolbar" aria-label="Screenplay element formatting">
          <label>Element <select value={elements.find((element) => element.id === activeElementId)?.kind || "action"} onChange={(event) => {
            const active = elements.find((element) => element.id === activeElementId);
            if (active) changeElementKind(active.id, event.target.value as ScriptElementKind);
          }}>{SCRIPT_ELEMENT_ORDER.map((kind) => <option key={kind} value={kind}>{SCRIPT_ELEMENT_META[kind].label}</option>)}</select></label>
          <span className="format-divider" />
          {SCRIPT_ELEMENT_ORDER.slice(0, 7).map((kind) => <button key={kind} title={SCRIPT_ELEMENT_META[kind].shortcut} onMouseDown={(event) => event.preventDefault()} onClick={() => {
            const active = elements.find((element) => element.id === activeElementId);
            if (active) changeElementKind(active.id, kind);
          }}>{SCRIPT_ELEMENT_META[kind].label}</button>)}
          <span className="script-saved-state">● Linked to canvas</span>
        </div>
        <div className="script-paper-scroll">
          <article className="script-page" aria-label={`Screenplay page for ${activeScene.title}`}>
            <header className="script-page-header"><span>{projectTitle}</span><span>Scene {activeIndex + 1} · Page {pageEstimate}</span></header>
            <div className="script-page-body">
              {elements.map((element) => <div className={`screenplay-element screenplay-${element.kind}`} key={element.id} data-element={element.kind}>
                <span className="element-label">{SCRIPT_ELEMENT_META[element.kind].label}</span>
                <textarea
                  ref={(target) => { elementRefs.current[element.id] = target; }}
                  value={element.text}
                  rows={1}
                  spellCheck
                  aria-label={`${SCRIPT_ELEMENT_META[element.kind].label} text`}
                  placeholder={element.kind === "scene_heading" ? "INT. LOCATION – DAY" : `Write ${SCRIPT_ELEMENT_META[element.kind].label.toLowerCase()}…`}
                  onFocus={() => { setActiveElementId(element.id); selectScene(activeScene.id); }}
                  onChange={(event) => {
                    updateElement(element.id, { text: event.target.value });
                    event.target.style.height = "0px";
                    event.target.style.height = `${event.target.scrollHeight}px`;
                  }}
                  onKeyDown={(event) => onElementKeyDown(event, element)}
                  onInput={(event) => {
                    event.currentTarget.style.height = "0px";
                    event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`;
                  }}
                />
                <button className="element-remove" aria-label={`Delete ${SCRIPT_ELEMENT_META[element.kind].label}`} onClick={() => removeElement(element.id)}>×</button>
              </div>)}
              <button className="add-script-element" onClick={() => insertElement(elements.at(-1)?.id || null, "action")}><Plus size={14} /> Add screenplay element</button>
            </div>
            <footer className="script-page-footer"><span>{wordCount} words</span><span>Tab changes element · Enter creates the next element · Shift+Enter adds a line</span></footer>
          </article>
        </div>
      </section>

      <aside className="script-inspector">
        <div className="script-panel-title"><span>SCENE &amp; GRAPH</span><span className="linked-badge">LINKED</span></div>
        <div className="script-inspector-body">
          <div className="scene-number-large"><span>SCENE</span><strong>{String(activeIndex + 1).padStart(2, "0")}</strong></div>
          <label>Scene heading<input value={activeScene.title} onChange={(event) => updateScene(activeScene.id, { title: event.target.value })} /></label>
          <label>Estimated screen time<div className="duration-field"><input type="number" min="1" max="600" value={activeScene.duration || 8} onChange={(event) => updateScene(activeScene.id, { duration: Number(event.target.value) })} /><span>seconds</span></div></label>
          <div className="script-graph-summary"><span><Network size={15} /></span><div><strong>Story Canvas node</strong><small>{outputCount} connected media output{outputCount === 1 ? "" : "s"} · {scenes.length} scenes on path</small></div></div>
          <button className="primary script-canvas-button" onClick={() => openCanvas(activeScene.id)}><Network size={15} /> Open node on canvas</button>
          <div className="scene-order-controls"><button className="tool-btn" disabled={activeIndex <= 0} onClick={() => moveScene(activeScene.id, -1)}>Move earlier</button><button className="tool-btn" disabled={activeIndex >= scenes.length - 1} onClick={() => moveScene(activeScene.id, 1)}>Move later</button></div>
          <div className="script-help"><strong>Keyboard formatting</strong>{SCRIPT_ELEMENT_ORDER.slice(0, 7).map((kind) => <span key={kind}><b>{SCRIPT_ELEMENT_META[kind].shortcut}</b>{SCRIPT_ELEMENT_META[kind].label}</span>)}</div>
          <button className="tool-btn danger script-delete-scene" onClick={() => deleteScene(activeScene.id)}><Trash2 size={14} /> Delete scene node</button>
        </div>
      </aside>
    </div>}
  </section>;
}

function WorkspaceToolbar({ icon, title, detail, actionLabel, action, actions }: { icon: React.ReactNode; title: string; detail: string; actionLabel?: string; action?: () => void; actions?: React.ReactNode }) {
  return <header className="workspace-toolbar"><span className="workspace-toolbar-icon">{icon}</span><span><strong>{title}</strong><small>{detail}</small></span><div>{actions}{actionLabel && action ? <button className="primary" onClick={action}><Plus size={14} /> {actionLabel}</button> : null}</div></header>;
}

function WorkspaceEmpty({ title, detail, action }: { title: string; detail: string; action?: () => void }) {
  return <div className="workspace-empty"><span><Sparkles size={24} /></span><strong>{title}</strong><p>{detail}</p>{action ? <button className="primary" onClick={action}><Plus size={14} /> Create item</button> : null}</div>;
}

function PaletteButton({ type, onClick }: { type: NodeType; onClick: () => void }) {
  const meta = TYPE_META[type];
  return <button className="palette-item" onClick={onClick}><span className={`node-icon ${meta.family}`}>{meta.glyph}</span><span><span>{meta.label}</span><span className="tiny">Click to add · auto-connects</span></span></button>;
}

function ConnectionCentre({ connections, activeId, setActiveId, selected, update, test, desktopInfo, showInstallFolder, showDataFolder, copyPath, clearLocalDraft, close }: { connections: Connection[]; activeId: string; setActiveId: (id: string) => void; selected: Connection; update: (id: string, patch: Partial<Connection>) => void; test: (connection: Connection) => void; desktopInfo: DesktopInfo | null; showInstallFolder: () => Promise<boolean> | undefined; showDataFolder: () => Promise<boolean> | undefined; copyPath: (value: string) => Promise<boolean> | undefined; clearLocalDraft: () => Promise<boolean> | undefined; close: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><section className="modal" role="dialog" aria-modal="true" aria-label="AI connection centre">
    <div className="modal-head"><div><h2>Connection centre</h2><p>Connect local or remote generation tools. Credentials remain on this computer.</p></div><button className="close" onClick={close}>×</button></div>
    <div className="connections">
      <nav className="connection-list">{connections.map((connection) => <button key={connection.id} className={`connection-card ${activeId === connection.id ? "active" : ""}`} onClick={() => setActiveId(connection.id)}><span className={`status-dot ${connection.connected ? "live" : ""}`} /><span><b>{connection.name}</b><small>{providerFamily(connection.kind)} · {connection.connected ? "online" : "not tested"}</small></span></button>)}</nav>
      <div className="connection-form"><h3>{selected.name}</h3><p>{selected.kind === "comfyui" ? "Submit API-format workflows to any ComfyUI server. Export a workflow with Developer mode enabled, then paste it below." : selected.kind === "wangp" ? "Connect WanGP or another Wan-compatible queue by configuring its generation and status routes." : `Connect to a ${selected.kind} endpoint through StoryFlow's local server bridge.`}</p>
        <div className="field"><label>Endpoint</label><input className="input" value={selected.endpoint} onChange={(event) => update(selected.id, { endpoint: event.target.value, connected: false })} /></div>
        {selected.kind !== "wangp" && <div className="field"><label>{["comfyui", "automatic1111", "forge"].includes(selected.kind) ? "Checkpoint / model (optional)" : "Model"}</label><input className="input" value={selected.model || ""} onChange={(event) => update(selected.id, { model: event.target.value })} placeholder={selected.kind === "comfyui" ? "Used by {{MODEL}} in the workflow" : "Model name"} /></div>}
        {selected.kind === "openai" && <div className="field"><label>API key (optional for local servers)</label><input className="input" type="password" value={selected.apiKey || ""} onChange={(event) => update(selected.id, { apiKey: event.target.value })} /></div>}
        {selected.kind === "comfyui" && <div className="field"><label>ComfyUI API workflow JSON</label><textarea className="textarea" style={{ minHeight: 200, fontFamily: "var(--font-geist-mono)", fontSize: 8 }} value={selected.workflow || ""} onChange={(event) => update(selected.id, { workflow: event.target.value })} /><div className="workflow-help">Supported tokens: {"{{PROMPT}}"}, {"{{NEGATIVE_PROMPT}}"}, {"{{SEED}}"}, {"{{STEPS}}"}, {"{{WIDTH}}"}, {"{{HEIGHT}}"}, {"{{MODEL}}"}. Replace the sample with a complete workflow exported in API format.</div></div>}
        {selected.kind === "wangp" && <div className="field-row"><div className="field"><label>Generate route</label><input className="input" value={selected.generatePath || ""} onChange={(event) => update(selected.id, { generatePath: event.target.value })} /></div><div className="field"><label>Status route</label><input className="input" value={selected.statusPath || ""} onChange={(event) => update(selected.id, { statusPath: event.target.value })} /></div></div>}
        <div className="test-row"><button className="primary" onClick={() => test(selected)}>Test connection</button><span className={`test-result ${selected.connected ? "ok" : selected.message ? "bad" : ""}`}>{selected.message || "Nothing is contacted until you press Test."}</span></div>
        <div className="workflow-help" style={{ marginTop: 24 }}>For localhost tools, run StoryFlow and the provider on the same computer. The desktop app connects directly to 127.0.0.1; Docker addresses such as host.docker.internal are not needed.</div>
        {desktopInfo && <div className="desktop-data-card"><div><strong>Application &amp; project folders</strong><span>{desktopInfo.name} {desktopInfo.version} · {desktopInfo.author}</span></div><p>The application and your project data are stored separately. Uninstalling removes the application but preserves the project-data folder.</p><div className="folder-path-row"><span><b>Application</b><code>{desktopInfo.installFolder}</code></span><div><button className="tool-btn" onClick={() => { void showInstallFolder(); }}>Open</button><button className="tool-btn" onClick={() => { void copyPath(desktopInfo.installFolder); }}>Copy</button></div></div><div className="folder-path-row"><span><b>Project data</b><code>{desktopInfo.dataFolder}</code></span><div><button className="tool-btn" onClick={() => { void showDataFolder(); }}>Open</button><button className="tool-btn" onClick={() => { void copyPath(desktopInfo.dataFolder); }}>Copy</button></div></div><div className="test-row"><button className="tool-btn danger" onClick={() => { void clearLocalDraft(); }}>Clear local draft…</button></div></div>}
      </div>
    </div>
  </section></div>;
}

function StoryCreator({ mode, setMode, concept, setConcept, connections, provider, setProvider, busy, create, close }: { mode: "idea" | "import" | "blank"; setMode: (mode: "idea" | "import" | "blank") => void; concept: string; setConcept: (value: string) => void; connections: Connection[]; provider: string; setProvider: (value: string) => void; busy: boolean; create: () => void; close: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><section className="modal" style={{ width: "min(680px, 95vw)" }} role="dialog" aria-modal="true" aria-label="Create story">
    <div className="modal-head"><div><h2>Create a story graph</h2><p>AI is optional and used only in the blue-sky idea route.</p></div><button className="close" onClick={close}>×</button></div>
    <div className="connection-form"><div className="tabs" style={{ marginBottom: 20 }}><button className={`tab ${mode === "idea" ? "active" : ""}`} onClick={() => setMode("idea")}>AI from idea</button><button className={`tab ${mode === "import" ? "active" : ""}`} onClick={() => setMode("import")}>Import locally</button><button className={`tab ${mode === "blank" ? "active" : ""}`} onClick={() => setMode("blank")}>Blank canvas</button></div>
      {mode === "idea" && <><div className="field"><label>Blue-sky concept</label><textarea className="textarea" style={{ minHeight: 130 }} placeholder="A radio operator receives tomorrow's emergency broadcast…" value={concept} onChange={(event) => setConcept(event.target.value)} /></div><div className="field"><label>Story AI provider</label><select className="select" value={provider} onChange={(event) => setProvider(event.target.value)}>{connections.filter((item) => providerFamily(item.kind) === "story").map((item) => <option key={item.id} value={item.id}>{item.connected ? "● " : "○ "}{item.name}</option>)}</select></div><div className="workflow-help">This is the only story-writing action that calls AI. Once generated, the graph is ordinary editable local data.</div></>}
      {mode === "import" && <><div className="field"><label>Story or screenplay</label><textarea className="textarea" style={{ minHeight: 210 }} placeholder={"INT. RADIO STATION — NIGHT\nMara leans toward the receiver…"} value={concept} onChange={(event) => setConcept(event.target.value)} /></div><div className="workflow-help">Scene headings and paragraphs are parsed deterministically. Your wording is preserved and no AI service receives the text.</div></>}
      {mode === "blank" && <div className="workflow-help" style={{ minHeight: 110, display: "grid", placeItems: "center", textAlign: "center" }}>Creates one editable Story Idea node. Add and connect every other node manually. No AI call is made.</div>}
      <button className="primary" style={{ width: "100%", minHeight: 42, marginTop: 18 }} onClick={create} disabled={busy}>{busy ? "Building graph…" : mode === "idea" ? "Generate story graph" : mode === "import" ? "Parse into nodes" : "Open blank canvas"}</button>
    </div>
  </section></div>;
}

function DiagnosticsCentre({ report, busy, refresh, copy, exportReport, close }: { report: DiagnosticReport | null; busy: boolean; refresh: () => Promise<DiagnosticReport>; copy: () => Promise<void>; exportReport: () => Promise<void>; close: () => void }) {
  const renderer = (report?.renderer || {}) as Record<string, unknown>;
  const interactions = (renderer.interactions || {}) as Record<string, unknown>;
  const interfaceState = (renderer.interface || {}) as Record<string, unknown>;
  const storage = (renderer.storage || {}) as Record<string, unknown>;
  const hydrated = renderer.hydrated === true;
  const buttonCount = Number(interfaceState.buttons ?? renderer.buttons ?? 0);
  const interactionTotal = Number(interactions.count || 0);
  const fixedLayers = Array.isArray(interfaceState.fullScreenFixedLayers) ? interfaceState.fullScreenFixedLayers.length : 0;
  const workspaceCount = Number(interfaceState.workspaceCount || 0);

  const checks = [
    { label: "Interactive renderer", ok: hydrated, detail: hydrated ? "Attached" : "Not attached" },
    { label: "Clickable controls", ok: buttonCount > 0, detail: `${buttonCount} buttons detected` },
    { label: "React event path", ok: interactionTotal > 0, detail: `${interactionTotal} interactions recorded` },
    { label: "Local project storage", ok: storage.available !== false, detail: storage.available === false ? String(storage.error || "Unavailable") : "Read/write test passed" },
    { label: "Blocking overlay scan", ok: fixedLayers <= 1, detail: fixedLayers ? `${fixedLayers} full-screen layer${fixedLayers === 1 ? "" : "s"} detected` : "No blocking layer detected" },
    { label: "Production workspaces", ok: workspaceCount >= 8, detail: `${workspaceCount} workspace modules registered` },
  ];

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><section className="modal diagnostics-modal" role="dialog" aria-modal="true" aria-label="Diagnostics centre">
    <div className="modal-head"><div><h2>Diagnostics centre</h2><p>Inspect interaction health and export a privacy-conscious report for repair.</p></div><button className="close" onClick={close}>×</button></div>
    <div className="diagnostics-body">
      <div className="diagnostic-summary">
        <div className={`diagnostic-hero ${hydrated ? "ok" : "bad"}`}><span><Activity size={22} /></span><div><strong>{hydrated ? "Interaction system attached" : "Interaction system needs attention"}</strong><small>{String(interactions.last || renderer.lastClick || "Waiting for an interaction")}</small></div></div>
        <div className="diagnostic-checks">
          {checks.map((check) => <div className="diagnostic-check" key={check.label}><span className={`check-pip ${check.ok ? "ok" : "bad"}`}>{check.ok ? "✓" : "!"}</span><span><strong>{check.label}</strong><small>{check.detail}</small></span></div>)}
        </div>
        <div className="workflow-help">Diagnostics never include API keys or ComfyUI workflow contents. The report contains app/runtime versions, renderer health, provider endpoints, project counts and recent StoryFlow errors.</div>
      </div>
      <div className="diagnostic-report-panel">
        <div className="diagnostic-report-head"><span><strong>Technical report</strong><small>{report ? String(report.createdAt || "Current session") : "Collecting current state…"}</small></span><button className="tool-btn" onClick={() => { void refresh(); }} disabled={busy}>{busy ? "Checking…" : "Run again"}</button></div>
        <textarea className="textarea diagnostic-output" readOnly value={report ? JSON.stringify(report, null, 2) : "Collecting diagnostics…"} />
        <div className="diagnostic-actions"><button className="tool-btn" onClick={() => { void copy(); }} disabled={!report || busy}><Copy size={14} /> Copy report</button><button className="primary" onClick={() => { void exportReport(); }} disabled={busy}><Save size={14} /> Export report</button></div>
      </div>
    </div>
  </section></div>;
}
