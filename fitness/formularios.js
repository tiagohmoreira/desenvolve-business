import {field as baseField,form as baseForm,el,notify} from '../core/ui.js';
export function field(title,control){
 const label=title+(control.required?' (obrigatório)':'');
 const node=baseField(label,control),error=el('small',{class:'fitness-field-error',id:control.id+'-erro',hidden:true});
 node.append(error);
 const show=()=>{const invalid=!control.validity.valid;control.setAttribute('aria-invalid',String(invalid));error.hidden=!invalid;error.textContent=invalid?(control.validity.valueMissing?'Preencha este campo obrigatório.':control.validationMessage):'';};
 const previous=control.getAttribute('aria-describedby');control.setAttribute('aria-describedby',[previous,error.id].filter(Boolean).join(' '));
 control.addEventListener('invalid',show);control.addEventListener('input',()=>{if(control.getAttribute('aria-invalid')==='true')show();});control.addEventListener('change',show);
 return node;
}
export function form(title,controls,submit){
 const node=baseForm(title,controls,submit),summary=el('p',{class:'fitness-form-error',role:'alert',hidden:true});
 node.prepend(summary);let queued=false;
 node.addEventListener('invalid',()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;const invalid=[...node.querySelectorAll('input,select,textarea')].filter(x=>!x.validity.valid);const names=invalid.map(x=>node.querySelector('label[for="'+x.id+'"]')?.textContent||x.name);summary.hidden=!invalid.length;summary.textContent='Confira os campos: '+names.join('; ')+'.';notify(summary.textContent,true);});},true);
 node.addEventListener('input',()=>{if([...node.querySelectorAll('input,select,textarea')].every(x=>x.validity.valid))summary.hidden=true;});
 return node;
}
