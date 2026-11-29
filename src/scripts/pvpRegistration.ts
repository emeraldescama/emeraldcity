import { pokemon, moves } from '../data/pvp-catalog.js';
import { leagues, movePool, types, validateEntry } from '../data/pvp-registration.js';

const species = new Map(Object.entries(pokemon));
const names = new Map([...species].map(([id, entry]) => [entry.name, id]));
const namesNormalized = new Map([...names].map(([name, id]) => [name.toLocaleLowerCase('es'), id]));
const moveNames = new Map(Object.entries(moves));
const typeNames = new Map(Object.entries(types));
const translatedMoves: Record<string, string> = { FRUSTRATION: 'Frustración', RETURN: 'Retribución' };
type League = keyof typeof leagues;
type Slot = { id: string; pc: number; variant: string; fast: string; charged: string; second: string };
type Entry = { liga: League; equipo: Slot[] };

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
  let preview = false;
  let trainer = '';
  let saved: Entry | null = null;

  function options(select: HTMLSelectElement, values: string[], placeholder: string, selected = '') {
    select.replaceChildren(new Option(placeholder, ''), ...values.map(id => {
      const [name, type] = moveNames.get(id) ?? [id, 'normal'];
      return new Option(`${translatedMoves[id] ?? name} · ${typeNames.get(type) ?? type}`, id);
    }));
    select.value = values.includes(selected) ? selected : '';
  }

  const slots = [...form.querySelectorAll<HTMLFieldSetElement>('[data-pokemon-slot]')].map(slot => {
    const field = <T extends HTMLElement>(selector: string) => slot.querySelector<T>(selector)!;
    const search = field<HTMLInputElement>('[data-search]');
    const pc = field<HTMLInputElement>('[name=pc]');
    const variant = field<HTMLSelectElement>('[name=variant]');
    const fast = field<HTMLSelectElement>('[name=fast]');
    const charged = field<HTMLSelectElement>('[name=charged]');
    const second = field<HTMLSelectElement>('[name=second]');
    const selectedId = () => namesNormalized.get(search.value.trim().toLocaleLowerCase('es')) ?? '';

    function update(entry?: Slot) {
      const id = selectedId();
      const data = species.get(id);
      search.setCustomValidity(search.value && !data ? 'Selecciona un Pokémon del catálogo.' : '');
      for (const option of [...variant.options].slice(1)) option.disabled = !data?.shadow;
      if (!data?.shadow) variant.value = 'normal';
      const pool = movePool(id, variant.value);
      options(fast, pool?.fast ?? [], 'Selecciona un ataque rápido', entry?.fast ?? fast.value);
      options(charged, pool?.charged ?? [], 'Selecciona un ataque cargado', entry?.charged ?? charged.value);
      options(second, pool?.charged ?? [], 'Sin segundo ataque', entry?.second ?? second.value);
    }

    search.addEventListener('input', () => update());
    variant.addEventListener('change', () => update());
    return {
      pc,
      load(entry?: Slot) {
        search.value = species.get(entry?.id ?? '')?.name ?? '';
        pc.value = entry ? String(entry.pc) : '';
        variant.value = entry?.variant ?? 'normal';
        update(entry);
      },
      read: (): Slot => ({ id: selectedId(), pc: pc.valueAsNumber, variant: variant.value, fast: fast.value, charged: charged.value, second: second.value }),
    };
  });

  function updateLimit() {
    const max = leagues[league.value as League].max;
    slots.forEach(({ pc }) => { pc.max = max ? String(max) : ''; });
  }

  function showForm() {
    form.hidden = false;
    league.value = (preview ? null : saved)?.liga ?? (['super', 'ultra', 'master'][Number(root.querySelector('[data-league][aria-pressed=true]')?.getAttribute('data-league'))] ?? 'super');
    slots.forEach((slot, index) => slot.load(preview ? undefined : saved?.equipo[index]));
    updateLimit();
    result.textContent = '';
    status.textContent = preview ? `Vista de participante para ${trainer}. Puedes probar el formulario sin guardar una inscripción.` : `Entrenador: ${trainer}. ${saved ? 'Ya estás inscrito. Puedes actualizar tu equipo.' : 'Elige tu liga y registra seis Pokémon.'}`;
    submit.textContent = preview ? 'Probar inscripción' : saved ? 'Guardar cambios' : 'Confirmar inscripción';
    adminPreview.textContent = preview ? 'Volver a mi inscripción' : 'Ver como participante';
  }

  league.addEventListener('change', updateLimit);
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
      const datalist = query<HTMLDataListElement>('#pvp-species');
      if (!datalist.children.length) {
        datalist.append(...[...names.keys()].sort((a, b) => a.localeCompare(b, 'es')).map(name => new Option(name)));
      }
      preview = false;
      trainer = data.entrenador;
      saved = data.inscripcion;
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
    try {
      const liga = league.value as League;
      const equipo = validateEntry(liga, slots.map(slot => slot.read()));
      if (preview) {
        result.textContent = 'Equipo válido. La prueba terminó sin registrar una inscripción.';
        return;
      }
      const response = await fetch('/api/torneos-pvp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ liga, equipo }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      saved = data.inscripcion;
      showForm();
      result.textContent = 'Inscripción guardada.';
    } catch (error) {
      result.textContent = error instanceof Error ? error.message : 'No se pudo guardar la inscripción.';
    } finally {
      submit.disabled = false;
      adminPreview.disabled = false;
    }
  });
}
