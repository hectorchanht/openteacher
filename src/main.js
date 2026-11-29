import { mount } from 'svelte';
import '@dawn-studio/astryx-svelte/themes/dawn.css';
import './astryx-scope.css';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') });
