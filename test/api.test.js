/*
 * Prueba de punta a punta de la función /api/amigo (con la base en memoria):
 * crear grupo, anotarse, permisos, sorteo y resultados de cada participante.
 */
const assert = require('assert');
const { Readable } = require('stream');
const handler = require('../api/amigo');

function llamar(body) {
  return new Promise((resolver) => {
    const req = Readable.from([JSON.stringify(body)]);
    req.method = 'POST';
    const res = {
      statusCode: 200,
      setHeader() {},
      end(texto) { resolver({ status: this.statusCode, json: JSON.parse(texto) }); },
    };
    handler(req, res);
  });
}

(async () => {
  // Crear
  let r = await llamar({ accion: 'crear', nombre: '  Navidad   2026 ', monto: '20000', fecha: '2026-12-24' });
  assert.strictEqual(r.status, 200);
  const { g, clave } = r.json;
  assert.strictEqual(r.json.grupo.nombre, 'Navidad 2026');
  assert.strictEqual(r.json.grupo.monto, 20000);

  assert.strictEqual((await llamar({ accion: 'crear', nombre: '' })).status, 400);
  assert.strictEqual((await llamar({ accion: 'crear', nombre: 'x', monto: '-5' })).status, 400);
  assert.strictEqual((await llamar({ accion: 'crear', nombre: 'x', fecha: 'mañana' })).status, 400);
  console.log('✓ Crear grupo y validar datos');

  // Anotarse
  const nombres = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede'];
  const personas = [];
  for (const nombre of nombres) {
    r = await llamar({
      accion: 'unirse', g, nombre,
      telefono: nombre === 'Ana' ? '5491100000000' : null,
      gustos: [`${nombre} 1`, `${nombre} 2`, `${nombre} 3`],
    });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    personas.push(r.json);
  }
  r = await llamar({ accion: 'unirse', g, nombre: 'ana', gustos: ['a', 'b', 'c'] });
  assert.strictEqual(r.json.error, 'nombre_repetido');
  r = await llamar({ accion: 'unirse', g, nombre: '   ', gustos: [] });
  assert.strictEqual(r.json.error, 'falta_nombre');
  r = await llamar({ accion: 'unirse', g, nombre: 'Gabi', telefono: '123' });
  assert.strictEqual(r.json.error, 'telefono_invalido');
  r = await llamar({ accion: 'unirse', g: 'noexiste123', nombre: 'Gabi', gustos: ['a', 'b', 'c'] });
  assert.strictEqual(r.status, 404);
  console.log('✓ Anotarse: el nombre es obligatorio y no se puede repetir');

  // Datos públicos no revelan nombres ni claves
  r = await llamar({ accion: 'grupo', g });
  assert.strictEqual(r.json.grupo.anotados, 6);
  assert.ok(!JSON.stringify(r.json).includes('Ana') && !JSON.stringify(r.json).includes('huella'));

  // Permisos del organizador
  assert.strictEqual((await llamar({ accion: 'organizar', g, clave: 'mala' })).status, 403);
  assert.strictEqual((await llamar({ accion: 'sortear', g, clave: 'mala' })).status, 403);
  r = await llamar({ accion: 'organizar', g, clave });
  assert.deepStrictEqual(r.json.participantes.map((p) => p.nombre), nombres);
  assert.ok(!JSON.stringify(r.json).includes('gustos'), 'el organizador no debería ver pistas');
  assert.ok(r.json.participantes.every((p) => p.clave === undefined), 'antes del sorteo no se entregan los links');
  assert.strictEqual(r.json.participantes[0].telefono, '5491100000000');
  assert.strictEqual(r.json.participantes[1].telefono, null);

  // Quitar a alguien
  r = await llamar({ accion: 'quitar', g, clave, p: personas[5].p });
  assert.strictEqual(r.json.participantes.length, 5);
  r = await llamar({ accion: 'yo', g, p: personas[5].p, clave: personas[5].clave });
  assert.strictEqual(r.status, 403);
  console.log('✓ Organizador: clave obligatoria, puede sacar gente y no ve pistas');

  // Antes del sorteo
  r = await llamar({ accion: 'yo', g, p: personas[0].p, clave: personas[0].clave });
  assert.strictEqual(r.json.leRegalaA, null);
  assert.strictEqual(r.json.grupo.sorteado, false);
  r = await llamar({ accion: 'yo', g, p: personas[0].p, clave: personas[1].clave });
  assert.strictEqual(r.status, 403, 'con la clave de otro no se entra');

  // Link del grupo antes del sorteo
  r = await llamar({ accion: 'confirmar', g, p: personas[0].p, ultimos: '0000' });
  assert.strictEqual(r.json.error, 'sin_sorteo', 'antes del sorteo no se entrega ningún link');

  // Sorteo
  r = await llamar({ accion: 'sortear', g, clave });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.grupo.sorteado, true);
  assert.ok(!JSON.stringify(r.json).includes('leRegalaA'), 'el organizador no ve el resultado');
  // Después del sorteo, el organizador recibe el link de cada uno, y esos links funcionan
  const linksOrganizador = r.json.participantes;
  assert.strictEqual(linksOrganizador.length, 5);
  for (const p of linksOrganizador) {
    const persona = personas.find((x) => x.p === p.id);
    assert.strictEqual(p.clave, persona.clave, 'el link que recibe el organizador es el de esa persona');
  }
  assert.strictEqual((await llamar({ accion: 'sortear', g, clave })).json.error, 'ya_sorteado');
  assert.strictEqual((await llamar({ accion: 'unirse', g, nombre: 'Tardío', gustos: ['a', 'b', 'c'] })).json.error, 'ya_sorteado');

  // Resultados: cada uno le regala a otra persona, y nadie recibe dos veces
  const activos = personas.slice(0, 5);
  const receptores = [];
  for (const persona of activos) {
    r = await llamar({ accion: 'yo', g, p: persona.p, clave: persona.clave });
    const destino = r.json.leRegalaA;
    assert.ok(destino, 'debería tener a quién regalarle');
    assert.notStrictEqual(destino.nombre, persona.nombre, 'nadie se toca a sí mismo');
    assert.deepStrictEqual(destino.gustos, [1, 2, 3].map((n) => `${destino.nombre} ${n}`));
    receptores.push(destino.nombre);
  }
  assert.strictEqual(new Set(receptores).size, 5);
  assert.ok(!receptores.includes('Fede'), 'quien fue sacado no participa');
  console.log('✓ Sorteo: válido, único, el organizador no ve resultados y la inscripción se cierra');

  // Link único para el grupo
  r = await llamar({ accion: 'resultados', g });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.grupo.sorteado, true);
  assert.deepStrictEqual(r.json.participantes.map((p) => p.nombre), nombres.slice(0, 5));
  assert.deepStrictEqual(r.json.participantes.map((p) => p.conCelular), [true, false, false, false, false]);
  const textoResultados = JSON.stringify(r.json);
  assert.ok(!textoResultados.includes('5491100000000'), 'no muestra celulares');
  assert.ok(activos.every((x) => !textoResultados.includes(x.clave)), 'no muestra claves');
  assert.ok(!textoResultados.includes('gustos') && !textoResultados.includes('leRegalaA'));

  const ana = personas[0];
  r = await llamar({ accion: 'confirmar', g, p: ana.p, ultimos: '0000' });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json, { p: ana.p, clave: ana.clave, nombre: 'Ana' }, 'con los 4 números correctos recibe su link');
  r = await llamar({ accion: 'confirmar', g, p: ana.p, ultimos: '12' });
  assert.strictEqual(r.json.error, 'faltan_digitos');
  r = await llamar({ accion: 'confirmar', g, p: personas[1].p, ultimos: '0000' });
  assert.strictEqual(r.json.error, 'sin_celular', 'sin celular no se puede confirmar');
  r = await llamar({ accion: 'confirmar', g, p: personas[5].p, ultimos: '0000' });
  assert.strictEqual(r.status, 404, 'quien fue sacado no aparece');
  for (let i = 4; i >= 1; i--) {
    r = await llamar({ accion: 'confirmar', g, p: ana.p, ultimos: '1234' });
    assert.strictEqual(r.json.error, 'no_coincide');
    assert.ok(r.json.mensaje.includes(`te quedan ${i}`), r.json.mensaje);
  }
  r = await llamar({ accion: 'confirmar', g, p: ana.p, ultimos: '1234' });
  assert.strictEqual(r.json.error, 'no_coincide');
  r = await llamar({ accion: 'confirmar', g, p: ana.p, ultimos: '0000' });
  assert.strictEqual(r.status, 429, 'después de 5 intentos fallidos se bloquea, aunque ahora acierte');
  assert.strictEqual(r.json.error, 'muchos_intentos');
  console.log('✓ Link del grupo: no muestra datos privados, confirma con 4 números y frena los intentos');

  // Grupo de 2 personas, con pistas opcionales
  r = await llamar({ accion: 'crear', nombre: 'Chico' });
  const chico = r.json;
  r = await llamar({ accion: 'sortear', g: chico.g, clave: chico.clave });
  assert.strictEqual(r.json.error, 'pocos_participantes', 'sin nadie no se puede sortear');
  const uno = (await llamar({ accion: 'unirse', g: chico.g, nombre: 'Uno' })).json;
  r = await llamar({ accion: 'sortear', g: chico.g, clave: chico.clave });
  assert.strictEqual(r.json.error, 'pocos_participantes', 'con 1 sola persona no se puede sortear');
  const dos = (await llamar({ accion: 'unirse', g: chico.g, nombre: 'Dos', gustos: ['', '   ', 'Solo esta'] })).json;
  assert.ok(uno.p && dos.p, 'se puede anotar sin pistas o con algunas vacías');
  r = await llamar({ accion: 'sortear', g: chico.g, clave: chico.clave });
  assert.strictEqual(r.status, 200, 'con 2 personas se puede sortear');
  r = await llamar({ accion: 'yo', g: chico.g, p: uno.p, clave: uno.clave });
  assert.deepStrictEqual(r.json.leRegalaA, { nombre: 'Dos', gustos: ['Solo esta'] });
  assert.deepStrictEqual(r.json.yo.gustos, []);
  r = await llamar({ accion: 'yo', g: chico.g, p: dos.p, clave: dos.clave });
  assert.deepStrictEqual(r.json.leRegalaA, { nombre: 'Uno', gustos: [] });
  console.log('✓ Pistas opcionales (se guardan solo las escritas) y sorteo con 2 personas');

  // Errores generales
  assert.strictEqual((await llamar({ accion: 'constructor' })).status, 400);
  assert.strictEqual((await llamar({ accion: 'hackear' })).status, 400);
  console.log('✓ Acciones desconocidas se rechazan');
})().catch((e) => {
  console.error('✗', e);
  process.exit(1);
});
