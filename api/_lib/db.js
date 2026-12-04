/*
 * Acceso a la base de datos.
 *
 * En Vercel usa Upstash Redis a través de su API web (con fetch, sin instalar
 * paquetes). Las variables de entorno las crea Vercel solo al conectar la base
 * desde su panel: KV_REST_API_URL y KV_REST_API_TOKEN (también acepta los
 * nombres UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).
 *
 * En tu compu, si esas variables no existen, guarda todo en memoria. Sirve para
 * probar, pero los datos se borran al cerrar el servidor local.
 */
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

class DbNoConfigurada extends Error {}

// ---------- Upstash (producción) ----------
async function comandoUpstash(comando) {
  const resp = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(comando),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) {
    throw new Error(`Error de base de datos: ${data.error || resp.status}`);
  }
  return data.result;
}

// ---------- Memoria (solo para pruebas locales) ----------
const memoria = new Map();

function comandoMemoria([cmd, key, ...args]) {
  switch (cmd) {
    case 'GET':
      return memoria.has(key) ? memoria.get(key) : null;
    case 'SET': {
      const nx = args.includes('NX');
      if (nx && memoria.has(key)) return null;
      memoria.set(key, args[0]);
      return 'OK';
    }
    case 'HSET': {
      const hash = memoria.get(key) || new Map();
      let nuevos = 0;
      for (let i = 0; i < args.length; i += 2) {
        if (!hash.has(args[i])) nuevos++;
        hash.set(args[i], args[i + 1]);
      }
      memoria.set(key, hash);
      return nuevos;
    }
    case 'HGETALL': {
      const hash = memoria.get(key);
      return hash ? [...hash.entries()].flat() : [];
    }
    case 'HDEL': {
      const hash = memoria.get(key);
      return hash && hash.delete(args[0]) ? 1 : 0;
    }
    case 'INCR': {
      const valor = (Number(memoria.get(key)) || 0) + 1;
      memoria.set(key, String(valor));
      return valor;
    }
    case 'DEL':
      return memoria.delete(key) ? 1 : 0;
    case 'EXPIRE':
      return 1; // en memoria no hace falta vencer nada
    default:
      throw new Error(`Comando no soportado en memoria: ${cmd}`);
  }
}

async function comando(cmd) {
  if (REDIS_URL && REDIS_TOKEN) return comandoUpstash(cmd);
  if (process.env.VERCEL) {
    throw new DbNoConfigurada('Falta conectar la base de datos en Vercel.');
  }
  return comandoMemoria(cmd);
}

// ---------- Funciones de alto nivel ----------
function aObjeto(lista) {
  const obj = {};
  for (let i = 0; i < lista.length; i += 2) obj[lista[i]] = lista[i + 1];
  return obj;
}

module.exports = {
  DbNoConfigurada,
  usaMemoria: () => !(REDIS_URL && REDIS_TOKEN),
  get: (key) => comando(['GET', key]),
  set: (key, valor, segundos) => comando(['SET', key, valor, 'EX', String(segundos)]),
  setSiNoExiste: (key, valor, segundos) =>
    comando(['SET', key, valor, 'EX', String(segundos), 'NX']),
  hset: (key, campos) => comando(['HSET', key, ...Object.entries(campos).flat()]),
  hgetall: async (key) => aObjeto((await comando(['HGETALL', key])) || []),
  hdel: (key, campo) => comando(['HDEL', key, campo]),
  del: (key) => comando(['DEL', key]),
  /** Suma 1 y, si es la primera vez, hace que la cuenta venza a los `segundos`. */
  incr: async (key, segundos) => {
    const valor = await comando(['INCR', key]);
    if (Number(valor) === 1) await comando(['EXPIRE', key, String(segundos)]);
    return valor;
  },
  expire: (key, segundos) => comando(['EXPIRE', key, String(segundos)]),
};
