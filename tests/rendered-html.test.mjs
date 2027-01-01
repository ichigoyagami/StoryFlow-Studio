import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;

test("renders development preview metadata", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  assert.match(await response.text(), developmentPreviewMeta);
});

test("build includes the complete StoryFlow visual system", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const assetDirectory = path.resolve(testDirectory, "../dist/client/assets");
  const cssFile = (await readdir(assetDirectory)).find((name) => name.endsWith(".css"));
  assert.ok(cssFile, "The client build must contain a stylesheet.");
  const css = await readFile(path.join(assetDirectory, cssFile), "utf8");
  assert.match(css, /\.app-sidebar\b/);
  assert.match(css, /\.flow-node\b/);
  assert.match(css, /--purple:/);
});

test("desktop production server returns its stylesheet", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const outDir = path.resolve(testDirectory, "../dist");
  const { startProdServer } = await import("../node_modules/vinext/dist/server/prod-server.js");
  const started = await startProdServer({ port: 0, host: "127.0.0.1", outDir, noCompression: true });
  try {
    const origin = `http://127.0.0.1:${started.port}`;
    const htmlResponse = await fetch(`${origin}/`, { headers: { accept: "text/html" } });
    assert.equal(htmlResponse.status, 200);
    const html = await htmlResponse.text();
    const cssHref = html.match(/href=["']([^"']+\.css)["']/)?.[1];
    assert.ok(cssHref, "Rendered HTML must reference its stylesheet.");
    const cssResponse = await fetch(new URL(cssHref, origin));
    assert.equal(cssResponse.status, 200);
    assert.match(cssResponse.headers.get("content-type") ?? "", /^text\/css\b/i);
    assert.match(await cssResponse.text(), /\.studio\b/);
  } finally {
    await new Promise((resolve) => started.server.close(resolve));
  }
});

test("desktop renderer ships an explicit interactive client entry", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const desktopDirectory = path.resolve(testDirectory, "../dist-desktop");
  const html = await readFile(path.join(desktopDirectory, "index.html"), "utf8");
  const scriptPath = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+\.js)["']/i)?.[1];
  assert.ok(scriptPath, "The desktop shell must load an explicit JavaScript module.");
  const script = await readFile(path.join(desktopDirectory, scriptPath.replace(/^\//, "")), "utf8");
  assert.match(script, /storyflowHydrated/);
  assert.match(script, /Diagnostics centre/);
});

test("desktop runtime includes independent interaction recovery", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const mainProcess = await readFile(path.resolve(testDirectory, "../desktop/main.mjs"), "utf8");
  const preload = await readFile(path.resolve(testDirectory, "../desktop/preload.cjs"), "utf8");
  assert.match(mainProcess, /Run interaction self-test/);
  assert.match(mainProcess, /Save diagnostic report/);
  assert.match(mainProcess, /desktop-spa-v5-themes-pan-zoom/);
  assert.match(mainProcess, /storyflow:show-install-folder/);
  assert.match(preload, /storyflowLastClick/);
  assert.match(preload, /showInstallFolder/);
});

test("desktop renderer includes every production workspace", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const desktopDirectory = path.resolve(testDirectory, "../dist-desktop");
  const html = await readFile(path.join(desktopDirectory, "index.html"), "utf8");
  const scriptPath = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+\.js)["']/i)?.[1];
  assert.ok(scriptPath, "The desktop shell must load its workspace bundle.");
  const script = await readFile(path.join(desktopDirectory, scriptPath.replace(/^\//, "")), "utf8");
  for (const label of ["Professional screenplay editor", "Character bible", "Location bible", "Media asset library", "Production timeline"]) {
    assert.match(script, new RegExp(label), `${label} must be present in the packaged renderer.`);
  }
  const cssPath = html.match(/<link[^>]+href=["']([^"']+\.css)["']/i)?.[1];
  assert.ok(cssPath, "The workspace bundle must include CSS.");
  const css = await readFile(path.join(desktopDirectory, cssPath.replace(/^\//, "")), "utf8");
  for (const selector of [".screenplay-studio", ".script-page", ".screenplay-dialogue", ".bible-grid", ".media-grid", ".timeline-page"]) {
    assert.match(css, new RegExp(selector.replace(".", "\\.")), `${selector} must be styled.`);
  }
  assert.match(css, /data-theme=.?dark/);
  assert.match(script, /Application & project folders/);
  assert.match(script, /Drag empty space to pan/);
  assert.match(script, /Author & creator/);
  assert.match(script, /Rifat\.Echo/);
});

test("native x64 setup permits folder choice and registers its uninstaller", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const installerDirectory = path.resolve(testDirectory, "../windows-installer");
  const source = await readFile(path.join(installerDirectory, "StoryFlowSetup.c"), "utf8");
  const manifest = await readFile(path.join(installerDirectory, "StoryFlowSetup.manifest"), "utf8");
  const validator = await readFile(path.resolve(testDirectory, "../scripts/validate-windows-installer.mjs"), "utf8");
  assert.match(source, /choose_install_directory/);
  assert.match(source, /Browse\.\.\./);
  assert.match(source, /CSIDL_PROGRAM_FILES/);
  assert.match(source, /Rifat\.Echo\\\\StoryFlow Studio/);
  assert.match(manifest, /processorArchitecture="amd64"/);
  assert.match(manifest, /requireAdministrator/);
  assert.match(source, /UninstallString/);
  assert.match(source, /\/uninstall/);
  assert.match(source, /Rifat\.Echo/);
  assert.match(source, /CSIDL_APPDATA/);
  assert.match(source, /RegDeleteTreeW/);
  assert.match(validator, /ASLR flags are set but the relocation section is missing/);
});
