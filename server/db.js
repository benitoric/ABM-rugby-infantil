// Acceso a la base. En producción (Vercel) usa Postgres de Neon vía pg.
// Con PGLITE=1 usa una base Postgres en memoria (para tests locales).

// Los cortes con los que arranca el semáforo de los tests: el catálogo los
// define una vez y la migración los siembra (ver src/tests.js)
import { CORTES_POR_DEFECTO } from '../src/tests.js'

let _query

async function inicializar() {
  if (process.env.PGLITE === '1') {
    const { PGlite } = await import('@electric-sql/pglite')
    const db = new PGlite()
    await db.waitReady
    const { readFileSync } = await import('fs')
    const { fileURLToPath } = await import('url')
    const { dirname, join } = await import('path')
    const raiz = dirname(dirname(fileURLToPath(import.meta.url)))
    await db.exec(readFileSync(join(raiz, 'db', 'schema.sql'), 'utf8'))
    const consulta = (texto, params) => db.query(texto, params)
    await sembrarDemoSiVacia(consulta)
    return consulta
  }

  const { default: pg } = await import('pg')
  // Las columnas date llegan como texto plano 'YYYY-MM-DD' (no objetos Date)
  pg.types.setTypeParser(1082, (v) => v)
  const pool = new pg.Pool({
    connectionString: urlDeConexion(),
    ssl: { rejectUnauthorized: false },
    max: 1,
  })
  // Migraciones livianas: cambios de esquema posteriores al despliegue
  // inicial, idempotentes, aplicados en el arranque en frío de la función.
  // Si la última migración ya está aplicada se saltea todo (los arranques en
  // frío no pagan el costo). Si falta, un lock consultivo serializa los
  // arranques concurrentes: dos CREATE TABLE IF NOT EXISTS simultáneos pueden
  // fallar igual en Postgres por la carrera en el catálogo.
  // Al agregar una migración acá, actualizar el testigo de "aplicadas".
  //
  // El testigo va en dos consultas y no en una sola con AND: Postgres resuelve
  // los nombres de tabla al planificar, así que una consulta que nombre una
  // tabla que todavía no existe falla entera aunque el AND se cortara antes.
  // Con una sola consulta, la app quedaba caída hasta que alguien creara la
  // tabla a mano, que es justo lo que la migración tenía que hacer.
  // Versión de prueba: una base de Neon recién creada no tiene ni las tablas.
  // Se crean con el esquema, así nadie tiene que pegarlo en el SQL Editor.
  if (process.env.DEMO === '1') {
    const { rows: [t] } = await pool.query("select to_regclass('public.staff') as t")
    if (!t.t) {
      const { readFileSync } = await import('fs')
      const { fileURLToPath } = await import('url')
      const { dirname, join } = await import('path')
      const raiz = dirname(dirname(fileURLToPath(import.meta.url)))
      await pool.query('select pg_advisory_lock(420013)')
      try {
        await pool.query(readFileSync(join(raiz, 'db', 'schema.sql'), 'utf8'))
      } finally {
        await pool.query('select pg_advisory_unlock(420013)')
      }
    }
  }
  if (!await migracionesAplicadas(pool)) {
    await pool.query('select pg_advisory_lock(420012)')
    try {
      await migrar(pool)
    } finally {
      await pool.query('select pg_advisory_unlock(420012)')
    }
  }
  const consulta = (texto, params) => pool.query(texto, params)
  await sembrarDemoSiVacia(consulta)
  return consulta
}

// Versión de prueba (DEMO=1): la primera vez que arranca con la base vacía la
// llena sola con los datos ficticios (scripts/demo-datos.mjs). Solo con DEMO=1
// y solo si no hay ningún jugador ni la marca `base_demo`: la base del club
// nunca cumple eso. Una vez sembrada queda la marca, así que aunque los
// invitados borren todo no se vuelve a sembrar sola (para eso está
// `npm run seed:demo`). El lock evita que dos arranques en frío siembren a la
// vez.
async function sembrarDemoSiVacia(consulta) {
  if (process.env.DEMO !== '1' || process.env.DEMO_SIN_AUTOSIEMBRA === '1') return
  const filas = async (texto, params = []) => (await consulta(texto, params)).rows
  const vacia = async () => {
    const [{ n }] = await filas('select count(*)::int as n from jugadores')
    const [marca] = await filas("select 1 from ajustes where clave = 'base_demo'")
    return n === 0 && !marca
  }
  if (!await vacia()) return
  await filas('select pg_advisory_lock(420014)')
  try {
    if (!await vacia()) return
    const { sembrarDemo, leerInvitados } = await import('../scripts/demo-datos.mjs')
    const r = await sembrarDemo(filas, { invitados: leerInvitados(process.env.DEMO_INVITADOS) })
    console.log('Demo sembrada sola en el primer arranque:', r)
  } finally {
    await filas('select pg_advisory_unlock(420014)')
  }
}

// ¿Está aplicada la última migración? Primero se comprueba que exista la tabla
// más nueva, y recién entonces se la puede consultar: nombrarla antes de que
// exista haría fallar la consulta al planificarla. Exportada para poder
// probarla contra bases en distintos estados.
export async function migracionesAplicadas(pool) {
  const { rows: [dniStaff] } = await pool.query(
    `select exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'staff'
         and column_name = 'dni') as existe`)
  if (!dniStaff.existe) return false
  const { rows: [col] } = await pool.query(
    `select exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'asistencias_partido'
         and column_name = 'condicion_desde') as existe,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'lesiones'
         and column_name = 'recuperado_en') as existe_alta,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'viaje_jugadores'
         and column_name = 'dni_devuelto') as existe_dni_devuelto,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'viaje_jugadores'
         and column_name = 'ficha_medica') as sobra_ficha_medica,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'viaje_grupos'
         and column_name = 'familia_contacto') as existe_contacto,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'viajes'
         and column_name = 'evento_id') as existe_encuentros,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'tests_fisicos'
         and column_name = 'semaforo_auto') as existe_semaforo_auto,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'encuestas'
         and column_name = 'pedido_ayuda') as existe_pedido_ayuda,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'encuestas'
         and column_name = 'avisar_a') as existe_avisar_a,
       exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'eventos'
         and column_name = 'solo_tests') as existe_solo_tests`)
  if (!col.existe || !col.existe_alta || !col.existe_dni_devuelto || col.sobra_ficha_medica
      || !col.existe_contacto || !col.existe_encuentros || !col.existe_semaforo_auto
      || !col.existe_pedido_ayuda || !col.existe_avisar_a || !col.existe_solo_tests) return false
  const { rows: [t] } = await pool.query(
    `select to_regclass('public.evento_plantel') is not null
        and to_regclass('public.plan_tecnico') is not null
        and to_regclass('public.viaje_pagos') is not null
        and to_regclass('public.boletines_guardados') is not null
        and to_regclass('public.procesos_evaluacion') is not null
        and to_regclass('public.cortes_tests') is not null
        and to_regclass('public.ajustes') is not null
        and to_regclass('public.jugadores_historial_estado') is not null
        and to_regclass('public.lugares_alias') is not null
        and to_regclass('public.encuesta_pedidos') is not null
        and to_regclass('public.boletin_mensajes') is not null
        and to_regclass('public.boletin_reparto') is not null as existe`)
  if (!t.existe) return false
  // Los mensajes del boletín pasaron de `anio` a `periodo` (mensual y anual)
  const { rows: [mensajes] } = await pool.query(
    `select exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'boletin_mensajes'
         and column_name = 'periodo') as existe`)
  if (!mensajes.existe) return false
  // Migraciones de datos, sin tabla ni columna que las delate: dejan su
  // marca en `ajustes`
  const { rows: [datos] } = await pool.query(
    `select exists (select 1 from ajustes where clave = 'resistencia_en_vueltas') as hecha`)
  if (!datos.hecha) return false
  const { rows: [t2] } = await pool.query(
    `select not exists (
       select 1 from eventos e
       where not exists (select 1 from evento_plantel ep where ep.evento_id = e.id)
         and (exists (select 1 from asistencias a where a.evento_id = e.id)
              or exists (select 1 from asistencias_partido a where a.evento_id = e.id)))
     as aplicadas`)
  return t2.aplicadas
}

// Exportada para poder probarla contra una base con el esquema viejo
export async function migrar(pool) {
  // DNI del staff, para el manifiesto del bus
  await pool.query('alter table staff add column if not exists dni text')
  // Plantel de ese día cargado a mano, para corregir el % de asistencia de los
  // eventos anteriores a la carga del plantel en la app (ver db/schema.sql)
  await pool.query('alter table eventos add column if not exists plazas_manual int')
  await pool.query(`alter table eventos drop constraint if exists eventos_plazas_manual_check`)
  await pool.query(`alter table eventos add constraint eventos_plazas_manual_check
    check (plazas_manual is null or plazas_manual >= 1)`)

  await pool.query('alter table staff add column if not exists rol text')
  await pool.query('alter table staff add column if not exists apellido text')
  await pool.query('alter table jugadores add column if not exists ficha_medica_vence date')
  await pool.query(`alter table jugadores add column if not exists aptitudes jsonb not null default '[]'`)
  // Limpieza: quedaron solo conducción/penetración/definición como aptitudes
  await pool.query(`
    update jugadores set aptitudes = (
      select coalesce(jsonb_agg(t.a), '[]'::jsonb)
      from jsonb_array_elements_text(jugadores.aptitudes) as t(a)
      where t.a in ('conduccion', 'penetracion', 'definicion')
    )
    where aptitudes @> '["equipo"]' or aptitudes @> '["individual"]'`)
  await pool.query('alter table bloques add column if not exists rival text')
  await pool.query('alter table bloques add column if not exists lugar text')
  await pool.query('alter table bloques add column if not exists hora_convocatoria time')
  await pool.query('alter table bloques add column if not exists valoracion int check (valoracion between 1 and 5)')
  await pool.query('alter table bloques add column if not exists cronica text')
  // Asistencia simplificada a presente/ausente: tarde contaba como presente
  // y justificado como ausente
  await pool.query(`update asistencias set estado = 'presente' where estado = 'tarde'`)
  await pool.query(`update asistencias set estado = 'ausente' where estado = 'justificado'`)
  await pool.query('alter table asistencias drop constraint if exists asistencias_estado_check')
  await pool.query(`alter table asistencias add constraint asistencias_estado_check
    check (estado in ('presente','ausente'))`)
  await pool.query(`create table if not exists evaluaciones (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    fecha date not null default current_date,
    valores jsonb not null default '{}',
    comentario text,
    autor_email text,
    created_at timestamptz not null default now()
  )`)
  await pool.query(`create table if not exists asistencias_staff (
    id uuid primary key default gen_random_uuid(),
    evento_id uuid not null references eventos(id) on delete cascade,
    staff_email text not null references staff(email) on delete cascade,
    estado text not null check (estado in ('presente','ausente')),
    unique (evento_id, staff_email)
  )`)
  // Boletines ya armados, uno por mes (ver db/schema.sql y server/boletin.js)
  await pool.query(`create table if not exists boletines_guardados (
    mes text primary key,
    datos jsonb not null,
    generado_en timestamptz not null default now()
  )`)
  // Entrenamientos de rutina vs. extra, y suspensión de eventos y bloques
  await pool.query('alter table eventos add column if not exists hora_fin time')
  await pool.query('alter table eventos add column if not exists modalidad text')
  await pool.query('alter table eventos drop constraint if exists eventos_modalidad_check')
  await pool.query(`alter table eventos add constraint eventos_modalidad_check
    check (modalidad in ('rutina','extra'))`)
  for (const tabla of ['eventos', 'bloques']) {
    await pool.query(`alter table ${tabla} add column if not exists suspendido boolean not null default false`)
    await pool.query(`alter table ${tabla} add column if not exists motivo_suspension text`)
    await pool.query(`alter table ${tabla} add column if not exists nota_suspension text`)
    await pool.query(`alter table ${tabla} drop constraint if exists ${tabla}_motivo_suspension_check`)
    await pool.query(`alter table ${tabla} add constraint ${tabla}_motivo_suspension_check
      check (motivo_suspension in ('clima','feriado','otro'))`)
  }
  await pool.query(`create table if not exists documentos (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    tipo text not null default 'dni' check (tipo in ('dni')),
    nombre text not null,
    mime text not null,
    datos bytea not null,
    subido_por text,
    created_at timestamptz not null default now()
  )`)
  await pool.query('alter table documentos add column if not exists miniatura bytea')
  await pool.query(`create table if not exists asignaciones_evaluacion (
    jugador_id uuid not null references jugadores(id) on delete cascade,
    staff_email text not null references staff(email) on delete cascade,
    asignado_por text,
    created_at timestamptz not null default now(),
    primary key (jugador_id)
  )`)
  // Revisión cruzada de las evaluaciones
  await pool.query('alter table evaluaciones add column if not exists revisor_email text')
  await pool.query('alter table evaluaciones add column if not exists valores_revisor jsonb')
  await pool.query('alter table evaluaciones add column if not exists comentario_revisor text')
  await pool.query('alter table evaluaciones add column if not exists revisado_en timestamptz')
  await pool.query('alter table asignaciones_evaluacion add column if not exists revisor_email text')
  await pool.query(`alter table asignaciones_evaluacion
    add column if not exists etapa text not null default 'evaluar'`)
  await pool.query('alter table asignaciones_evaluacion drop constraint if exists asignaciones_evaluacion_etapa_check')
  await pool.query(`alter table asignaciones_evaluacion add constraint asignaciones_evaluacion_etapa_check
    check (etapa in ('evaluar','revisar'))`)
  await pool.query('alter table asignaciones_evaluacion add column if not exists evaluacion_id uuid')
  // Grado de dificultad del rival de cada bloque
  await pool.query('alter table bloques add column if not exists dificultad text')
  await pool.query('alter table bloques drop constraint if exists bloques_dificultad_check')
  await pool.query(`alter table bloques add constraint bloques_dificultad_check
    check (dificultad in ('bueno','regular','malo'))`)
  // Un partido puede tener más de 2 bloques. La restricción nueva lleva otro
  // nombre para que sirva de testigo de que la migración ya corrió.
  await pool.query('alter table bloques drop constraint if exists bloques_numero_check')
  await pool.query('alter table bloques drop constraint if exists bloques_numero_valido')
  await pool.query(`alter table bloques add constraint bloques_numero_valido
    check (numero between 1 and 6)`)
  // Puesto (número de camiseta) y préstamo al rival en cada tiempo
  await pool.query('alter table tiempo_jugadores add column if not exists puesto smallint')
  await pool.query('alter table tiempo_jugadores drop constraint if exists tiempo_jugadores_puesto_check')
  await pool.query(`alter table tiempo_jugadores add constraint tiempo_jugadores_puesto_check
    check (puesto between 1 and 15 and puesto not in (6, 7))`)
  await pool.query(`alter table tiempo_jugadores
    add column if not exists prestado boolean not null default false`)
  // Control de asistencia del día del partido, aparte de la confirmación
  // anticipada (tabla asistencias). Reemplaza a la tabla convocatorias, que
  // duplicaba la confirmación que ya se toma en la sección Asistencia.
  await pool.query('drop table if exists convocatorias')
  await pool.query(`create table if not exists asistencias_partido (
    evento_id uuid not null references eventos(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    estado text not null check (estado in ('presente','ausente')),
    primary key (evento_id, jugador_id)
  )`)
  // Puestos específicos del jugador (la posición genérica pasa a derivarse)
  await pool.query(`alter table jugadores add column if not exists puestos jsonb not null default '[]'`)
  await pool.query('alter table jugadores add column if not exists puesto_principal text')
  await pool.query(`alter table asistencias_partido
    add column if not exists lesion_atendida boolean not null default false`)
  // Cierre de tiempos y bloques (congela el partido; reapertura auditada)
  await pool.query('alter table tiempos add column if not exists cerrado_en timestamptz')
  await pool.query('alter table tiempos add column if not exists valoracion int check (valoracion between 1 and 5)')
  await pool.query('alter table bloques add column if not exists cerrado_en timestamptz')
  await pool.query('alter table bloques add column if not exists cerrado_por text')
  // Llegadas tarde al partido (presente sin prioridad en los equipos)
  await pool.query(`alter table asistencias_partido
    add column if not exists tarde boolean not null default false`)
  // Golpeados y lesionados durante el partido
  await pool.query('alter table asistencias_partido add column if not exists condicion text')
  await pool.query('alter table asistencias_partido drop constraint if exists asistencias_partido_condicion_check')
  await pool.query(`alter table asistencias_partido add constraint asistencias_partido_condicion_check
    check (condicion in ('golpeado','lesionado'))`)
  // Golpeados y lesionados durante un entrenamiento (mismos valores que en
  // el partido, sobre la asistencia común)
  await pool.query('alter table asistencias add column if not exists condicion text')
  await pool.query('alter table asistencias drop constraint if exists asistencias_condicion_check')
  await pool.query(`alter table asistencias add constraint asistencias_condicion_check
    check (condicion in ('golpeado','lesionado'))`)
  await pool.query(`alter table asistencias
    add column if not exists lesion_atendida boolean not null default false`)
  // Staff a cargo de cada bloque, con su presencia efectiva del día
  await pool.query(`create table if not exists bloque_staff (
    bloque_id uuid not null references bloques(id) on delete cascade,
    staff_email text not null references staff(email) on delete cascade,
    presente boolean,
    primary key (bloque_id, staff_email)
  )`)
  await pool.query('alter table bloque_staff add column if not exists presente boolean')
  await pool.query(`create table if not exists lesiones (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    fecha date not null default current_date,
    descripcion text not null,
    fecha_retorno_estimada date,
    recuperado boolean not null default false,
    created_at timestamptz not null default now()
  )`)
  // Tests físicos de los PF. Una fila por medición (jugador + fecha + test):
  // se toman sueltos, de a un test por vez.
  await pool.query(`create table if not exists tests_fisicos (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    evento_id uuid references eventos(id) on delete set null,
    fecha date not null default current_date,
    test text not null check (test in
      ('resistencia','salto_largo','velocidad_20m','peso','talla')),
    valor numeric(7,2) not null check (valor > 0),
    semaforo text check (semaforo in ('verde','amarillo','rojo')),
    nota text,
    autor_email text,
    created_at timestamptz not null default now(),
    unique (jugador_id, fecha, test)
  )`)
  await pool.query(`create index if not exists tests_fisicos_jugador_idx
    on tests_fisicos (jugador_id, test, fecha desc)`)
  // Planilla del PF: el trabajo físico de la primera media hora de cada
  // entrenamiento.
  await pool.query(`create table if not exists trabajo_fisico (
    evento_id uuid primary key references eventos(id) on delete cascade,
    variables jsonb not null default '{}',
    carga text check (carga in ('baja','media','alta')),
    observaciones text,
    autor_email text,
    actualizado_en timestamptz not null default now()
  )`)
  // Planificación técnica del entrenamiento: qué aspectos se trabajan ese día
  // y cuántos minutos lleva cada uno.
  await pool.query(`create table if not exists aspectos_tecnicos (
    clave text primary key,
    label text not null,
    grupo text not null check (grupo in ('colectiva','individual')),
    creado_por text,
    created_at timestamptz not null default now()
  )`)
  await pool.query(`create table if not exists plan_tecnico (
    evento_id uuid primary key references eventos(id) on delete cascade,
    aspectos jsonb not null default '{}',
    sin_planificacion boolean not null default true,
    autor_email text,
    actualizado_en timestamptz not null default now()
  )`)
  // Capitanes de cada bloque
  await pool.query(`create table if not exists capitanias (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    fecha date not null,
    bloque_id uuid references bloques(id) on delete cascade,
    created_at timestamptz not null default now(),
    unique (bloque_id)
  )`)
  await importarCapitanes(pool)
  // Notificaciones push: ajustes (claves VAPID), suscripciones de cada celular
  // y registro de lo ya avisado.
  await pool.query(`create table if not exists ajustes (
    clave text primary key,
    valor text not null
  )`)
  await pool.query(`create table if not exists push_suscripciones (
    endpoint text primary key,
    staff_email text not null references staff(email) on delete cascade,
    p256dh text not null,
    auth text not null,
    creada_en timestamptz not null default now()
  )`)
  await pool.query(`create table if not exists avisos_enviados (
    tipo text not null,
    referencia text not null,
    fecha date not null,
    enviado_en timestamptz not null default now(),
    primary key (tipo, referencia, fecha)
  )`)

  // Va al final: consulta lesiones y asistencias_partido, que se crean arriba.
  // Congela quiénes formaban el plantel en los eventos que ya tenían asistencia
  // tomada (ver sqlCongelarPlantel). Es la última migración, así que el testigo
  // de que todo lo de arriba corrió es que no quede ningún evento con
  // asistencia y sin plantel congelado.
  await pool.query(`create table if not exists evento_plantel (
    evento_id uuid not null references eventos(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    primary key (evento_id, jugador_id)
  )`)
  for (const tabla of TABLAS_ASISTENCIA) await pool.query(sqlCongelarPlantel(tabla))
  // Reemplazada por evento_plantel: guardaba un número ya con los lesionados
  // descontados, así que una lesión cargada después no podía corregirlo.
  await pool.query('alter table eventos drop column if exists plazas_registradas')
  // Desde qué tiempo rige el golpe o la lesión marcada en pleno partido: los
  // tiempos anteriores ya se jugaron y no los toca. Null en las marcas viejas.
  await pool.query('alter table asistencias_partido add column if not exists condicion_desde smallint')
  // Día en que se le dio el alta: hasta ahí estuvo lesionado de verdad. El
  // retorno estimado es solo un pronóstico y se queda corto o largo. Null en
  // las lesiones marcadas recuperadas antes de este cambio: de esas no hay
  // registro del día del alta y se sigue usando el retorno estimado.
  await pool.query('alter table lesiones add column if not exists recuperado_en date')
  // Giras a otras provincias: el viaje, el staff que va, los grupos de
  // alojados con la familia que los recibe, quiénes viajan (con el checklist
  // de los managers) y los pagos de cada familia. viaje_pagos es la última
  // tabla y hace de testigo en migracionesAplicadas.
  await pool.query(`create table if not exists viajes (
    id uuid primary key default gen_random_uuid(),
    nombre text not null,
    destino text,
    club_anfitrion text,
    fecha_salida date not null,
    fecha_regreso date,
    precio numeric(12,2) check (precio is null or precio >= 0),
    cuotas int check (cuotas is null or cuotas between 1 and 24),
    notas text,
    creado_por text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`)
  await pool.query(`create table if not exists viaje_staff (
    viaje_id uuid not null references viajes(id) on delete cascade,
    staff_email text not null references staff(email) on delete cascade,
    primary key (viaje_id, staff_email)
  )`)
  await pool.query(`create table if not exists viaje_grupos (
    id uuid primary key default gen_random_uuid(),
    viaje_id uuid not null references viajes(id) on delete cascade,
    numero int not null,
    familia_nombre text,
    familia_contacto text,
    familia_telefono text,
    familia_direccion text,
    familia_notas text,
    created_at timestamptz not null default now(),
    unique (viaje_id, numero)
  )`)
  // De quién es el teléfono de la familia que recibe. Columna más nueva:
  // testigo en migracionesAplicadas.
  await pool.query('alter table viaje_grupos add column if not exists familia_contacto text')
  await pool.query(`create table if not exists viaje_jugadores (
    viaje_id uuid not null references viajes(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    grupo_id uuid references viaje_grupos(id) on delete set null,
    autorizacion boolean not null default false,
    dni_copia boolean not null default false,
    dni_devuelto boolean not null default false,
    observaciones text,
    created_at timestamptz not null default now(),
    primary key (viaje_id, jugador_id)
  )`)
  // El carnet de obra social salió del checklist y entró la devolución del
  // DNI (el original viaja con el staff y se devuelve al volver). Es la
  // columna más nueva: hace de testigo en migracionesAplicadas.
  await pool.query('alter table viaje_jugadores drop column if exists obra_social')
  await pool.query(`alter table viaje_jugadores
    add column if not exists dni_devuelto boolean not null default false`)
  // La ficha médica tampoco va en el checklist del viaje (ya se sigue desde
  // el padrón). Que la columna no exista es el testigo más nuevo.
  await pool.query('alter table viaje_jugadores drop column if exists ficha_medica')
  await pool.query(`create table if not exists viaje_pagos (
    id uuid primary key default gen_random_uuid(),
    viaje_id uuid not null references viajes(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    fecha date not null default current_date,
    monto numeric(12,2) not null check (monto > 0),
    concepto text,
    medio text check (medio in ('efectivo','transferencia','otro')),
    registrado_por text,
    created_at timestamptz not null default now()
  )`)
  await pool.query(`create index if not exists viaje_pagos_viaje_idx
    on viaje_pagos (viaje_id, jugador_id)`)
  // Encuentros de un día: comparten la tabla de viajes (ver db/schema.sql)
  await pool.query(`alter table viajes add column if not exists tipo text not null default 'gira'`)
  await pool.query('alter table viajes drop constraint if exists viajes_tipo_check')
  await pool.query(`alter table viajes add constraint viajes_tipo_check
    check (tipo in ('gira','encuentro'))`)
  await pool.query('alter table viajes add column if not exists hora time')
  await pool.query(`alter table viajes add column if not exists evento_id uuid unique
    references eventos(id) on delete set null`)
  // Seguimiento de los procesos de evaluación (ver db/schema.sql). Que exista
  // la tabla es el testigo más nuevo.
  await pool.query('alter table asignaciones_evaluacion add column if not exists proceso_id uuid')
  await pool.query(`create table if not exists procesos_evaluacion (
    id uuid primary key default gen_random_uuid(),
    lanzado_en timestamptz not null default now(),
    lanzado_por text,
    reparto jsonb not null default '{}',
    total int not null default 0,
    cerrado_en timestamptz,
    cancelado_en timestamptz
  )`)
  // Semáforo automático de los tests físicos: queda registrado si el color lo
  // puso la tabla de cortes o una persona (ver src/tests.js).
  await pool.query(`alter table tests_fisicos
    add column if not exists semaforo_auto boolean not null default false`)
  // Las mediciones viejas de salto y velocidad que quedaron sin color reciben
  // el que les toca por tabla: el criterio es retroactivo, así el historial no
  // queda con huecos sin explicación. Las que ya tienen un color puesto a mano
  // no se tocan, que para eso lo pusieron.
  await pool.query(`update tests_fisicos set semaforo = 'verde', semaforo_auto = true
    where semaforo is null and test = 'salto_largo' and valor >= 150`)
  await pool.query(`update tests_fisicos set semaforo = 'amarillo', semaforo_auto = true
    where semaforo is null and test = 'salto_largo' and valor >= 120 and valor < 150`)
  await pool.query(`update tests_fisicos set semaforo = 'rojo', semaforo_auto = true
    where semaforo is null and test = 'salto_largo' and valor < 120`)
  await pool.query(`update tests_fisicos set semaforo = 'verde', semaforo_auto = true
    where semaforo is null and test = 'velocidad_20m' and valor <= 4.00`)
  await pool.query(`update tests_fisicos set semaforo = 'amarillo', semaforo_auto = true
    where semaforo is null and test = 'velocidad_20m' and valor > 4.00 and valor <= 4.40`)
  await pool.query(`update tests_fisicos set semaforo = 'rojo', semaforo_auto = true
    where semaforo is null and test = 'velocidad_20m' and valor > 4.40`)
  // Los cortes del semáforo pasan a ser configurables desde la pantalla de
  // tests (ver db/schema.sql). Que exista la tabla es el testigo más nuevo.
  await pool.query(`create table if not exists cortes_tests (
    test text primary key check (test in
      ('resistencia','salto_largo','velocidad_20m','peso','talla')),
    verde numeric(7,2) not null check (verde > 0),
    amarillo numeric(7,2) not null check (amarillo > 0),
    actualizado_en timestamptz not null default now(),
    actualizado_por text
  )`)
  // Se siembran los que ya venían andando, para que nada cambie de color solo
  // por esta migración. De acá en más los edita el cuerpo técnico.
  for (const [test, c] of Object.entries(CORTES_POR_DEFECTO)) {
    await pool.query(
      `insert into cortes_tests (test, verde, amarillo) values ($1, $2, $3)
       on conflict (test) do nothing`, [test, c.verde, c.amarillo])
  }
  // La resistencia pasa a anotarse en vueltas; hasta acá se cargaba como
  // tiempo en segundos. Lo cargado no se puede convertir (son cantidades
  // distintas), así que se conserva pero con una nota que explica el número,
  // sin el color automático (salía de un criterio en segundos) y sin ese
  // criterio, que el PF vuelve a definir en vueltas. La marca en `ajustes` es
  // el testigo de que esto ya corrió.
  const { rows: [vueltas] } = await pool.query(
    `select 1 from ajustes where clave = 'resistencia_en_vueltas'`)
  if (!vueltas) {
    await pool.query(`delete from cortes_tests where test = 'resistencia'`)
    await pool.query(`update tests_fisicos set semaforo = null, semaforo_auto = false
      where test = 'resistencia' and semaforo_auto`)
    await pool.query(`update tests_fisicos
      set nota = concat_ws(' · ', nota,
        'Cargada como tiempo en segundos, antes de que la resistencia pasara a vueltas: revisar o borrar.')
      where test = 'resistencia'`)
    await pool.query(`insert into ajustes (clave, valor) values ('resistencia_en_vueltas', '1')`)
  }
  // Historial de estado de los jugadores, para el informe de gestión (ver
  // db/schema.sql). Que exista la tabla es el testigo más nuevo. Arranca con
  // una fila por jugador con su estado de hoy: los activos y lesionados desde
  // su alta en la app, y los dados de baja desde su última modificación, que
  // es la mejor pista de cuándo fue la baja. Quedan marcadas como de la
  // migración porque son aproximadas; de acá en adelante la historia es exacta.
  await pool.query(`create table if not exists jugadores_historial_estado (
    id uuid primary key default gen_random_uuid(),
    jugador_id uuid not null references jugadores(id) on delete cascade,
    estado text not null check (estado in ('activo','inactivo','lesionado')),
    desde timestamptz not null default now(),
    cambiado_por text
  )`)
  await pool.query(`create index if not exists jugadores_historial_estado_idx
    on jugadores_historial_estado (jugador_id, desde desc)`)
  await pool.query(`insert into jugadores_historial_estado (jugador_id, estado, desde, cambiado_por)
    select j.id, j.estado,
           case when j.estado = 'inactivo' then j.updated_at else j.created_at end,
           'migracion'
    from jugadores j
    where not exists (select 1 from jugadores_historial_estado h where h.jugador_id = j.id)`)
  // Dónde viven los chicos: barrio o localidad en texto libre y el lugar
  // reconocido (ver db/schema.sql). Que exista lugares_alias es el testigo
  // más nuevo, así que va última.
  await pool.query(`create table if not exists lugares (
    id uuid primary key default gen_random_uuid(),
    nombre text not null,
    lat double precision not null,
    lng double precision not null,
    creado_por text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`)
  await pool.query('alter table jugadores add column if not exists barrio text')
  await pool.query(`alter table jugadores add column if not exists lugar_id uuid
    references lugares(id) on delete set null`)
  await pool.query(`create table if not exists lugares_alias (
    clave text primary key,
    lugar_id uuid not null references lugares(id) on delete cascade
  )`)
  // Encuesta anónima a los jugadores (ver db/schema.sql): el celular propio
  // del chico y las tablas de la encuesta. Que exista encuesta_pedidos es el
  // testigo más nuevo, así que va última.
  await pool.query('alter table jugadores add column if not exists telefono text')
  await pool.query(`create table if not exists encuestas (
    id uuid primary key default gen_random_uuid(),
    titulo text not null,
    preguntas jsonb not null,
    estado text not null default 'borrador' check (estado in ('borrador','abierta','cerrada')),
    cierra date,
    creada_por text,
    created_at timestamptz not null default now(),
    abierta_en timestamptz,
    cerrada_en timestamptz
  )`)
  await pool.query(`create table if not exists encuesta_links (
    token text primary key,
    encuesta_id uuid not null references encuestas(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    enviado boolean not null default false,
    usado boolean not null default false,
    unique (encuesta_id, jugador_id)
  )`)
  await pool.query(`create table if not exists encuesta_respuestas (
    id uuid primary key default gen_random_uuid(),
    encuesta_id uuid not null references encuestas(id) on delete cascade,
    respuestas jsonb not null
  )`)
  await pool.query(`create table if not exists encuesta_pedidos (
    id uuid primary key default gen_random_uuid(),
    encuesta_id uuid not null references encuestas(id) on delete cascade,
    jugador_id uuid not null references jugadores(id) on delete cascade,
    atendido boolean not null default false,
    atendido_por text,
    created_at timestamptz not null default now()
  )`)
  // El pedido para hablar del final, configurable por encuesta (null = el de
  // siempre). Su columna es testigo en migracionesAplicadas.
  await pool.query('alter table encuestas add column if not exists pedido_ayuda jsonb')
  // Quiénes reciben un push por cada respuesta (null = quien la creó)
  await pool.query('alter table encuestas add column if not exists avisar_a jsonb')
  // Mensaje del staff en el boletín (ver db/schema.sql). Nació solo para el
  // anual con la columna `anio`; ahora también es del mensual y la columna es
  // `periodo` (testigo en migracionesAplicadas). El renombre conserva los
  // mensajes ya escritos y su clave primaria.
  await pool.query(`create table if not exists boletin_mensajes (
  jugador_id uuid not null references jugadores(id) on delete cascade,
  periodo text not null constraint boletin_mensajes_periodo_valido
    check (periodo ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$'),
  texto text not null check (length(texto) between 1 and 500),
  autor_email text,
  actualizado_en timestamptz not null default now(),
  primary key (jugador_id, periodo)
)`)
  const { rows: [vieja] } = await pool.query(
    `select exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'boletin_mensajes'
         and column_name = 'anio') as hay`)
  if (vieja.hay) await pool.query('alter table boletin_mensajes rename column anio to periodo')
  await pool.query('alter table boletin_mensajes drop constraint if exists boletin_mensajes_anio_check')
  await pool.query('alter table boletin_mensajes drop constraint if exists boletin_mensajes_periodo_valido')
  await pool.query(`alter table boletin_mensajes add constraint boletin_mensajes_periodo_valido
    check (periodo ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$')`)
  // Reparto de los mensajes entre el staff (ver db/schema.sql). Testigo en
  // migracionesAplicadas.
  await pool.query(`create table if not exists boletin_reparto (
  periodo text not null,
  jugador_id uuid not null references jugadores(id) on delete cascade,
  staff_email text not null references staff(email) on delete cascade,
  asignado_por text,
  creado_en timestamptz not null default now(),
  primary key (periodo, jugador_id)
)`)
  // Entrenamiento cargado solo para registrar tests de antes de que se usara
  // la app: no cuenta para asistencia ni estadísticas (ver eventoVigente).
  // Testigo en migracionesAplicadas.
  await pool.query(
    'alter table eventos add column if not exists solo_tests boolean not null default false')
}


// Arranca el historial de capitanes con la planilla que se venía llevando
// aparte. Corre una sola vez: con la tabla ya cargada no toca nada.
async function importarCapitanes(pool) {
  const { rows: [{ n }] } = await pool.query('select count(*)::int as n from capitanias')
  if (n) return
  const { rows: jugadores } = await pool.query('select id, nombre, apellido from jugadores')
  if (!jugadores.length) return
  const { emparejar } = await import('./capitanes-iniciales.js')
  const { filas, sinEmparejar } = emparejar(jugadores)
  for (const f of filas) {
    await pool.query('insert into capitanias (jugador_id, fecha) values ($1, $2)',
      [f.jugador_id, f.fecha])
  }
  if (sinEmparejar.length) {
    console.warn('Capitanes sin emparejar con la lista de jugadores:', sinEmparejar.join(' | '))
  }
}

// Tolera los formatos habituales al pegar la cadena de Neon: comillas,
// espacios, o el comando completo `psql 'postgresql://...'`.
function urlDeConexion() {
  const crudo = (process.env.DATABASE_URL || '').trim()
  if (!crudo) {
    throw new Error('Falta DATABASE_URL en las variables de entorno (Vercel → Settings → Environment Variables)')
  }
  const m = crudo.match(/postgres(?:ql)?:\/\/[^\s'"]+/)
  if (!m) {
    throw new Error('DATABASE_URL no parece una cadena de conexión de Postgres: debería empezar con postgresql://')
  }
  return m[0]
}

export async function query(texto, params = []) {
  if (!_query) _query = await inicializar()
  const res = await _query(texto, params)
  return res.rows
}

export const TABLAS_ASISTENCIA = ['asistencias', 'asistencias_partido']

// Congela quiénes formaban el plantel en los eventos que ya tienen asistencia
// tomada y todavía no lo tienen congelado. Entran los que tienen marca en el
// evento (tener marca prueba que estaban ese día, aunque después se los haya
// dado de baja) y los no dados de baja que ya estaban cargados a esa fecha.
// No se filtran los lesionados: eso se descuenta al leer, para que una lesión
// cargada más tarde con fecha retroactiva corrija el porcentaje.
export function sqlCongelarPlantel(tabla) {
  return `
    insert into evento_plantel (evento_id, jugador_id)
    select e.id, j.id
    from eventos e
    join jugadores j on (
      exists (select 1 from ${tabla} a
        where a.evento_id = e.id and a.jugador_id = j.id)
      or (j.estado <> 'inactivo' and j.created_at::date <= e.fecha))
    where exists (select 1 from ${tabla} a where a.evento_id = e.id)
      and not exists (select 1 from evento_plantel ep where ep.evento_id = e.id)
    on conflict do nothing`
}
