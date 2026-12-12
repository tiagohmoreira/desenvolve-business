// Rebuild a draft using current catalog IDs; never reuse historical prices.
export function repeatLines(snapshot, items, extras) {
  const lines=[];let skipped=0;
  for(const old of (Array.isArray(snapshot)?snapshot:[]).slice(0,40)) {
    const matches=items.filter(item=>old.id?item.id===old.id:item.nome===old.nome&&item.tipo===old.tipo&&(item.tamanho||'')===(old.tamanho||''));
    if(matches.length!==1){skipped++;continue;}
    const item=matches[0];const additional=[];let valid=true;
    for(const oldExtra of old.adicionais||[]) {
      const found=extras.filter(extra=>item.adicionais.includes(extra.id)&&(oldExtra.id?extra.id===oldExtra.id:extra.nome===oldExtra.nome));
      if(found.length!==1){valid=false;break;}
      additional.push(found[0].id);
    }
    if(!valid||!Number.isInteger(old.quantidade)||old.quantidade<1||old.quantidade>20){skipped++;continue;}
    lines.push({id:item.id,quantidade:old.quantidade,adicionais:[...new Set(additional)]});
  }
  return {lines,skipped};
}
