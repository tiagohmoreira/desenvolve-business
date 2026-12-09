export const MAX_PHOTO_BYTES = 2000000;
export const MAX_PHOTOS = 4;
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const equipment = [
 ['ar_condicionado','Ar-condicionado'],['direcao_hidraulica','Direção hidráulica'],['direcao_eletrica','Direção elétrica'],
 ['vidros_eletricos','Vidros elétricos'],['travas_eletricas','Travas elétricas'],['airbag','Airbag'],['abs','Freios ABS'],
 ['alarme','Alarme'],['multimidia','Central multimídia'],['camera_re','Câmera de ré'],['sensor_estacionamento','Sensor de estacionamento'],
 ['bancos_couro','Bancos de couro'],['rodas_liga','Rodas de liga leve'],['teto_solar','Teto solar'],
 ['piloto_automatico','Piloto automático'],['controle_estabilidade','Controle de estabilidade'],
];
export const transmissions = [['manual','Manual'],['automatico','Automático'],['automatizado','Automatizado'],['cvt','CVT']];
export const fuels = [['flex','Flex'],['gasolina','Gasolina'],['etanol','Etanol'],['diesel','Diesel'],['eletrico','Elétrico'],['hibrido','Híbrido'],['gnv','GNV']];
export const carName = car => [car.marca, car.modelo, car.versao].filter(Boolean).join(' ');
export function validatePhotos(files, retained = 0) {
 if (files.length + retained > MAX_PHOTOS) throw new Error('Use no máximo quatro fotos por veículo.');
 for (const file of files) {
  if (!imageTypes.includes(file.type)) throw new Error('Use fotos JPG, PNG, WebP ou AVIF. Converta fotos HEIC para JPG.');
  if (file.size > MAX_PHOTO_BYTES || file.size <= 0) throw new Error('Cada foto deve ter no máximo 2 MB. Reduza a imagem antes de enviar.');
 }
}
export function vehicleData(data) {
 const result = {};
 for (const name of ['marca','modelo','versao','cor','descricao']) result[name] = String(data[name] || '').trim();
 for (const name of ['ano_fabricacao','ano_modelo','km','preco']) result[name] = Number(data[name]);
 if (!result.marca || !result.modelo) throw new Error('Informe a marca e o modelo.');
 if (!Number.isInteger(result.ano_fabricacao) || result.ano_fabricacao<1900 || result.ano_fabricacao>2100 ||
  !Number.isInteger(result.ano_modelo) || result.ano_modelo<result.ano_fabricacao || result.ano_modelo>result.ano_fabricacao+2) throw new Error('Confira o ano de fabricação e o ano do modelo.');
 if (!Number.isInteger(result.km) || result.km<0 || result.km>9999999 || !Number.isFinite(result.preco) || result.preco<=0 || result.preco>999999999) throw new Error('Confira a quilometragem e o preço.');
 result.cambio=data.cambio; result.combustivel=data.combustivel;
 if (!transmissions.some(([key])=>key===result.cambio) || !fuels.some(([key])=>key===result.combustivel)) throw new Error('Selecione câmbio e combustível.');
 result.completo=!!data.completo;result.publicado=!!data.publicado;
 result.equipamentos=equipment.filter(([key])=>data['equip_'+key]).map(([key])=>key);
 return result;
}
