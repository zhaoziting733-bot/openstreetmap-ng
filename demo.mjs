import {ShareSidebar,exportMapImage,render,h} from './actual.mjs'
const out=document.querySelector('#result')
function ensure(ok,what){if(!ok)throw Error(what)}
export function makeMap(){
 const canvas=document.createElement('canvas')
 canvas.width=640;canvas.height=360
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#077567';ctx.fillRect(0,0,640,360)
 ctx.fillStyle='#EAC935';ctx.fillRect(160,90,320,180)
 const bounds={contains:()=>true}
 return {getCanvas:()=>canvas,getBounds:()=>bounds,project:p=>p,
 getSource:()=>({setData(){}}),once:(e,cb)=>cb(),
 drawMarker:()=>{ctx.fillStyle='#165AFE';ctx.fillRect(310,170,20,20)}}
}
export const crop={contains:()=>true,getSouthWest:()=>({x:160/window.devicePixelRatio,y:270/window.devicePixelRatio}),getNorthEast:()=>({x:480/window.devicePixelRatio,y:90/window.devicePixelRatio})}
export const pin={lng:0,lat:0}
export async function run(){
 globalThis.fixtureMap=makeMap()
 globalThis.credit='OpenStreetMap contributors'
 const holder=document.querySelector('#sidebar')
 render(h(ShareSidebar,{close(){}}),holder)
 const select=holder.querySelector('select')
 const form=holder.querySelector('form')
 const logs=[]
 const pass=l=>{logs.push(l);out.textContent=logs.join('\n')}
 const urls=new Map()
 const create=URL.createObjectURL,release=URL.revokeObjectURL,click=window.HTMLAnchorElement.prototype.click
 let finish
 URL.createObjectURL=blob=>{const url=create.call(URL,blob);urls.set(url,blob);return url}
 URL.revokeObjectURL=url=>{urls.delete(url);release.call(URL,url)}
 window.HTMLAnchorElement.prototype.click=function(){finish([this.download,urls.get(this.href)])}
 function choose(type){
   select.value=type;select.dispatchEvent(new window.Event('change',{bubbles:true}))
 }
 try {
   for(const [mime,suffix] of [['image/jpeg','.jpg'],['image/png','.png'],['image/webp','.webp'],['image/svg+xml','.svg'],['application/pdf','.pdf']]){
     choose(mime)
     ensure(select.value===mime,'missing format '+mime)
     const result=new Promise(r=>{finish=r})
     form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}))
     choose(mime==='image/png'?'image/jpeg':'image/png')
     const [name,blob]=await result
     ensure(blob.type===mime && name.endsWith(suffix),mime+' wrong suffix '+name+' '+blob.type)
     ensure(urls.size===0,'unreleased url')
     const head=Array.from(new Uint8Array(await blob.slice(0,4).arrayBuffer()))
     if(mime==='application/pdf')ensure(String.fromCharCode(...head)==='%PDF','invalid PDF')
     if(mime==='image/svg+xml')ensure((await blob.text()).includes('<svg'),'invalid SVG')
     pass('PASS '+mime+' selector change, '+name+' / '+blob.size+' bytes')
   }
 }finally{URL.createObjectURL=create;URL.revokeObjectURL=release;window.HTMLAnchorElement.prototype.click=click}
 if(!globalThis.nativeHarness){
   globalThis.credit='地图 <用户> & contributors'
   const blob=await exportMapImage('image/svg+xml',makeMap(),crop,pin,true)
   const xml=new DOMParser().parseFromString(await blob.text(),'image/svg+xml')
   ensure(xml.querySelector('text')?.textContent==='© '+globalThis.credit,'localized label')
   const url=URL.createObjectURL(blob)
   try{
     const image=new Image();image.src=url;await image.decode()
     ensure(image.width===320&&image.height===180,'bad crop')
     const check=document.createElement('canvas');check.width=320;check.height=180
     const c=check.getContext('2d');c.drawImage(image,0,0)
     ensure(c.getImageData(160,90,1,1).data[2]===254,'marker')
     ensure(c.getImageData(10,10,1,1).data[0]===234,'area')
     pass('PASS cropped SVG reloaded with marker and XML-safe Unicode attribution')
   }finally{URL.revokeObjectURL(url)}
   const pdf=await exportMapImage('application/pdf',makeMap(),null,null,true)
   ensure((await pdf.slice(0,5).text())==='%PDF-','Unicode PDF')
   pass('PASS Unicode PDF')
 }
 pass('All checks passed')
 return logs
}
if(!globalThis.nativeHarness)run().catch(e=>out.textContent+='\nFAIL '+e.message)
