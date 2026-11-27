/* Pruebas de cómo se acomodan los números de celular para WhatsApp. */
const assert = require('assert');
const { normalizarTelefono: n } = require('../public/telefono');

const casos = [
  // Argentina: distintas formas de escribir el mismo número de Buenos Aires
  ['54', '11 2345 6789', '5491123456789'],
  ['54', '011 15 2345-6789', '5491123456789'],
  ['54', '15 2345 6789 ', null], // sin código de área
  ['54', '+54 9 11 2345 6789', '5491123456789'],
  ['54', '5491123456789', '5491123456789'],
  ['54', '(011) 2345-6789', '5491123456789'],
  // Argentina: códigos de área de 3 y 4 cifras, con 15
  ['54', '0351 15 123 4567', '5493511234567'],
  ['54', '0341 155 551 234', '5493415551234'],
  ['54', '02954 15 123456', '5492954123456'],
  ['54', '2954 123456', '5492954123456'],
  // Uruguay
  ['598', '099 123 456', '59899123456'],
  ['598', '99123456', '59899123456'],
  ['598', '+598 99 123 456', '59899123456'],
  ['598', '2901 1234', null], // teléfono fijo
  // Otro país
  ['otro', '+34 600 123 456', '34600123456'],
  ['otro', '1234', null],
  // Vacío
  ['54', '', ''],
  ['598', '   ', ''],
];

for (const [pais, texto, esperado] of casos) {
  assert.strictEqual(n(pais, texto), esperado, `${pais} "${texto}"`);
}
console.log(`✓ Celulares: ${casos.length} formas de escribir el número se acomodan bien para WhatsApp`);
