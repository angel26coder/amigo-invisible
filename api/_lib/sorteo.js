/*
 * Lógica pura del sorteo, sin base de datos, para poder probarla aparte.
 *
 * Arma una asignación "quién le regala a quién" en la que nadie se toca a sí
 * mismo. Mezcla la lista al azar (Fisher-Yates con números aleatorios
 * criptográficos) y, si alguien quedó consigo mismo, vuelve a mezclar. Así
 * todas las combinaciones válidas tienen la misma probabilidad. En promedio
 * alcanza con 2 o 3 intentos.
 */
const crypto = require('crypto');

const MAX_INTENTOS = 10000;

function mezclar(lista, randInt) {
  const copia = lista.slice();
  for (let i = copia.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * @param {string[]} ids  identificadores de participantes (sin repetidos)
 * @param {(max:number)=>number} [randInt]  entero al azar en [0, max)
 * @returns {Record<string,string>}  { idQueRegala: idQueRecibe }
 */
function sortear(ids, randInt = crypto.randomInt) {
  if (!Array.isArray(ids) || ids.length < 2) {
    throw new Error('Se necesitan al menos 2 participantes.');
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('Hay participantes repetidos.');
  }

  for (let intento = 0; intento < MAX_INTENTOS; intento++) {
    const receptores = mezclar(ids, randInt);
    if (receptores.every((receptor, i) => receptor !== ids[i])) {
      return Object.fromEntries(ids.map((id, i) => [id, receptores[i]]));
    }
  }

  // Prácticamente imposible llegar acá. Por las dudas, arma una sola ronda
  // (a→b→c→…→a), que siempre es válida.
  const ronda = mezclar(ids, randInt);
  return Object.fromEntries(ronda.map((id, i) => [id, ronda[(i + 1) % ronda.length]]));
}

/** Comprueba que una asignación sea válida para la lista de ids. */
function esAsignacionValida(ids, asignacion) {
  const quienes = Object.keys(asignacion);
  const receptores = Object.values(asignacion);
  return (
    quienes.length === ids.length &&
    ids.every((id) => asignacion[id] !== undefined && asignacion[id] !== id) &&
    new Set(receptores).size === ids.length &&
    receptores.every((r) => ids.includes(r))
  );
}

module.exports = { sortear, esAsignacionValida };
