-- Esquema de la app Rugby M12 · Tucumán Lawn Tennis
-- Pensado para una base PostgreSQL propia (Neon). Ejecutar una sola vez.

create table if not exists staff (
  email text primary key check (email = lower(email)),
  nombre text,
  apellido text,
  rol text,
  -- Para el manifiesto del bus, que la empresa pide con el documento de
  -- todos los que viajan, chicos y grandes
  dni text,
  password_hash text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- Barrios y localidades donde viven los chicos (nunca el domicilio), ya
-- ubicados en el mapa: el centro aproximado de cada uno. Ver src/lugares.js y
-- server/lugares.js. Se crean al confirmar dónde queda un barrio cargado como
-- texto libre en la ficha o el padrón.
create table if not exists lugares (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  lat double precision not null,
  lng double precision not null,
  creado_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists jugadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  apellido text not null,
  fecha_nacimiento date,
  dni text,
  -- Posición genérica (Forward/Back/Mixto). Derivada de `puestos` cuando
  -- están cargados; queda para jugadores viejos y para el balance de bloques.
  posicion text,
  -- Puestos específicos en los que puede jugar (uno o más):
  -- pilar/hooker/segunda/octavo/medio_scrum/apertura/centro/wing/fullback
  puestos jsonb not null default '[]',
  -- Cuál de esos puestos es el suyo de verdad. Con un solo puesto cargado se
  -- deriva de ahí, así que solo hace falta elegirlo cuando juega en varios.
  puesto_principal text,
  aptitudes jsonb not null default '[]',
  estado text not null default 'activo' check (estado in ('activo','inactivo','lesionado')),
  tutor_nombre text,
  tutor_telefono text,
  -- Celular propio del chico, si tiene. Es adonde le llega el link de la
  -- encuesta anónima (sin él, va al del tutor).
  telefono text,
  ficha_medica_vigente boolean not null default false,
  ficha_medica_vence date,
  observaciones text,
  -- Barrio o localidad tal como se cargó ("country Vilago", "B° Norte") y el
  -- lugar reconocido a partir de ese texto (null = todavía sin ubicar)
  barrio text,
  lugar_id uuid references lugares(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Las formas de escribir cada lugar que la app ya aprendió: el texto
-- normalizado (sin tildes, mayúsculas ni "barrio"/"country") → el lugar. Cada
-- confirmación suma la suya, así el próximo que lo escriba igual se ubica solo.
create table if not exists lugares_alias (
  clave text primary key,
  lugar_id uuid not null references lugares(id) on delete cascade
);

-- Historial de estado de cada jugador: una fila cada vez que cambia (alta,
-- baja, lesión, reincorporación), con el momento del cambio. Es lo que
-- permite saber cuántos jugadores activos había en una fecha pasada (informe
-- de gestión, server/informe.js): `jugadores.estado` solo dice el de hoy.
-- Lo escribe la API en cada cambio (server/historial-estado.js); para las
-- fechas anteriores a que existiera, el informe reconstruye el estado con la
-- fecha de alta en la app y el plantel congelado de cada evento.
create table if not exists jugadores_historial_estado (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  estado text not null check (estado in ('activo','inactivo','lesionado')),
  desde timestamptz not null default now(),
  cambiado_por text
);

create index if not exists jugadores_historial_estado_idx
  on jugadores_historial_estado (jugador_id, desde desc);

create table if not exists seguimientos (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  fecha date not null default current_date,
  area text not null check (area in ('tecnica','fisica','tactica','actitudinal','social')),
  valoracion int check (valoracion between 1 and 5),
  comentario text,
  autor_email text,
  created_at timestamptz not null default now()
);

-- Evaluación periódica: una fila por sesión de evaluación de un jugador.
-- "valores" guarda { variable: 1..5 } según el catálogo de src/evaluacion.js.
create table if not exists evaluaciones (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  fecha date not null default current_date,
  valores jsonb not null default '{}',
  comentario text,
  autor_email text,
  -- Revisión cruzada: un segundo entrenador vuelve a puntuar al jugador sin
  -- ver la primera nota. Donde los dos coinciden el dato es sólido; donde
  -- difieren, queda marcado para conversarlo.
  revisor_email text,
  valores_revisor jsonb,
  comentario_revisor text,
  revisado_en timestamptz,
  created_at timestamptz not null default now()
);

-- Documentación escaneada del jugador (DNI, etc.). El archivo se guarda en la
-- misma base: las imágenes se comprimen en el navegador antes de subirlas, así
-- que cada documento pesa unos cientos de KB.
create table if not exists documentos (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  tipo text not null default 'dni' check (tipo in ('dni')),
  nombre text not null,
  mime text not null,
  datos bytea not null,
  -- Versión chica (160px) de las imágenes, para el listado de jugadores: así
  -- la lista no tiene que bajar los archivos completos. Nula en los PDF.
  miniatura bytea,
  subido_por text,
  created_at timestamptz not null default now()
);

-- Reparto de evaluaciones: cada fila es un jugador que le toca evaluar a un
-- miembro del staff. La fila se borra sola cuando esa evaluación se carga, así
-- que "tener fila" equivale a "pendiente".
create table if not exists asignaciones_evaluacion (
  jugador_id uuid not null references jugadores(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  -- Pareja cruzada: quien revisa lo que evaluó staff_email
  revisor_email text references staff(email) on delete set null,
  -- 'evaluar' = le toca al primero; 'revisar' = le toca al revisor
  etapa text not null default 'evaluar' check (etapa in ('evaluar','revisar')),
  evaluacion_id uuid references evaluaciones(id) on delete cascade,
  asignado_por text,
  -- Proceso de evaluación al que pertenece (ver procesos_evaluacion)
  proceso_id uuid,
  created_at timestamptz not null default now(),
  primary key (jugador_id)
);

-- Un proceso de evaluación: nace al repartir y guarda la foto del reparto
-- (a quién le tocó evaluar y revisar cuántos: { email: { evaluar, revisar } }).
-- Como las asignaciones pendientes se borran al cargarse, el avance de cada
-- uno es la foto menos lo que le falta. Se cierra solo cuando no queda nada
-- pendiente; hay un solo proceso abierto a la vez.
create table if not exists procesos_evaluacion (
  id uuid primary key default gen_random_uuid(),
  lanzado_en timestamptz not null default now(),
  lanzado_por text,
  reparto jsonb not null default '{}',
  total int not null default 0,
  cerrado_en timestamptz,
  cancelado_en timestamptz
);

create table if not exists lesiones (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  fecha date not null default current_date,
  descripcion text not null,
  fecha_retorno_estimada date,
  recuperado boolean not null default false,
  -- Día en que se le dio el alta: hasta ahí estuvo lesionado de verdad, sin
  -- importar lo que decía el retorno estimado. Null en las lesiones abiertas
  -- y en las que se marcaron recuperadas antes de que existiera la columna.
  recuperado_en date,
  created_at timestamptz not null default now()
);

create table if not exists eventos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrenamiento','partido')),
  fecha date not null,
  hora time,
  hora_fin time,
  -- Solo para entrenamientos: 'rutina' es el de lunes y miércoles de 19:30 a
  -- 21:00; 'extra' es cualquier otro (recuperatorio, doble turno, etc.).
  modalidad text check (modalidad in ('rutina','extra')),
  rival text,
  lugar text,
  notas text,
  -- Suspensión del evento entero. En los partidos se puede suspender un solo
  -- bloque (ver tabla bloques); acá se marca cuando cae todo el partido.
  suspendido boolean not null default false,
  motivo_suspension text check (motivo_suspension in ('clima','feriado','otro')),
  nota_suspension text,
  -- Plantel de ese día, cargado a mano. El porcentaje de asistencia se calcula
  -- solo (jugadores no dados de baja, ya cargados y sin lesión a esa fecha),
  -- pero para los eventos anteriores a la carga del plantel en la app ese
  -- cálculo se queda corto. Con este valor se corrige el evento puntual.
  plazas_manual int check (plazas_manual >= 1),
  -- Entrenamiento cargado solo para registrar tests físicos de antes de que se
  -- usara la app: su asistencia está para poder cargar los tests, pero no
  -- cuenta para nada más (porcentajes, faltas, boletín, informe, gráficos).
  solo_tests boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists asistencias (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  estado text not null check (estado in ('presente','ausente')),
  -- Se golpeó durante el entrenamiento. Mismo criterio que en el partido:
  -- 'golpeado' es transitorio; 'lesionado' además queda pendiente de
  -- seguimiento en la sección Jugadores. Null = terminó en condiciones.
  condicion text check (condicion in ('golpeado','lesionado')),
  lesion_atendida boolean not null default false,
  unique (evento_id, jugador_id)
);

-- Quiénes formaban el plantel el día del evento: se congela la primera vez que
-- se toma asistencia. Es el denominador del % de asistencia, y va como conjunto
-- de jugadores y no como número para poder descontarle los lesionados en vivo:
-- una lesión se carga días después pero pasó ese día, así que esa variable
-- tiene que seguir moviéndose. Las altas y bajas posteriores, en cambio, no
-- tocan el conjunto.
create table if not exists evento_plantel (
  evento_id uuid not null references eventos(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  primary key (evento_id, jugador_id)
);

create table if not exists asistencias_staff (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  estado text not null check (estado in ('presente','ausente')),
  unique (evento_id, staff_email)
);

create table if not exists bloques (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  -- Normalmente son 2 bloques, pero un partido puede tener más. La
  -- restricción va nombrada porque es el testigo de la migración (server/db.js).
  numero int not null constraint bloques_numero_valido check (numero between 1 and 6),
  nombre text,
  rival text,
  -- Grado de dificultad del rival, para equilibrar los bloques
  dificultad text check (dificultad in ('bueno','regular','malo')),
  lugar text,
  hora_convocatoria time,
  valoracion int check (valoracion between 1 and 5),
  cronica text,
  -- Cierre del bloque: congela asistencia, equipos y datos. Reabrir queda
  -- limitado a la cabeza de división y deja rastro de quién y cuándo.
  cerrado_en timestamptz,
  cerrado_por text,
  -- Un bloque se puede suspender solo (el otro puede jugarse igual)
  suspendido boolean not null default false,
  motivo_suspension text check (motivo_suspension in ('clima','feriado','otro')),
  nota_suspension text,
  unique (evento_id, numero)
);

create table if not exists bloque_jugadores (
  bloque_id uuid not null references bloques(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  primary key (bloque_id, jugador_id)
);

-- Control de asistencia del día del partido, tomado en la cancha por el staff
-- de cada bloque. Es un registro aparte de la confirmación anticipada (la
-- tabla asistencias, que se marca en la semana cuando los chicos avisan que
-- van): así queda el rastro de los que confirmaron y finalmente no fueron.
create table if not exists asistencias_partido (
  evento_id uuid not null references eventos(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  estado text not null check (estado in ('presente','ausente')),
  -- Marcado presente después de la hora de convocatoria + 15 minutos.
  -- Cuenta como presente a todos los efectos, pero pierde prioridad al
  -- armar los equipos de cada tiempo.
  tarde boolean not null default false,
  -- Se golpeó durante el partido y no sigue jugando. 'golpeado' es
  -- transitorio (se desmarca y vuelve); 'lesionado' además queda pendiente de
  -- seguimiento en la sección Jugadores. Null = en condiciones de jugar.
  condicion text check (condicion in ('golpeado','lesionado')),
  -- Número del tiempo en el que se lo marcó: el golpe corre de ahí en
  -- adelante. Los tiempos anteriores ya se jugaron y quedan como estaban.
  -- Null en las marcas viejas (valen para todo el partido, como antes).
  condicion_desde smallint,
  -- El staff ya revisó esa lesión (la cargó en la ficha o resolvió que no hace
  -- falta): saca el recordatorio de Jugadores sin borrar lo que pasó en el
  -- partido, que queda como registro.
  lesion_atendida boolean not null default false,
  primary key (evento_id, jugador_id)
);

-- Staff a cargo de cada bloque (los bloques suelen jugarse en canchas y
-- horarios distintos, así que el cuerpo técnico también se reparte)
create table if not exists bloque_staff (
  bloque_id uuid not null references bloques(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  -- Presencia efectiva el día del partido (null = sin marcar todavía)
  presente boolean,
  primary key (bloque_id, staff_email)
);

-- Capitanes: en cada partido se elige uno por bloque, y la idea es que todos
-- los chicos pasen por el rol. Una fila por vez que a un jugador le tocó.
-- bloque_id queda en null en las capitanías importadas de la planilla vieja,
-- anteriores a que esto se cargara en la app.
create table if not exists capitanias (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  fecha date not null,
  bloque_id uuid references bloques(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Un solo capitán por bloque
  unique (bloque_id)
);

create table if not exists tiempos (
  id uuid primary key default gen_random_uuid(),
  bloque_id uuid not null references bloques(id) on delete cascade,
  numero int not null check (numero between 1 and 6),
  -- Cierre del tiempo: confirma que se jugó tal como está cargado. Es
  -- condición para sugerir el equipo del tiempo siguiente.
  cerrado_en timestamptz,
  -- Valoración rápida opcional de ese tiempo (la principal es la del bloque)
  valoracion int check (valoracion between 1 and 5),
  unique (bloque_id, numero)
);

create table if not exists tiempo_jugadores (
  tiempo_id uuid not null references tiempos(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  -- Número de camiseta en la formación de 13 (sin 6 ni 7). Null = en cancha
  -- sin puesto asignado (partidos viejos o carga rápida).
  puesto smallint check (puesto between 1 and 15 and puesto not in (6, 7)),
  -- Jugador prestado al rival ese tiempo (cuenta como tiempo jugado)
  prestado boolean not null default false,
  primary key (tiempo_id, jugador_id)
);

-- Tests físicos que toman los preparadores físicos en los entrenamientos.
-- Una fila por medición (jugador + fecha + test), no por "sesión": los tests
-- se toman sueltos y aleatorios, así que agruparlos dejaría sesiones a medio
-- llenar. El semáforo es la valoración del PF junto al número, y es opcional:
-- primero se anota la medición, que es lo que apura en la cancha.
create table if not exists tests_fisicos (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  -- Entrenamiento en el que se tomó; null si se cargó suelto desde la ficha
  evento_id uuid references eventos(id) on delete set null,
  fecha date not null default current_date,
  test text not null check (test in
    ('resistencia','salto_largo','velocidad_20m','peso','talla')),
  -- Siempre en la unidad base del test (ver src/tests.js): la resistencia se
  -- anota en minutos y segundos pero se guarda en segundos.
  valor numeric(7,2) not null check (valor > 0),
  semaforo text check (semaforo in ('verde','amarillo','rojo')),
  -- El color lo propuso la tabla de cortes (ver src/tests.js) y no lo tocó
  -- nadie. Sirve para dos cosas: mostrarle al PF de dónde salió, y recalcularlo
  -- si corrige la medición sin pisarle un color que eligió él.
  semaforo_auto boolean not null default false,
  nota text,
  autor_email text,
  created_at timestamptz not null default now(),
  -- Volver a cargar el mismo test el mismo día corrige la medición
  unique (jugador_id, fecha, test)
);

create index if not exists tests_fisicos_jugador_idx
  on tests_fisicos (jugador_id, test, fecha desc);

-- Planilla del PF: el trabajo físico específico de la primera media hora del
-- entrenamiento. Una sola fila por entrenamiento (es lo que se entrenó ese
-- día, no una medición de cada chico), con las variables trabajadas en jsonb:
-- { variable: { minutos: int, intensidad: 'baja'|'media'|'alta' } } según el
-- catálogo de src/trabajoFisico.js.
create table if not exists trabajo_fisico (
  evento_id uuid primary key references eventos(id) on delete cascade,
  variables jsonb not null default '{}',
  -- Carga general de la sesión, la misma escala que la intensidad
  carga text check (carga in ('baja','media','alta')),
  observaciones text,
  autor_email text,
  actualizado_en timestamptz not null default now()
);

-- Aspectos técnicos que el staff sumó al catálogo fijo de src/planTecnico.js.
-- Quedan disponibles para todos los entrenamientos siguientes.
create table if not exists aspectos_tecnicos (
  clave text primary key,
  label text not null,
  grupo text not null check (grupo in ('colectiva','individual')),
  creado_por text,
  created_at timestamptz not null default now()
);

-- Planificación técnica de cada entrenamiento: qué se trabaja ese día. Una
-- fila por entrenamiento, con los aspectos marcados en jsonb:
-- { aspecto: { minutos: int|null } }. Los minutos son opcionales; sin ellos
-- se reparte la hora de técnica entre los aspectos marcados.
create table if not exists plan_tecnico (
  evento_id uuid primary key references eventos(id) on delete cascade,
  aspectos jsonb not null default '{}',
  -- Va en true cuando no quedó ningún aspecto marcado: deja constancia de que
  -- ese día no hubo planificación, distinto de no haber abierto la pestaña.
  sin_planificacion boolean not null default true,
  autor_email text,
  actualizado_en timestamptz not null default now()
);

-- Ajustes internos de la app. Hoy guarda el par de claves VAPID del push, que
-- se genera solo la primera vez que alguien activa los avisos: así no hay que
-- cargar nada a mano en las variables de entorno.
-- Criterios del semáforo de los tests físicos: con qué valores la app pinta
-- sola cada medición. Son configurables desde la pantalla de tests porque el
-- cuerpo técnico los ajusta por categoría y por temporada; `verde` y
-- `amarillo` son los dos bordes, y hacia qué lado mejora cada test sale del
-- catálogo (src/tests.js). Un test sin fila no se pinta solo.
create table if not exists cortes_tests (
  test text primary key check (test in
    ('resistencia','salto_largo','velocidad_20m','peso','talla')),
  verde numeric(7,2) not null check (verde > 0),
  amarillo numeric(7,2) not null check (amarillo > 0),
  actualizado_en timestamptz not null default now(),
  actualizado_por text
);

-- Los criterios con los que arranca la división. Quedan acá y en la migración
-- (server/db.js) para que una base nueva y la que ya está andando pinten igual;
-- de acá en más los edita el cuerpo técnico desde la pantalla de tests.
insert into cortes_tests (test, verde, amarillo) values
  ('salto_largo', 150, 120),
  ('velocidad_20m', 4.00, 4.40)
on conflict (test) do nothing;

create table if not exists ajustes (
  clave text primary key,
  valor text not null
);

-- Marca de las migraciones de datos que una base nueva ya trae hechas
insert into ajustes (clave, valor) values ('resistencia_en_vueltas', '1')
on conflict (clave) do nothing;

-- Notificaciones push: una fila por celular (o navegador) que activó los
-- avisos. El endpoint lo da el navegador y es único; las claves son las que
-- permiten cifrar el mensaje para ese dispositivo.
create table if not exists push_suscripciones (
  endpoint text primary key,
  staff_email text not null references staff(email) on delete cascade,
  p256dh text not null,
  auth text not null,
  creada_en timestamptz not null default now()
);

-- Avisos ya mandados, para no repetir si la tarea diaria corre más de una vez.
-- referencia identifica el motivo del aviso (por ahora, el id del jugador que
-- cumple años).
create table if not exists avisos_enviados (
  tipo text not null,
  referencia text not null,
  fecha date not null,
  enviado_en timestamptz not null default now(),
  primary key (tipo, referencia, fecha)
);

-- Boletines ya armados: una fila por mes con el JSON completo de todos los
-- jugadores, tal como lo devuelve `boletin?mes=`. Armarlos cuesta varias
-- consultas pesadas, así que se arman una vez y se sirven de acá. Cualquier
-- escritura que toque lo que sale en la hoja borra los meses afectados
-- (server/boletin.js, invalidarGuardados); el siguiente pedido los rearma.
create table if not exists boletines_guardados (
  mes text primary key,
  datos jsonb not null,
  generado_en timestamptz not null default now()
);

-- Mensaje del staff para cada chico en su boletín: unas palabras para él. Una
-- fila por jugador y período, que es un mes ('2026-09') o un año ('2026', el
-- boletín anual). Va aparte del guardado (se suma al leerlo), así escribirlo
-- no obliga a rearmar nada. Hasta 500 caracteres, para que entre en la carilla.
create table if not exists boletin_mensajes (
  jugador_id uuid not null references jugadores(id) on delete cascade,
  periodo text not null constraint boletin_mensajes_periodo_valido
    check (periodo ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$'),
  texto text not null check (length(texto) between 1 and 500),
  autor_email text,
  actualizado_en timestamptz not null default now(),
  primary key (jugador_id, periodo)
);

-- A quién del staff le toca escribir el mensaje de cada chico en el boletín
-- de un período (mes o año). Es una guía para repartir el trabajo: cualquiera
-- del staff puede escribir cualquier mensaje, y el de un chico cuenta como
-- hecho lo escriba quien lo escriba.
create table if not exists boletin_reparto (
  periodo text not null,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  asignado_por text,
  creado_en timestamptz not null default now(),
  primary key (periodo, jugador_id)
);

-- ---------- encuesta anónima a los jugadores ----------
-- Los chicos la contestan desde el celular (el suyo o el del tutor) con un
-- link personal de un solo uso, sin login. Cada encuesta guarda sus propias
-- preguntas (ver src/encuesta.js), que se pueden cambiar hasta que llega la
-- primera respuesta. Ver server/encuestas.js.
create table if not exists encuestas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  preguntas jsonb not null,
  estado text not null default 'borrador' check (estado in ('borrador','abierta','cerrada')),
  -- Último día para contestar: pasado ese día se cierra sola
  cierra date,
  creada_por text,
  created_at timestamptz not null default now(),
  abierta_en timestamptz,
  cerrada_en timestamptz,
  -- El pedido para hablar del final: { activo, texto, aclaracion }. Null =
  -- el de siempre (ver src/encuesta.js, pedidoAyudaDe)
  pedido_ayuda jsonb,
  -- Emails de quienes reciben un push cada vez que llega una respuesta.
  -- Null = solo quien la creó
  avisar_a jsonb
);

-- Un link por chico. El token es la credencial: quien lo tiene contesta una
-- vez. `usado` dice que ese chico ya contestó, pero nada de acá apunta a su
-- respuesta: a propósito no hay fecha ni hora de uso.
create table if not exists encuesta_links (
  token text primary key,
  encuesta_id uuid not null references encuestas(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  enviado boolean not null default false,
  usado boolean not null default false,
  unique (encuesta_id, jugador_id)
);

-- Las respuestas, anónimas: sin chico, sin token y sin hora. Así nadie puede
-- unir una respuesta con quien la mandó, tampoco desde la base.
create table if not exists encuesta_respuestas (
  id uuid primary key default gen_random_uuid(),
  encuesta_id uuid not null references encuestas(id) on delete cascade,
  respuestas jsonb not null
);

-- "Quiero que alguien del club hable conmigo": el pedido viaja aparte de las
-- respuestas, con el nombre, y lo ve solo la cabeza de división.
create table if not exists encuesta_pedidos (
  id uuid primary key default gen_random_uuid(),
  encuesta_id uuid not null references encuestas(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  atendido boolean not null default false,
  atendido_por text,
  created_at timestamptz not null default now()
);

-- ---------- giras / viajes a otras provincias ----------
-- Un viaje es una gira de la división a otra provincia (o a otro club de
-- afuera). De cada viaje se lleva quiénes van, cómo se reparten para dormir
-- en casas de familia del club anfitrión y la parte administrativa que
-- siguen los managers: qué pagó cada uno y qué papeles ya entregó.
--
-- Un encuentro es la versión de un día: se juega en otro club contra varios
-- rivales, con una inscripción por jugador. Usa la misma tabla (tipo
-- 'encuentro'): quiénes van y qué pagó cada uno salen de viaje_jugadores y
-- viaje_pagos igual que en una gira, pero no tiene casas, cuotas ni papeles.
create table if not exists viajes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null default 'gira' check (tipo in ('gira','encuentro')),
  nombre text not null,
  -- Ciudad o provincia a la que se viaja, y club que recibe
  destino text,
  club_anfitrion text,
  fecha_salida date not null,
  fecha_regreso date,
  -- Costo total del viaje por jugador y en cuántas cuotas se puede pagar.
  -- Los pagos reales van en viaje_pagos; acá solo el precio de referencia.
  precio numeric(12,2) check (precio is null or precio >= 0),
  cuotas int check (cuotas is null or cuotas between 1 and 24),
  notas text,
  -- Solo encuentros: hora de inicio y el partido que se crea solo en la
  -- sección Partidos al cargarlo (ahí los entrenadores arman los bloques).
  -- Si los entrenadores borran el partido, el encuentro queda sin él.
  hora time,
  evento_id uuid unique references eventos(id) on delete set null,
  creado_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Staff que viaja con los chicos
create table if not exists viaje_staff (
  viaje_id uuid not null references viajes(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  primary key (viaje_id, staff_email)
);

-- Grupos de alojados: cada grupo duerme en la casa de una misma familia del
-- club anfitrión. Un chico puede ir solo (grupo de uno) o con compañeros.
create table if not exists viaje_grupos (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid not null references viajes(id) on delete cascade,
  -- Orden de creación, para numerarlos ("Casa 1", "Casa 2"…)
  numero int not null,
  familia_nombre text,
  -- Quién atiende ese teléfono (la mamá, el papá, la abuela…)
  familia_contacto text,
  familia_telefono text,
  familia_direccion text,
  -- Lo que conviene saber de la casa: mascotas, otros chicos, cómo llegar
  familia_notas text,
  created_at timestamptz not null default now(),
  unique (viaje_id, numero)
);

-- Quiénes viajan, con su grupo de alojados y el checklist de los managers.
-- Lo cobrado no va acá: se suma de viaje_pagos.
create table if not exists viaje_jugadores (
  viaje_id uuid not null references viajes(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  grupo_id uuid references viaje_grupos(id) on delete set null,
  -- Papeles que tienen que entregar los padres antes de viajar
  autorizacion boolean not null default false,
  dni_copia boolean not null default false,
  -- El DNI original viaja con el staff: acá se marca que se le devolvió a la
  -- familia al volver
  dni_devuelto boolean not null default false,
  -- Alergias, medicación, comidas: lo que la familia que lo recibe tiene que saber
  observaciones text,
  created_at timestamptz not null default now(),
  primary key (viaje_id, jugador_id)
);

-- Cada pago que hace una familia por el viaje (seña, cuotas, saldo). El total
-- pagado y lo que falta se calculan contra el precio del viaje.
create table if not exists viaje_pagos (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid not null references viajes(id) on delete cascade,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  fecha date not null default current_date,
  monto numeric(12,2) not null check (monto > 0),
  concepto text,
  medio text check (medio in ('efectivo','transferencia','otro')),
  registrado_por text,
  created_at timestamptz not null default now()
);

create index if not exists viaje_pagos_viaje_idx on viaje_pagos (viaje_id, jugador_id);

-- Primer miembro del staff (crea su contraseña en el primer ingreso)
insert into staff (email, nombre) values ('benitoric@gmail.com', 'Benito')
on conflict (email) do nothing;
