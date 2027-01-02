import { el } from './ui.js';

const symbols = {
  fitness: ['M3 8v8M6 6v12M18 6v12M21 8v8M6 12h12'],
  barbearia: ['M6 6l12 12M6 18L18 6','M8 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0','M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  clinica: ['M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'],
  alimentacao: ['M4 3v6a3 3 0 0 0 6 0V3M7 3v18M20 3c-4 3-4 8 0 8V3zM20 11v10'],
  automotivo: ['M3 11l2-6h14l2 6v8H3zM3 11h18M6 15h2m8 0h2M6 19v2m12-2v2'],
};
export function identityImage(segment, source, name) {
  const fallback = () => {
    const node=el('span', {class:'business-logo-fallback', role:'img', 'aria-label':'Símbolo de '+segment});
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'32',height:'32',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
    for(const d of symbols[segment]||symbols.automotivo){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}
    node.append(svg);return node;
  };
  if (!source) return fallback();
  const image = el('img', {class:'business-company-logo', src:source, alt:'Logomarca de '+name});
  image.addEventListener('error', () => image.replaceWith(fallback()), {once:true});
  return image;
}
export function companyHeader(segment, company, source, panel=false) {
  const header = document.querySelector('body > header');
  if (!header) return;
  header.replaceChildren(el('div', {class:'business-company-header'},
    el('div', {class:'business-company-brand'}, identityImage(segment, source, company.nome), el('strong', {}, company.nome),
      panel ? el('a', {class:'business-edit-logo', href:'#identidade', onclick:event=>{
        const target=document.querySelector('#identidade');if(!target)return;
        event.preventDefault();if(target.tagName==='DETAILS')target.open=true;
        target.scrollIntoView({block:'start'});
        target.querySelector('input[name=logo]')?.focus({preventScroll:true});
      }}, 'Alterar logomarca') : null),
    el('a', {href:'../index.html', class:'business-signature'}, 'Tecnologia Desenvolve Business')));
}
export function logoPreview(control, source, segment, name) {
  const preview = el('div', {class:'business-logo-preview'}, identityImage(segment, source, name));
  control.insertAdjacentElement('afterend', preview);
  let version = 0;
  const update = () => {
    const current = ++version;
    const file = control.files[0];
    const removed = control.form?.elements.remover_logo?.checked;
    if (!file || removed) { preview.replaceChildren(identityImage(segment, removed ? null : source, name)); return; }
    if (!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type) || file.size > 3145728) return;
    const reader = new FileReader();
    reader.onload = () => { if (current === version) preview.replaceChildren(identityImage(segment, reader.result, name)); };
    reader.readAsDataURL(file);
  };
  control.addEventListener('change', () => {
    if (control.files.length && control.form?.elements.remover_logo) control.form.elements.remover_logo.checked = false;
    update();
  });
  // Controls can still be detached while the panel is being built.
  queueMicrotask(() => control.form?.elements.remover_logo?.addEventListener('change', () => {
    if (control.form.elements.remover_logo.checked) control.value = '';
    update();
  }));
}

