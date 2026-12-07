// The product type determines the ordering; merchant category names remain visual groupings.
export function menuSteps(items, mode) {
  const main = { lanchonete: ['lanche', 'Lanches'], restaurante: ['prato', 'Pratos'], marmitaria: ['marmita', 'Marmitas'] }[mode];
  if (!main) return [];
  const groups = [
    { type: main[0], title: main[1], question: null },
    { type: 'porcao', title: 'Porções', question: 'Deseja uma porção?' },
    { type: 'bebida', title: 'Bebidas', question: 'Deseja uma bebida?' },
    { type: 'sobremesa', title: 'Sobremesas', question: 'Deseja uma sobremesa?' },
  ];
  return groups.map(group => ({ ...group, items: items.filter(item => item.tipo === group.type) }))
    .filter(group => group.items.length);
}
