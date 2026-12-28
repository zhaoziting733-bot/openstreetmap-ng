import {build} from 'esbuild'
import {resolve} from 'node:path'
import {mkdirSync,copyFileSync,cpSync,writeFileSync} from 'node:fs'
const root=resolve(process.argv[2]??'../export','app/views/map')
const target='out'
mkdirSync(target,{recursive:true})
for (const name of ['maplibre-gl.js','maplibre-gl.css']) copyFileSync('node_modules/maplibre-gl/dist/'+name,target+'/'+name)
for (const name of ['pdf.mjs','pdf.worker.mjs']) copyFileSync('node_modules/pdfjs-dist/build/'+name,target+'/'+name)
cpSync('node_modules/pdfjs-dist/standard_fonts',target+'/standard_fonts',{recursive:true})
copyFileSync('verify.mjs',target+'/verify.mjs')
writeFileSync(target+'/index.html','<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>WebGL export regression</title><link rel="stylesheet" href="maplibre-gl.css"><style>body{margin:24px 36px;font:15px system-ui;color:#162536}h1{font-size:22px}pre{line-height:1.35}</style><h1>WebGL map export · crop, marker and attribution</h1><div id="map" style="width:720px;height:480px"></div><pre id="log">Start</pre><script src="maplibre-gl.js"></script><script type="module" src="verify.mjs"></script>')
const stubs=`
export const {LngLatBounds,RasterTileSource}=globalThis.maplibregl
export const Status={open:1,closed:2,hidden:3}, effectiveTheme={value:"light"}
export const memoize=fn=>fn, filterKeys=(o,f)=>Object.fromEntries(Object.entries(o).filter(([k])=>f(k)))
export const overlayOpacityStorage=()=>({value:1}),clampLatitude=n=>Math.min(90,Math.max(-90,n))
export const t=k=>k.endsWith("openstreetmap_contributors")?"OpenStreetMap contributors":k
`
await build({stdin:{contents:'export {exportMapImage} from "./export-image";export {layersConfig} from "./layers/layers"',resolveDir:root},outdir:target,entryNames:"fixture",format:"esm",splitting:true,bundle:true,platform:"browser",plugins:[{name:"local",setup(b){
 b.onResolve({filter:/^@map\/vector-styles/},a=>({path:resolve(root,a.path.slice(5))}))
 b.onResolve({filter:/^(i18next|maplibre-gl|@proto|@std|@utils|@runtime)/},()=>({namespace:'shim',path:'core'}))
 b.onResolve({filter:/^(pdf-lib|@preact\/signals)$/},a=>({path:a.path==='pdf-lib'?resolve('node_modules/pdf-lib/es/index.js'):new URL(import.meta.resolve(a.path)).pathname}))
 b.onLoad({filter:/.*/,namespace:'shim'},()=>({contents:stubs}))
}}]})
for (let deviceScaleFactor of [1,2]) writeFileSync('chrome'+deviceScaleFactor+'.json',JSON.stringify({browser:{browserName:'chromium',launchOptions:{channel:'chrome',headless:true},contextOptions:{viewport:{width:1000,height:950},deviceScaleFactor}}}))
