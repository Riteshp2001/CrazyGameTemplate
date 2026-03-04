/**
 * build.js — Dynamic Production Bundler
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const JS_DIR  = 'js';
const CSS_DIR = 'css';

const OUT_DIR  = 'dist';
const OUT_FILE = path.join(OUT_DIR, 'index.html');

function getJSFiles() {
  const files = fs.readdirSync(JS_DIR)
    .filter(f => f.endsWith('.js'))
    .sort();

  const sdk  = files.includes('sdk.js')  ? ['sdk.js']  : [];
  const main = files.includes('main.js') ? ['main.js'] : [];

  const middle = files.filter(f => f !== 'sdk.js' && f !== 'main.js');

  return [
    ...sdk,
    ...middle,
    ...main
  ].map(f => path.join(JS_DIR, f));
}

function getCSSFiles() {
  if (!fs.existsSync(CSS_DIR)) return [];
  return fs.readdirSync(CSS_DIR)
    .filter(f => f.endsWith('.css'))
    .sort()
    .map(f => path.join(CSS_DIR, f));
}

async function build() {

  console.log('\n🔨 SURVIVE 60s — Dynamic Production Build\n');

  let terser, lightningcss, htmlMinifier;

  try {
    terser       = require('terser');
    lightningcss = require('lightningcss');
    htmlMinifier = require('html-minifier-terser');
  } catch {
    console.error('❌ Missing dependencies. Run: npm install');
    process.exit(1);
  }

  const JS_FILES  = getJSFiles();
  const CSS_FILES = getCSSFiles();

  /* ───────── JS BUNDLE ───────── */

  console.log('📦 Bundling JS dynamically…');

  let rawJS = '';

  for (const file of JS_FILES) {
    const src = fs.readFileSync(file, 'utf8');
    rawJS += `\n/* ${file} */\n` + src;
    console.log(`   ✓ ${file}`);
  }

  console.log('\n⚡ Minifying JS…');

  const { code:minJS } = await terser.minify(rawJS,{
    compress:{
      passes:3,
      pure_getters:true,
      unsafe_math:true,
      unsafe_methods:true
    },
    mangle:{
      toplevel:false
    },
    format:{
      comments:false
    }
  });

  /* ───────── CSS BUNDLE ───────── */

  console.log('\n🎨 Bundling CSS dynamically…');

  let rawCSS = '';

  for (const file of CSS_FILES) {
    const src = fs.readFileSync(file,'utf8');
    rawCSS += `\n/* ${file} */\n` + src;
    console.log(`   ✓ ${file}`);
  }

  let minCSS = '';

  if (rawCSS.trim()) {
    const { code:minCSSBuf } = lightningcss.transform({
      filename:'bundle.css',
      code:Buffer.from(rawCSS),
      minify:true,
      sourceMap:false,
      targets: lightningcss.browserslistToTargets([
        'Chrome >= 90',
        'Edge >= 90',
        'Firefox >= 88',
        'Safari >= 14'
      ])
    });
    minCSS = minCSSBuf.toString('utf8');
  } else {
    console.log('   (no CSS files found — skipping)');
  }

  /* ───────── HTML ASSEMBLY ───────── */

  console.log('\n🏗 Assembling HTML…');

  let html = fs.readFileSync('index.html','utf8');

  /* remove css links */
  html = html.replace(/<link[^>]*href="css\/.*?\.css"[^>]*>/g,'');

  /* remove js scripts */
  html = html.replace(/<script[^>]*src="js\/.*?\.js"[^>]*>\s*<\/script>/g,'');

  /* inject css */
  html = html.replace('</head>',`<style>${minCSS}</style>\n</head>`);

  /* inject js */
  html = html.replace('</body>',`<script>${minJS}</script>\n</body>`);

  /* ───────── HTML MINIFY ───────── */

  console.log('\n📄 Minifying HTML…');

  const minHTML = await htmlMinifier.minify(html,{
    collapseWhitespace:true,
    removeComments:true,
    removeRedundantAttributes:true,
    removeScriptTypeAttributes:true,
    removeStyleLinkTypeAttributes:true,
    useShortDoctype:true
  });

  if(!fs.existsSync(OUT_DIR))
    fs.mkdirSync(OUT_DIR);

  fs.writeFileSync(OUT_FILE,minHTML,'utf8');

  console.log(`\n✅ Build complete → ${OUT_FILE}`);
}

build().catch(err=>{
  console.error('❌ Build failed:',err);
});