import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        host_monitor: resolve(__dirname, 'host_monitor.html'),
        player: resolve(__dirname, 'player.html'),
        host_play: resolve(__dirname, 'host_play.html')
      }
    }
  },
  server: {
    port: 5173,
    open: true
  }
});
