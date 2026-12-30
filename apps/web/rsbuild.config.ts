import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_HOST_MODULE_IDS } from '@molcrafts/molab-plugin/externals';
import { defineConfig, rspack } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { RsdoctorRspackPlugin } from '@rsdoctor/rspack-plugin';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const useRsdoctor = process.env.RSDOCTOR === 'true';

/**
 * A sibling molpy WASM build (`molwasm/pkg`) wins when present so an
 * unreleased parser can be tried locally. CI resolves the published
 * `@molcrafts/molwasm` package.
 */
const resolveMolwasm = (): string => {
  const local = path.resolve(__dirname, '../../../molpy/molwasm/pkg');
  if (existsSync(path.join(local, 'package.json'))) {
    return local;
  }
  return path.dirname(createRequire(import.meta.url).resolve('@molcrafts/molwasm/package.json'));
};

// Docs: https://rsbuild.rs/config/
export default defineConfig(({ command }) => {
  const browserTest = process.env.MOLAB_BROWSER_TEST === 'true';
  const useMock = browserTest || (command === 'dev' && process.env.MOLAB_USE_MOCK === 'true');

  return {
    plugins: [pluginReact()],
    output: {
      ...(command === 'build' && { assetPrefix: './' }),
      ...(browserTest && { distPath: { root: 'tmp/browser-build' } }),
      copy: [
        {
          from: path.dirname(createRequire(import.meta.url).resolve('monaco-editor')),
          to: 'monaco/vs',
        },
        ...(useMock ? [{
          from: path.join(__dirname, 'mocks/plugins/example.tsx'),
          to: 'api/plugins/example/index.js',
          info: { minimized: true },
          async transform(_input: Buffer, filename: string) {
            const result = await build({
              entryPoints: [filename],
              bundle: true,
              external: [...PLUGIN_HOST_MODULE_IDS],
              format: 'esm',
              jsx: 'automatic',
              minify: true,
              write: false,
            });
            return result.outputFiles[0].text;
          },
        }] : []),
      ],
    },
    // The browser tab names the product (L15); the login page sets its own.
    html: { title: 'molab', tags: [{ tag: 'base', attrs: { href: '/' }, head: true, append: false }] },
    dev: {
      // Compiling dynamic imports on demand rewrites module ids while the
      // first page is still loading Project Overview and the project tree.
      // The in-flight require then calls a factory that is no longer there.
      lazyCompilation: false,
    },
    resolve: {
      alias: {
        '@molcrafts/molwasm': resolveMolwasm(),
        react: path.resolve(__dirname, '../../node_modules/react'),
        'react-dom': path.resolve(__dirname, '../../node_modules/react-dom'),
        '@schemas': path.resolve(__dirname, '../../src/molab/schemas'),
        '@molcrafts/molab-plugin/testing': path.resolve(__dirname, '../plugin/src/testing.ts'),
        '@molcrafts/molab-plugin/externals': path.resolve(__dirname, '../plugin/src/externals.ts'),
        '@molcrafts/molab-plugin': path.resolve(__dirname, '../plugin/src'),
      },
    },
    tools: {
      // flowgram's free-layout-editor uses inversify DI, which relies on legacy
      // (stage-2) decorators + emitted decorator metadata at runtime. Enable the
      // SWC transforms so the canvas core's DI wiring resolves in the bundle.
      swc: {
        jsc: {
          parser: {
            syntax: 'typescript',
            tsx: true,
            decorators: true,
          },
          transform: {
            legacyDecorator: true,
            decoratorMetadata: true,
          },
        },
      },
      rspack: {
        // ``@molcrafts/molwasm`` is a wasm-pack *bundler*-target package: its JS
        // does ``import * as wasm from "./molrs_bg.wasm"``. Without WebAssembly
        // module support rspack leaves that import undefined, so molvis-core's
        // ``Frame.frame_new`` is missing and trajectory rendering crashes.
        experiments: { asyncWebAssembly: true },
        plugins: [
          // A second HTML mount uses the very same entry and hashed chunks.
          ...(command === 'build' ? [new rspack.HtmlRspackPlugin({
            filename: 'mounted.html',
            templateContent: '<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="/molab/"><meta name="viewport" content="width=device-width, initial-scale=1"><title>molab</title></head><body><div id="root"></div></body></html>',
          })] : []),
          ...(useRsdoctor
            ? [
                new RsdoctorRspackPlugin({
                  disableClientServer: true,
                  output: {
      ...(command === 'build' && { assetPrefix: './' }),
                    mode: 'brief',
                    options: { type: ['json'] },
                  },
                }),
              ]
            : []),
        ],
      },
    },
    splitChunks: {
      cacheGroups: {
        markdown: {
          test: /[\\/]node_modules[\\/](?:katex|rehype-katex|remark-math|remark-gfm|react-markdown|micromark|mdast-|hast-|unified|vfile|property-information)[\\/]/,
          name: 'lib-markdown',
          chunks: 'async',
          priority: 30,
        },
        molrs: {
          test: /[\\/](?:node_modules[\\/]@molcrafts[\\/]molwasm|molpy[\\/]molwasm)[\\/]/,
          name: 'lib-molrs',
          chunks: 'async',
          priority: 30,
        },
        babylon: {
          test: /[\\/]node_modules[\\/]@babylonjs[\\/]/,
          name: 'lib-babylon',
          chunks: 'async',
          priority: 30,
        },
        vega: {
          test: /[\\/]node_modules[\\/](?:vega|vega-lite|vega-embed)[\\/]/,
          name: 'lib-vega',
          chunks: 'async',
          priority: 20,
        },
        flowgram: {
          test: /[\\/]node_modules[\\/]@flowgram\.ai[\\/]/,
          name: 'lib-flowgram',
          chunks: 'async',
          priority: 20,
        },
        milkdown: {
          test: /[\\/]node_modules[\\/](?:@milkdown|prosemirror-)[\\/]/,
          name: 'lib-milkdown',
          chunks: 'async',
          priority: 20,
        },
        monaco: {
          test: /[\\/]node_modules[\\/](?:monaco-editor|@monaco-editor)[\\/]/,
          name: 'lib-monaco',
          chunks: 'async',
          priority: 20,
        },
      },
    },
    source: {
      define: {
        __USE_MOCK__: useMock,
      },
    },
    server: {
      // The engine and texlive-basic are a one-time local download (~125 MB,
      // AGPL). Dev serves them; the production bundle does not copy them
      // into the wheel.
      publicDir: {
        ignore: ["busytex/**"],
      },
      // Mock mode is self-contained. Leaving the Python proxy enabled there
      // turns any intentionally unimplemented fixture into a noisy HPM
      // connection error when no backend is running.
      proxy: useMock
        ? {}
        : {
            // API target for `npm run dev:api` / `molab serve --dev`.
            // Prefer MOLAB_API_PORT (set by the Python CLI); do not pass
            // --api-port on the rsbuild argv — CAC rejects unknown options.
            '/api': {
              target: `http://localhost:${process.env.MOLAB_API_PORT || '8000'}`,
              changeOrigin: true,
              // Soft remote (503 needs_auth) is a normal JSON body — do not
              // log HPM connection errors for closed idle sockets.
              onError(err, _req, res) {
                // Only surface real proxy death; ignore ECONNRESET/EPIPE noise.
                const code = (err as NodeJS.ErrnoException)?.code;
                if (code === "ECONNRESET" || code === "EPIPE" || code === "ECONNREFUSED") {
                  if (res && !res.headersSent) {
                    res.writeHead(503, { "Content-Type": "application/json" });
                    res.end(JSON.stringify({ error: { code: "BACKEND", message: "offline" } }));
                  }
                  return;
                }
                console.warn("[proxy]", code || err.message);
              },
            },
          },
    },
  };
});
