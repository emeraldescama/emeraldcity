import { pokemon } from './pvp-catalog.js';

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

export function movePool(id, variant) {
  const entry = Object.hasOwn(pokemon, id) ? pokemon[id] : null;
  if (!entry) return null;
  if (variant === 'normal') return entry;
  if (!entry.shadow) return null;
  if (variant === 'shadow') return { fast: entry.shadow.fast, charged: [...entry.shadow.charged, 'FRUSTRATION'] };
  if (variant === 'purified') return { fast: entry.fast, charged: [...entry.charged, 'RETURN'] };
  return null;
}

export function validateEntry(leagueId, team) {
  if (typeof leagueId !== 'string' || !Object.hasOwn(leagues, leagueId)) throw new Error('Selecciona una liga válida.');
  if (!Array.isArray(team) || team.length !== 6) throw new Error('Registra seis Pokémon.');
  const used = new Set();
  const max = leagues[leagueId].max;
  return team.map((slot, index) => {
    const label = `Pokémon ${index + 1}`;
    const { id, pc, variant, fast, charged, second } = slot ?? {};
    const pool = typeof id === 'string' && movePool(id, variant);
    if (!pool) throw new Error(`${label}: selecciona un Pokémon y una variante disponibles.`);
    if (!Number.isSafeInteger(pc) || pc < 10 || (max && pc > max)) {
      throw new Error(`${label}: indica un PC entero ${max ? `entre 10 y ${max}` : 'de al menos 10'}.`);
    }
    const dex = pokemon[id].dex;
    if (used.has(dex)) throw new Error(`${label}: no se puede repetir una especie.`);
    used.add(dex);
    if (!pool.fast.includes(fast) || !pool.charged.includes(charged) ||
        (second !== '' && (!pool.charged.includes(second) || second === charged))) {
      throw new Error(`${label}: selecciona ataques válidos y cargados diferentes.`);
    }
    return { id, pc, variant, fast, charged, second };
  });
}
