# Rugby M12 · Tucumán Lawn Tennis

App de gestión de jugadores para el staff de la división M12 de rugby infantil.

## Instrucciones permanentes del dueño del repo

- **Mergear los pull requests sin pedirle nada al usuario**: una vez que los
  cambios están pusheados y verificados, marcar el PR como listo (ready for
  review) y mergearlo directamente. No pedirle al usuario que lo haga él.
- Comunicarse en español (Argentina).
- **Instructivo al día**: todo cambio que sume, saque o mueva algo que el
  usuario ve (pantalla, solapa, botón, permiso) actualiza en el mismo PR la
  sección que corresponde de `src/instructivo.js`. Es lo que leen los
  invitados de la demo y tiene que describir la versión que está andando.

## Arquitectura

- **Frontend**: React + Vite, CSS propio mobile-first, en `src/`.
- **API**: funciones serverless de Vercel — `api/[...path].js` delega en
  `server/router.js`. Sin framework de backend.
- **Base de datos**: PostgreSQL en Neon (plan gratuito, proyecto propio del
  club). Esquema en `db/schema.sql`.
- **Auth**: login email + contraseña contra la tabla `staff` (bcryptjs + JWT
  de 60 días firmado con `JWT_SECRET`). El primer ingreso de un email invitado
  crea su contraseña. Sin registro abierto: solo emails cargados en `staff`.
- **Permisos por rol**: todo vive en `server/permisos.js`. Dos alcances:
  `completo` (Cabeza de división, Entrenador, PF, PF/entrenador y el dueño
  del repo) y `administrativo` (Manager principal y asistente, y cualquier rol
  vacío o desconocido). Los managers suelen ser padres: **nunca** deben ver
  asistencia, evaluaciones, entrenamientos, partidos, lesiones, tests,
  seguimientos, boletines ni las observaciones de la ficha. El router aplica
  una **lista blanca** (`rutaAdministrativa`) justo después de `autenticar`:
  al alcance administrativo solo le pasan `me`, `viajes/*`, `padron/*`,
  `lugares/*`, `convocatoria/*`, `documentos/*`, `push/*` y `GET staff` (sin
  `tiene_clave`); el resto devuelve 403 `solo_entrenadores`. Una ruta nueva nace cerrada para ellos:
  si tiene que abrirse, se agrega a la lista y se prueba en
  `scripts/test-permisos.mjs` (`npm run test:permisos`, base en memoria).
  El control es en la API, no en las pestañas: el frontend solo arma las
  pestañas según `alcance` (`me` y el login lo devuelven).
  El rol se relee de la base en cada request, así que un cambio de rol corta
  al instante. Sumar gente, cambiar roles, suspender y quitar del staff queda
  para `puedeAdministrar` (Cabeza de división y dueño), y el rol es
  obligatorio al sumar a alguien.
- **Padrón** (`server/padron.js`, `src/pages/Padron.jsx`): la vista de los
  chicos para los managers. Trae y edita solo lo administrativo (DNI, fecha
  de nacimiento, tutor y teléfono, ficha médica) más los escaneos del DNI.
  La pantalla de Viajes elige quiénes viajan con `viajes/plantel` (nombre,
  estado y puestos), nunca con `GET jugadores`, que trae asistencia y
  evaluaciones.
- **Dónde viven** (`src/lugares.js`, `server/lugares.js`,
  `src/pages/Zonas.jsx`): el barrio o la localidad de cada chico, **nunca el
  domicilio**, cargado como texto libre (`jugadores.barrio`) en la ficha o el
  padrón. `src/lugares.js` (sin DOM, lo usan los dos lados) lo normaliza
  —minúsculas, sin tildes ni signos, sin "barrio", "B°", "country", artículos;
  "YB" → "yerba buena"— y prueba el texto entero y su primera parte
  ("Vilago, Yerba Buena" → "vilago"). La clave se busca en `lugares_alias`
  (clave → lugar) y el resultado queda en `jugadores.lugar_id`; sin match queda
  null y el chico va a "Sin ubicar". Ahí se ubica una vez por grupo de textos:
  el navegador consulta Nominatim (OpenStreetMap, `src/geocodificar.js`,
  acotado al Gran Tucumán), propone candidatos y una persona confirma o corre
  el pin; `POST lugares` crea el lugar, aprende las claves y resuelve a todos
  los pendientes que ahora coinciden. Nada se ubica solo sin confirmación: los
  parecidos por tipeo (`lugarParecido`) solo se sugieren ("Es Vilago"). Un
  PUT de padrón o jugador sin el campo `barrio` no lo toca (versiones viejas
  de la app). El club vive en `ajustes` (`club_ubicacion`, con un valor de
  arranque aproximado en `CLUB_POR_DEFECTO`); moverlo y borrar un lugar
  exigen administrar. La distancia es en línea recta, por anillos (3/7/15
  km). La pantalla (`#/jugadores/zonas/<vista>` y `#/padron/zonas/<vista>`)
  tiene Mapa (Leaflet + teselas de OpenStreetMap, cargado aparte con
  `lazy`), Pooles (lugares a menos de 2,5 km encadenados), Sin ubicar y, solo
  para el alcance completo, Asistencia: solo la de **entrenamientos** (los
  partidos dependen de la convocatoria, no de la distancia), con el mismo
  criterio del listado; "vienen de lejos y no faltan" junta a los de más de
  7 km con 75% o más y a los de más de 15 km con 70% o más (`KM_MUY_LEJOS`,
  `PCT_MUY_LEJOS`), y "viven cerca y faltan" a los de menos de 7 km con
  menos de 70%; en la tabla de todos llevan ⭐ y 😟; la saca de `GET jugadores`, que sigue
  cerrado a los managers, así que `lugares/*` nunca devuelve asistencia. La
  distancia es contexto: no toca el porcentaje ni el boletín (`lugares` es
  ruta ajena al boletín).
- **Convocatoria para managers** (`convocatoria/...` en el router,
  `src/pages/PartidosManagers.jsx`): en el menú Partidos los managers ven
  solo la solapa Convocatoria, para marcar "va / no va" de la semana. La API
  devuelve la lista de partidos (sin crónica ni valoración de los bloques),
  el plantel convocable con lo justo y las marcas; nada de bloques armados,
  asistencia del día ni tiempos, y no deja suspender, editar ni borrar el
  partido. La marcación comparte `marcarConvocatoria` con la ruta de los
  entrenadores, descartando la condición de golpe o lesión, y el partido de
  un encuentro también devuelve 409 `convocatoria_del_encuentro` (se mira
  con el acceso al encuentro). El componente `Convocatoria` de
  `Partidos.jsx` se reutiliza con `soloConvocar`.
- **Deploy**: Vercel (auto-deploy en cada push a `main`). Variables de entorno
  requeridas: `DATABASE_URL` (Neon) y `JWT_SECRET`; opcional `CRON_SECRET`,
  que exige que la tarea diaria venga de Vercel.
- Diagnóstico de despliegue: `GET /api/health`.
- **Versión de prueba (demo)**: un segundo proyecto de Vercel sobre el mismo
  repo y la misma rama `main` (se actualiza solo con cada push), con su propia
  base de Neon y la variable `DEMO=1`. Con esa variable el build muestra la
  franja "Versión de prueba · todos los datos son ficticios" (`src/demo.jsx`,
  `__DEMO__` en `vite.config.js`) y `/api/health` devuelve `demo: true`. Los
  datos los arma `scripts/demo-datos.mjs` (temporada entera inventada, con
  fechas relativas a hoy y azar con semilla fija). La base se llena sola:
  con `DEMO=1`, `server/db.js` crea las tablas con `db/schema.sql` si la base
  está vacía y, la primera vez que arranca sin jugadores ni la marca
  `base_demo` en `ajustes`, siembra los datos (`sembrarDemoSiVacia`, con lock
  consultivo; `vercel.json` incluye `db/schema.sql` y el script en la
  función). Después queda la marca y no se resiembra sola. `npm run
  seed:demo` la borra y la vuelve a armar a mano conservando las cuentas
  reales y sus contraseñas. Nunca toca la base del club: todo exige `DEMO=1`,
  y el script, si la base ya tiene jugadores, la marca `base_demo`.
  `test:permisos` se corre sin `DEMO` (con la demo sembrada no da). El staff inventado usa el dominio `demo.invalid` y una
  contraseña al azar, así nadie puede reclamar esas cuentas. Los invitados
  entran con su propio email (se los suma desde Staff o con
  `DEMO_INVITADOS="email:Rol, ..."` al sembrar) y crean su contraseña en el
  primer ingreso. **Al sumar una función nueva, sumarle datos de ejemplo en
  `scripts/demo-datos.mjs`** para que la demo la muestre con contenido.
  Localmente: `npm run dev:demo` (base en memoria con los datos de la demo).
  Pasos de puesta en marcha en `DEMO.md`. La franja tiene el botón
  "📖 Instructivo", que abre en otra pestaña `#/instructivo`
  (`src/pages/Instructivo.jsx`; `src/main.jsx` lo muestra solo, sin login y
  sin tocar la posición guardada, como la encuesta pública). El contenido
  vive en `src/instructivo.js` (secciones por menú, más una de la demo que
  sale solo con `DEMO=1`), sale con cada deploy y muestra la versión.
  **Actividad de los invitados** (`server/actividad-demo.js`,
  `src/actividadDemo.js`, `src/pages/ActividadDemo.jsx`, hash
  `#/staff/actividad`): solo con `DEMO=1` se anotan en `demo_actividad` (la
  tabla se crea sola y solo en la demo) los ingresos (`auth/login` y
  `setup`), las visitas (`me`; reabrir antes de 20 minutos es la misma), las
  secciones que se abren (`POST demo/actividad` desde `App.jsx` y el
  instructivo; abierta a los managers en la lista blanca) y cada escritura
  que sale bien (`handle`, descripta por `describirAccion`). **Nunca el
  contenido**: solo qué sección o qué tipo de acción. No se anota al dueño ni
  al staff inventado. `GET demo/actividad` es solo del dueño (403
  `solo_duenio`; `perfil` trae `duenio`), y sin `DEMO` todo `demo/*` da 404.
  Por decisión del dueño no se menciona en el instructivo. Una ruta de
  escritura nueva conviene sumarla a `describirAccion`.
- **Asistencia**: los dos criterios que deciden si un evento le cuenta a un
  jugador viven en `server/asistencia-sql.js` y los usan tanto el router como
  el boletín (cuando estaban duplicados se fueron separando). Un evento entra
  en su denominador solo si ya estaba en el plantel de ese día
  (`evento_plantel`, congelado al tomar la asistencia) y no estaba lesionado.
  La ventana de la lesión va de `fecha` a `recuperado_en` —el día del alta, que
  se registra al marcarla recuperada—; sin eso cae en el retorno estimado. El
  que estuvo presente cuenta siempre, aunque fuera lesionado o recién llegado.
  Mismo criterio para el porcentaje del listado y la ficha, el boletín y el
  aviso de faltas seguidas. El denominador del gráfico por evento es otra cosa:
  ahí es el plantel entero del día (ver `stats/asistencia-eventos`).
  Un entrenamiento marcado **"solo para cargar tests"** (`eventos.solo_tests`,
  desde Editar; solo entrenamientos, 400 `solo_entrenamientos` en un partido)
  existe para registrar tests de antes de que se usara la app: su asistencia
  sirve para cargar las mediciones y **no cuenta para nada más**. Queda afuera
  de `eventoVigente` (router) y de `EVENTO_VIGENTE` (boletín e informe), así
  que no pesa en porcentajes, faltas seguidas, gráficos, plan técnico,
  planilla del PF, recordatorio de golpes, boletín ni informe (tampoco en el
  listado de eventos del informe ni en la carga de trabajo del staff). Los
  tests no miran el evento, así que siguen contando en todos lados.
- **Avisos push**: notificaciones web estándar (`web-push`), sin servicios de
  terceros. El service worker es `public/sw.js` (solo push, no cachea nada) y
  cada celular se da de alta desde Staff → "Avisos en este celular". Las claves
  VAPID se generan solas la primera vez y quedan en la tabla `ajustes`. La
  tarea diaria de `vercel.json` (`crons`, 12:00 UTC = 9:00 de Tucumán) pega en
  `cron/cumpleanos`, que saluda a los que cumplen ese día; `avisos_enviados`
  evita repetir el saludo si la tarea corre de más. En iPhone los avisos solo
  llegan si la app está agregada a la pantalla de inicio.
  La suscripción la puede dar de baja el sistema del teléfono (reinstalar la
  app, borrar datos, rotación periódica de Chrome): el service worker escucha
  `pushsubscriptionchange` y la renueva con `POST push/renovar` (sin sesión:
  la suscripción anterior hace de credencial y el dueño queda el mismo), y la
  pantalla de inicio muestra una tarjeta para reactivarlos cuando el celular
  tenía el permiso dado y ya no tiene suscripción válida. `/api/health`
  informa cuántos celulares hay suscriptos y cuándo salió el último aviso.
- **Seguimiento de las evaluaciones** (`server/evaluacion-proceso.js`): al
  repartir nace un proceso (`procesos_evaluacion`) con la foto del reparto
  —a quién le tocó evaluar y revisar cuántos— y las asignaciones llevan su
  `proceso_id`. Las pendientes se siguen borrando al cargarse; el avance de
  cada uno es la foto menos lo que le falta (una revisión queda pendiente
  mientras exista la fila, en la etapa que sea). Hay un solo proceso abierto;
  repartir de nuevo le suma jugadores, cancelar lo marca cancelado y se cierra
  solo cuando no queda nada. La cabeza de división y el dueño reciben push al
  lanzarse (salvo quien repartió), cuando alguien termina de evaluar o de
  revisar, al completarse todo, y un resumen diario (desde `cron/cumpleanos`,
  que ahora corre `tareaDiaria`) los días con cargas; cada aviso sale una vez
  (`avisos_enviados`). `GET asignaciones` devuelve `proceso` solo a quien
  administra, y la tarjeta de Jugadores lo muestra solo a ellos.
- **Exportar evaluaciones**: Jugadores → "⬇ Evaluaciones" (solo cabeza de
  división y dueño; la ruta `GET evaluaciones` devuelve 403 al resto) baja un
  CSV con punto y coma y decimales con coma, el que abre bien el Excel en
  castellano (`src/exportarEvaluaciones.js`). Una fila por mirada: con
  revisión cruzada salen tres (evaluador, revisor y consolidada); sin
  revisión, solo la consolidada. Lleva los tres promedios, el acuerdo entre
  miradas y las 24 variables con el nombre de su área.
- **Exportar tests físicos**: Entrenamientos → "📈 Tests" → "⬇ Todo en Excel"
  baja un `.xlsx` de verdad (`src/xlsx.js` arma el zip y los XML sin
  dependencias; `src/exportarTests.js` las hojas) con la ruta `GET
  tests/exportar`, que trae todas las mediciones de la división, dados de
  baja incluidos, con quién las cargó y los cortes vigentes. Tres hojas:
  Mediciones (una fila por medición), Última por jugador (la última de cada
  test por chico) y Criterios (los rangos del semáforo). Cerrada a los
  managers como todo `tests/*`.
- **Boletín mensual**: hoja A4 por jugador (`server/boletin.js` arma los
  números, `src/boletin.js` dibuja el PDF con el generador propio) con la
  asistencia del mes, la comparación contra la división, el ranking, las
  distinciones y los tests físicos del mes (la última medición de cada test
  en el mes, la anterior para ver la evolución y si fue su mejor marca; va el
  número, **nunca el semáforo**, que es la valoración del PF). Se abre desde
  Jugadores → "Boletines" o desde la ficha, y **nunca muestra evaluaciones**:
  lo lee el propio chico. Los eventos que se perdió estando lesionado no le
  cuentan como falta. El día 1 de cada mes la tarea `cron/boletines` avisa
  por push que ya están.
  Armarlos es pesado, así que cada mes se arma una vez y queda guardado en
  `boletines_guardados` (una fila por mes con el JSON completo); `boletin` y
  `boletin/:id` se sirven de ahí. El armado va con una consulta por tabla
  para todos los chicos (nunca una por jugador). Cualquier escritura que
  pase por el router y toque lo que sale en la hoja tira los meses afectados
  (`invalidarGuardados` en `server/boletin.js`: una escritura sobre un
  evento o un test nuevo tira desde su mes en adelante, el resto tira todo);
  las rutas que no cambian nada del boletín están en `RUTAS_AJENAS`, y una
  ruta nueva nace invalidando. El JSON guardado lleva `version`
  (`VERSION_GUARDADO`): al cambiar lo que lleva un boletín se sube y los
  guardados viejos se rearman solos. Por las dudas, un guardado de otro día
  se rearma. La tarea del día 1 deja armado el mes cerrado antes de avisar.
  **Boletín anual** (cierre de la temporada): mismas reglas y misma ruta con
  `anio=YYYY` en vez de `mes` (`armarAnual` en `server/boletin.js`; textos y
  PDF en `src/boletinAnual.js`, que reutiliza las piezas de dibujo de
  `src/boletin.js`). Lleva la asistencia del año, el ranking anual, el año mes
  a mes, el mejor mes, los meses sin faltar (100% con 3 eventos o más) y en el
  podio, distinciones del año, rugby jugado, puntualidad, los tests de la
  primera a la última medición del año con la mejor marca, y los objetivos
  para el año siguiente; en vez del día por día. Mientras el año sigue, va
  hasta hoy (`en_curso`, `hasta_el`). Se guarda en `boletines_guardados` con
  el año a secas como clave, y como texto el año queda antes que sus meses,
  así que `borrarDesde` lo tira aparte: una carga de septiembre tira el anual
  de ese año. Se elige en el mismo selector de Boletines ("Temporada 2026")
  y el período del hash puede ser un año (`#/jugadores/boletines/2026`). El
  1 de enero la tarea `cron/boletines` deja armado el anual del año cerrado y
  el aviso lo menciona.
  **Mensaje del staff**, en el mensual y en el anual: unas palabras para cada
  chico (`boletin_mensajes`, una fila por jugador y período —el mes
  `'2026-09'` o el año `'2026'`—, hasta 500 caracteres), firmadas "El staff
  de la M12". La columna nació como `anio` (solo anual) y la migración la
  renombra a `periodo` conservando lo escrito. Se escribe debajo de la hoja
  con `PUT boletin/:id/mensaje` `{ periodo, texto }` (vacío lo borra; `anio`
  en vez de `periodo` se acepta por las versiones ya abiertas; cerrado a los
  managers como todo `boletin`). No vive en el JSON guardado: `sumarMensajes`
  lo agrega al leer, así que escribirlo no rearma nada. El cierre de las dos
  hojas lo resuelven `planDelCierre`/`dibujarCierre` en `src/boletin.js`: el
  mensaje tiene prioridad sobre los objetivos (se le achica la letra hasta
  8,5 para que entren los dos; si no, los objetivos ceden y el mensaje baja
  hasta 8). Si ni así entra, no se encima con el pie: pasa a una segunda
  hoja del mismo chico (`hojaDelMensaje`, "continuación", con los objetivos
  que tampoco entraron) y la primera lo avisa. En el mensual, el "Día por
  día" va compacto (sin el renglón de apuntes) solo cuando así entra el
  mensaje o cuando sola ya pisaba el pie.
  **Reparto de los mensajes** (`boletin_reparto`, una fila por período y
  chico con el `staff_email` encargado): en el listado de Boletines, la
  cabeza de división y el dueño reparten quién le escribe a cada chico
  eligiendo quiénes del staff participan (`GET boletin/reparto` da los
  candidatos —staff activo de alcance completo—, `POST boletin/reparto`
  `{ periodo, staff, solo_sin_mensaje }` reparte, `DELETE
  boletin/reparto?periodo=` lo cancela; 403 `solo_cabeza` al resto).
  `repartirMensajes` mezcla al azar y reparte parejo (uno más o uno menos);
  con `solo_sin_mensaje` (lo habitual) deja afuera a los que ya tienen el
  suyo, y volver a repartir reasigna solo a los que entran esta vez. A cada
  encargado le llega un push con cuántos le tocaron (menos a quien reparte).
  Es una guía: escribir sigue abierto a todo el staff, y un chico con mensaje
  cuenta como hecho lo haya escrito quien sea. `sumarMensajes` agrega
  `encargado` a cada chico al leer (no está en el JSON guardado). La pantalla
  muestra el avance de cada uno, a quién le toca cada chico y el filtro "Ver
  solo los míos que faltan". `GET boletin/pendientes` (`mensajesPendientes`,
  sin armar ningún boletín) da lo que a uno le falta escribir, para la
  tarjeta "✍ Te faltan N mensajes" del inicio de Jugadores, que se vuelve a
  pedir cada vez que se sale de Boletines.
  Los "objetivos del mes" (`src/objetivos.js`) son la única parte que mira la
  última evaluación: se eligen las dos variables más bajas —sin el área social,
  que no se imprime— y al boletín llega solo la frase de qué practicar, nunca
  la nota, el área ni la fecha. Con todo alto va un desafío en vez de una
  debilidad inventada, y con la evaluación de más de 90 días no sale nada.
- **Informe de gestión**: Staff → "Informe de gestión" (solo cabeza de
  división y dueño: `GET informe?desde&hasta` devuelve 403 `solo_cabeza` al
  resto, y es ruta cerrada a los managers). `server/informe.js` arma en una
  consulta por tabla todos los números del período —plantel, actividad y
  calendario, asistencia de los chicos con el mismo criterio del boletín,
  presencia y carga de trabajo del staff, evaluaciones (con lo social: es
  material para adultos), lo entrenado (plan técnico y planilla del PF),
  tests, lesiones y golpes, partidos (valoración de bloques, rivales, equidad
  de tiempos, capitanías), administrativo (fichas, DNI, viajes) y calidad del
  registro— y los indicadores principales del período inmediato anterior de
  igual largo, para ver la variación. `src/informePDF.js` dibuja el PDF con el
  generador propio y `src/pages/Informe.jsx` (hash `#/staff/informe`) elige
  período y secciones (`src/informe.js`). Para saber cuántos activos había en
  una fecha está `jugadores_historial_estado`: una fila por cambio de estado,
  que escribe `server/historial-estado.js` desde el router (alta, edición,
  carga por lote y la sincronización por lesiones); la migración la siembra
  con el estado actual (los dados de baja fechados en su última edición,
  marcados `migracion` = aproximado) y para las fechas sin historial el
  informe reconstruye con la fecha de alta en la app y el plantel congelado.
- **Encuesta anónima a los jugadores**: Staff → "Encuesta a los jugadores"
  (solo cabeza de división y dueño: `encuestas/*` devuelve 403
  `solo_cabeza` al resto y es ruta cerrada a los managers). Cada encuesta
  guarda sus propias preguntas en jsonb; arranca con las de siempre
  (`preguntasPorDefecto` en `src/encuesta.js`, con claves fijas para comparar
  un año con otro) y se pueden cambiar, ordenar, sacar o sumar hasta que llega
  la primera respuesta (409 `preguntas_bloqueadas` después). Las preguntas de
  una parte van siempre juntas: una nueva va al final de su parte
  (`insertarEnBloque`), una que cambia de parte se mueve al final de la nueva
  (`reemplazarPregunta`), y cada parte se renombra desde su encabezado
  (`renombrarBloque`; con el nombre de otra, las dos se juntan).
  `limpiarPreguntas` también agrupa por parte al guardar. En el editor,
  "Listo" (de una pregunta nueva o editada, y del nombre de una parte) guarda
  en el momento con `PUT encuestas/:id` (toda la lista, con cualquier otro
  cambio pendiente); si no se puede, el formulario queda abierto con el error.
  El orden, las preguntas sacadas y volver a las de siempre se guardan con el
  botón de abajo. La lista se monta con `key` = id de la encuesta, así un
  guardado no la vuelve a montar. Tipos de respuesta
  (`TIPOS_PREGUNTA`): frecuencia (siempre a nunca), sí/no sé/no, sí/no, **de 1
  a 5 estrellas** (5 la mejor; 4 o 5 son favorables, `ESTRELLAS_FAVORABLES`,
  y entra en el índice con su promedio; el chico toca una fila de estrellas),
  nota del 1 al 10, opciones (se elige una), **varias opciones** (casilleros:
  la respuesta es la lista de las marcadas, sin repetir; obligatoria pide al
  menos una; cada opción cuenta a los chicos que la marcaron, así que los
  porcentajes suman más de 100, y no entra en el índice; `conOpciones` junta
  los dos tipos con opciones) y texto libre. Al abrirla se
  arma un link por chico activo (`encuesta_links`, token aleatorio de un solo
  uso); los dados de baja no reciben link solos, pero se suman eligiéndolos
  desde la solapa Links ("+ Sumar jugadores dados de baja": `GET
  encuestas/:id/inactivos` y `POST encuestas/:id/links` con `jugador_ids`,
  que acepta solo inactivos), con la marca "Dado de baja", y se sacan con
  `DELETE encuestas/:id/links/:jid` mientras no hayan contestado (a un activo
  no: 409 `jugador_activo`); la pantalla manda cada link por WhatsApp al celular propio del chico
  (`jugadores.telefono`, se carga en la ficha o en el padrón) o, si no tiene,
  al del tutor. El chico la abre en `#/encuesta/<token>` sin login:
  `src/main.jsx` muestra `EncuestaPublica.jsx` sola, sin tocar la posición
  guardada de la app, y la API es `encuesta-publica/:token`, que va **antes
  de `autenticar`** (el token es la credencial). **Anonimato**: al contestar,
  una sola sentencia marca el link usado y guarda la respuesta en
  `encuesta_respuestas` sin chico, sin token y sin hora (ni el link guarda
  cuándo se usó); los resultados se ven recién con la encuesta cerrada y con
  5 respuestas o más (`MINIMO_RESPUESTAS`, también por segmento), para que no
  se pueda deducir quién dijo qué mirando cómo cambian. Las respuestas libres
  salen en orden alfabético. Se cierra a mano o sola pasado el día `cierra`
  (`cerrarVencidas`). "Quiero que alguien del club hable conmigo" va aparte,
  con el nombre, en `encuesta_pedidos`: lo ve y lo atiende **solo el rol
  Cabeza de división** (el dueño ve la cantidad), que recibe un push sin el
  nombre. Ese pedido se configura por encuesta (`encuestas.pedido_ayuda`,
  `{ activo, texto, aclaracion }`; null = el de siempre, `pedidoAyudaDe`):
  desde el bloque "Al final · Pedido para hablar" del editor se le cambia el
  texto y la aclaración, se saca o se vuelve a poner, mientras la encuesta no
  esté cerrada (aunque ya haya respuestas: no toca ninguna). Sacado, la
  pantalla del chico y el cuestionario en PDF no lo muestran y el servidor
  ignora un `hablar` que llegue igual; el reporte dice que no se ofreció.
  **Aviso por cada respuesta**: un push "📝 Llegó una respuesta · van N de M"
  (y "🎉 Contestaron todos" con la última) a quienes figuran en
  `encuestas.avisar_a` (null = quien la creó) y siguen pudiendo administrar.
  Cada uno lo prende o lo apaga para sí mismo con `PUT encuestas/:id/avisarme`
  desde la solapa Links. Solo dice la cuenta, nunca quién ni qué contestó
  (quién contestó ya se ve en Links; lo que contestaron sigue oculto hasta el
  cierre). Se manda antes de responder al chico, para que la función de
  Vercel no se congele con el envío a medias. La última encuesta cerrada en el período entra como sección del
  informe de gestión, con el índice (promedio del porcentaje favorable de las
  preguntas cerradas) y la comparación con la encuesta anterior por clave.
  PDFs (`src/encuestaPDF.js`): el **cuestionario** imprimible con casilleros,
  desde la vista previa (con las preguntas tal como están ahí, aunque no estén
  guardadas) o desde el encabezado de la encuesta, que tiene "Vista previa" y
  "Compartir en PDF" en cualquier estado y solapa (también abierta, mientras
  se mandan los links, y cerrada); con la encuesta cerrada, el **reporte con
  análisis**, que se comparte desde la solapa Resultados. El análisis
  (`analizarEncuesta` en `src/encuesta.js`, sin DOM) son reglas simples sobre
  el resumen: lectura general, alertas de cuidado con cantidades (dudan de
  seguir, burlas, sin adulto de confianza, correcciones con gritos, miedo al
  contacto, pedidos para hablar), lo más fuerte (75% o más) y lo más flojo
  (menos de 60%), cambios de 10 puntos o más contra la anterior y sugerencias
  para el staff atadas a las claves de las preguntas de siempre. El reporte no
  lleva ningún nombre: de los pedidos va solo la cantidad (`pedidos_total`).
  **Respuestas libres** (`src/encuestaTextos.js`, sin DOM, `analizarTextosLibres`;
  `analizarEncuesta` lo devuelve en `libres`): se procesan en la app, **nunca
  se mandan a un servicio de afuera**. Cada texto se normaliza y se busca en
  un diccionario de temas del rugby infantil (`TEMAS`: viajes, partidos,
  minutos, grupo, entrenadores, entrenamientos, aprender, físico, gritos,
  burlas, contacto, organización, lugar, tercer tiempo, diversión,
  agradecimiento, dudas de seguir), con el tono por una lista corta de
  palabras y la negación ("no me gustó"; "que no griten" es un pedido). El
  lado sale de la pregunta (`sentidoDePregunta`: en "lo que más me gustó" lo
  nombrado es a favor, en "lo que cambiaría" es para cambiar, en el mensaje
  decide el tono). "Nada" o "no sé" no cuentan; "nada, todo bien" en lo que
  cambiaría es no cambiar nada. Por pregunta: temas con menciones, % y las dos
  citas más cortas (desde 4 textos con contenido, `MINIMO_TEXTOS`) y palabras
  que se repiten fuera de los temas. En conjunto: tendencias redactadas (lo
  que más valoran, lo que más piden cambiar, lo que divide opiniones), el
  cruce con la pregunta cerrada del mismo tema cuando salió por debajo de
  75%, sugerencias por tema y las frases sensibles (burlas, miedo, maltrato,
  ganas de dejar) enteras "para leer con atención", que además suman una
  alerta. Sale en la solapa Resultados (resumen y chips por pregunta), en el
  reporte PDF y en la sección encuesta del informe de gestión.
- **Viajes (giras)**: menú propio para las giras a otras provincias. Las
  rutas `viajes/...` viven en `server/viajes.js` (el router delega ahí) y la
  pantalla en `src/pages/Viajes.jsx`, con cuatro vistas: Jugadores (quiénes
  van, elegidos sobre el plantel), Alojados (una "casa" por familia del club
  anfitrión, con sus datos y los chicos que recibe; imprimible y exportable),
  Managers (checklist de papeles —autorización, fotocopia del DNI,
  devolución del DNI—, pagos de cada familia y observaciones para la casa) y
  Datos. El informe de alojados en PDF lo arma `src/viajePDF.js`. Tablas:
  `viajes`, `viaje_staff`, `viaje_grupos`, `viaje_jugadores` y `viaje_pagos`.
  Lo cobrado nunca se guarda como total: se suma de `viaje_pagos`, y por eso
  no se puede sacar del viaje a un chico con pagos cargados sin borrarlos
  antes. Borrar un viaje entero queda para quien administra
  (`puedeAdministrar`). El catálogo de papeles (`PAPELES_VIAJE`) está en
  `src/helpers.js` y sus claves son las columnas de `viaje_jugadores`.
- **Encuentros**: la versión de un día de un viaje —se juega en otro club
  contra varios rivales, con una inscripción por jugador—. Viven en la misma
  tabla `viajes` con `tipo = 'encuentro'` (las giras son `'gira'`, y el tipo
  no se cambia después), con las mismas rutas y la misma pantalla, que muestra
  solo tres vistas: Jugadores, Inscripción y Datos (sin casas, cuotas ni
  papeles). El "pagado" es de un toque: `PUT viajes/:id/jugadores/:jid/pagado`
  con `{ pagado }` registra un pago en `viaje_pagos` por lo que falta de la
  inscripción (concepto "Inscripción") o borra los pagos del chico; solo vale
  para encuentros. Los chicos de la lista del encuentro quedan marcados "va"
  en la convocatoria del partido, pagos aparte (`sincronizarConvocatoria`:
  una fila "presente" en `asistencias`, como si lo marcara un entrenador); al
  sacarlos de la lista se les saca la marca "va", y solo se tocan los que
  cambiaron. Es el único lugar de control: `PUT eventos/:id/asistencias`
  sobre el partido de un encuentro devuelve 409 `convocatoria_del_encuentro`,
  y la solapa Convocatoria de Partidos lo muestra en solo lectura con un
  acceso al encuentro (`encuentro_id` en el listado de eventos). Al crear un
  encuentro nace solo su partido en la sección
  Partidos (`eventos`, tipo partido, con dos bloques vacíos y sin rival: los
  entrenadores los cargan por bloque; las notas del encuentro se copian solo
  al crearlo) atado por `viajes.evento_id`; editar
  fecha, hora o club del encuentro lo actualiza, y borrarlo (administrar)
  borra también el partido salvo que ya tenga plantel, asistencia o un bloque
  cerrado. Editar los datos del encuentro (`PUT viajes/:id`) también queda
  para quien administra (403 `solo_administrador` para el resto): los
  managers lo crean y marcan los pagos. Como `viajes` es ruta ajena al
  boletín, esas escrituras invalidan
  los guardados a mano (`invalidarTodos`). El listado de eventos trae
  `encuentro` (el nombre) para etiquetar el partido como tal. Los managers
  crean encuentros, pero siguen sin ver nada de `eventos`/`partido`.
- **Manifiesto para bus** (`src/manifiestoPDF.js`): el listado formal que pide
  la empresa de transporte, con el DNI de todos los que viajan. Se emite desde
  Partidos → Armar bloques → "Manifiesto", **un PDF por bloque** (cada bloque
  viaja en su micro). Va sobrio a propósito: sin colores, una fila por persona
  y el pie con el total de pasajeros y la firma del responsable. Los que no
  tienen DNI cargado salen igual, marcados "SIN DNI", y el diálogo los avisa
  antes de emitir. El DNI del staff vive en `staff.dni` y se carga en la
  pantalla de Staff.
- **Inicio de Jugadores**: las tarjetas que van antes del listado (faltas
  seguidas, golpes y lesiones por revisar, en recuperación, te toca evaluar o
  revisar, mensajes del boletín por escribir, proceso y reparto de
  evaluaciones, cumpleaños) son `Plegable`
  (`src/Plegable.jsx`, un `<details>` con estilo de tarjeta) y arrancan
  replegadas, para llegar rápido al listado. El título tiene que decir solo lo
  importante (cuántos faltan, cuántos cumplen, el % del proceso), porque es lo
  único que se ve replegado. Lo abierto se recuerda en memoria mientras la app
  siga abierta (volver de una ficha no lo cierra); al recargar todo vuelve
  replegado. La tarjeta de avisos perdidos (`AvisosPerdidos`) no se pliega:
  pide una acción. Lo mismo en el inicio de **Entrenamientos**: los gráficos
  de asistencia evento por evento y "Qué se viene entrenando" son `Plegable`
  (el título dice el promedio del año y cuántos aspectos y minutos van), y sus
  controles (modo, año) van en el cuerpo, porque un toque en el título abre y
  cierra.
- **Navegación**: la posición en la app vive en el hash de la URL
  (`#/partidos/<id>/<vista>`) con respaldo en localStorage (`src/navegacion.js`),
  para sobrevivir recargas y descartes de la PWA. `#/partidos` a secas es la
  lista de partidos (`ListaPartidos`, compartida con la pantalla de los
  managers); al entrar a la sección sin partido en el hash se abre el último
  cargado y se repone el hash, y "Listado de partidos" o "atrás" vuelven a la lista.
  La vista de partido se
  refresca sola (`GET partido/:id/estado` al volver a la app y cada 15 s),
  salteándose los refrescos mientras haya escrituras propias en vuelo.
  Los boletines también viven en el hash (`#/jugadores/boletines/<mes>/<id>`,
  y `#/jugadores/boletin/<id>/<mes>` desde la ficha), así "atrás" desde el
  boletín de un chico vuelve al listado del mes elegido; cambiar el mes
  reemplaza la entrada del historial en vez de sumar una.

## Desarrollo y pruebas

```bash
npm install
npm run dev:api   # API en :3001 con Postgres en memoria (PGLITE=1)
npm run dev       # frontend en :5173 con proxy /api → :3001
npm run build     # build de producción
```

- Las columnas `date`/`time` se devuelven como texto (`::text` en los SELECT
  del router) para evitar objetos Date con desfase de zona horaria.
- Para probar la API completa: levantar `PGLITE=1 node scripts/dev-server.mjs`
  (sirve `dist/` + API) y correr requests contra `/api/...`.
