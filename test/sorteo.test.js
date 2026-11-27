/*
 * Pruebas del sorteo: `npm test`
 * Hace miles de sorteos y comprueba que siempre sean válidos y que salgan
 * todas las combinaciones posibles con frecuencias parecidas.
 */
const assert = require('assert');
const { sortear, esAsignacionValida } = require('../api/_lib/sorteo');

// 1. Siempre válido para distintos tamaños de grupo
for (let n = 2; n <= 40; n++) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  for (let vez = 0; vez < 300; vez++) {
    const a = sortear(ids);
    assert.ok(esAsignacionValida(ids, a), `asignación inválida con ${n}: ${JSON.stringify(a)}`);
    for (const id of ids) assert.notStrictEqual(a[id], id, 'alguien se tocó a sí mismo');
  }
}
console.log('✓ 11.700 sorteos (de 2 a 40 personas): nadie se toca a sí mismo y cada uno recibe un solo regalo');

// 2. Con 4 personas hay 9 combinaciones válidas: deben salir todas y parejas
const ids = ['a', 'b', 'c', 'd'];
const conteo = new Map();
const VECES = 90000;
for (let i = 0; i < VECES; i++) {
  const a = sortear(ids);
  const clave = ids.map((id) => a[id]).join('');
  conteo.set(clave, (conteo.get(clave) || 0) + 1);
}
assert.strictEqual(conteo.size, 9, `se esperaban 9 combinaciones, salieron ${conteo.size}`);
const esperado = VECES / 9;
for (const [clave, veces] of conteo) {
  assert.ok(Math.abs(veces - esperado) / esperado < 0.05, `combinación ${clave} salió ${veces} veces (esperado ≈ ${esperado})`);
}
console.log('✓ Con 4 personas salen las 9 combinaciones posibles, cada una ≈ 11% de las veces');

// 3. Errores
assert.throws(() => sortear(['solo']));
assert.throws(() => sortear(['a', 'a', 'b']));
console.log('✓ Rechaza grupos de 1 persona o con repetidos');
