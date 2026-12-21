require('esbuild').buildSync({
  entryPoints: ['src/ui/ui.jsx'],
  bundle: true,
  minify: true,
  outfile: 'dist/app.js',
})
