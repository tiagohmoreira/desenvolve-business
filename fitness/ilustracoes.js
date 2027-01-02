import {el} from '../core/ui.js';
import {illustrations} from './modelo.js';
const keys=Object.keys(illustrations);
const atlas=new URL('./exercicios/atlas.webp',import.meta.url).href;
export function setExercisePicture(node,key){
 const index=Math.max(0,keys.indexOf(key));
 node.style.backgroundImage='url("'+atlas+'")';node.style.backgroundSize='500% 200%';
 node.style.backgroundPosition=(index%5)*25+'% '+Math.floor(index/5)*100+'%';
 node.setAttribute('aria-label','Ilustração: '+illustrations[key]);node.dataset.exercise=key;
}
export function exercisePicture(key,className=''){
 const node=el('span',{role:'img',class:'fitness-exercise-picture '+className});setExercisePicture(node,key);return node;
}
