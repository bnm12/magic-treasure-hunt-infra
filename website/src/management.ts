import { createApp } from "vue";
import ManagementApp from "./ManagementApp.vue";
import "./style.css";
import { i18n } from "./i18n";
import { createNfcStore, NFC_STORE_KEY } from "./composables/useNfc";
import { registerServiceWorker } from "./composables/usePwa";

registerServiceWorker();

const app = createApp(ManagementApp);
app.use(i18n);
app.provide(NFC_STORE_KEY, createNfcStore());
app.mount("#app");
