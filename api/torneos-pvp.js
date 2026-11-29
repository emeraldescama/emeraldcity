import { sameOrigin } from './_cookies.js';
import { run } from './_miembros.js';
import { currentAccount } from './_sesion.js';
import { validateEntry } from '../src/data/pvp-registration.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  if (req.method === 'POST' && !sameOrigin(req)) {
    return res.status(403).json({ error: 'Petición no permitida.' });
  }

  try {
    const account = await currentAccount(req, res, { approved: true });
    const admin = account.rol === 'principal' || account.rol === 'admin';
    if (req.method === 'GET') {
      const entries = await run(sql => sql.query(
        'SELECT liga, equipo FROM pvp_inscripciones WHERE cuenta_id = $1', [account.id],
      ));
      return res.status(200).json({ entrenador: account.entrenador, admin, inscripcion: entries[0] ?? null });
    }

    const { liga, equipo } = req.body ?? {};
    let team;
    try {
      team = validateEntry(liga, equipo);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const entries = await run(sql => sql.query(
      `INSERT INTO pvp_inscripciones (cuenta_id, liga, equipo)
       SELECT id, $2, $3::jsonb FROM cuentas WHERE id = $1 AND estado = 'aprobada'
       ON CONFLICT (cuenta_id) DO UPDATE SET liga = excluded.liga, equipo = excluded.equipo
       RETURNING liga, equipo`,
      [account.id, liga, JSON.stringify(team)],
    ));
    if (!entries.length) return res.status(403).json({ error: 'Tu cuenta debe estar aprobada.' });
    return res.status(200).json({ inscripcion: entries[0] });
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) {
      console.error('Error de inscripción PvP', error);
      return res.status(503).json({ error: 'El servicio de inscripción no está disponible. Intenta de nuevo.' });
    }
    return res.status(status).json({ error: error.message });
  }
}
