// OpenAI-Codex: mount the localized website shell.
import { mount } from 'svelte';
import App from './App.svelte';
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/league-spartan/wght.css';
import './styles.css';
import './preview-frame.css';

mount(App, { target: document.getElementById('app')! });
