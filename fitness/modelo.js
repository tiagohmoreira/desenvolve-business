export const days=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
export const illustrations={agachamento:'Agachamento',supino:'Supino',remada:'Remada',puxada:'Puxada',rosca:'Rosca',prancha:'Prancha',desenvolvimento:'Desenvolvimento',legpress:'Leg press',abdominal:'Abdominal',caminhada:'Caminhada'};
export function elapsed(session,now=Date.now()){
 const since=session.status==='treinando'?Math.max(0,Math.floor((now-Date.parse(session.retomado_em))/1000)):0;
 return Number(session.segundos)+since;
}
export function clock(seconds){const n=Math.max(0,Math.floor(seconds));return String(Math.floor(n/3600)).padStart(2,'0')+':'+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
export function validateExercise(x){
 if(!x.nome?.trim()||!Number.isInteger(Number(x.series))||Number(x.series)<1||Number(x.series)>99||!x.repeticoes?.trim()||!illustrations[x.imagem]||Number(x.descanso)<0||Number(x.descanso)>9999)throw Error('Confira nome, séries, repetições, descanso e ilustração.');
 return {nome:x.nome.trim(),series:String(x.series),repeticoes:x.repeticoes.trim(),descanso:String(x.descanso),imagem:x.imagem,observacao:x.observacao||''};
}
