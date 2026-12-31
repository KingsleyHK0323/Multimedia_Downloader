// OpenAI-Codex: mount the isolated desktop preview.
import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";
const target = document.getElementById("app");
if (!target) throw new Error("Preview mount point is missing.");
mount(App, { target });
