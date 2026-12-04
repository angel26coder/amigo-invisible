# 🎁 Amigo Invisible

App web para hacer el sorteo de amigo invisible sin papelitos.

1. **Quien organiza** crea el grupo (nombre, monto máximo y fecha) y recibe dos links: uno de **inscripción** para compartir y uno de **organizador** que es solo suyo.
2. **Cada persona** abre el link de inscripción y escribe su nombre, su celular y, si quiere, hasta 3 pistas (cosas que le gustan o que hay que tener en cuenta). Quien organiza también puede **anotar a alguien** desde su panel, para quien no se maneja con el celular.
3. Cuando están todos, quien organiza toca **Sortear**. Nadie, ni quien organiza, ve quién le regala a quién.
4. En el panel aparece el botón **Mandar al grupo de WhatsApp**: un solo mensaje para todos, con **el mismo link de inscripción**. Después del sorteo, ese link ya no sirve para anotarse: muestra "¿Quién sos?" para ver el resultado.
5. Cada persona toca el link y elige su nombre. Si se anotó desde ese celular, la app la reconoce; si no, escribe los **últimos 4 números de su celular** para confirmar que es ella. Después abre el regalo y ve a quién le regala, con sus pistas (si dejó), el monto y la fecha.
6. Quien no dejó celular no puede confirmar desde el link del grupo: el panel avisa quiénes son y tiene un botón **Enviar** para mandarles su link personal. Ese botón por persona también está disponible para cualquiera ("Mandar el link a alguien en particular").

Reglas del sorteo: no hay mínimo de inscriptos, salvo que con 1 sola persona no hay a quién regalarle (hacen falta 2); nadie se toca a sí mismo, cada persona recibe exactamente un regalo y todas las combinaciones válidas tienen la misma probabilidad.

## Cómo está hecha

| Parte | Archivo |
|---|---|
| Página (HTML, CSS y JS puro, sin librerías) | `public/index.html`, `public/styles.css`, `public/app.js` |
| Acomodar celulares al formato de WhatsApp (Argentina, Uruguay u otro) | `public/telefono.js` |
| Función de servidor en Vercel (crear, anotarse, sortear, link del grupo, ver resultado) | `api/amigo.js` |
| Sorteo | `api/_lib/sorteo.js` |
| Base de datos (Upstash Redis, sin instalar paquetes) | `api/_lib/db.js` |
| Servidor para probar en tu compu | `servidor-local.js` |
| Pruebas automáticas | `test/` |

- La clave del organizador nunca se guarda tal cual: en la base queda solo una "huella" (hash).
- Los links de cada participante sí se guardan, para que quien organiza pueda mandarlos por WhatsApp. Su panel los recibe recién después del sorteo, y nunca recibe el resultado: solo lo ve quien abre cada link.
- Los celulares solo los ve quien organiza. El link del grupo muestra solo los nombres.
- Para frenar a quien pruebe números al azar en el link del grupo, después de 5 intentos fallidos esa persona queda bloqueada media hora. Ojo: alguien que sepa los últimos 4 números del celular de otra persona podría ver su resultado.
- Los grupos se borran solos de la base a los 180 días.
- Cada navegador recuerda los grupos que creaste o en los que te anotaste (sección "Tus grupos en este dispositivo").

## Probarla en tu compu

Necesitás Node.js (ya lo tenés instalado). En esta carpeta, ejecutá:

```powershell
npm start
```

y abrí http://localhost:3000. Sin base de datos configurada, los datos se guardan en memoria y se borran al cerrar.

Para correr las pruebas automáticas:

```powershell
npm test
```

## Publicarla en Vercel (paso a paso)

### 1. Subir el código a GitHub
1. Entrá a https://github.com/new con tu cuenta **angel26coder**.
2. Nombre del repositorio: `amigo-invisible`. Dejalo vacío (sin README) y tocá **Create repository**.
3. Desde esta carpeta, guardá los cambios y subilos (o pedile a Claude que lo haga):
   ```powershell
   git add .
   git commit -m "Amigo Invisible"
   git remote add origin https://github.com/angel26coder/amigo-invisible.git
   git push -u origin main
   ```

### 2. Crear el proyecto en Vercel
1. Entrá a https://vercel.com/new e importá el repositorio `amigo-invisible`.
2. No cambies nada de la configuración y tocá **Deploy**.
3. La página va a abrir, pero al crear un grupo va a decir *"La app todavía no tiene la base de datos conectada"*. Es normal: falta el paso 3.

### 3. Conectar la base de datos (gratis)
1. En Vercel, entrá al proyecto y andá a la pestaña **Storage**.
2. Tocá **Create Database** (o **Browse Marketplace**) y elegí **Upstash** → **Redis**.
3. Elegí el plan gratuito (**Free**) y la región más cercana (por ejemplo, São Paulo). Aceptá.
4. Cuando te pregunte a qué proyecto conectarla, elegí `amigo-invisible` y confirmá. Vercel agrega solo las claves secretas (`KV_REST_API_URL` y `KV_REST_API_TOKEN`). **No tenés que copiar ninguna clave a mano.**
5. Andá a la pestaña **Deployments**, abrí el menú (⋯) del último deploy y tocá **Redeploy**, para que la app tome la base nueva.

Listo: ya podés crear grupos y compartir el link.

> Las claves de la base viven solo en Vercel. Nunca las pegues en el código ni las subas a GitHub.
