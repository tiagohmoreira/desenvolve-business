import { el, button } from '../core/ui.js';
import { db } from './supabase.js?v=20261208-rental';
export function placeholder(title = 'Veículo', href) {
 return el(href ? 'a' : 'div', {class:'foto-pendente', ...(href?{href}:{})},
  el('img',{src:new URL('./carro-pendente.svg',import.meta.url).href,alt:'Contorno de carro: '+title+' sem foto'}),
  el('span',{},'Foto pendente'));
}
export function carousel(paths, title, href) {
 if (!paths.length) return placeholder(title,href);
 const gallery=el('div',{class:'carrossel',role:'region','aria-label':'Fotos de '+title});
 const slides=el('div',{class:'carrossel-faixa',tabindex:0,'aria-label':'Deslize para ver as fotos'});
 paths.forEach((path,index)=>{
  const img=el('img',{src:db.media(path),alt:title+' · foto '+(index+1)+' de '+paths.length,loading:index?'lazy':'eager',decoding:'async'});
  img.addEventListener('error',()=>{ const fallback=placeholder(title); img.replaceWith(fallback); },{once:true});
  slides.append(el(href?'a':'div',{class:'carrossel-foto',...(href?{href}:{})},img));
 });
 gallery.append(slides);
 if(paths.length>1){
  const count=el('span',{'aria-live':'polite'},'1 / '+paths.length);
  const move=direction=>slides.scrollTo({left:Math.max(0,Math.min(paths.length-1,Math.round(slides.scrollLeft/slides.clientWidth)+direction))*slides.clientWidth,behavior:'smooth'});
  slides.addEventListener('scroll',()=>{count.textContent=(Math.round(slides.scrollLeft/slides.clientWidth)+1)+' / '+paths.length;},{passive:true});
  gallery.append(el('div',{class:'carrossel-controles'},button('Anterior',()=>move(-1),'secundario'),count,button('Próxima',()=>move(1),'secundario')));
 }
 return gallery;
}
