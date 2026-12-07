export const foodModes = {
  lanchonete: { label: 'Lanchonete', types: ['lanche', 'porcao', 'bebida', 'sobremesa'], categories: ['Lanches', 'Combos', 'Porções', 'Bebidas', 'Sobremesas'], description: 'Ingredientes e descrição', extras: 'Adicionais' },
  restaurante: { label: 'Restaurante', types: ['prato', 'porcao', 'bebida', 'sobremesa'], categories: ['Pratos', 'Porções', 'Bebidas', 'Sobremesas'], description: 'Composição e descrição do prato', extras: 'Complementos e adicionais' },
  marmitaria: { label: 'Marmitaria', types: ['marmita', 'bebida', 'sobremesa'], categories: ['Marmitas', 'Bebidas', 'Sobremesas'], description: 'Composição da marmita: proteína e acompanhamentos', extras: 'Complementos e adicionais' },
};
export const foodTypes = {
  lanche: { label: 'Lanche', icon: '🍔' }, prato: { label: 'Prato', icon: '🍛' },
  marmita: { label: 'Marmita', icon: '🍱' }, porcao: { label: 'Porção', icon: '🍟' },
  bebida: { label: 'Bebida', icon: '🥤' }, sobremesa: { label: 'Sobremesa', icon: '🍰' },
};
export const permittedType = (mode, type) => !!foodModes[mode]?.types.includes(type);
export const modeOptions = () => Object.entries(foodModes).map(([key, value]) => [key, value.label]);
