require('esbuild').buildSync({
  entryPoints: ['ui.jsx'],
  bundle: true,
  minify: true,
  outfile: 'dist/app.js',
})
