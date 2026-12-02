import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

await build({
  entryPoints: ['client/panel.jsx'],
  outfile: 'lib/client.js',
  bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  loader: { '.css': 'text', '.png': 'dataurl' },
  format: 'cjs',
  platform: 'browser',
  plugins: [
    {
      name: 'host-react',
      setup(build) {
        build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', external: true }))
      },
    },
  ],
  jsx: 'automatic',
  alias: {
    'react/jsx-runtime': fileURLToPath(import.meta.resolve('react/jsx-runtime')),
    '@fluentui/react-components': fileURLToPath(import.meta.resolve('@fluentui/react-components')),
  },
  banner: {
    js: 'window.__ModuleLoader__.load({ id: "@molcrafts/molab-dsh", factory(require) { const module = { exports: {} };',
  },
  footer: { js: 'return module.exports; } });' },
})
