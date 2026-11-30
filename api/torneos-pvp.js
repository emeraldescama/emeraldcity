import { randomInt, randomUUID } from 'node:crypto';
import { sameOrigin } from './_cookies.js';
import { DbError, normalizePhone, run } from './_miembros.js';
import { currentAccount } from './_sesion.js';
import { leagues, unrestrictedRules, validateEntry, validateRules } from '../src/data/pvp-registration.js';
import { generateBracket, resolveBracket } from '../src/data/pvp-bracket.js';

const isAdmin = account => account?.rol === 'principal' || account?.rol === 'admin';
const fail = (status, message) => { throw new DbError(status, message); };
const matches = view => [...view.rounds.flat(), ...(view.third ? [view.third] : [])];

function accountEntries(entries, accountId) {
  if (!entries) return {};
  const legacy = entries[accountId];
  return Object.fromEntries(Object.keys(leagues).flatMap(liga => {
    const entry = entries[`${accountId}:${liga}`] ?? (legacy?.liga === liga ? legacy : null);
    return entry ? [[liga, entry]] : [];
  }));
}

async function opponentContacts(row, entries) {
  if (row?.data.phase !== 'running') return {};
  const { brackets, entries: participants, contactAccounts = {} } = row.data;
  const contacts = Object.entries(entries).flatMap(([liga, entry]) => {
    if (!brackets[liga]) return [];
    const match = matches(resolveBracket(brackets[liga])).find(match =>
      match.ready && match.a && match.b && !match.score && [match.a, match.b].includes(entry.id),
    );
    if (!match) return [];
    const rival = match.a === entry.id ? match.b : match.a;
    const key = Object.keys(participants).find(key => participants[key].id === rival);
    const accountId = key?.split(':')[0];
    return accountId && contactAccounts[accountId] === true ? [{ liga, rival, accountId }] : [];
  });
  if (!contacts.length) return {};
  const rows = await run(sql => sql.query(
    `SELECT c.id, m.telefono FROM cuentas c JOIN miembros m ON m.id = c.miembro_id
     WHERE c.id = ANY($1::text[]) AND c.estado = 'aprobada'`,
    [contacts.map(contact => contact.accountId)],
  ));
  const phones = new Map(rows.map(row => [row.id, normalizePhone(row.telefono)]));
  return Object.fromEntries(contacts.flatMap(({ liga, rival, accountId }) => {
    const telefono = phones.get(accountId);
    return telefono ? [[liga, { rival, telefono }]] : [];
  }));
}

function publicState(row) {
  if (!row) return null;
  const { entries, brackets, title, phase } = row.data;
  const participants = Object.values(entries).map(({ id, entrenador, liga, equipo }) => ({
    id, entrenador, liga, ...(phase === 'open' ? {} : { equipo }),
  }));
  return {
    id: row.id, version: row.version, title, phase, participants, reglas: row.data.rules ?? unrestrictedRules,
    brackets: Object.fromEntries(Object.entries(brackets).map(([liga, bracket]) => [liga, resolveBracket(bracket)])),
  };
}

async function activeTournament() {
  const rows = await run(sql => sql.query('SELECT id::text, version, data FROM pvp_torneos WHERE activo'));
  return rows[0] ?? null;
}

function shuffle(ids) {
  for (let index = ids.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [ids[index], ids[other]] = [ids[other], ids[index]];
  }
  return ids;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  if (req.method === 'POST' && !sameOrigin(req)) return res.status(403).json({ error: 'Petición no permitida.' });

  try {
    if (req.method === 'GET') {
      if (req.query?.anuncio === '1') {
        const rows = await run(sql => sql.query(
          `SELECT data->>'title' AS titulo FROM pvp_torneos WHERE activo AND data->>'phase' = 'open'`,
        ));
        return res.status(200).json({ torneo: rows[0] ?? null });
      }
      if (req.query?.publico === '1') {
        return res.status(200).json({ torneo: publicState(await activeTournament()) });
      }
      const account = await currentAccount(req, res, { optional: true });
      if (account?.estado !== 'aprobada') fail(account ? 403 : 401, account ? 'Tu cuenta todavía no está aprobada.' : 'Inicia sesión para continuar.');
      const row = await activeTournament();
      const entries = Object.entries(accountEntries(row?.data.entries, account.id));
      return res.status(200).json({
        entrenador: account.entrenador, admin: isAdmin(account), torneo: publicState(row),
        participantes: Object.fromEntries(entries.map(([liga, entry]) => [liga, entry.id])),
        inscripciones: Object.fromEntries(entries.map(([liga, entry]) => [liga, entry.equipo])),
        compartirWhatsapp: row?.data.contactAccounts?.[account.id] === true,
        contrincantesWhatsapp: await opponentContacts(row, Object.fromEntries(entries)),
      });
    }

    const account = await currentAccount(req, res, { approved: true });
    if (account.estado !== 'aprobada') fail(403, 'Tu cuenta debe estar aprobada.');
    const { accion = 'inscribir', torneo, version, liga, equipo } = req.body ?? {};
    if (!['inscribir', 'contacto'].includes(accion) && !isAdmin(account)) fail(403, 'Solo un administrador puede gestionar torneos.');
    if (accion === 'abrir') {
      const title = typeof req.body.titulo === 'string' ? req.body.titulo.trim() : '';
      if (!title || title.length > 80) fail(400, 'Escribe un nombre de torneo de 1 a 80 caracteres.');
      let rules;
      try { rules = validateRules(req.body.reglas); } catch (error) { fail(400, error.message); }
      const data = { title, phase: 'open', rules, entries: {}, brackets: {} };
      const rows = await run(sql => sql.query(
        'INSERT INTO pvp_torneos (data) VALUES ($1::jsonb) ON CONFLICT (activo) WHERE activo DO NOTHING RETURNING id::text, version, data',
        [JSON.stringify(data)],
      ));
      if (!rows.length) fail(409, 'Ya hay un torneo abierto.');
      return res.status(201).json({ torneo: publicState(rows[0]) });
    }

    const row = await activeTournament();
    if (!row || row.id !== torneo) fail(409, 'El torneo cambió. Actualiza la página y vuelve a intentarlo.');
    if (!['inscribir', 'contacto'].includes(accion) && row.version !== version) fail(409, 'El torneo se actualizó. Revisa los cambios antes de volver a intentarlo.');
    const data = row.data;
    let active = true;
    if (accion === 'inscribir') {
      if (data.phase !== 'open') fail(409, 'Las inscripciones están cerradas.');
      let team;
      try { team = validateEntry(liga, equipo, data.rules); } catch (error) { fail(400, error.message); }
      const id = accountEntries(data.entries, account.id)[liga]?.id ?? randomUUID();
      if (Object.values(data.entries).filter(entry => entry.liga === liga && entry.id !== id).length >= 64) {
        fail(409, 'Esta liga ya tiene 64 inscritos.');
      }
      // Only migrate the old key when editing its league, retaining its public participant ID.
      if (data.entries[account.id]?.liga === liga) delete data.entries[account.id];
      data.entries[`${account.id}:${liga}`] = { id, entrenador: account.entrenador, liga, equipo: team };
      if (typeof req.body.compartirWhatsapp === 'boolean') {
        data.contactAccounts ??= {};
        data.contactAccounts[account.id] = req.body.compartirWhatsapp;
      }
    } else if (accion === 'contacto') {
      if (data.phase !== 'running' || !Object.keys(accountEntries(data.entries, account.id)).length) {
        fail(403, 'Debes estar inscrito en el torneo en curso.');
      }
      if (typeof req.body.compartirWhatsapp !== 'boolean') fail(400, 'Preferencia de WhatsApp no válida.');
      data.contactAccounts ??= {};
      data.contactAccounts[account.id] = req.body.compartirWhatsapp;
    } else if (accion === 'iniciar') {
      if (data.phase !== 'open') fail(409, 'El torneo ya comenzó.');
      for (const id of Object.keys(leagues)) {
        const pool = Object.values(data.entries).filter(entry => entry.liga === id).map(entry => entry.id);
        if (pool.length >= 2) data.brackets[id] = generateBracket(shuffle(pool));
      }
      if (!Object.keys(data.brackets).length) fail(400, 'Necesitas al menos dos entrenadores en una misma liga.');
      data.phase = 'running';
    } else if (accion === 'resultado') {
      const bracket = Object.hasOwn(data.brackets, liga) ? data.brackets[liga] : null;
      if (!bracket || data.phase === 'open') fail(400, 'Esta liga no tiene cruces.');
      const match = matches(resolveBracket(bracket)).find(match => match.key === req.body.cruce);
      if (!match?.ready || !match.a || !match.b) fail(409, 'El cruce todavía no tiene dos contrincantes.');
      const { winsA, winsB } = req.body;
      if (!Number.isInteger(winsA) || !Number.isInteger(winsB) ||
          !((winsA === 2 && [0, 1].includes(winsB)) || (winsB === 2 && [0, 1].includes(winsA)))) {
        fail(400, 'Indica un marcador válido al mejor de tres.');
      }
      bracket.results[match.key] = { a: match.a, b: match.b, winsA, winsB };
      const resolved = resolveBracket(bracket);
      for (const downstream of matches(resolved)) {
        if (!downstream.score) delete bracket.results[downstream.key];
      }
      data.phase = Object.values(data.brackets).every(value => {
        const view = resolveBracket(value);
        return view.podium[0] && (!view.third || view.podium[2]);
      }) ? 'finished' : 'running';
    } else if (accion === 'resetear') {
      if (data.phase !== 'finished') fail(409, 'Termina todos los encuentros antes de resetear.');
      active = false;
    } else {
      fail(400, 'Acción no reconocida.');
    }

    const rows = await run(sql => sql.query(
      `UPDATE pvp_torneos SET data = $3::jsonb, version = version + 1, activo = $4
       WHERE id = $1::bigint AND version = $2 AND activo RETURNING id::text, version, data`,
      [row.id, row.version, JSON.stringify(data), active],
    ));
    if (!rows.length) fail(409, 'Alguien actualizó el torneo. Intenta nuevamente.');
    return res.status(200).json({
      torneo: active ? publicState(rows[0]) : null,
      ...(accion === 'inscribir' && { inscripcion: { liga, equipo: data.entries[`${account.id}:${liga}`].equipo } }),
    });
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) {
      console.error('Error de torneo PvP', error);
      return res.status(503).json({ error: 'El servicio de torneos no está disponible. Intenta de nuevo.' });
    }
    return res.status(status).json({ error: error.message });
  }
}
