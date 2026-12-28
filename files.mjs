import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {writeFileSync} from 'node:fs'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
const dom=new JSDOM('<!doctype html><div id="sidebar"></div><pre id="result"></pre>')
const {window}=dom
globalThis.nativeHarness=true
window.requestAnimationFrame=fn=>setImmediate(fn);window.cancelAnimationFrame=clearImmediate
Object.assign(globalThis,{window,document:window.document,XMLSerializer:window.XMLSerializer,cancelAnimationFrame:clearImmediate,requestAnimationFrame:fn=>setImmediate(fn)})
const old=window.document.createElement.bind(window.document)
document.createElement=(tag,...args)=>tag==='canvas'?createCanvas(2,2):old(tag,...args)
console.debug=()=>{}
const {makeMap,crop,pin,run}=await import('./out/demo.mjs')
const {exportMapImage}=await import('./out/actual.mjs')
const logs=await run()
console.log(logs.join('\n'))
const data=async blob=>new Uint8Array(await blob.arrayBuffer())
const checkPixel=(canvas,x,y,expected)=>assert.deepEqual([...canvas.getContext('2d').getImageData(x,y,1,1).data].slice(0,3),expected)
const expectedMarker=[22,90,254],expectedMap=[234,201,53]
for (const ratio of [1,2]) {
 window.devicePixelRatio=ratio
 for(const label of ['OpenStreetMap contributors','地图 <组> & «©»','']){
  globalThis.credit=label
  const svg=await exportMapImage('image/svg+xml',makeMap(),crop,pin,Boolean(label))
  const xml=new window.DOMParser().parseFromString(await svg.text(),'image/svg+xml')
  assert.equal(xml.documentElement.localName,'svg')
  assert.equal(xml.documentElement.getAttribute('viewBox'),'0 0 320 180')
  assert.equal(xml.querySelector('text')?.textContent??'',label?'© '+label:'')
  assert.equal(xml.querySelectorAll('image').length,1)
  const uri=xml.querySelector('image').getAttribute('href')
  assert.match(uri,/^data:image\/png;base64,/)
  const image=await loadImage(Buffer.from(uri.split(',')[1],'base64'))
  const dest=createCanvas(320,180)
  dest.getContext('2d').drawImage(image,0,0)
  checkPixel(dest,10,10,expectedMap)
  checkPixel(dest,160,90,expectedMarker)
  const pdf=await exportMapImage('application/pdf',makeMap(),crop,pin,Boolean(label))
  const bytes=await data(pdf)
  assert.equal(Buffer.from(bytes.slice(0,5)).toString(),'%PDF-')
  const u=/地图/.test(label)
  if(ratio===1&&label)writeFileSync(u?'test-unicode.pdf':'test-en.pdf',bytes)
  const doc=await getDocument({data:bytes,useSystemFonts:true,isEvalSupported:false}).promise
  assert.equal(doc.numPages,1)
  const page=await doc.getPage(1)
  assert.deepEqual(page.view,[0,0,240/ratio,135/ratio])
  const content=await page.getTextContent()
  assert.equal(content.items.map(i=>i.str).join(''),label&&!u?'© '+label:'')
  const canvas=createCanvas(320,180),canvasContext=canvas.getContext('2d')
  await page.render({canvasContext,viewport:page.getViewport({scale:ratio/0.75})}).promise
  checkPixel(canvas,160,90,expectedMarker)
  checkPixel(canvas,10,10,expectedMap)
  checkPixel(canvas,318,178,label?[255,255,255]:expectedMap)
  if (u){
    const pixels=canvasContext.getImageData(0,110,320,70).data
    let dark=0
    for(let pos=0;pos<pixels.length;pos+=4)if(pixels[pos]<70&&pixels[pos+1]<70&&pixels[pos+2]<70)dark++
    assert.ok(dark>10)
  }
  await doc.destroy()
  console.log('PASS crop, marker, map and attribution in SVG and PDF at DPR',ratio,label||'(disabled)')
 }
}
window.devicePixelRatio=1
globalThis.credit='OpenStreetMap contributors'
for(const type of ['application/pdf','image/svg+xml']){
 const tiny={contains:()=>false,getSouthWest:()=>({x:0,y:2}),getNorthEast:()=>({x:2,y:0})}
 const blob=await exportMapImage(type,makeMap(),tiny,pin,true)
 assert.ok(blob.size>0&&blob.type===type)
}
console.log('PASS tiny crops')
dom.window.close()
