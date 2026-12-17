import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from 'node:url';
import { sourceNotice } from './scripts/source.ts'
import { devTranslation } from './scripts/vite-translation.ts';

export default defineConfig(({ mode }) => ({
  publicDir: mode === 'moderation' ? false : 'public',
  server: {
    host: "localhost",
    port: 5500,
    // 预热常用文件
    warmup: {
      clientFiles: [
        './src/react/SearchPage.tsx',
        './src/react/*.tsx',
      ],
    },
  },

  plugins: [
    {
      name: 'prismjs-esm-fix',
      transform(code, id) {
        if (id.includes('prismjs/components/') && !id.includes('prism-core')) {
          return {
            code: `import Prism from 'prismjs/components/prism-core';\n${code}`,
            map: null,
          }
        }
      },
    },
    sourceNotice(),
    devTranslation(),
    react(),
    tailwindcss(),
  ],

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },

  // 构建优化
  build: {
    target: ['chrome124', 'firefox128', 'safari17.4'],
    outDir: mode === 'moderation' ? 'workers/presence/dist' : 'dist',
    cssCodeSplit: true,
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    // 禁止字体 base64 内联：保留 fontsource 的 unicode-range 子集策略，
    // 浏览器按需下载用到的子集而不是把全部字体 base64 进 CSS
    assetsInlineLimit: (filePath) => {
      if (/\.(woff2?|eot|ttf|otf)$/i.test(filePath)) {
        return false
      }
      return undefined
    },
    rolldownOptions: {
      input: mode === 'moderation' ? 'chat-admin.html' : 'index.html',
      output: {
        assetFileNames: (assetInfo) => {
          const name = assetInfo.name || '';
          if (/\.(woff2?|eot|ttf|otf)$/i.test(name)) {
            return 'fonts/[name]-[hash][extname]';
          }
          if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(name)) {
            return 'images/[name]-[hash][extname]';
          }
          if (/\.css$/i.test(name)) {
            return 'css/[name]-[hash][extname]';
          }
          return 'assets/[name]-[hash][extname]';
        },
        entryFileNames: 'js/[name]-[hash].js',
        chunkFileNames: 'js/[name]-[hash].js',
        manualChunks: (id) => {
          if (id.includes('node_modules')) {
            if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) {
              return 'react-core';
            }
            if (id.includes('/@cloudflare/kumo/') || id.includes('/@base-ui/') || id.includes('/@phosphor-icons/')) {
              return undefined;
            }
            // 图表只在打开统计面板时加载，避免并入首页的 vendor。
            if (/\/node_modules\/(?:recharts|victory-vendor|d3-[^/]+|react-redux|redux(?:-thunk)?|@reduxjs|immer|decimal\.js-light|es-toolkit|internmap)\//.test(id)) {
              return undefined;
            }
            if (id.includes('/artalk/')) {
              return 'artalk';
            }
            if (id.includes('/prismjs/')) {
              return 'editor';
            }
            return 'vendor';
          }
        },
      },
    },
  },

  // 依赖优化
  optimizeDeps: {
    include: [
      'react',
      'react-dom/client',
      '@phosphor-icons/react',
    ],
    exclude: ['artalk'],
  },

  // CSS 配置
  css: {
    devSourcemap: true,
  },
}));
