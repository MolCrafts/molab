import { build } from 'esbuild'

await build({
  entryPoints: ['client/panel.jsx'], outfile: 'lib/client.js', bundle: true,
  loader: { '.css': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  format: 'cjs', platform: 'browser', external: ['react'], jsxFactory: 'React.createElement',
  banner: { js: 'window.__ModuleLoader__.load({ id: "@molcrafts/molab-dsh", factory(require) { const module = { exports: {} };' },
  footer: { js: 'return module.exports; } });' },
})
