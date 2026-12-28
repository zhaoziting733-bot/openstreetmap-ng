import { build } from 'esbuild'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
const root = resolve(process.argv[2] || '../export')
const entry=resolve(root,'app/views/index/sidebar/share.tsx')
const map=resolve(root,'app/views/map/export-image.ts')
const mocks = `
import {signal} from '@preact/signals'
export const CopyField=()=>null, SidebarHeader=()=>null
export class SidebarToggleControl {}
export class LocationFilterControl {}
export class Marker {}
export const mainMap={get value(){return globalThis.fixtureMap}}
export const routerCtx={}, boundsPadding=()=>{}, addLayerEventHandler=()=>{},activeBaseLayerId=signal('basic')
export const layersConfig=new Map(), emptyFeatureCollection={}
export const getInitialMapState=()=>{},getMapEmbedHtml=()=>'',getMapGeoUri=()=>'',getMapLayersCode=()=>'',getMapShortlink=()=>''
export const getMarkerIconElement=()=>{}, MARKER_ICON_ANCHOR='bottom'
export const tryParseLonLat=()=>{},useDisposeEffect=()=>{},format=()=> 'test'
export const shareExportFormatStorage=signal('image/jpeg')
export const t=k=>k.endsWith('openstreetmap_contributors')?globalThis.credit:k
export const boundsIntersect=()=>true, boundsIntersection=(m,b)=>b
export const loadMapImage=(m,name,cb)=>cb()
export const addMapLayer=m=>m.drawMarker(), removeMapLayer=()=>{}
`
const plugin={name:'fixture',setup(b){
 b.onResolve({filter:/^@map\/export-image$/},()=>({path:map}))
 b.onResolve({filter:/^(@components|@index|@map|@utils|@std|i18next|maplibre-gl|\.\/bounds$|\.\/layers\/layers$|\.\/image$)/},a=>{
   if(a.importer!==entry&&a.importer!==map) return
   return {path:'mocks',namespace:'fixture'}
 })
 b.onResolve({filter:/^pdf-lib$/},()=>({path:resolve('node_modules/pdf-lib/es/index.js')}))
 b.onResolve({filter:/^(preact(\/.*)?|@preact\/signals)$/},a=>({path:import.meta.resolve(a.path).replace(/^file:\/\//,'')}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:mocks,resolveDir:process.cwd()}))
}}
mkdirSync('out',{recursive:true})
const result=await build({stdin:{contents:`export {ShareSidebar} from ${JSON.stringify(entry)}
export {exportMapImage} from ${JSON.stringify(map)}
export {render,h} from "preact"`,resolveDir:process.cwd()},bundle:true,plugins:[plugin],metafile:true,outdir:'out',entryNames:'actual',splitting:true,platform:'browser',format:'esm',jsx:'automatic',jsxImportSource:'preact',outExtension:{'.js':'.mjs'}})
console.log('Bundled sources',Object.keys(result.metafile.inputs).filter(x=>x.endsWith('.ts')||x.endsWith('.tsx')).map(x=>x.split('/app/').pop()))
console.log('Dynamic chunks',Object.keys(result.metafile.outputs))
if (Object.keys(result.metafile.inputs).some(p=>p.endsWith('encode-image.ts')) && Object.keys(result.metafile.outputs).length===1) throw Error('PDF not split')
writeFileSync('out/demo.mjs',readFileSync('demo.mjs'))
writeFileSync('out/index.html','<!doctype html><meta charset=utf-8><title>Map export tests</title><h1>Map export tests</h1><div id="sidebar"></div><pre id="result">Running</pre><script type=module src="demo.mjs"></script>')
