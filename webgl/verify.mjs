import * as pdfjs from './pdf.mjs'
pdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.mjs'
const panel=document.querySelector('#log'), d=devicePixelRatio
panel.textContent=''
function log(t){panel.textContent+=t+'\n'}
function check(ok,reason){if(!ok)throw Error(reason)}
function canvas(w,h){
 const el=document.createElement('canvas')
 el.width=w;el.height=h
 return el.getContext('2d',{willReadFrequently:true})
}
function stubIcon(){
 const fixture=canvas(128,128)
 fixture.fillStyle='#1226ff'
 fixture.fillRect(0,0,128,128)
 const image=fixture.canvas.toDataURL('image/webp')
 const proto=HTMLImageElement.prototype, descriptor=Object.getOwnPropertyDescriptor(proto,'src')
 Object.defineProperty(proto,'src',{...descriptor,set(value){
   descriptor.set.call(this,value==='/static/img/marker/blue.webp'?image:value)
 }})
 return ()=>Object.defineProperty(proto,'src',descriptor)
}
async function decode(blob,credit){
 if(blob.type==='application/pdf'){
  const task=pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer()),standardFontDataUrl:new URL('./standard_fonts/',location.href).href})
  const doc=await task.promise
  try{
   check(doc.numPages===1,'pages')
   const page=await doc.getPage(1)
   const text=(await page.getTextContent()).items.map(v=>v.str).join('')
   check(text===(credit?'© OpenStreetMap contributors':''),'PDF label: '+text)
   const viewport=page.getViewport({scale:d/0.75})
   const ctx=canvas(Math.round(viewport.width),Math.round(viewport.height))
   await page.render({canvasContext:ctx,viewport}).promise
   return ctx
  }finally{await doc.destroy()}
 }
 if(blob.type==='image/svg+xml'){
   const xml=new DOMParser().parseFromString(await blob.text(),'image/svg+xml')
   check((xml.querySelector('text')?.textContent??'')===(credit?'© OpenStreetMap contributors':''),'SVG label')
 }
 const url=URL.createObjectURL(blob)
 try{
  const img=new Image()
  img.src=url;await img.decode()
  const ctx=canvas(img.width,img.height);ctx.drawImage(img,0,0)
  return ctx
 }finally{URL.revokeObjectURL(url)}
}
async function run(){
 const {exportMapImage,layersConfig}=await import('./fixture.js')
 const {Map:MapView,LngLatBounds}=maplibregl
 log(navigator.userAgent.match(/(?:Headless)?Chrome\/[0-9.]+/)[0]+' MapLibre '+maplibregl.getVersion()+' DPR '+d)
 const restore=stubIcon()
 const errors=[]
 const map=new MapView({container:'map',center:[0,0],zoom:4,fadeDuration:0,interactive:false,attributionControl:false,
  canvasContextAttributes:{alpha:false,preserveDrawingBuffer:true},
  style:{version:8,transition:{duration:0},sources:{
   'export-image':layersConfig.get('export-image').specification,
   path:{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[-30,0],[30,0]]}}}},
   layers:[{id:'ground',type:'background',paint:{'background-color':'#12803e'}},{id:'road',type:'line',source:'path',paint:{'line-width':12,'line-color':'#e65015'}}]}})
 try{
  map.on('error',e=>errors.push(String(e.error)))
  await map.once('idle')
  check(map.getCanvas().getContext('webgl2')||map.getCanvas().getContext('webgl'),'WebGL context')
  const crop=new LngLatBounds(map.unproject([130.25,369.75]),map.unproject([589.75,110.25]))
  const center=map.unproject([360,240])
  const outside=map.unproject([52,60])
  for(const type of ['image/svg+xml','application/pdf','image/png']){
   for(const which of ['inside','outside','absent']){
    const pin=which==='inside'?center:which==='outside'?outside:null
    const credit=which!=='outside'
    const bounds=which==='absent'?null:crop
    const blob=await exportMapImage(type,map,bounds,pin,credit)
    check(blob.type===type,'MIME')
    const ctx=await decode(blob,credit)
    const {width:w,height:h}=ctx.canvas
    const W=bounds?720*d-2*Math.ceil(130.25*d):720*d
    const H=bounds?480*d-2*Math.ceil(110.25*d):480*d
    check(w===W&&h===H,'dimensions '+w+'x'+h+' vs '+W+'x'+H)
    const px=(x,y)=>ctx.getImageData(x,y,1,1).data
    const ground=px(45*d,45*d),road=px(35*d,h/2),dot=px(w/2,h/2-19*d),box=px(w-4*d,h-4*d)
    check(ground[1]>100&&ground[0]<55,'background')
    check(road[0]>190&&road[1]<105,'line')
    const blue=dot[2]>200&&dot[1]<90
    check(blue===(which==='inside'),'marker '+which+' '+dot.join(','))
    check((box[0]>230&&box[1]>230&&box[2]>230)===credit,'credit position')
    check(!map.getLayer('export-image'),'marker layer left behind')
    check(!errors.length,errors.join(' '))
    log('PASS '+type+' '+which+' '+w+'x'+h+' credit='+credit+' markerRGB='+dot.slice(0,3).join(','))
    if(which==='inside'){
     const frame=document.createElement('figure')
     frame.style.cssText='display:inline-block;margin:8px 16px 10px 0'
     const cap=document.createElement('figcaption')
     cap.style.cssText='font:600 14px system-ui;margin:0 0 8px'
     cap.textContent=type+'   ·   '+w+' × '+h
     ctx.canvas.style.width='436px'
     frame.append(cap,ctx.canvas)
     document.body.append(frame)
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    }
   }
  }
  log('PASS 9 WebGL exports')
 }finally{restore();map.remove();document.querySelector('#map').remove()}
}
run().catch(e=>log('FAIL '+e.stack))
