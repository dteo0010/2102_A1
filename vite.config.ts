import pluginChecker from "vite-plugin-checker";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [pluginChecker({ typescript: true, overlay: false })],
    test: {
        environment: "jsdom",
    },
});
 