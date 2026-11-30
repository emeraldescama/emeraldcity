import { leagues, ruleLabels, speciesNames, types, unrestrictedRules } from '../data/pvp-registration.js';
import { pokemon, moves } from '../data/pvp-catalog.js';
import spriteIds from '../data/pvp-sprites.json';
import { typeBadge } from './pvpRegistration';

type League = keyof typeof leagues;
type Slot = { id: string; pc: number; variant: string; fast: string; charged: string; second: string; shiny?: boolean };
type Player = { id: string; entrenador: string; liga: League; equipo?: Slot[] };
type Score = { winsA: number; winsB: number };
type Match = { key: string; a: string | null; b: string | null; winner: string | null; loser: string | null; ready: boolean; bye: boolean; waitingA?: boolean; waitingB?: boolean; score?: Score };
type Bracket = { rounds: Match[][]; third: Match | null; podium: (string | null)[] };
type Tournament = { id: string; version: number; title: string; reglas?: typeof unrestrictedRules; phase: 'open' | 'running' | 'finished'; participants: Player[]; brackets: Partial<Record<League, Bracket>> };
const catalog = new Map(Object.entries(pokemon));
const attacks = new Map(Object.entries(moves));
const attackTypes = new Map(Object.entries(types));
const roundNames = ['Final', 'Semifinal', 'Cuartos', 'Octavos', 'Dieciseisavos', 'Treintaidosavos'];
const reporting = 'Graben la pantalla durante cada combate. Al terminar, envíen el marcador y el video a Ronny Martinez, administrador de Emerald City.';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, classes = '', content = '') {
  const element = document.createElement(tag);
  element.className = classes;
  element.textContent = content;
  return element;
}

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>, value?: string) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, attribute] of Object.entries(attributes)) node.setAttribute(key, String(attribute));
  if (value) node.textContent = value;
  return node;
}

function bracketSvg(tournament: Tournament, bracket: Bracket, league: League, name: (id: string | null) => string) {
  const { rounds, third, podium } = bracket;
  const banks = rounds.length - 1;
  const center = banks * 182 + 170;
  const width = center * 2;
  const finalY = 104 + Math.max(0, rounds[0].length / 2 - 1) * 38;
  const height = Math.max(300, 220 + Math.ceil(rounds[0].length / 2) * 76);
  const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': 'Cuadro de eliminatorias' });
  svg.style.minWidth = `${width * .8}px`;
  svg.classList.add('w-full', 'h-auto');
  svg.append(svgNode('rect', { width, height, fill: '#091713', rx: 14 }));
  const text = (x: number, y: number, value: string, fill = '#ecfdf5', size = 14, anchor = 'middle') => {
    svg.append(svgNode('text', { x, y, fill, 'font-size': size, 'font-family': 'system-ui, sans-serif', 'text-anchor': anchor }, value));
  };
  const coordinates = (round: number, index: number) => {
    const half = rounds[round].length / 2;
    if (round === banks) return { x: center - 80, y: finalY };
    return {
      x: index < half ? 18 + round * 182 : width - 178 - round * 182,
      y: 104 + (((index % half) + .5) * 2 ** round - .5) * 76,
    };
  };
  text(center, 30, tournament.title, '#a7f3d0', 21);
  text(center, 52, leagues[league].name + ' · Al mejor de 3', '#a1b8af');
  rounds.forEach((round, index) => round.forEach((_, position) => {
    if (index === banks) return;
    const { x, y } = coordinates(index, position);
    const next = coordinates(index + 1, Math.floor(position / 2));
    const left = position < round.length / 2;
    const from = x + (left ? 160 : 0);
    const to = next.x + (left ? 0 : 160);
    const middle = (from + to) / 2;
    svg.append(svgNode('path', { d: `M ${from} ${y + 23} H ${middle} V ${next.y + 23} H ${to}`, fill: 'none', stroke: '#629b83' }));
  }));
  const box = (match: Match, x: number, y: number) => {
    svg.append(svgNode('rect', { x, y, width: 160, height: 46, rx: 6, fill: '#142b23', stroke: '#386b57' }));
    [match.a, match.b].forEach((id, i) => {
      const pending = i ? match.waitingB : match.waitingA;
      const label = id ? name(id) : pending ? 'Por definir' : 'Pase libre';
      text(x + 8, y + 17 + i * 20, label.length > 17 ? label.slice(0, 16) + '…' : label, match.winner && match.winner === id ? '#6ee7b7' : '#ecfdf5', 12, 'start');
      if (match.score) text(x + 148, y + 17 + i * 20, String(i ? match.score.winsB : match.score.winsA), '#a7f3d0', 13);
    });
  };
  rounds.forEach((round, index) => round.forEach((match, position) => {
    const { x, y } = coordinates(index, position);
    if (position === 0 || position === round.length / 2) text(x + 80, 83, roundNames[banks - index], '#a1b8af');
    box(match, x, y);
  }));
  if (third) {
    const y = finalY + 76;
    text(center, y - 8, 'Tercer lugar', '#a1b8af');
    box({ ...third, waitingA: !third.a, waitingB: !third.b }, center - 80, y);
  }
  text(center, height - 26, podium.slice(0, third || rounds.length > 1 ? 3 : 2).map((id, i) => `${i + 1}.º ${id ? name(id) : 'Por definir'}`).join('   ·   '), '#a7f3d0', 15);
  return svg;
}

async function exportPng(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('class');
  copy.removeAttribute('style');
  const xml = new XMLSerializer().serializeToString(copy);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('No se pudo cargar el cuadro.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    const { width, height } = svg.viewBox.baseVal;
    const scale = Math.min(2, 4096 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo generar el PNG.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo generar el PNG.')), 'image/png');
    });
  } finally { URL.revokeObjectURL(url); }
}

function teamCard(player: Player) {
  const card = el('details', 'rounded-xl border border-zinc-700 p-3');
  card.append(el('summary', 'cursor-pointer font-bold text-emerald-300', player.entrenador));
  const list = el('div', 'mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6');
  player.equipo?.forEach(slot => {
    const species = catalog.get(slot.id);
    const item = el('article', 'rounded-xl border border-zinc-700 bg-zinc-950 p-3');
    if (species) {
      const image = el('img', 'mx-auto');
      const sprite = (spriteIds as Record<string, number>)[slot.id] ?? species.dex;
      const base = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
      image.src = `${base}${sprite}.png`;
      image.addEventListener('error', () => {
        if (sprite !== species.dex) image.src = `${base}${species.dex}.png`;
      }, { once: true });
      image.loading = 'lazy';
      image.alt = '';
      image.width = image.height = 72;
      item.append(image);
    }
    item.append(el('h4', 'font-bold', species?.name ?? slot.id));
    const variant = { shadow: 'Oscuro', purified: 'Purificado', normal: 'Normal' }[slot.variant];
    item.append(el('p', 'text-sm text-emerald-300', `${slot.pc} PC · ${variant ?? ''}${slot.shiny ? ' · Shiny' : ''}`));
    const selectedAttacks = [
      { id: slot.fast, kind: 'Rápido' },
      { id: slot.charged, kind: 'Cargado' },
      ...(slot.second ? [{ id: slot.second, kind: 'Segundo cargado' }] : []),
    ];
    selectedAttacks.forEach(({ id, kind }) => {
      if (!id) {
        item.append(el('p', 'mt-1 text-sm text-red-300', `${kind}: sin registrar`));
        return;
      }
      const [label, type] = attacks.get(id) ?? [id, ''];
      const attack = el('p', 'mt-1 text-sm text-zinc-300');
      const attackName = id === 'FRUSTRATION' ? 'Frustración' : id === 'RETURN' ? 'Retribución' : label;
      attack.append(el('span', 'block', `${kind}: ${attackName}`));
      if (type) attack.append(typeBadge(type, attackTypes.get(type) ?? type));
      item.append(attack);
    });
    list.append(item);
  });
  card.append(list);
  return card;
}

export function setupPvpTournament(root: Element) {
  const query = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const status = query('#pvp-current');
  const join = query('#pvp-join');
  const tabs = query('[data-leagues]');
  const view = query('[data-tournament-view]');
  const adminPanel = query('[data-admin]');
  const open = query<HTMLFormElement>('[data-open]');
  const start = query<HTMLButtonElement>('[data-start]');
  const reset = query<HTMLButtonElement>('[data-reset]');
  const adminMatches = query('[data-admin-matches]');
  const adminStatus = query('[data-admin-status]');
  const banSearch = query<HTMLInputElement>('[data-ban-search]');
  const banOptions = query<HTMLSelectElement>('[data-ban-options]');
  const addBan = query<HTMLButtonElement>('[data-ban-add]');
  const banList = query('[data-ban-list]');
  const bannedDex = new Set<number>();
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const speciesOptions = [...speciesNames].sort(([, a], [, b]) => a.localeCompare(b, 'es'));

  function renderBans() {
    const search = normalize(banSearch.value.trim());
    const available = speciesOptions.filter(([dex, name]) => !bannedDex.has(dex) && normalize(name).includes(search));
    banOptions.replaceChildren(...available.map(([dex, name]) => new Option(name, String(dex))));
    addBan.disabled = !available.length;
    banList.replaceChildren(...[...bannedDex].map(dex => {
      const item = el('li', '');
      const remove = el('button', 'rounded-full border border-zinc-600 px-3 py-1 text-sm', `${speciesNames.get(dex)} ×`);
      remove.type = 'button';
      remove.setAttribute('aria-label', `Quitar veto de ${speciesNames.get(dex)}`);
      remove.addEventListener('click', () => { bannedDex.delete(dex); renderBans(); });
      item.append(remove);
      return item;
    }));
  }
  banSearch.addEventListener('input', renderBans);
  banSearch.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
  addBan.addEventListener('click', () => {
    if (!banOptions.value) return;
    bannedDex.add(Number(banOptions.value));
    banSearch.value = '';
    renderBans();
  });
  renderBans();

  let tournament: Tournament | null = null;
  let admin = false;
  let registeredIds: Partial<Record<League, string>> = {};
  let whatsappContacts: Partial<Record<League, { rival: string; telefono: string }>> = {};
  let sharingWhatsapp = false;
  let signedIn = false;
  let contactStatus = '';

  let league: League = 'super';
  let busy = false;
  let dataRevision = 0;
  let pngUrl: string | null = null;

  async function read(personal = false) {
    const revision = dataRevision;
    const response = await fetch('/api/torneos-pvp' + (personal ? '' : '?publico=1'), { cache: 'no-store' });
    if (personal && [401, 403].includes(response.status)) {
      if (signedIn) {
        signedIn = admin = sharingWhatsapp = false;
        registeredIds = whatsappContacts = {};
        render();
        await read();
      }
      return;
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'No se pudo cargar el torneo.');
    const incoming: Tournament | null = data.torneo;
    if (revision !== dataRevision || (incoming && tournament?.id === incoming.id && incoming.version < tournament.version)) return;
    let personalChanged = false;
    if (personal) {
      const contacts = data.contrincantesWhatsapp ?? {};
      const participants = data.participantes ?? {};
      personalChanged = !signedIn || admin !== data.admin || sharingWhatsapp !== data.compartirWhatsapp ||
        JSON.stringify(contacts) !== JSON.stringify(whatsappContacts) ||
        JSON.stringify(participants) !== JSON.stringify(registeredIds);
      signedIn = true;
      admin = data.admin;
      registeredIds = participants;
      sharingWhatsapp = data.compartirWhatsapp === true;
      whatsappContacts = contacts;
    }
    const changed = incoming?.id !== tournament?.id || incoming?.version !== tournament?.version;
    tournament = incoming;
    if (changed || personalChanged) render();
  }

  async function update(action: string, fields: Record<string, unknown> = {}, feedback = adminStatus) {
    if (busy) return;
    busy = true;
    feedback.textContent = 'Guardando…';
    try {
      const response = await fetch('/api/torneos-pvp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: action, torneo: tournament?.id, version: tournament?.version, ...fields }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'No se pudo guardar el cambio.');
      dataRevision++;
      tournament = data.torneo;
      if (action === 'contacto') {
        sharingWhatsapp = fields.compartirWhatsapp === true;
        contactStatus = sharingWhatsapp ? 'WhatsApp compartido con tus rivales asignados.' : 'Dejaste de compartir tu WhatsApp.';
      }
      render();
      if (action === 'abrir') {
        open.reset();
        bannedDex.clear();
        renderBans();
      }
      adminStatus.textContent = 'Cambio guardado.';
    } catch (error) {
      if (error instanceof Error) feedback.textContent = error.message;
      await read().catch(() => {});
    } finally { busy = false; }
  }

  function render() {
    adminPanel.hidden = !admin;
    open.hidden = Boolean(tournament);
    start.hidden = tournament?.phase !== 'open';
    reset.hidden = tournament?.phase !== 'finished';
    join.hidden = tournament?.phase !== 'open';
    tabs.hidden = !tournament;
    adminMatches.replaceChildren();
    if (pngUrl) {
      URL.revokeObjectURL(pngUrl);
      pngUrl = null;
    }
    view.replaceChildren();
    if (!tournament) {
      status.textContent = 'Todavía no hay un torneo abierto.';
      return;
    }
    const phase = { open: 'Inscripciones abiertas', running: 'En curso', finished: 'Finalizado' }[tournament.phase];
    status.textContent = `${tournament.title} · ${phase}`;
    const rules = ruleLabels(tournament.reglas);
    if (rules.length) {
      const summary = el('section', 'space-y-2 rounded-xl border border-zinc-700 p-4');
      summary.append(el('h2', 'font-bold text-emerald-300', 'Reglas del torneo'));
      const list = el('ul', 'list-disc space-y-1 pl-5 text-sm');
      rules.forEach(rule => list.append(el('li', '', rule)));
      summary.append(list);
      view.append(summary);
    }
    const players = tournament.participants.filter(player => player.liga === league);
    const name = (id: string | null) => players.find(player => player.id === id)?.entrenador ?? 'Por definir';
    const bracket = tournament.brackets[league];
    const panel = el('section', 'space-y-4 rounded-2xl border border-emerald-500/25 bg-zinc-900/80 p-5');
    panel.append(el('h2', 'text-2xl font-black', bracket ? 'Cuadro de eliminatorias' : 'Entrenadores inscritos'));
    panel.append(el('p', 'text-zinc-300', `${players.length} inscritos · ${leagues[league].name}`));
    view.append(panel);
    if (!bracket) {
      const list = el('ul', 'space-y-1');
      players.forEach(player => list.append(el('li', '', player.entrenador)));
      panel.append(players.length ? list : el('p', 'text-zinc-400', 'Todavía no hay inscritos en esta liga.'));
      if (tournament.phase !== 'open') panel.append(el('p', 'text-zinc-300', 'Esta liga quedó sin cruces porque necesitaba al menos dos inscritos.'));
      return;
    }
    const image = bracketSvg(tournament, bracket, league, name);
    const scroll = el('div', 'overflow-x-auto rounded-xl');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label', 'Desplazar cuadro de eliminatorias');
    scroll.append(image);
    const exportButton = el('button', 'rounded-xl border border-emerald-500/40 px-4 py-2 font-bold text-emerald-300', 'Descargar clasificación (PNG)');
    const exportError = el('p', 'text-sm text-red-300');
    exportError.setAttribute('role', 'status');
    const savePng = el('a', 'font-bold text-emerald-300 underline', 'Guardar imagen PNG');
    savePng.download = 'clasificacion-pvp.png';
    const openPng = el('a', 'text-sm text-zinc-200 underline', 'Abrir imagen');
    openPng.target = '_blank';
    openPng.rel = 'noopener noreferrer';
    const exportLinks = el('div', 'space-x-4');
    exportLinks.hidden = true;
    exportLinks.append(savePng, openPng);
    exportButton.addEventListener('click', async () => {
      exportButton.disabled = true;
      exportError.textContent = '';
      try {
        const png = await exportPng(image);
        if (!panel.isConnected) return;
        pngUrl = URL.createObjectURL(png);
        savePng.href = openPng.href = pngUrl;
        exportLinks.hidden = false;
        exportButton.hidden = true;
        savePng.focus();
      } catch {
        exportError.textContent = 'No se pudo preparar la imagen. Vuelve a intentarlo.';
      } finally { exportButton.disabled = false; }
    });
    panel.append(exportButton, exportLinks, scroll, exportError);
    const encounters = [...bracket.rounds.flat(), ...(bracket.third ? [bracket.third] : [])];
    const rankings = el('section', 'space-y-2 rounded-xl border border-zinc-700 p-4');
    rankings.append(el('h3', 'font-black', 'Posiciones'));
    const standings = el('ol', 'list-decimal space-y-1 pl-6');
    bracket.podium.slice(0, players.length >= 3 ? 3 : 2).forEach(id => standings.append(el('li', '', name(id))));
    rankings.append(standings);
    const records = players.map(player => {
      const wins = encounters.filter(match => match.score && match.winner === player.id).length;
      const losses = encounters.filter(match => match.score && match.loser === player.id).length;
      return { player, wins, losses };
    });
    const recordsList = el('ul', 'mt-3 divide-y divide-zinc-700');
    records.forEach(({ player, wins, losses }) => {
      recordsList.append(el('li', 'py-1 text-sm text-zinc-200', `${player.entrenador} · ${wins} G / ${losses} P`));
    });
    rankings.append(el('h4', 'mt-3 text-sm font-bold', 'Encuentros ganados y perdidos'), recordsList);
    panel.append(rankings, el('p', 'text-sm text-zinc-300', 'Eliminación directa al mejor de tres. Elige tres de los seis Pokémon registrados para cada combate.'));
    const teams = el('section', 'space-y-3');
    teams.append(el('h2', 'text-2xl font-black', 'Equipos públicos'));
    players.forEach(player => teams.append(teamCard(player)));

    const own = registeredIds[league];
    const next = own && encounters.find(match => match.ready && match.a && match.b && !match.score && [match.a, match.b].includes(own));
    if (own && tournament.phase === 'running') {
      const contact = el('section', 'space-y-2 rounded-xl border border-zinc-700 p-4');
      const feedback = el('p', 'text-sm text-emerald-200', contactStatus);
      feedback.setAttribute('role', 'status');
      contact.append(el('h3', 'font-black', 'WhatsApp del torneo'));
      if (next) {
        const rivalId = next.a === own ? next.b : next.a;
        const rival = name(rivalId);
        contact.append(el('p', 'font-bold', `Tu próximo encuentro · ${rival}`), el('p', 'text-sm text-zinc-300', reporting));
        const whatsapp = whatsappContacts[league];
        if (whatsapp?.rival === rivalId) {
          const link = el('a', 'inline-block font-bold text-emerald-300', `Coordinar por WhatsApp · +${whatsapp.telefono}`);
          link.href = `https://wa.me/${whatsapp.telefono}?text=${encodeURIComponent(`Hola, ${rival}. ¿Cuándo jugamos nuestro encuentro de ${tournament.title}? ${reporting}`)}`;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          contact.append(link);
        } else {
          contact.append(el('p', 'text-sm text-zinc-300', 'El WhatsApp de tu rival aparecerá cuando lo comparta para este torneo. Si necesitas coordinar antes, avísale al administrador.'));
        }
      }
      contact.append(el('p', 'text-sm text-zinc-300', 'Al compartir tu WhatsApp, solo tus rivales asignados pueden verlo durante sus cruces pendientes.'));
      const share = el('button', 'rounded-xl border border-emerald-500/40 px-3 py-2 font-bold text-emerald-300', sharingWhatsapp ? 'Dejar de compartir mi WhatsApp' : 'Compartir mi WhatsApp con mis rivales');
      share.type = 'button';
      share.addEventListener('click', () => { void update('contacto', { compartirWhatsapp: !sharingWhatsapp }, feedback); });
      contact.append(share, feedback);
      view.append(contact);
    }
    view.append(teams);

    if (admin) {
      adminMatches.append(el('h3', 'font-bold text-emerald-300', `Resultados · ${leagues[league].name}`));
      encounters.filter(match => match.ready && match.a && match.b).forEach(match => {
        const form = el('form', 'flex flex-wrap items-center gap-2 rounded-xl border border-zinc-700 p-3');
        const label = match.key === 'third' ? 'Tercer lugar' : roundNames[bracket.rounds.length - 1 - Number(match.key.split('-')[0])];
        form.append(el('strong', 'basis-full', `${label} · ${name(match.a)} vs. ${name(match.b)}`));
        const select = el('select', 'min-w-0 rounded-lg bg-zinc-800 p-2');
        select.setAttribute('aria-label', 'Marcador del encuentro');
        select.required = true;
        select.append(new Option('Selecciona el resultado', ''));
        for (const [a, b] of [[2, 0], [2, 1], [1, 2], [0, 2]]) {
          select.append(new Option(`${a > b ? name(match.a) : name(match.b)} gana ${Math.max(a, b)}–${Math.min(a, b)}`, `${a},${b}`));
        }
        select.value = match.score ? `${match.score.winsA},${match.score.winsB}` : '';
        const submit = el('button', 'rounded-lg border border-emerald-500/40 px-3 py-2 font-bold text-emerald-300', 'Guardar resultado');
        form.append(select, submit);
        form.addEventListener('submit', event => {
          event.preventDefault();
          const [winsA, winsB] = select.value.split(',').map(Number);
          if (match.score && (winsA === 2) !== (match.score.winsA === 2) &&
              !window.confirm('¿Cambiar el ganador? Se limpiarán los resultados posteriores que dependan de este cruce.')) return;
          void update('resultado', { liga: league, cruce: match.key, winsA, winsB });
        });
        adminMatches.append(form);
      });
    }
  }

  tabs.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(button => {
    button.addEventListener('click', () => {
      league = button.dataset.id as League;
      tabs.querySelectorAll('[data-id]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === button)));
      render();
    });
  });
  open.addEventListener('submit', event => {
    event.preventDefault();
    const form = new FormData(open);
    void update('abrir', {
      titulo: form.get('titulo'),
      reglas: { shiny: form.has('shiny'), allowedTypes: form.getAll('allowedType'), bannedDex: [...bannedDex] },
    });
  });
  start.addEventListener('click', () => {
    if (window.confirm('¿Cerrar las inscripciones, bloquear los equipos y generar los cruces?')) void update('iniciar');
  });
  reset.addEventListener('click', () => {
    if (window.confirm('¿Resetear el torneo? Se archivarán las inscripciones y los resultados actuales, y podrás abrir otro torneo.')) void update('resetear');
  });
  root.addEventListener('pvp:updated', () => { void read(true).catch(() => {}); });
  void read().then(() => { if (!tournament) render(); }).catch(error => { status.textContent = error.message; });
  void read(true).catch(() => {});
  window.setInterval(() => { if (!document.hidden && !busy) void read(signedIn).catch(() => {}); }, 15000);
}
