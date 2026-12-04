/*
 * Función de servidor (Vercel) de Amigo Invisible.
 *
 * Todo entra por POST /api/amigo con un JSON { accion, ... }:
 *   crear      → crea un grupo; devuelve su id y la clave del organizador
 *   grupo      → datos públicos del grupo (para la página de inscripción)
 *   unirse     → anota a una persona: nombre, celular y hasta 3 pistas (opcionales)
 *   organizar  → lista de anotados (necesita la clave del organizador); después
 *                del sorteo incluye el link personal de cada uno, para que el
 *                organizador se lo mande por WhatsApp
 *   quitar     → saca a alguien antes del sorteo (clave del organizador)
 *   sortear    → hace el sorteo (clave del organizador)
 *   yo         → datos de un participante y, si ya hubo sorteo, a quién le regala
 *   resultados → nombres del grupo, para el link único que se manda al grupo
 *   confirmar  → desde el link único: nombre + últimos 4 números del celular
 *                → devuelve el link personal de esa persona
 *
 * La clave del organizador solo viaja en su link privado; en la base se guarda
 * su "huella" (hash). La respuesta del sorteo nunca le llega al organizador:
 * solo recibe los links, que cada persona abre en su celular.
 */
const crypto = require('crypto');
const db = require('./_lib/db');
const { sortear } = require('./_lib/sorteo');

const VENCE_SEGUNDOS = 180 * 24 * 60 * 60; // los grupos se borran solos a los 180 días
const MIN_PARTICIPANTES = 2; // con 1 sola persona no hay a quién regalarle
const MAX_PARTICIPANTES = 100;
const LARGO = { grupo: 60, nombre: 40, gusto: 100 };
const MAX_INTENTOS = 5; // intentos fallidos con los 4 números del celular…
const BLOQUEO_SEGUNDOS = 30 * 60; // …por persona, cada media hora

// ---------- utilidades ----------
class ErrorApp extends Error {
  constructor(status, codigo, mensaje) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

const idAzar = (bytes) => crypto.randomBytes(bytes).toString('base64url');
const huella = (clave) => crypto.createHash('sha256').update(String(clave)).digest('hex');

function claveCorrecta(clave, huellaGuardada) {
  if (typeof clave !== 'string' || !clave || typeof huellaGuardada !== 'string') return false;
  const a = Buffer.from(huella(clave), 'hex');
  const b = Buffer.from(huellaGuardada, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function texto(valor, max) {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

const esId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(v);

const keys = {
  grupo: (g) => `ai:g:${g}`,
  participantes: (g) => `ai:g:${g}:p`,
  asignaciones: (g) => `ai:g:${g}:a`,
  candado: (g) => `ai:g:${g}:lock`,
  intentos: (g, p) => `ai:g:${g}:intentos:${p}`,
};

async function leerGrupo(g) {
  if (!esId(g)) throw new ErrorApp(404, 'grupo_inexistente', 'No encontramos ese grupo. Revisá el link.');
  const crudo = await db.get(keys.grupo(g));
  if (!crudo) throw new ErrorApp(404, 'grupo_inexistente', 'No encontramos ese grupo. Revisá el link.');
  return JSON.parse(crudo);
}

async function leerParticipantes(g) {
  const hash = await db.hgetall(keys.participantes(g));
  return Object.values(hash)
    .map((json) => JSON.parse(json))
    .sort((a, b) => a.anotadoEn - b.anotadoEn);
}

async function guardarGrupo(grupo) {
  await db.set(keys.grupo(grupo.id), JSON.stringify(grupo), VENCE_SEGUNDOS);
}

function datosPublicos(grupo) {
  return {
    nombre: grupo.nombre,
    monto: grupo.monto,
    fecha: grupo.fecha,
    sorteado: Boolean(grupo.sorteadoEn),
  };
}

async function verificarOrganizador(body) {
  const grupo = await leerGrupo(body.g);
  if (!claveCorrecta(body.clave, grupo.huellaOrganizador)) {
    throw new ErrorApp(403, 'clave_incorrecta', 'Este link de organizador no es válido.');
  }
  return grupo;
}

// ---------- acciones ----------
const acciones = {
  async crear(body) {
    const nombre = texto(body.nombre, LARGO.grupo);
    if (!nombre) throw new ErrorApp(400, 'falta_nombre', 'Ponele un nombre al grupo.');

    let monto = null;
    if (body.monto !== undefined && body.monto !== null && body.monto !== '') {
      monto = Number(body.monto);
      if (!Number.isInteger(monto) || monto <= 0 || monto > 1e9) {
        throw new ErrorApp(400, 'monto_invalido', 'El monto tiene que ser un número entero mayor a cero.');
      }
    }

    let fecha = null;
    if (body.fecha) {
      fecha = String(body.fecha);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) {
        throw new ErrorApp(400, 'fecha_invalida', 'La fecha no es válida.');
      }
    }

    const clave = idAzar(18);
    const grupo = {
      id: idAzar(9),
      nombre,
      monto,
      fecha,
      huellaOrganizador: huella(clave),
      creadoEn: Date.now(),
      sorteadoEn: null,
    };
    await guardarGrupo(grupo);
    return { g: grupo.id, clave, grupo: datosPublicos(grupo) };
  },

  async grupo(body) {
    const grupo = await leerGrupo(body.g);
    const participantes = await leerParticipantes(grupo.id);
    return { grupo: { ...datosPublicos(grupo), anotados: participantes.length } };
  },

  async unirse(body) {
    const grupo = await leerGrupo(body.g);
    if (grupo.sorteadoEn) {
      throw new ErrorApp(409, 'ya_sorteado', 'El sorteo ya se hizo, así que la inscripción está cerrada.');
    }

    const nombre = texto(body.nombre, LARGO.nombre);
    if (!nombre) throw new ErrorApp(400, 'falta_nombre', 'Escribí tu nombre.');

    // Las pistas son opcionales: se guardan solo las que vengan escritas (hasta 3).
    const gustos = (Array.isArray(body.gustos) ? body.gustos : [])
      .map((x) => texto(x, LARGO.gusto))
      .filter(Boolean)
      .slice(0, 3);

    // Celular opcional, ya en formato internacional (solo números, ej.: 5491123456789).
    let telefono = null;
    if (body.telefono) {
      telefono = String(body.telefono).replace(/\D/g, '');
      if (!/^\d{8,15}$/.test(telefono)) {
        throw new ErrorApp(400, 'telefono_invalido', 'Revisá el número de celular.');
      }
    }

    const participantes = await leerParticipantes(grupo.id);
    if (participantes.length >= MAX_PARTICIPANTES) {
      throw new ErrorApp(409, 'grupo_lleno', `El grupo ya tiene el máximo de ${MAX_PARTICIPANTES} personas.`);
    }
    const mismoNombre = (p) => p.nombre.toLocaleLowerCase('es') === nombre.toLocaleLowerCase('es');
    if (participantes.some(mismoNombre)) {
      throw new ErrorApp(409, 'nombre_repetido', `Ya hay alguien anotado como "${nombre}". Agregá tu apellido o una inicial.`);
    }

    const clave = idAzar(18);
    // La clave se guarda completa para que, después del sorteo, el organizador
    // pueda mandarle a cada persona su link.
    const participante = { id: idAzar(6), nombre, telefono, gustos, clave, anotadoEn: Date.now() };
    await db.hset(keys.participantes(grupo.id), { [participante.id]: JSON.stringify(participante) });
    await db.expire(keys.participantes(grupo.id), VENCE_SEGUNDOS);

    return { g: grupo.id, p: participante.id, clave, nombre };
  },

  async organizar(body) {
    const grupo = await verificarOrganizador(body);
    const participantes = await leerParticipantes(grupo.id);
    return {
      grupo: datosPublicos(grupo),
      participantes: participantes.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        telefono: p.telefono || null,
        // el link personal solo se entrega una vez hecho el sorteo
        ...(grupo.sorteadoEn ? { clave: p.clave } : {}),
      })),
      minimo: MIN_PARTICIPANTES,
    };
  },

  async quitar(body) {
    const grupo = await verificarOrganizador(body);
    if (grupo.sorteadoEn) {
      throw new ErrorApp(409, 'ya_sorteado', 'El sorteo ya se hizo; no se puede sacar a nadie.');
    }
    if (!esId(body.p)) throw new ErrorApp(400, 'falta_participante', 'Falta indicar a quién sacar.');
    await db.hdel(keys.participantes(grupo.id), body.p);
    return acciones.organizar(body);
  },

  async sortear(body) {
    const grupo = await verificarOrganizador(body);
    if (grupo.sorteadoEn) throw new ErrorApp(409, 'ya_sorteado', 'El sorteo ya se hizo.');

    // Candado para que dos clics seguidos no hagan dos sorteos distintos.
    const tomado = await db.setSiNoExiste(keys.candado(grupo.id), '1', 30);
    if (!tomado) throw new ErrorApp(409, 'sorteo_en_curso', 'El sorteo se está haciendo. Esperá unos segundos.');

    try {
      const participantes = await leerParticipantes(grupo.id);
      if (participantes.length < MIN_PARTICIPANTES) {
        throw new ErrorApp(400, 'pocos_participantes', 'Para sortear hacen falta al menos 2 personas: con 1 sola no hay a quién regalarle.');
      }
      const asignacion = sortear(participantes.map((p) => p.id));
      await db.hset(keys.asignaciones(grupo.id), asignacion);
      await db.expire(keys.asignaciones(grupo.id), VENCE_SEGUNDOS);
      grupo.sorteadoEn = Date.now();
      await guardarGrupo(grupo);
    } finally {
      await db.del(keys.candado(grupo.id));
    }
    return acciones.organizar(body);
  },

  async yo(body) {
    const grupo = await leerGrupo(body.g);
    const participantes = await leerParticipantes(grupo.id);
    const yo = participantes.find((p) => p.id === body.p);
    if (!yo || !claveCorrecta(body.clave, huella(yo.clave))) {
      throw new ErrorApp(403, 'link_invalido', 'Este link personal no es válido o ya no estás en el grupo.');
    }

    const respuesta = {
      grupo: datosPublicos(grupo),
      yo: { nombre: yo.nombre, gustos: yo.gustos },
      leRegalaA: null,
      anotadoTarde: false,
    };
    if (grupo.sorteadoEn) {
      const asignaciones = await db.hgetall(keys.asignaciones(grupo.id));
      const destino = participantes.find((p) => p.id === asignaciones[yo.id]);
      if (destino) respuesta.leRegalaA = { nombre: destino.nombre, gustos: destino.gustos };
      else respuesta.anotadoTarde = true;
    }
    return respuesta;
  },

  // Página del link único para todo el grupo: solo nombres, nunca celulares ni claves.
  async resultados(body) {
    const grupo = await leerGrupo(body.g);
    const participantes = await leerParticipantes(grupo.id);
    return {
      grupo: datosPublicos(grupo),
      participantes: participantes.map((p) => ({ id: p.id, nombre: p.nombre, conCelular: Boolean(p.telefono) })),
    };
  },

  // Desde el link único: la persona elige su nombre y confirma con los últimos
  // 4 números de su celular. Si coinciden, recibe su link personal.
  async confirmar(body) {
    const grupo = await leerGrupo(body.g);
    if (!grupo.sorteadoEn) throw new ErrorApp(409, 'sin_sorteo', 'Todavía no se hizo el sorteo.');
    if (!esId(body.p)) throw new ErrorApp(400, 'falta_participante', 'Elegí tu nombre.');

    const participantes = await leerParticipantes(grupo.id);
    const persona = participantes.find((p) => p.id === body.p);
    if (!persona) throw new ErrorApp(404, 'no_encontrado', 'No encontramos a esa persona en el grupo.');
    if (!persona.telefono) {
      throw new ErrorApp(409, 'sin_celular', 'No dejaste celular al anotarte. Pedile tu link a quien organiza.');
    }

    const digitos = String(body.ultimos || '').replace(/\D/g, '');
    if (digitos.length !== 4) throw new ErrorApp(400, 'faltan_digitos', 'Escribí los últimos 4 números de tu celular.');

    // Freno a quien pruebe números al azar: 5 intentos fallidos por persona cada 30 minutos.
    const claveIntentos = keys.intentos(grupo.id, persona.id);
    const fallidos = Number(await db.get(claveIntentos)) || 0;
    if (fallidos >= MAX_INTENTOS) {
      throw new ErrorApp(429, 'muchos_intentos', 'Hubo demasiados intentos. Esperá media hora o pedile tu link a quien organiza.');
    }
    if (!persona.telefono.endsWith(digitos)) {
      await db.incr(claveIntentos, BLOQUEO_SEGUNDOS);
      const quedan = MAX_INTENTOS - fallidos - 1;
      throw new ErrorApp(403, 'no_coincide', quedan > 0
        ? `Esos números no coinciden. Revisalos y probá de nuevo (te quedan ${quedan} ${quedan === 1 ? 'intento' : 'intentos'}).`
        : 'Esos números no coinciden. Hubo demasiados intentos: esperá media hora o pedile tu link a quien organiza.');
    }
    return { p: persona.id, clave: persona.clave, nombre: persona.nombre };
  },
};

// ---------- entrada HTTP ----------
function enviar(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function leerCuerpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let crudo = '';
  for await (const parte of req) {
    crudo += parte;
    if (crudo.length > 20000) throw new ErrorApp(413, 'muy_grande', 'Datos demasiado grandes.');
  }
  return JSON.parse(crudo || '{}');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return enviar(res, 405, { error: 'metodo_no_permitido', mensaje: 'Usá POST.' });
  }
  try {
    let body;
    try {
      body = await leerCuerpo(req);
    } catch (e) {
      if (e instanceof ErrorApp) throw e;
      throw new ErrorApp(400, 'json_invalido', 'Los datos enviados no son válidos.');
    }
    const accion = acciones[body && body.accion];
    if (!accion || !Object.prototype.hasOwnProperty.call(acciones, body.accion)) {
      throw new ErrorApp(400, 'accion_invalida', 'Acción desconocida.');
    }
    return enviar(res, 200, await accion(body));
  } catch (e) {
    if (e instanceof ErrorApp) return enviar(res, e.status, { error: e.codigo, mensaje: e.message });
    if (e instanceof db.DbNoConfigurada) {
      return enviar(res, 503, { error: 'sin_base', mensaje: 'La app todavía no tiene la base de datos conectada.' });
    }
    console.error(e);
    return enviar(res, 500, { error: 'error_interno', mensaje: 'Algo falló en el servidor. Probá de nuevo en un rato.' });
  }
};
