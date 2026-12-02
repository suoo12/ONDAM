import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
    // 내 컴퓨터에서 볼 때 (npm run dev)
    server: {
        host: true,
        port: 5173,
        open: true,
        strictPort: true
    },

    // 배포용으로 만들 때 (npm run build): 모든 페이지를 챙기도록
    // 새 페이지(html)를 만들면 여기에도 한 줄 추가해 주세요.
    build: {
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'index.html'),
                story: resolve(__dirname, 'story.html'),
                make: resolve(__dirname, 'make.html'),
                browse: resolve(__dirname, 'browse.html'),
                gallery: resolve(__dirname, 'gallery.html'),
                records: resolve(__dirname, 'records.html')
            }
        }
    }
});