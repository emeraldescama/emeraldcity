import { pokemon, moves } from '../data/pvp-catalog.js';
import spriteIds from '../data/pvp-sprites.json';
import { leagues, movePool, pokemonRestriction, ruleLabels, types, unrestrictedRules, validateEntry } from '../data/pvp-registration.js';

const species = new Map(Object.entries(pokemon));
const names = new Map([...species].map(([id, entry]) => [entry.name, id]));
const namesNormalized = new Map([...names].map(([name, id]) => [name.toLocaleLowerCase('es'), id]));
const normalizeSearch = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
const searchable = [...species].sort(([, a], [, b]) => a.name.localeCompare(b.name, 'es')).map(([id, entry]) => ({
  id, name: entry.name, dex: entry.dex, search: normalizeSearch(entry.name),
  sprite: (spriteIds as Record<string, number>)[id] ?? entry.dex,
}));
const spriteUrl = (id: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const moveNames = new Map(Object.entries(moves));
const typeNames = new Map(Object.entries(types));
const translatedMoves: Record<string, string> = { FRUSTRATION: 'Frustración', RETURN: 'Retribución' };
type League = keyof typeof leagues;
type Slot = { id: string; pc: number; variant: string; fast: string; charged: string; second: string; shiny?: boolean };

type Choice = { id: string; name: string; search: string; detail?: string; type?: string; dex?: number; sprite?: number };

export function typeBadge(type: string, name: string) {
  const badge = document.createElement('span');
  badge.className = 'inline-flex items-center gap-1.5 whitespace-nowrap';
  const icon = document.createElement('img');
  icon.width = icon.height = 17;
  icon.alt = '';
  icon.src = `https://raw.githubusercontent.com/duiker101/pokemon-type-svg-icons/5781623f147f1bf850f426cfe1874ba56a9b75ee/icons/${type}.svg`;
  icon.addEventListener('error', () => { icon.hidden = true; }, { once: true });
  badge.append(icon, document.createTextNode(name));
  return badge;
}

function setupAutocomplete(search: HTMLInputElement, results: HTMLUListElement, empty: HTMLElement, getChoices: () => Choice[], onChange: () => void) {
  let matches: Choice[] = [];
  let active = -1;

  function closeResults() {
    results.hidden = empty.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
  }

  function pick(index: number) {
    search.value = matches[index].name;
    onChange();
    closeResults();
  }

  function showResults() {
    if (search.disabled) return;
    const term = normalizeSearch(search.value.trim());
    const choices = getChoices();
    const prefixes = choices.filter(entry => entry.search.startsWith(term));
    matches = (term.length < 2 ? prefixes : [
      ...prefixes, ...choices.filter(entry => !entry.search.startsWith(term) && entry.search.includes(term)),
    ]).slice(0, 24);
    active = -1;
    search.removeAttribute('aria-activedescendant');
    results.replaceChildren(...matches.map((entry, index) => {
      const option = document.createElement('li');
      option.id = `${results.id}-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      if (entry.sprite !== undefined && entry.dex !== undefined) {
        const image = document.createElement('img');
        image.width = image.height = 36;
        image.alt = '';
        image.src = spriteUrl(entry.sprite);
        const fallback = spriteUrl(entry.dex);
        image.addEventListener('error', () => {
          if (image.src === fallback) image.hidden = true;
          else image.src = fallback;
        });
        option.append(image);
      }
      const label = document.createElement('span');
      label.textContent = entry.name;
      option.append(label);
      if (entry.type && entry.detail) option.append(typeBadge(entry.type, entry.detail));
      option.addEventListener('mousedown', event => event.preventDefault());
      option.addEventListener('click', () => pick(index));
      return option;
    }));
    results.hidden = matches.length === 0;
    empty.hidden = matches.length > 0;
    search.setAttribute('aria-expanded', String(matches.length > 0));
  }

  search.addEventListener('focus', showResults);
  search.addEventListener('click', () => { if (results.hidden) showResults(); });
  search.addEventListener('blur', closeResults);
  search.addEventListener('input', () => {
    onChange();
    showResults();
  });
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (!results.hidden || !empty.hidden)) {
      event.preventDefault();
      event.stopPropagation();
      closeResults();
    } else if (event.key === 'Enter' && !results.hidden && matches.length > 0) {
      event.preventDefault();
      pick(Math.max(0, active));
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.hidden) showResults();
      if (!matches.length) return;
      results.children[active]?.setAttribute('aria-selected', 'false');
      active = event.key === 'ArrowDown' ? (active + 1) % matches.length : (active <= 0 ? matches.length - 1 : active - 1);
      const option = results.children[active];
      option.setAttribute('aria-selected', 'true');
      search.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    }
  });
  return closeResults;
}

export function setupPvpRegistration(root: Element) {
  const query = <T extends HTMLElement>(id: string) => root.querySelector<T>(id)!;
  const dialog = query<HTMLDialogElement>('#pvp-registration');
  const form = query<HTMLFormElement>('#pvp-entry');
  const status = query('#pvp-registration-status');
  const result = query('#pvp-entry-result');
  const signIn = query('#pvp-sign-in');
  const adminPreview = query<HTMLButtonElement>('#pvp-admin-preview');
  const league = form.querySelector<HTMLSelectElement>('[name=liga]')!;
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const share = form.querySelector<HTMLInputElement>('[name=compartirWhatsapp]')!;
  let preview = false;
  let trainer = '';
  let tournamentId = '';
  let rules = unrestrictedRules;
  let permittedPokemon = searchable;
  const entryRules = query('[data-entry-rules]');
  let saved: Partial<Record<League, Slot[]>> = {};

  const slots = [...form.querySelectorAll<HTMLFieldSetElement>('[data-pokemon-slot]')].map(slot => {
    const field = <T extends HTMLElement>(selector: string) => slot.querySelector<T>(selector)!;
    const search = field<HTMLInputElement>('[data-search]');
    const shiny = field<HTMLInputElement>('[name=shiny]');
    const shinyField = field<HTMLElement>('[data-shiny-field]');
    const pc = field<HTMLInputElement>('[name=pc]');
    const variant = field<HTMLSelectElement>('[name=variant]');
    const pcWarning = field<HTMLElement>('[data-pc-warning]');

    function validatePc() {
      const { max, name } = leagues[league.value as League];
      pc.max = max ? String(max) : '';
      const exceeded = max !== null && pc.valueAsNumber > max;
      pc.setAttribute('aria-invalid', String(exceeded));
      const limit = max?.toLocaleString('es-VE', { useGrouping: 'always' });
      const message = exceeded ? `Este Pokémon supera el límite de ${limit} PC de la ${name}. No puedes registrarlo en esta liga.` : '';
      if (pcWarning.textContent !== message) pcWarning.textContent = message;
      pc.setCustomValidity(message);
    }

    pc.addEventListener('input', validatePc);

    function moveField(key: string) {
      const input = field<HTMLInputElement>(`[name=${key}]`);
      const container = input.parentElement!;
      const results = container.querySelector<HTMLUListElement>('ul')!;
      const empty = container.querySelector<HTMLElement>('[data-empty]')!;
      const selectedType = container.querySelector<HTMLElement>('[data-move-type]')!;
      let choices: Choice[] = [];
      const selected = () => choices.find(choice => choice.search === normalizeSearch(input.value.trim()))?.id ?? '';
      function validate() {
        const choice = choices.find(choice => choice.id === selected());
        input.setCustomValidity(input.value && !choice ? 'Selecciona un ataque de la lista.' : '');
        selectedType.hidden = !choice?.type;
        selectedType.replaceChildren(...(choice?.type && choice.detail ? [typeBadge(choice.type, choice.detail)] : []));
      }
      const close = setupAutocomplete(input, results, empty, () => choices, validate);
      return {
        selected,
        load(values: string[], id = selected()) {
          choices = values.map(id => {
            const [english, type] = moveNames.get(id) ?? [id, 'normal'];
            const name = translatedMoves[id] ?? english;
            return { id, name, search: normalizeSearch(name), type, detail: typeNames.get(type) ?? type };
          });
          input.disabled = choices.length === 0;
          input.value = choices.find(choice => choice.id === id)?.name ?? '';
          validate();
          close();
        },
      };
    }
    const fast = moveField('fast');
    const charged = moveField('charged');
    const second = moveField('second');
    const selectedId = () => namesNormalized.get(search.value.trim().toLocaleLowerCase('es')) ?? '';
    let previousPokemon = '';

    function update(entry?: Slot) {
      const id = selectedId();
      if (!entry && id !== previousPokemon) shiny.checked = false;
      previousPokemon = id;
      const data = species.get(id);
      const restriction = data ? pokemonRestriction(id, rules) : '';
      search.setCustomValidity(restriction || (search.value && !data ? 'Selecciona un Pokémon del catálogo.' : ''));
      for (const option of [...variant.options].slice(1)) option.disabled = !data?.shadow;
      if (!data?.shadow) variant.value = 'normal';
      const pool = restriction ? null : movePool(id, variant.value);
      fast.load(pool?.fast ?? [], entry?.fast);
      charged.load(pool?.charged ?? [], entry?.charged);
      second.load(pool?.charged ?? [], entry?.second);
    }

    const results = field<HTMLUListElement>('[data-results]');
    const empty = field<HTMLElement>('[data-empty]');
    const closeResults = setupAutocomplete(search, results, empty, () => permittedPokemon, update);
    variant.addEventListener('change', () => update());
    return {
      validatePc,
      load(entry?: Slot) {
        search.value = species.get(entry?.id ?? '')?.name ?? '';
        pc.value = entry ? String(entry.pc) : '';
        variant.value = entry?.variant ?? 'normal';
        shinyField.hidden = !rules.shiny;
        shiny.required = rules.shiny;
        shiny.checked = entry?.shiny === true;
        update(entry);
        closeResults();
      },
      read: (): Slot => ({ id: selectedId(), pc: pc.valueAsNumber, variant: variant.value, fast: fast.selected(), charged: charged.selected(), second: second.selected(), shiny: shiny.checked }),
    };
  });

  function updateLimit() {
    slots.forEach(slot => slot.validatePc());
  }

  function showForm() {
    form.hidden = false;
    const labels = ruleLabels(rules);
    entryRules.hidden = labels.length === 0;
    entryRules.replaceChildren(...labels.map(label => {
      const item = document.createElement('li');
      item.textContent = label;
      return item;
    }));
    const selected = league.value as League;
    const team = preview ? undefined : saved[selected];
    slots.forEach((slot, index) => slot.load(team?.[index]));
    for (const option of league.options) {
      const id = option.value as League;
      const { name, max } = leagues[id];
      option.textContent = `${name} · ${max ? `hasta ${max} PC` : 'sin tope de PC'}${!preview && saved[id] ? ' · Inscrito' : ''}`;
    }
    updateLimit();
    result.textContent = '';
    status.textContent = preview ? `Vista de participante para ${trainer}. Puedes probar el formulario sin guardar una inscripción.` : `Entrenador: ${trainer}. ${team ? 'Ya estás inscrito en esta liga. Puedes actualizar este equipo.' : 'Registra seis Pokémon para esta liga. Puedes inscribirte también en las otras ligas.'}`;
    submit.textContent = preview ? 'Probar inscripción' : team ? 'Guardar cambios' : 'Confirmar inscripción';
    adminPreview.textContent = preview ? 'Volver a mi inscripción' : 'Ver como participante';
  }

  league.addEventListener('change', showForm);
  adminPreview.addEventListener('click', () => { preview = !preview; showForm(); });

  root.querySelector('#pvp-join')?.addEventListener('click', async () => {
    dialog.showModal();
    status.textContent = 'Comprobando tu cuenta…';
    form.hidden = signIn.hidden = adminPreview.hidden = true;
    try {
      const response = await fetch('/api/torneos-pvp', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) {
        signIn.hidden = response.status !== 401;
        throw new Error(data.error);
      }
      if (data.torneo?.phase !== 'open') throw new Error('Las inscripciones están cerradas.');
      tournamentId = data.torneo.id;
      rules = data.torneo.reglas ?? unrestrictedRules;
      permittedPokemon = searchable.filter(entry => !pokemonRestriction(entry.id, rules));
      preview = false;
      trainer = data.entrenador;
      saved = data.inscripciones ?? {};
      share.checked = data.compartirWhatsapp === true;
      league.value = root.querySelector<HTMLButtonElement>('[data-league][aria-pressed=true]')?.dataset.id ?? 'super';
      adminPreview.hidden = !data.admin;
      showForm();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'No se pudo cargar la inscripción.';
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    result.textContent = '';
    submit.disabled = true;
    adminPreview.disabled = true;
    league.disabled = true;
    try {
      const liga = league.value as League;
      const equipo = validateEntry(liga, slots.map(slot => slot.read()), rules);
      if (preview) {
        result.textContent = 'Equipo válido. La prueba terminó sin registrar una inscripción.';
        return;
      }
      const response = await fetch('/api/torneos-pvp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ torneo: tournamentId, liga, equipo, compartirWhatsapp: share.checked }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      saved[liga] = data.inscripcion.equipo;
      showForm();
      result.textContent = `Inscripción guardada en ${leagues[liga].name}. Puedes elegir otra liga para inscribirte también.`;
      root.dispatchEvent(new Event('pvp:updated'));
    } catch (error) {
      result.textContent = error instanceof Error ? error.message : 'No se pudo guardar la inscripción.';
    } finally {
      submit.disabled = false;
      adminPreview.disabled = false;
      league.disabled = false;
    }
  });
}
