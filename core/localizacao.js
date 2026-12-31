import { el, field, input, button } from './ui.js';
import { actionLink, icon } from './cliente-acoes.js?v=20261231-final';

export function locationControls(profile) {
  return [
    field('Endereço da empresa (rua, número, bairro, cidade e estado)', input('endereco_empresa', {
      value: profile.endereco || '', maxlength:500, autocomplete:'street-address',
      placeholder:'Rua, número · bairro · cidade / UF',
    })),
    el('details', {}, el('summary', {}, 'Localização exata no mapa (opcional)'),
      el('p', {}, 'Informe as duas coordenadas para indicar a entrada do estabelecimento. Sem elas, o mapa busca pelo endereço.'),
      field('Latitude', input('latitude_empresa', {type:'number',step:'any',min:-90,max:90,value:profile.latitude ?? ''})),
      field('Longitude', input('longitude_empresa', {type:'number',step:'any',min:-180,max:180,value:profile.longitude ?? ''}))),
  ];
}
export function locationValues(data) {
  const endereco = String(data.endereco_empresa || '').trim();
  const lat = String(data.latitude_empresa ?? '').trim(), lng = String(data.longitude_empresa ?? '').trim();
  if (!!lat !== !!lng) throw new Error('Informe latitude e longitude juntas ou deixe as duas em branco.');
  const latitude = lat ? Number(lat) : null, longitude = lng ? Number(lng) : null;
  if (endereco.length > 500 || (lat && (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude)>90 || Math.abs(longitude)>180)))
    throw new Error('Confira o endereço e as coordenadas da empresa.');
  return {endereco, latitude, longitude};
}
export function mapURL(company) {
  const valid = typeof company.latitude==='number' && typeof company.longitude==='number'
    && Number.isFinite(company.latitude) && Number.isFinite(company.longitude)
    && Math.abs(company.latitude)<=90 && Math.abs(company.longitude)<=180;
  const destination = valid ? company.latitude + ',' + company.longitude : String(company.endereco || '').trim();
  if (!destination) return null;
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination);
}
export function mapAction(company) {
  const href = mapURL(company);
  if (!href) return null;
  const destination = new URL(href).searchParams.get('destination');
  const hasCoordinates = typeof company.latitude==='number' && typeof company.longitude==='number'
    && Number.isFinite(company.latitude) && Number.isFinite(company.longitude)
    && Math.abs(company.latitude)<=90 && Math.abs(company.longitude)<=180;
  const waze = new URL('https://waze.com/ul');
  waze.searchParams.set(hasCoordinates ? 'll' : 'q', destination);
  waze.searchParams.set('navigate','yes');
  const apple = 'https://maps.apple.com/?daddr='+encodeURIComponent(destination);
  const opener = button('', () => {
    const dialog = el('dialog', {class:'business-map-dialog','aria-labelledby':'business-map-title'});
    const close = button('Fechar',()=>dialog.close(),'secundario');
    dialog.append(el('h2',{id:'business-map-title'},'Abrir rota com'),
      el('p',{},company.endereco || company.nome),
      el('div',{class:'business-map-options'},
        ...[['Waze',waze.href],['Google Maps',href],['Mapas do iPhone',apple]].map(([label,url])=>
          actionLink(label,'pin',{href:url,target:'_blank',rel:'noopener',onclick:()=>setTimeout(()=>dialog.close(),0)}))),close);
    dialog.addEventListener('close',()=>{dialog.remove();opener.focus();},{once:true});
    dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
    document.body.append(dialog);dialog.showModal();
  }, 'business-client-button');
  opener.setAttribute('aria-haspopup','dialog');
  opener.append(icon('pin'),el('span',{},'Como chegar'));
  return opener;
}

