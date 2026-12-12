export const itemPhotoLimit = 2 * 1024 * 1024;
export const imageTypes = 'image/jpeg,image/png,image/webp,image/avif';
export function validateItemPhoto(file) {
  if (!file) return;
  if (!file.size || file.size > itemPhotoLimit || !imageTypes.split(',').includes(file.type)) {
    throw new Error('Use uma única imagem JPG, PNG, WebP ou AVIF de até 2 MB.');
  }
}
const outlines = {
  lanche: '<path d="M18 28c0-17 60-17 60 0H18Zm0 10h60M21 48h54v8H21zM18 32l12 5 12-5 12 5 12-5 12 5"/>',
  bebida: '<path d="M31 19h34l-4 43H35l-4-43Zm-4 0h42M50 19l5-12h12M33 31h30"/>',
  marmita: '<rect x="15" y="23" width="66" height="39" rx="7"/><path d="M15 35h66M48 35v27M25 15h46"/>',
  prato: '<ellipse cx="48" cy="43" rx="29" ry="19"/><ellipse cx="48" cy="43" rx="20" ry="12"/><path d="M9 20v43M4 20v14h10V20M87 20v43M87 20c-8 8-8 17 0 20"/>',
  porcao: '<path d="m24 34 5 29h38l5-29H24Zm6 0-3-18 9-2 3 20m2 0V10h9v24m3 0 5-20 9 2-5 18"/>',
  sobremesa: '<path d="M19 39h58v24H19V39Zm0 0 43-24 15 24M19 50h58M19 57h58"/><circle cx="62" cy="11" r="4"/>',
};
export function outlineSource(type) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 80" fill="none"><g stroke="#e2b974" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + (outlines[type] || outlines.prato) + '</g></svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
