import React from "react";
import { createRoot } from "react-dom/client";
import StoryFlowApp from "../app/storyflow-app";
import "../app/globals.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("StoryFlow renderer root was not found.");
}

window.addEventListener("error", (event) => {
  void window.storyflowDesktop?.logEvent({
    level: "error",
    source: "renderer",
    message: event.message || "Uncaught renderer error",
    detail: `${event.filename || "unknown"}:${event.lineno || 0}:${event.colno || 0}`,
  });
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason instanceof Error ? `${event.reason.message}\n${event.reason.stack || ""}` : String(event.reason);
  void window.storyflowDesktop?.logEvent({ level: "error", source: "renderer", message: "Unhandled promise rejection", detail: reason });
});

document.documentElement.dataset.storyflowBootstrap = "started";
createRoot(root).render(
  <React.StrictMode>
    <StoryFlowApp />
  </React.StrictMode>,
);
