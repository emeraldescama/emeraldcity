import { pokemon } from './pvp-catalog.js';
import { pokemonTypes } from './pvp-types.js';

export const leagues = {
  super: { name: 'Liga Súper', max: 1500 },
  ultra: { name: 'Liga Ultra', max: 2500 },
  master: { name: 'Liga Máster', max: null },
};

export const types = {
  normal: 'Normal', fighting: 'Lucha', flying: 'Volador', poison: 'Veneno',
  ground: 'Tierra', rock: 'Roca', bug: 'Bicho', ghost: 'Fantasma',
  steel: 'Acero', fire: 'Fuego', water: 'Agua', grass: 'Planta',
  electric: 'Eléctrico', psychic: 'Psíquico', ice: 'Hielo', dragon: 'Dragón',
  dark: 'Siniestro', fairy: 'Hada',
};

export const unrestrictedRules = { shiny: false, allowedTypes: [], bannedDex: [] };

export const speciesNames = new Map();
for (const entry of Object.values(pokemon)) {
  if (!speciesNames.has(entry.dex)) speciesNames.set(entry.dex, entry.name.split(' (')[0]);
}

export function pokemonRestriction(id, rules = unrestrictedRules) {
  const entry = pokemon[id];
  if (rules.bannedDex.includes(entry.dex)) return `${entry.name} está vetado en este torneo.`;
  if (rules.allowedTypes.length && !pokemonTypes[id].some(type => rules.allowedTypes.includes(type))) {
    return `${entry.name} no pertenece a los tipos permitidos.`;
  }
  return '';
}

export function validateRules(value = unrestrictedRules) {
  if (!value || typeof value.shiny !== 'boolean' ||
      !Array.isArray(value.allowedTypes) || !Array.isArray(value.bannedDex)) {
    throw new Error('Las reglas del torneo no son válidas.');
  }
  if (value.allowedTypes.length > Object.keys(types).length || value.bannedDex.length > speciesNames.size ||
      value.allowedTypes.some(type => typeof type !== 'string' || !Object.hasOwn(types, type)) ||
      value.bannedDex.some(dex => !speciesNames.has(dex))) {
    throw new Error('Selecciona tipos y especies del catálogo.');
  }
  const rules = {
    shiny: value.shiny,
    allowedTypes: [...new Set(value.allowedTypes)],
    bannedDex: [...new Set(value.bannedDex)],
  };
  const eligible = new Set(Object.entries(pokemon).filter(([id, entry]) =>
    entry.fast.length && entry.charged.length && !pokemonRestriction(id, rules)
  ).map(([, entry]) => entry.dex));
  if (eligible.size < 6) throw new Error('Estas reglas deben dejar al menos seis especies disponibles.');
  return rules;
}

export function ruleLabels(rules = unrestrictedRules) {
  const labels = [];
  if (rules.shiny) labels.push('Solo Pokémon shiny');
  if (rules.allowedTypes.length) labels.push(`Tipos permitidos: ${rules.allowedTypes.map(type => types[type]).join(', ')}`);
  if (rules.bannedDex.length) labels.push(`Especies vetadas: ${rules.bannedDex.map(dex => speciesNames.get(dex)).join(', ')}`);
  return labels;
}

export function movePool(id, variant) {
  const entry = Object.hasOwn(pokemon, id) ? pokemon[id] : null;
  if (!entry) return null;
  if (variant === 'normal') return entry;
  if (!entry.shadow) return null;
  if (variant === 'shadow') return { fast: entry.shadow.fast, charged: [...entry.shadow.charged, 'FRUSTRATION'] };
  if (variant === 'purified') return { fast: entry.fast, charged: [...entry.charged, 'RETURN'] };
  return null;
}

export function validateEntry(leagueId, team, rules = unrestrictedRules) {
  if (typeof leagueId !== 'string' || !Object.hasOwn(leagues, leagueId)) throw new Error('Selecciona una liga válida.');
  if (!Array.isArray(team) || team.length !== 6) throw new Error('Registra seis Pokémon.');
  const used = new Set();
  const max = leagues[leagueId].max;
  return team.map((slot, index) => {
    const label = `Pokémon ${index + 1}`;
    const { id, pc, variant, fast, charged, second } = slot ?? {};
    const pool = typeof id === 'string' && movePool(id, variant);
    if (!pool) throw new Error(`${label}: selecciona un Pokémon y una variante disponibles.`);
    const restriction = pokemonRestriction(id, rules);
    if (restriction) throw new Error(`${label}: ${restriction}`);
    if (rules.shiny && slot.shiny !== true) throw new Error(`${label}: confirma que tu Pokémon es shiny.`);
    if (!Number.isSafeInteger(pc) || pc < 10 || (max && pc > max)) {
      throw new Error(`${label}: indica un PC entero ${max ? `entre 10 y ${max}` : 'de al menos 10'}.`);
    }
    const dex = pokemon[id].dex;
    if (used.has(dex)) throw new Error(`${label}: no se puede repetir una especie.`);
    used.add(dex);
    if (typeof fast !== 'string' || !fast.trim() || typeof charged !== 'string' || !charged.trim()) {
      throw new Error(`${label}: el ataque rápido y el primer ataque cargado son obligatorios.`);
    }
    if (!pool.fast.includes(fast) || !pool.charged.includes(charged) ||
        (second !== '' && (!pool.charged.includes(second) || second === charged))) {
      throw new Error(`${label}: selecciona ataques válidos y cargados diferentes.`);
    }
    return { id, pc, variant, fast, charged, second, ...(rules.shiny && { shiny: true }) };
  });
}
