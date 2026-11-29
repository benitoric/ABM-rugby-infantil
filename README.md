# 🏉 Rugby M12 · Tucumán Lawn Tennis

App de gestión de jugadores para el staff de la división M12 de rugby infantil.
Funciona desde el celular y la PC (es una web app; se puede "agregar a la
pantalla de inicio" del teléfono y queda como una app más).

## Funciones

1. **Jugadores (ABM)**: altas, bajas y modificaciones. Datos personales, tutor,
   posición, estado (activo / lesionado / inactivo) y ficha médica.
2. **Ficha de seguimiento evolutivo**: entradas por fecha y área (técnica, física,
   táctica, actitudinal, social) con valoración de 1 a 5 estrellas y comentarios.
3. **Entrenamientos**: toma rápida de asistencia (presente / ausente, ausente
   por defecto) y porcentajes por jugador. Cada entrenamiento se marca como
   **de rutina** (lunes y miércoles de 19:30 a 21:00) o **extra**, y se puede
   **suspender** indicando el motivo (clima, feriado u otro) y una nota libre;
   lo suspendido no cuenta para los porcentajes. Un entrenamiento cargado
   solo para registrar tests de antes de usar la app se marca, al crearlo o
   desde Editar, como **📁 solo para cargar tests**: sus tests cuentan, pero su
   asistencia no pesa en nada (porcentajes, faltas, gráficos, boletín ni
   informe). Al tomar asistencia se puede
   marcar a un jugador como **golpeado** o
   **lesionado**: los dos quedan como recordatorio en Jugadores para hacerles
   el seguimiento (al lesionado hay que cargarle la lesión en la ficha; el
   aviso del golpe se va solo a las dos semanas), y los dos se descuentan del
   resumen "Presentes por puesto" —siguen contando como presentes en la
   asistencia, pero ya no están para entrenar— (en los partidos eso se marca
   en la cancha, desde Partidos). Cada entrenamiento tiene además su
   **planificación técnica**: qué aspectos se trabajan ese día (técnica
   colectiva e individual, con la posibilidad de sumar otros al catálogo y de
   corregirles el nombre después, con el lápiz de su fila, sin perder lo ya
   trabajado) y cuántos minutos lleva cada uno; los que no se cargan a mano se reparten la
   hora de técnica, y sin ningún aspecto marcado el día queda registrado como
   "sin planificación". Al planificar, cada aspecto muestra al lado su historia
   del año (cuánto hace de la última vez, cuántas veces y cuántos minutos
   acumula), con un aviso en los que hace más de tres semanas que no se tocan;
   la pantalla de Entrenamientos resume lo mismo en un gráfico de barras,
   **Qué se viene entrenando**, con los minutos de cada aspecto y la lista de
   los que todavía no se trabajaron. Ese gráfico y el de asistencia evento por
   evento arrancan replegados (el título ya dice el promedio y los minutos) y
   se despliegan de un toque, así el listado de entrenamientos queda a la vista.
4. **Partidos**: al entrar se abre el último partido cargado, y "Listado de partidos"
   lleva a la lista de todos, del más próximo al más viejo, con los detalles
   de cada uno a la vista (rival, hora de convocatoria y lugar de cada
   bloque, suspensiones y bloques sin cerrar). Cada partido se crea y se
   convoca desde su pestaña
   **Convocatoria** (quién avisa que va), y de ahí sigue el resto del día:
   asignación de los convocados a los bloques que presenta el club (normalmente
   2, pero al crear el partido se puede elegir de 1 a 6). La suspensión de un
   partido es por bloque: puede caerse uno y jugarse el otro. Los campos de
   rival y lugar de juego autocompletan con lo ya cargado: se escriben unas
   letras y aparecen las coincidencias. Cada
   bloque guarda además el grado de dificultad del rival (bueno / regular /
   malo). El día del partido, en "Tomar asistencia", cada bloque lleva su
   conteo vivo: cuántos ya están y cuántos faltan venir, a medida que se va
   marcando quién llegó.
5. **Equipos por tiempo**: cada bloque juega 4 a 6 tiempos; se arma el equipo de
   cada tiempo y la app avisa qué chicos todavía no jugaron ningún tiempo.
6. **Viajes**: las giras a otras provincias. De cada viaje se carga quiénes
   van (elegidos del plantel), el staff que acompaña, el precio y las cuotas.
   En **Alojados** se arman las casas: cada una es una familia del club
   anfitrión (nombre, teléfono, dirección, notas) que recibe a uno o más
   chicos; la hoja se imprime o se baja en CSV para el club que recibe. En
   **Managers** se lleva el checklist de papeles de cada chico (autorización
   firmada, fotocopia del DNI, devolución del DNI al volver), los pagos
   de cada familia (seña, cuotas, saldo, con medio de pago y quién lo
   registró) y las observaciones que la familia anfitriona tiene que saber
   (alergias, medicación). El listado y la ficha del viaje muestran cuánto
   falta cobrar y quiénes tienen papeles pendientes.
7. **Informe de gestión** (Staff → "Informe de gestión", solo para la cabeza
   de división): un PDF con rango de fechas configurable y todos los números
   de la división en ese período, comparados con el período anterior de igual
   largo: jugadores activos al inicio y al cierre, altas y bajas, cantidad de
   entrenamientos y partidos y % de suspendidos, asistencia de los chicos
   (promedios, franjas, mejores y peores, faltas seguidas), presencia y carga
   de trabajo de cada integrante del staff (evaluaciones cargadas, tests,
   planificaciones), evaluaciones (cobertura, acuerdo entre miradas,
   promedios por área y variable, progresos), qué se entrenó (minutos por
   aspecto técnico y por variable física), evolución de los tests, lesiones y
   golpes, partidos (valoración de los bloques, rivales, equidad de tiempos,
   capitanías), lo administrativo (fichas médicas, DNI, viajes) y la calidad
   del registro (lo que faltó cargar). Las hojas se eligen antes de emitirlo.
8. **Dónde viven** (Jugadores o Padrón → "🗺️ Dónde viven"): el barrio o la
   localidad de cada chico —nunca el domicilio— cargado como texto libre en
   la ficha o el padrón ("country Vilago", "B° Norte", "YB"). La app lo
   normaliza y lo reconoce; la primera vez que aparece un barrio nuevo queda
   en "Sin ubicar" y se ubica una sola vez en el mapa (el buscador de
   OpenStreetMap propone dónde queda y se confirma o se corre el pin), y esa
   forma de escribirlo queda aprendida. Muestra el mapa con la zona de
   influencia del club y la distancia de cada barrio (en línea recta), los
   **pooles** (chicos que viven cerca entre sí, con el WhatsApp del tutor y
   la lista para copiar al grupo) y, solo para el cuerpo técnico, la
   **asistencia a los entrenamientos según la distancia** (los partidos no
   entran: ahí manda la convocatoria): los que vienen de lejos y no faltan
   (más de 7 km y 75% o más, o más de 15 km y 70% o más), los que vienen de
   lejos y faltan (candidatos a un pool) y, al revés, los que viven cerca
   (menos de 7 km) y faltan (menos de 70%); en la tabla de todos, ⭐ marca a
   los primeros y 😟 a los últimos. La distancia es
   contexto: no cambia el porcentaje de asistencia ni el boletín.
9. **Encuesta anónima a los jugadores** (Staff → "Encuesta a los jugadores",
   solo para la cabeza de división): los chicos la contestan desde el celular,
   el suyo o el del tutor, con un link personal de un solo uso que se manda
   por WhatsApp desde la app. Arranca con 21 preguntas pensadas para chicos
   de 11 y 12 años (disfrute y ganas de seguir, aprender, trato y justicia,
   grupo, cuerpo y seguridad, organización y tres preguntas libres), que se
   pueden cambiar o ampliar antes de la primera respuesta, con respuestas de
   frecuencia, sí o no, de 1 a 5 estrellas, nota del 1 al 10, opciones (una o
   varias, con casilleros) o texto libre. Cada parte tiene
   su botón para sumarle una pregunta al final y para cambiarle el nombre. Las respuestas se
   guardan sin el nombre ni la hora, y los resultados se ven recién con la
   encuesta cerrada. Al final, el chico puede pedir que alguien del club hable
   con él: ese pedido le llega aparte, con el nombre, a la cabeza de división.
   El texto de ese pedido se puede cambiar, o sacarlo, desde el editor.
   Los resultados se suman al informe de gestión. Desde la vista previa se
   comparte el cuestionario en PDF, para mostrarlo o tomarlo en papel, y con la
   encuesta cerrada se comparte un reporte en PDF con análisis: lectura
   general, alertas de cuidado, lo más fuerte y lo más flojo, cambios contra la
   encuesta anterior, cada pregunta con sus respuestas, lo que escribieron los
   chicos y sugerencias para conversar en el staff. Las respuestas libres se
   procesan solas, dentro de la app: temas que se repiten (viajes, minutos de
   juego, gritos, amigos…), si los nombran a favor o para cambiar, el tono de
   los mensajes, el cruce con las preguntas cerradas y las frases que hay que
   leer con atención (burlas, miedo, ganas de dejar).

## Arquitectura

- **Frontend**: React + Vite, CSS propio, mobile-first (`src/`).
- **API**: funciones serverless de Vercel (`api/` + `server/`), en el mismo repo.
- **Base de datos**: PostgreSQL propio en [Neon](https://neon.tech) (plan
  gratuito). Esquema en `db/schema.sql`.
- **Acceso**: login con email y contraseña. Solo pueden entrar los emails
  cargados en la tabla `staff` desde la pestaña Staff de la app (los suma,
  con su rol, la cabeza de división). En el primer ingreso, cada persona crea
  su contraseña. Las sesiones usan JWT (60 días).
- **Roles**: entrenadores, preparadores físicos y la cabeza de división ven
  toda la app. Los managers (principal y asistente) solo entran a lo
  administrativo: Padrón (contacto, DNI, ficha médica, barrio), el mapa de
  barrios y los pooles, la convocatoria de los partidos (marcar quién va),
  Viajes y sus avisos;
  la API les cierra todo lo demás (asistencia, evaluaciones, entrenamientos,
  partidos, lesiones, tests, boletines).

## Puesta en marcha (una sola vez)

### 1. Base de datos en Neon

1. Entrá a [console.neon.tech](https://console.neon.tech) con tu cuenta.
2. Creá un proyecto nuevo (ej. `rugby-m12`, región AWS São Paulo).
3. Copiá la **connection string** (botón "Connect", incluye `?sslmode=require`).
4. Creá las tablas. Opción A — desde tu PC:
   ```bash
   DATABASE_URL='postgresql://...' npm run db:init
   ```
   Opción B — pegá el contenido de `db/schema.sql` en el **SQL Editor** de Neon.

### 2. Hosting en Vercel

1. En [vercel.com](https://vercel.com) → **Add New → Project** → importá este
   repositorio (igual que hiciste con finanzas-familia).
2. En **Environment Variables** agregá:
   - `DATABASE_URL`: la connection string de Neon.
   - `JWT_SECRET`: una frase larga y aleatoria (por ej. 40 caracteres).
3. Deploy. Cada push a `main` redeploya solo.

### 3. Primer ingreso

Entrá con `benitoric@gmail.com` (ya está cargado como staff en el esquema):
la app te pide crear tu contraseña. Después sumá al resto del staff desde la
pestaña **Staff**.

## Desarrollo local

```bash
npm install
npm run dev:api   # API con base en memoria (PGLITE=1) en :3001
npm run dev       # frontend en :5173, proxy /api → :3001
```

Para desarrollar contra la base real: `DATABASE_URL='postgresql://...' node scripts/dev-server.mjs`.
