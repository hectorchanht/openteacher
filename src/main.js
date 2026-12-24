import { mount } from 'svelte';
import '@dawn-studio/astryx-svelte/themes/dawn.css';
import './astryx-scope.css';
import './app.css';
import App from './App.svelte';

const target = document.getElementById('app');
target.replaceChildren();
mount(App, { target });
