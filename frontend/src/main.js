import { createApp } from 'vue'
import App from './App.vue'
import './assets/styles.css'
import { applyTheme, getSavedTheme } from './utils/themes'

applyTheme(getSavedTheme())

createApp(App).mount('#app')
