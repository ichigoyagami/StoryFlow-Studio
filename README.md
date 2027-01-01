# StoryFlow Studio for Windows

**Version 1.5.2 · Author: Rifat.Echo**

StoryFlow Studio is a local-first Windows desktop application for node-based story planning, continuity-aware prompt compilation, storyboard image generation and video generation. It uses deterministic code for project storage, screenplay import, story graphs, prompt compilation and continuity checks. AI is called only when the creator explicitly requests an image, a video, or a new story from an idea.

## Install the desktop app

Use `StoryFlow-Studio-Installer-1.5.2-r4-x64.zip` on a 64-bit Windows 10 or Windows 11 computer.

1. Extract the entire ZIP.
2. Double-click `StoryFlow-Studio-Setup-1.5.2-r4-x64.exe`.
3. Keep the recommended `C:\Program Files\Rifat.Echo\StoryFlow Studio` location, or use **Browse** to choose another parent folder.
4. Approve the Windows administrator prompt.
5. Finish the installer and launch **StoryFlow Studio**.

Version 1.5.2-r4 returns to the proven 1.4 delivery architecture: a native x64 GUI setup shell, a ZIP application payload and a fixed payload footer. The malformed later launcher declared relocation support without containing a relocation table, so Windows rejected it before setup could start. The r4 launcher uses a consistent fixed-base PE declaration and the build validator rejects that mismatch. All NSIS, command-wrapper, portable and alternate launcher release paths have been removed.

Version 1.2 replaces the desktop renderer with an explicit client application so controls attach reliably instead of depending on server-rendered hydration. It also adds an interaction self-test and exportable diagnostics.

Version 1.3 turns the sidebar into a complete production workspace. Screenplay, Characters, Locations, Media assets and Timeline are now dedicated editable views rather than informational buttons. Continuity and Generation queue also have full-page views, and diagnostics records the active workspace and every registered workspace module.

Version 1.4 replaces the basic screenplay scene forms with a professional paged writing editor. Screenplay elements include scene heading, action, character, parenthetical, dialogue, transition, shot and general text. Tab cycles formatting, Enter creates the appropriate next element, Ctrl+1 through Ctrl+8 apply element styles, and Shift+Enter adds a line inside an element. A scene navigator, graph inspector, Fountain export and Print/PDF output are included. Every screenplay scene is the same persistent object as its Story Canvas scene node, so edits, ordering, duration, selection and connected media remain synchronised in both directions.

Version 1.5 adds persistent Standard and Dark themes, mouse-drag canvas panning, cursor-centred wheel zoom, and saved canvas view position. It also makes the application folder and project-data folder visible inside Connection centre and adds native menu commands to open both. Setup now asks where to install, confirms both paths, and creates Start Menu shortcuts for opening each folder.

Version 1.5.1 restores prominent Rifat.Echo authorship, installs automatically to `C:\Program Files\Rifat.Echo\StoryFlow Studio`, and replaces the script-based removal route with a native `Uninstall StoryFlow Studio.exe` registered in Windows Installed apps.

Version 1.5.2 restores the standard installation-folder page: Program Files remains the recommended default, while **Browse** lets the user choose another drive or parent folder. The native uninstaller verifies and removes the actual registered custom location. The installer launcher is rebuilt without the private Windows CRT dependency that prevented it from starting on some PCs.

## Production workspaces

- **Story canvas** — build and connect the narrative graph; drag empty space to pan and use the mouse wheel to zoom.
- **Screenplay** — write in a paged professional editor with screenplay formatting, keyboard shortcuts, scene navigation, Fountain export and direct Story Canvas linking.
- **Characters** — maintain editable character identity and continuity bibles.
- **Locations** — maintain reusable environment and world bibles.
- **Media assets** — generate, review and approve image, video and audio nodes.
- **Timeline** — view scene duration and approved media on the selected story path.
- **Continuity** — inspect deterministic character and location context checks.
- **Generation queue** — monitor local image and video jobs.

All workspace edits use the same autosaved project data and remain available after reopening StoryFlow.

The installer creates Start Menu entries under **Rifat.Echo**, a normal Windows uninstall entry, and a Desktop shortcut. Docker and Node.js are not required to run the installed application.

The app starts its private local service automatically. Do not open `localhost:3000`; launch StoryFlow Studio from the Start Menu or Desktop shortcut.

## Diagnostics and interaction recovery

If a control ever stops responding, open **Help → Diagnostics centre** (or press **F12**). You can also select **Diagnostics** in the left sidebar while the interface is responsive.

- **Run self-test** checks that the renderer is attached and records click activity.
- **Export report** saves a JSON report containing app/runtime versions, renderer health, recent app events and a redacted UI snapshot.
- **Help → Save diagnostic report** remains available from the native Windows menu even if the interface itself is not responding.

Attach the exported JSON file when reporting a problem. API keys and full provider workflow contents are excluded from the report.

## Move a project from the old Docker version

Do this before removing the old version:

1. Start the old Docker version and open `http://localhost:3000`.
2. Press **Export** and keep the downloaded `storyflow-project.json` file.
3. Close the old browser tab.
4. Install and open the desktop edition.
5. Press **Open** and select the exported JSON file.
6. Test each provider connection again. API keys are intentionally excluded from portable project files.
7. Press **Save as** to save the project as a `.storyflow` file.

## Connect local AI tools

Open **Connection centre** in StoryFlow. Desktop connections use normal local addresses:

| Purpose | Provider | Default desktop endpoint |
| --- | --- | --- |
| Images and video | ComfyUI | `http://127.0.0.1:8188` |
| Images | Automatic1111 Stable Diffusion WebUI | `http://127.0.0.1:7860` |
| Images | Forge | `http://127.0.0.1:7860` |
| Story from an idea only | Ollama | `http://127.0.0.1:11434` |
| Story from an idea only | LM Studio/OpenAI-compatible | `http://127.0.0.1:1234/v1` |
| Video | WanGP or compatible queue | `http://127.0.0.1:7861` |

Do not use `host.docker.internal` in the desktop edition. That address was required only when StoryFlow itself ran inside Docker.

### ComfyUI workflow

StoryFlow submits ComfyUI API-format workflows for both image and video nodes. Workflow tokens include `{{PROMPT}}`, `{{NEGATIVE_PROMPT}}`, `{{SEED}}`, `{{WIDTH}}`, `{{HEIGHT}}`, `{{STEPS}}`, `{{DURATION}}`, `{{FPS}}` and `{{FRAMES}}`. Completed images, videos, GIFs and audio files are resolved from ComfyUI history.

The optional Spectrum MiniMax H3 custom node can remain installed inside ComfyUI for compatible MiniMax H3 video/audio workflows. StoryFlow communicates only through ComfyUI's API and does not bundle ComfyUI, Python, model weights or custom nodes in the Windows installer.

1. Start ComfyUI.
2. Build and test the image or video workflow in ComfyUI.
3. Enable Developer mode and export the workflow in **API format**.
4. Paste the complete workflow JSON into the ComfyUI connection in StoryFlow.
5. Replace relevant workflow values with these supported tokens:

   - `{{PROMPT}}`
   - `{{NEGATIVE_PROMPT}}`
   - `{{SEED}}`
   - `{{STEPS}}`
   - `{{WIDTH}}`
   - `{{HEIGHT}}`
   - `{{MODEL}}`

6. Press **Test connection**.

The included workflow text is a token example, not a complete runnable workflow. ComfyUI node IDs and checkpoint loaders differ between installations.

## Clean up the old Docker version safely

After exporting and opening your old project in the desktop edition:

1. Start Docker Desktop.
2. Double-click `CLEAN-UP-OLD-DOCKER.cmd` in this package.
3. Confirm that the displayed old folder is:

   ```text
   I:\StoryFlow_Studio_Standalone_Rifat_Echo
   ```

4. Type `CLEAN` when prompted.

The cleanup utility removes only the Docker Compose container belonging to that StoryFlow folder. It does not delete the folder, ComfyUI, Stable Diffusion, WanGP, Ollama, models, generated media, or other Docker projects.

To remove StoryFlow's locally built Docker image as well, run this in PowerShell:

```powershell
PowerShell -ExecutionPolicy Bypass -File ".\tools\Cleanup-Old-Docker-Version.ps1" -RemoveBuiltImage
```

After confirming the desktop app and imported project work correctly, you may manually delete the old folder:

```text
I:\StoryFlow_Studio_Standalone_Rifat_Echo
```

## Desktop app data and complete removal

Autosaved drafts, connection settings and window settings live in:

```text
%APPDATA%\Rifat.Echo\StoryFlow Studio
```

The Windows uninstaller preserves this folder so reinstalling or upgrading does not erase projects unexpectedly.

- To see both locations: **Connection centre → Application & project folders** or use **Help → Open installation folder / Open project data folder**.
- To clear the autosaved graph, provider settings and job history: **Clear local draft…**.
- For complete removal: first export anything needed, uninstall StoryFlow Studio from Windows Settings, then delete `%APPDATA%\Rifat.Echo\StoryFlow Studio` manually.

Clearing StoryFlow data does not uninstall or alter ComfyUI, Stable Diffusion, Forge, WanGP, Ollama, models or generated media.

## Build the Windows installer from source

This section is for development. A normal user should use the Setup `.exe`.

Requirements:

- Windows 10 or Windows 11, 64-bit
- Node.js 22 or later
- Internet access during the first dependency installation

Double-click:

```text
BUILD-WINDOWS-INSTALLER.cmd
```

The finished installer will be placed in:

```text
release\StoryFlow-Studio-Setup-1.5.2-r4-x64.exe
```

Equivalent terminal commands:

```powershell
npm ci
npm run desktop:unpacked
BUILD-WINDOWS-INSTALLER.cmd
```

## Developer checks

```powershell
npm run build
npm run test
npm run lint
node --check desktop/main.mjs
node --check desktop/preload.cjs
```

## Data and AI boundary

- Project drafts and provider settings are stored locally on the Windows account.
- Portable project files omit API keys.
- Imported stories are parsed locally and are not sent to an AI service.
- Manual story graphs do not call AI.
- AI is used only for image generation, video generation, and the explicit **AI from idea** story route.
- ComfyUI, Stable Diffusion, Forge, WanGP, Ollama and model weights retain their own licences.

Application source and branding: Copyright © 2026 Rifat.Echo. All rights reserved.
