/*
 * Pasa un celular al formato internacional que usa WhatsApp (solo números).
 * Está aparte para poder probarlo con `npm test`.
 *
 * Acepta como lo escribe la gente: con 0, con 15, con +54, espacios o guiones.
 *   normalizarTelefono('54', '011 15 2345-6789')  → '5491123456789'
 *   normalizarTelefono('598', '099 123 456')       → '59899123456'
 * Devuelve '' si está vacío y null si no parece un número válido.
 */
(function (global) {
  'use strict';

  function normalizarTelefono(pais, texto) {
    let d = String(texto || '').replace(/\D/g, '');
    if (!d) return '';

    if (pais === 'otro') return d.length >= 8 && d.length <= 15 ? d : null;

    if (pais === '598') {
      // Uruguay: celulares de 8 cifras que empiezan con 9 (se escriben 09X XXX XXX).
      if (d.startsWith('598')) d = d.slice(3);
      d = d.replace(/^0/, '');
      return /^9\d{7}$/.test(d) ? `598${d}` : null;
    }

    // Argentina: WhatsApp usa 54 9 + código de área + número (10 cifras), sin el 0 ni el 15.
    if (d.startsWith('54')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('9')) d = d.slice(1);
    d = d.replace(/^0/, '');
    if (d.length === 12) {
      // Sacamos el 15 que va después del código de área (de 2, 3 o 4 cifras).
      for (const largoArea of [2, 3, 4]) {
        if (d.substr(largoArea, 2) === '15') {
          d = d.slice(0, largoArea) + d.slice(largoArea + 2);
          break;
        }
      }
    }
    // Los códigos de área argentinos empiezan con 11, 2 o 3.
    return /^(11\d{8}|[23]\d{9})$/.test(d) ? `549${d}` : null;
  }

  const api = { normalizarTelefono };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Telefono = api;
})(typeof window !== 'undefined' ? window : globalThis);
