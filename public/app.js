/*
 * Amigo Invisible — lógica de la página.
 *
 * Vistas (según lo que viene después del # en la dirección):
 *   #/                          inicio: crear un grupo y ver tus grupos guardados
 *   #/organizar/<grupo>/<clave> panel del organizador
 *   #/unirse/<grupo>            inscripción: nombre + 3 gustos
 *   #/yo/<grupo>/<persona>/<clave>  página privada de cada participante
 *
 * Los links privados quedan después del #, así el navegador nunca los manda en
 * la dirección al servidor. Este dispositivo recuerda tus grupos en localStorage.
 */
(() => {
  'use strict';

  const app = document.getElementById('app');
  const LS_KEY = 'amigoInvisible.v1';

  // ---------- utilidades ----------
  const esc = (valor) =>
    String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const baseUrl = () => location.origin + location.pathname;
  const links = {
    organizar: (g, clave) => `${baseUrl()}#/organizar/${g}/${clave}`,
    unirse: (g) => `${baseUrl()}#/unirse/${g}`,
    yo: (g, p, clave) => `${baseUrl()}#/yo/${g}/${p}/${clave}`,
  };
  const ruta = (url) => url.slice(url.indexOf('#'));

  async function api(accion, datos = {}) {
    let resp;
    try {
      resp = await fetch('/api/amigo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, ...datos }),
      });
    } catch {
      throw new Error('No hay conexión. Revisá internet y probá de nuevo.');
    }
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const error = new Error(json.mensaje || 'Algo salió mal. Probá de nuevo.');
      error.codigo = json.error;
      throw error;
    }
    return json;
  }

  function formatoMonto(monto) {
    return monto ? `Hasta $ ${Number(monto).toLocaleString('es-AR')}` : '';
  }

  function formatoFecha(fecha) {
    if (!fecha) return '';
    const [a, m, d] = fecha.split('-').map(Number);
    const texto = new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  function chipsGrupo(grupo) {
    const chips = [];
    if (grupo.monto) chips.push(`<span class="chip"><span aria-hidden="true">💰</span> ${esc(formatoMonto(grupo.monto))}</span>`);
    if (grupo.fecha) chips.push(`<span class="chip"><span aria-hidden="true">📅</span> ${esc(formatoFecha(grupo.fecha))}</span>`);
    return chips.length ? `<div class="chips">${chips.join('')}</div>` : '';
  }

  let temporizadorAviso;
  function aviso(texto) {
    const el = document.getElementById('aviso');
    el.textContent = texto;
    el.classList.add('visible');
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => el.classList.remove('visible'), 2600);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const campo = document.createElement('textarea');
      campo.value = texto;
      campo.setAttribute('readonly', '');
      campo.style.position = 'fixed';
      campo.style.opacity = '0';
      document.body.appendChild(campo);
      campo.select();
      document.execCommand('copy');
      campo.remove();
    }
    aviso('¡Link copiado!');
  }

  /** Link de WhatsApp con el mensaje listo. Con número abre ese chat; sin número, deja elegir el contacto. */
  const whatsapp = (texto, telefono) => `https://wa.me/${telefono || ''}?text=${encodeURIComponent(texto)}`;

  // ---------- celulares ----------
  const PAISES = {
    54: { nombre: 'Argentina', prefijo: '+54', ejemplo: '11 2345 6789' },
    598: { nombre: 'Uruguay', prefijo: '+598', ejemplo: '099 123 456' },
    otro: { nombre: 'Otro país', prefijo: '', ejemplo: '+34 600 123 456' },
  };

  function paisPorDefecto() {
    const guardado = leerGuardado().pais;
    if (PAISES[guardado]) return guardado;
    return /-UY$/i.test(navigator.language || '') ? '598' : '54';
  }

  const { normalizarTelefono } = window.Telefono; // public/telefono.js
  const formatoTelefono = (telefono) => (telefono ? `+${telefono}` : '');

  function confirmar({ titulo, texto, ok }) {
    const dialogo = document.getElementById('dialogo');
    document.getElementById('dialogo-titulo').textContent = titulo;
    document.getElementById('dialogo-texto').textContent = texto;
    document.getElementById('dialogo-ok').textContent = ok;
    dialogo.showModal();
    // La respuesta sale del clic en el botón (no del evento "close" del diálogo,
    // que algunos navegadores no disparan).
    return new Promise((resolver) => {
      const terminar = (valor) => {
        dialogo.removeEventListener('click', alClic);
        dialogo.removeEventListener('cancel', alCancelar);
        dialogo.removeEventListener('keydown', alTecla);
        if (dialogo.open) dialogo.close();
        resolver(valor);
      };
      const alClic = (e) => {
        const boton = e.target.closest('button');
        if (boton) terminar(boton.value === 'si');
        else if (e.target === dialogo) terminar(false); // clic en el fondo oscuro
      };
      const alCancelar = (e) => {
        e.preventDefault();
        terminar(false);
      };
      const alTecla = (e) => {
        if (e.key === 'Escape') alCancelar(e);
      };
      dialogo.addEventListener('click', alClic);
      dialogo.addEventListener('cancel', alCancelar);
      dialogo.addEventListener('keydown', alTecla);
    });
  }

  /** Caja con un link, botón para copiar y botón para mandar por WhatsApp. */
  function cajaLink({ url, textoWhatsapp, etiqueta, botonWhatsapp = 'Enviar por WhatsApp' }) {
    return `
      <div class="caja-link">
        <label class="sr-only" for="link-${esc(etiqueta)}">${esc(etiqueta)}</label>
        <input id="link-${esc(etiqueta)}" class="campo campo-link" type="text" readonly value="${esc(url)}">
        <div class="acciones">
          <button type="button" class="boton boton-suave" data-copiar="${esc(url)}">
            <span aria-hidden="true">📋</span> Copiar link
          </button>
          <a class="boton boton-whatsapp" href="${esc(whatsapp(textoWhatsapp))}" target="_blank" rel="noopener">
            <span aria-hidden="true">💬</span> ${esc(botonWhatsapp)}
          </a>
        </div>
      </div>`;
  }

  function activarBotonesCopiar() {
    app.querySelectorAll('[data-copiar]').forEach((boton) => {
      boton.addEventListener('click', () => copiar(boton.dataset.copiar));
    });
    app.querySelectorAll('.campo-link').forEach((campo) => {
      campo.addEventListener('focus', () => campo.select());
    });
  }

  function pintar(html, { ancho = false } = {}) {
    app.classList.toggle('contenedor-ancho', ancho);
    app.innerHTML = html;
    activarBotonesCopiar();
  }

  function pintarError(mensaje) {
    pintar(`
      <section class="tarjeta tarjeta-centro">
        <div class="emoji-grande" aria-hidden="true">🙈</div>
        <h1>Uy, algo no anduvo</h1>
        <p>${esc(mensaje)}</p>
        <a class="boton" href="#/">Ir al inicio</a>
      </section>`);
  }

  function ponerCargando(boton, cargando, texto) {
    if (cargando) {
      boton.dataset.textoOriginal = boton.innerHTML;
      boton.innerHTML = esc(texto);
      boton.disabled = true;
    } else {
      boton.innerHTML = boton.dataset.textoOriginal || boton.innerHTML;
      boton.disabled = false;
    }
  }

  function mostrarErrorForm(form, mensaje) {
    const el = form.querySelector('.error-form');
    el.textContent = mensaje;
    el.hidden = !mensaje;
  }

  // ---------- memoria del dispositivo ----------
  function leerGuardado() {
    try {
      const datos = JSON.parse(localStorage.getItem(LS_KEY));
      if (datos && typeof datos.grupos === 'object') return datos;
    } catch { /* datos dañados: empezamos de cero */ }
    return { grupos: {} };
  }

  function guardarLocal(g, cambios) {
    const datos = leerGuardado();
    const grupo = datos.grupos[g] || { nombre: '', yo: [], creado: Date.now() };
    if (cambios.nombre) grupo.nombre = cambios.nombre;
    if (cambios.clave) grupo.clave = cambios.clave;
    if (cambios.yo && !grupo.yo.some((x) => x.p === cambios.yo.p)) grupo.yo.push(cambios.yo);
    if (cambios.enviado) grupo.enviados = [...new Set([...(grupo.enviados || []), cambios.enviado])];
    datos.grupos[g] = grupo;
    escribirGuardado(datos);
  }

  function escribirGuardado(datos) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(datos));
    } catch { /* modo privado sin almacenamiento: seguimos igual */ }
  }

  function guardarPais(pais) {
    const datos = leerGuardado();
    datos.pais = pais;
    escribirGuardado(datos);
  }

  // ---------- formulario de inscripción (lo usan la página de inscripción y el panel) ----------
  const EJEMPLOS_PISTAS = ['Ej.: Me encanta el café', 'Ej.: Uso talle M', 'Ej.: No como chocolate'];

  /** @param {boolean} paraOtro  true cuando el organizador anota a otra persona */
  function htmlFormInscripcion(id, paraOtro) {
    const pais = paisPorDefecto();
    return `
      <form id="${id}" novalidate>
        <label class="etiqueta-campo" for="${id}-nombre">${paraOtro ? 'Nombre' : 'Tu nombre'}</label>
        <input class="campo" id="${id}-nombre" name="nombre" maxlength="40" autocomplete="${paraOtro ? 'off' : 'given-name'}" placeholder="${paraOtro ? 'Ej.: Marta G.' : 'Como te conoce el grupo'}">

        <label class="etiqueta-campo" for="${id}-telefono">${paraOtro ? 'Celular' : 'Tu celular'} <span class="opcional">(opcional)</span></label>
        <div class="campo-telefono">
          <select class="campo" name="pais" aria-label="País del celular">
            ${Object.entries(PAISES).map(([valor, p]) => `<option value="${valor}" ${valor === pais ? 'selected' : ''}>${p.nombre} ${p.prefijo}</option>`).join('')}
          </select>
          <input class="campo" id="${id}-telefono" name="telefono" type="tel" inputmode="tel" maxlength="25" autocomplete="${paraOtro ? 'off' : 'tel-national'}" placeholder="${PAISES[pais].ejemplo}">
        </div>
        <p class="nota nota-campo">${paraOtro ? 'Para mandarle el resultado por WhatsApp.' : 'Para que te llegue el resultado por WhatsApp.'} Con código de área.</p>

        <fieldset class="gustos">
          <legend class="etiqueta-campo">${paraOtro ? 'Pistas para su amigo invisible' : 'Pistas para tu amigo invisible'} <span class="opcional">(opcional)</span></legend>
          <p class="nota">Hasta 3 cosas que ${paraOtro ? 'le gustan' : 'te gustan'} o que hay que tener en cuenta (gustos, talles, alergias…). No es una lista de regalos. Se pueden dejar vacías.</p>
          ${EJEMPLOS_PISTAS.map((ej, i) => `
            <div class="gusto">
              <span class="gusto-num" aria-hidden="true">${i + 1}</span>
              <input class="campo" name="gusto" maxlength="100" placeholder="${esc(ej)}" aria-label="Pista ${i + 1}">
            </div>`).join('')}
        </fieldset>

        <p class="error-form" role="alert" hidden></p>
        <button class="boton boton-grande" type="submit">${paraOtro ? 'Anotar' : 'Anotarme'}</button>
      </form>`;
  }

  function activarFormInscripcion(form, g, paraOtro, alAnotar) {
    form.pais.addEventListener('change', () => {
      form.telefono.placeholder = PAISES[form.pais.value].ejemplo;
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nombre = form.nombre.value.trim();
      if (!nombre) {
        mostrarErrorForm(form, paraOtro ? 'Escribí el nombre.' : 'Escribí tu nombre.');
        return form.nombre.focus();
      }
      const telefono = normalizarTelefono(form.pais.value, form.telefono.value);
      if (telefono === null) {
        mostrarErrorForm(form, `Revisá el celular: escribilo con código de área, por ejemplo ${PAISES[form.pais.value].ejemplo}.`);
        return form.telefono.focus();
      }
      const gustos = [...form.querySelectorAll('[name="gusto"]')].map((c) => c.value.trim()).filter(Boolean);
      mostrarErrorForm(form, '');
      guardarPais(form.pais.value);
      const boton = form.querySelector('button[type="submit"]');
      ponerCargando(boton, true, 'Anotando…');
      try {
        const r = await api('unirse', { g, nombre, telefono: telefono || null, gustos });
        await alAnotar(r);
      } catch (err) {
        mostrarErrorForm(form, err.message);
        ponerCargando(boton, false);
      }
    });
  }

  // ---------- vista: inicio ----------
  function vistaInicio() {
    const guardados = Object.entries(leerGuardado().grupos).sort((a, b) => (b[1].creado || 0) - (a[1].creado || 0));
    const listaGuardados = guardados.length
      ? `<section class="tarjeta">
          <h2>Tus grupos en este dispositivo</h2>
          <ul class="lista-grupos">
            ${guardados.map(([g, d]) => `
              <li>
                <span class="lista-grupos-nombre">${esc(d.nombre || 'Grupo sin nombre')}</span>
                <span class="lista-grupos-links">
                  ${d.clave ? `<a class="enlace-chip" href="${esc(ruta(links.organizar(g, d.clave)))}">Organizar</a>` : ''}
                  ${d.yo.map((y) => `<a class="enlace-chip enlace-chip-verde" href="${esc(ruta(links.yo(g, y.p, y.clave)))}">Página de ${esc(y.nombre)}</a>`).join('')}
                </span>
              </li>`).join('')}
          </ul>
        </section>`
      : '';

    pintar(`
      <div class="inicio">
        <section class="portada">
          <p class="etiqueta">Sorteo online</p>
          <h1>Amigo invisible <span class="resaltado">sin papelitos</span></h1>
          <p class="portada-texto">Creá el grupo, compartí el link y que cada persona se anote con su celular. Cuando estén todos, sorteás y le mandás a cada uno su resultado por WhatsApp con un toque.</p>
          <ol class="pasos">
            <li><span class="paso-num">1</span><span><strong>Creá el grupo</strong> con monto y fecha.</span></li>
            <li><span class="paso-num">2</span><span><strong>Compartí el link</strong> para que se anoten.</span></li>
            <li><span class="paso-num">3</span><span><strong>Sorteá y avisá por WhatsApp</strong>: nadie sabe quién le regala a quién, ni vos.</span></li>
          </ol>
        </section>

        <section class="tarjeta tarjeta-destacada">
          <h2>Crear un grupo</h2>
          <form id="form-crear" novalidate>
            <label class="etiqueta-campo" for="nombre-grupo">Nombre del grupo</label>
            <input class="campo" id="nombre-grupo" name="nombre" maxlength="60" required placeholder="Ej.: Navidad en familia" autocomplete="off">

            <div class="fila-campos">
              <div>
                <label class="etiqueta-campo" for="monto">Monto máximo <span class="opcional">(opcional)</span></label>
                <div class="campo-prefijo">
                  <span aria-hidden="true">$</span>
                  <input class="campo" id="monto" name="monto" inputmode="numeric" placeholder="20.000" autocomplete="off">
                </div>
              </div>
              <div>
                <label class="etiqueta-campo" for="fecha">Fecha del intercambio <span class="opcional">(opcional)</span></label>
                <input class="campo" id="fecha" name="fecha" type="date">
              </div>
            </div>

            <p class="error-form" role="alert" hidden></p>
            <button class="boton boton-grande" type="submit">Crear grupo</button>
          </form>
        </section>
      </div>
      ${listaGuardados}`, { ancho: true });

    const form = document.getElementById('form-crear');
    const campoMonto = form.monto;
    campoMonto.addEventListener('input', () => {
      const digitos = campoMonto.value.replace(/\D/g, '').slice(0, 9);
      campoMonto.value = digitos ? Number(digitos).toLocaleString('es-AR') : '';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nombre = form.nombre.value.trim();
      if (!nombre) {
        mostrarErrorForm(form, 'Ponele un nombre al grupo.');
        form.nombre.focus();
        return;
      }
      mostrarErrorForm(form, '');
      const boton = form.querySelector('button[type="submit"]');
      ponerCargando(boton, true, 'Creando…');
      try {
        const r = await api('crear', {
          nombre,
          monto: campoMonto.value.replace(/\D/g, '') || null,
          fecha: form.fecha.value || null,
        });
        guardarLocal(r.g, { nombre: r.grupo.nombre, clave: r.clave });
        sessionStorage.setItem('recienCreado', r.g);
        location.hash = ruta(links.organizar(r.g, r.clave));
      } catch (err) {
        mostrarErrorForm(form, err.message);
        ponerCargando(boton, false);
      }
    });
  }

  // ---------- vista: organizador ----------
  async function vistaOrganizar(g, clave) {
    let datos;
    try {
      datos = await api('organizar', { g, clave });
    } catch (err) {
      return pintarError(err.message);
    }
    guardarLocal(g, { nombre: datos.grupo.nombre, clave });
    const recienCreado = sessionStorage.getItem('recienCreado') === g;
    sessionStorage.removeItem('recienCreado');
    pintarOrganizar(g, clave, datos, recienCreado);
  }

  function pintarOrganizar(g, clave, datos, recienCreado = false) {
    const { grupo, participantes, minimo } = datos;
    const urlUnirse = links.unirse(g);
    const urlOrganizar = links.organizar(g, clave);
    const faltan = Math.max(0, minimo - participantes.length);
    const yaParticipoAca = (leerGuardado().grupos[g]?.yo || []).length > 0;

    const cajaOrganizador = `
      <section class="tarjeta ${recienCreado ? 'tarjeta-alerta' : ''}">
        <h2>${recienCreado ? '¡Grupo creado! Guardá tu link de organizador' : 'Tu link de organizador'}</h2>
        <p class="texto-suave">Con este link volvés a esta página para ver quién se anotó y hacer el sorteo. <strong>No lo compartas</strong>: es solo para vos.</p>
        ${cajaLink({ url: urlOrganizar, etiqueta: 'Link de organizador', textoWhatsapp: `Mi link de organizador del amigo invisible "${grupo.nombre}": ${urlOrganizar}`, botonWhatsapp: 'Guardarlo en WhatsApp' })}
      </section>`;

    const guardado = leerGuardado().grupos[g] || {};
    const misPersonas = new Set((guardado.yo || []).map((y) => y.p));
    const enviados = new Set(guardado.enviados || []);
    const avatar = (p, i) =>
      `<span class="avatar" style="--tono:${(i * 67) % 360}" aria-hidden="true">${esc(p.nombre.charAt(0).toUpperCase())}</span>`;

    const lista = participantes.length
      ? `<ul class="lista-personas">
          ${participantes.map((p, i) => `
            <li>
              ${avatar(p, i)}
              <span class="lista-personas-nombre">
                ${esc(p.nombre)}
                <span class="lista-personas-dato">${p.telefono ? `📱 ${esc(formatoTelefono(p.telefono))}` : 'Sin celular'}</span>
              </span>
              <button type="button" class="boton-icono" data-quitar="${esc(p.id)}" data-nombre="${esc(p.nombre)}" aria-label="Sacar a ${esc(p.nombre)}" title="Sacar del grupo">✕</button>
            </li>`).join('')}
        </ul>`
      : `<p class="vacio">Todavía no se anotó nadie. Compartí el link de inscripción.</p>`;

    const mensajeResultado = (p) => {
      const detalles = [
        grupo.monto ? `💰 ${formatoMonto(grupo.monto)}` : '',
        grupo.fecha ? `📅 ${formatoFecha(grupo.fecha)}` : '',
      ].filter(Boolean).join('\n');
      return `¡Hola, ${p.nombre}! 🎁 Ya hicimos el sorteo del amigo invisible "${grupo.nombre}".\n\n`
        + `Tocá este link para ver a quién le regalás:\n${links.yo(g, p.id, p.clave)}\n\n`
        + `${detalles ? `${detalles}\n\n` : ''}No se lo cuentes a nadie 🤫`;
    };

    const listaEnvios = `
      <ul class="lista-personas lista-envios">
        ${participantes.map((p, i) => {
          const esMio = misPersonas.has(p.id);
          const enviado = enviados.has(p.id);
          return `
            <li>
              ${avatar(p, i)}
              <span class="lista-personas-nombre">
                ${esc(p.nombre)}
                <span class="lista-personas-dato">${p.telefono ? `📱 ${esc(formatoTelefono(p.telefono))}` : 'Sin celular: vas a elegir su contacto'}</span>
                ${esMio ? `<a class="lista-personas-dato enlace-ver" href="${esc(ruta(links.yo(g, p.id, p.clave)))}">En este celular · Ver acá</a>` : ''}
              </span>
              <a class="boton boton-chico ${enviado ? 'boton-suave' : 'boton-whatsapp'}" data-enviar="${esc(p.id)}" target="_blank" rel="noopener" href="${esc(whatsapp(mensajeResultado(p), p.telefono))}">${enviado ? '✓ Enviado' : '💬 Enviar'}</a>
            </li>`;
        }).join('')}
      </ul>`;

    const porEnviar = participantes;
    const cantidadEnviados = porEnviar.filter((p) => enviados.has(p.id)).length;

    const bloqueSorteo = grupo.sorteado
      ? `<section class="tarjeta tarjeta-exito">
          <div class="emoji-grande" aria-hidden="true">🎉</div>
          <h2>¡Sorteo hecho!</h2>
          <p>Ahora mandale a cada persona su resultado. Tocá <strong>Enviar</strong>: se abre WhatsApp con el mensaje listo y solo tenés que tocar enviar. Vos no ves a quién le tocó cada uno.</p>
        </section>
        <section class="tarjeta">
          <div class="titulo-con-accion">
            <h2>Avisale a cada uno</h2>
            <span class="contador" id="contador-envios">${cantidadEnviados} de ${porEnviar.length}</span>
          </div>
          ${listaEnvios}
        </section>`
      : `<section class="tarjeta">
          <h2><span class="paso-num">3</span> Hacé el sorteo</h2>
          <p class="texto-suave">Cuando estén todos, sorteá. Después ya no se puede anotar nadie más ni repetir el sorteo.</p>
          <p class="error-form" id="error-sorteo" role="alert" hidden></p>
          <button type="button" class="boton boton-grande" id="boton-sortear" ${faltan ? 'disabled' : ''}>🎲 Sortear ahora</button>
          ${faltan ? `<p class="nota">${participantes.length === 0 ? 'Todavía no se anotó nadie.' : 'Con 1 sola persona no hay a quién regalarle: falta que se anote alguien más.'}</p>` : ''}
        </section>`;

    pintar(`
      <header class="cabecera">
        <p class="etiqueta">Organizás</p>
        <h1>${esc(grupo.nombre)}</h1>
        ${chipsGrupo(grupo)}
      </header>

      ${recienCreado ? cajaOrganizador : ''}

      ${grupo.sorteado ? '' : `
        <section class="tarjeta">
          <h2><span class="paso-num">1</span> Compartí el link de inscripción</h2>
          <p class="texto-suave">Mandalo al grupo. Cada persona se anota con su nombre, su celular y, si quiere, hasta 3 pistas de lo que le gusta.</p>
          ${cajaLink({ url: urlUnirse, etiqueta: 'Link de inscripción', textoWhatsapp: `¡Sumate al amigo invisible "${grupo.nombre}"! 🎁 Anotate acá: ${urlUnirse}` })}
          ${yaParticipoAca ? '' : `<a class="enlace" href="${esc(ruta(urlUnirse))}">¿Vos también participás? Anotate acá →</a>`}
        </section>`}

      ${grupo.sorteado ? '' : `
        <section class="tarjeta">
          <div class="titulo-con-accion">
            <h2><span class="paso-num">2</span> Anotados <span class="contador">${participantes.length}</span></h2>
            <button type="button" class="boton-texto" id="boton-actualizar">↻ Actualizar</button>
          </div>
          ${lista}
          <button type="button" class="boton boton-suave boton-ancho" id="boton-anotar-otro" aria-expanded="false" aria-controls="anotar-otro">＋ Anotar a alguien</button>
          <div class="anotar-otro" id="anotar-otro" hidden>
            <p class="nota">Para quien no quiere o no puede anotarse desde su celular.</p>
            ${htmlFormInscripcion('form-otro', true)}
          </div>
        </section>`}

      ${bloqueSorteo}

      ${recienCreado ? '' : cajaOrganizador}
    `);

    const recargar = async () => {
      try {
        pintarOrganizar(g, clave, await api('organizar', { g, clave }));
      } catch (err) {
        aviso(err.message);
      }
    };

    document.getElementById('boton-actualizar')?.addEventListener('click', async () => {
      await recargar();
      aviso('Lista actualizada');
    });

    const botonAnotarOtro = document.getElementById('boton-anotar-otro');
    if (botonAnotarOtro) {
      const panel = document.getElementById('anotar-otro');
      botonAnotarOtro.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        botonAnotarOtro.setAttribute('aria-expanded', String(!panel.hidden));
        botonAnotarOtro.textContent = panel.hidden ? '＋ Anotar a alguien' : 'Cerrar';
        if (!panel.hidden) panel.querySelector('[name="nombre"]').focus();
      });
      activarFormInscripcion(document.getElementById('form-otro'), g, true, async (r) => {
        aviso(`Anotaste a ${r.nombre}`);
        await recargar();
      });
    }

    app.querySelectorAll('[data-enviar]').forEach((enlace) => {
      enlace.addEventListener('click', () => {
        guardarLocal(g, { enviado: enlace.dataset.enviar });
        enlace.classList.replace('boton-whatsapp', 'boton-suave');
        enlace.textContent = '✓ Enviado';
        const enviadosAhora = new Set(leerGuardado().grupos[g].enviados);
        const total = porEnviar.length;
        document.getElementById('contador-envios').textContent =
          `${porEnviar.filter((p) => enviadosAhora.has(p.id)).length} de ${total}`;
      });
    });

    app.querySelectorAll('[data-quitar]').forEach((boton) => {
      boton.addEventListener('click', async () => {
        const ok = await confirmar({
          titulo: `¿Sacar a ${boton.dataset.nombre}?`,
          texto: 'Su link personal deja de funcionar. Si fue un error, puede volver a anotarse con el link de inscripción.',
          ok: 'Sí, sacar',
        });
        if (!ok) return;
        try {
          pintarOrganizar(g, clave, await api('quitar', { g, clave, p: boton.dataset.quitar }));
          aviso(`Sacaste a ${boton.dataset.nombre}`);
        } catch (err) {
          aviso(err.message);
        }
      });
    });

    document.getElementById('boton-sortear')?.addEventListener('click', async (e) => {
      const boton = e.currentTarget;
      const ok = await confirmar({
        titulo: '¿Hacemos el sorteo?',
        texto: `Se van a sortear ${participantes.length} personas. Después ya no se puede anotar nadie más ni deshacer el sorteo.`,
        ok: 'Sí, sortear',
      });
      if (!ok) return;
      ponerCargando(boton, true, 'Sorteando…');
      try {
        pintarOrganizar(g, clave, await api('sortear', { g, clave }));
        app.querySelector('.tarjeta-exito')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) {
        ponerCargando(boton, false);
        const el = document.getElementById('error-sorteo');
        el.textContent = err.message;
        el.hidden = false;
        if (err.codigo === 'ya_sorteado') recargar();
      }
    });
  }

  // ---------- vista: inscripción ----------
  async function vistaUnirse(g) {
    let grupo;
    try {
      ({ grupo } = await api('grupo', { g }));
    } catch (err) {
      return pintarError(err.message);
    }

    const cabecera = `
      <header class="cabecera">
        <p class="etiqueta">Amigo invisible</p>
        <h1>${esc(grupo.nombre)}</h1>
        ${chipsGrupo(grupo)}
        <p class="texto-suave">${grupo.anotados === 0 ? 'Sé la primera persona en anotarse.' : `Ya se ${grupo.anotados === 1 ? 'anotó 1 persona' : `anotaron ${grupo.anotados} personas`}.`}</p>
      </header>`;

    if (grupo.sorteado) {
      return pintar(`${cabecera}
        <section class="tarjeta tarjeta-centro">
          <div class="emoji-grande" aria-hidden="true">🔒</div>
          <h2>La inscripción está cerrada</h2>
          <p>El sorteo ya se hizo. Si te anotaste, entrá a tu link personal para ver a quién le regalás.</p>
        </section>`);
    }

    const misInscripciones = leerGuardado().grupos[g]?.yo || [];
    const yaAnotado = misInscripciones.length
      ? `<section class="tarjeta tarjeta-info">
          <p>En este dispositivo ya se anotó <strong>${esc(misInscripciones.map((y) => y.nombre).join(', '))}</strong>.</p>
          <div class="acciones">
            ${misInscripciones.map((y) => `<a class="boton boton-suave" href="${esc(ruta(links.yo(g, y.p, y.clave)))}">Ver la página de ${esc(y.nombre)}</a>`).join('')}
          </div>
          <p class="nota">Si querés anotar a otra persona desde este mismo celular, completá el formulario de abajo.</p>
        </section>`
      : '';

    pintar(`${cabecera}
      ${yaAnotado}
      <section class="tarjeta tarjeta-destacada">
        <h2>Anotate</h2>
        <p class="texto-suave">Cuando se haga el sorteo, te va a llegar un WhatsApp con tu resultado.</p>
        ${htmlFormInscripcion('form-unirse', false)}
      </section>`);

    activarFormInscripcion(document.getElementById('form-unirse'), g, false, (r) => {
      guardarLocal(g, { nombre: grupo.nombre, yo: { p: r.p, clave: r.clave, nombre: r.nombre } });
      sessionStorage.setItem('recienAnotado', r.p);
      location.hash = ruta(links.yo(g, r.p, r.clave));
    });
  }

  // ---------- vista: página privada del participante ----------
  async function vistaYo(g, p, clave) {
    let datos;
    try {
      datos = await api('yo', { g, p, clave });
    } catch (err) {
      return pintarError(err.message);
    }
    guardarLocal(g, { nombre: datos.grupo.nombre, yo: { p, clave, nombre: datos.yo.nombre } });
    const recienAnotado = sessionStorage.getItem('recienAnotado') === p;
    sessionStorage.removeItem('recienAnotado');

    const { grupo, yo, leRegalaA, anotadoTarde } = datos;
    const miUrl = links.yo(g, p, clave);
    const listaGustos = (gustos, sinPistas) =>
      gustos && gustos.length
        ? `<ul class="pistas">${gustos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
        : `<p class="sin-pistas">${sinPistas}</p>`;

    // El link queda guardado, pero escondido: el resultado llega por WhatsApp.
    const cajaMiLink = `
      <details class="tarjeta desplegable">
        <summary>Tu link personal (por las dudas)</summary>
        <div class="desplegable-cuerpo">
          <p class="texto-suave">Con este link también podés ver tu resultado. <strong>No lo compartas</strong>: quien lo abra ve a quién le regalás.</p>
          ${cajaLink({ url: miUrl, etiqueta: 'Tu link personal', textoWhatsapp: `Mi link del amigo invisible "${grupo.nombre}" (no lo compartas): ${miUrl}`, botonWhatsapp: 'Guardarlo en WhatsApp' })}
        </div>
      </details>`;

    let principal;
    if (leRegalaA) {
      principal = `
        <section class="revelar" id="revelar">
          <button type="button" class="regalo" id="regalo" aria-label="Abrir el regalo para ver a quién le regalás">
            <span class="regalo-tapa"><span class="regalo-lazo"></span></span>
            <span class="regalo-caja"></span>
          </button>
          <div class="revelar-ayuda" id="revelar-ayuda">
            <button type="button" class="boton boton-grande" id="boton-abrir">🎁 Abrir mi regalo</button>
            <p class="nota">Tocá el botón para ver a quién le regalás</p>
          </div>
          <div class="confeti" id="confeti" aria-hidden="true"></div>
        </section>
        <section class="tarjeta tarjeta-resultado" id="resultado" hidden>
          <p class="etiqueta">Le regalás a</p>
          <p class="nombre-destino">${esc(leRegalaA.nombre)}</p>
          ${chipsGrupo(grupo)}
          <h2 class="subtitulo">Sus pistas</h2>
          ${listaGustos(leRegalaA.gustos, 'No dejó pistas. ¡A usar la imaginación! ✨')}
          <p class="nota">Shh… que no se entere 🤫</p>
        </section>`;
    } else if (anotadoTarde) {
      principal = `
        <section class="tarjeta tarjeta-centro">
          <div class="emoji-grande" aria-hidden="true">😕</div>
          <h2>Te anotaste después del sorteo</h2>
          <p>No llegaste a entrar en el sorteo. Hablá con quien organiza el grupo.</p>
        </section>`;
    } else {
      principal = `
        <section class="tarjeta tarjeta-exito">
          <div class="emoji-grande" aria-hidden="true">✅</div>
          <h2>${recienAnotado ? '¡Listo, ya te anotaste!' : 'Ya estás en el sorteo'}</h2>
          <p class="texto-grande">No tenés que hacer nada más.</p>
          <p>Cuando se haga el sorteo, <strong>te va a llegar un WhatsApp</strong> con un link. Tocalo y vas a ver a quién le regalás.</p>
          <button type="button" class="boton-texto" id="boton-actualizar">↻ Ver si ya se sorteó</button>
        </section>`;
    }

    pintar(`
      <header class="cabecera">
        <p class="etiqueta">${esc(grupo.nombre)}</p>
        <h1>Hola, ${esc(yo.nombre)}</h1>
        ${leRegalaA ? '' : chipsGrupo(grupo)}
      </header>
      ${principal}
      <details class="tarjeta desplegable">
        <summary>Tus pistas para tu amigo invisible</summary>
        ${listaGustos(yo.gustos, 'No anotaste pistas.')}
      </details>
      ${cajaMiLink}
    `);

    document.getElementById('boton-actualizar')?.addEventListener('click', async () => {
      await vistaYo(g, p, clave);
      window.scrollTo(0, 0);
    });
    document.getElementById('regalo')?.addEventListener('click', abrirRegalo);
    document.getElementById('boton-abrir')?.addEventListener('click', abrirRegalo);
  }

  function abrirRegalo() {
    const regalo = document.getElementById('regalo');
    if (regalo.classList.contains('abierto')) return;
    const reducirMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;
    regalo.classList.add('abierto');
    regalo.setAttribute('aria-hidden', 'true');
    document.getElementById('revelar-ayuda').hidden = true;

    if (!reducirMovimiento) {
      const confeti = document.getElementById('confeti');
      const colores = ['#C8372D', '#F6C453', '#1E7A55', '#F28C6B', '#6C8EF5'];
      confeti.innerHTML = Array.from({ length: 36 }, (_, i) => {
        const angulo = (i / 36) * Math.PI * 2 + Math.random() * 0.3;
        const distancia = 90 + Math.random() * 110;
        return `<span style="--x:${Math.cos(angulo) * distancia}px;--y:${Math.sin(angulo) * distancia - 60}px;--r:${Math.random() * 720 - 360}deg;--c:${colores[i % colores.length]};--d:${Math.random() * 0.15}s"></span>`;
      }).join('');
    }

    setTimeout(() => {
      document.getElementById('revelar').classList.add('revelado');
      const resultado = document.getElementById('resultado');
      resultado.hidden = false;
      resultado.scrollIntoView({ behavior: reducirMovimiento ? 'auto' : 'smooth', block: 'center' });
    }, reducirMovimiento ? 0 : 650);
  }

  // ---------- enrutador ----------
  function enrutar() {
    let partes;
    try {
      partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    } catch {
      return pintarError('Ese link está dañado. Revisá que esté completo.');
    }
    const [vista, ...args] = partes;
    window.scrollTo(0, 0);

    if (!vista) return vistaInicio();
    if (vista === 'organizar' && args.length === 2) return vistaOrganizar(args[0], args[1]);
    if (vista === 'unirse' && args.length === 1) return vistaUnirse(args[0]);
    if (vista === 'yo' && args.length === 3) return vistaYo(args[0], args[1], args[2]);
    return pintarError('Ese link no existe. Revisá que esté completo.');
  }

  window.addEventListener('hashchange', enrutar);
  enrutar();
})();
