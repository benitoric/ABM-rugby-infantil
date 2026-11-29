import { Suspense, lazy, useEffect, useState } from 'react'
import { api } from '../api.js'
import {
  estadoJugador, etiquetaPuestos, fechaCompacta, fechaCorta, nombreCompleto,
  proximosCumples, puestoPrincipal, puestosOrdenados, tipoJugador,
  APTITUDES, DIAS_CUMPLE, ESTADOS, PUESTOS,
} from '../helpers.js'
import { promediosResumen, valoresConsolidados, GRUPOS } from '../evaluacion.js'
import { base64ABlob } from '../archivos.js'
import { irA, leerHash, reponer, suscribir } from '../navegacion.js'
import { nombreCortoDelMes, tituloDelMes, ultimosMeses } from '../boletin.js'
import { aniosDisponibles, esAnio } from '../boletinAnual.js'
import { exportarEvaluaciones } from '../exportarEvaluaciones.js'
import Plegable from '../Plegable.jsx'
import { AvisosPerdidos } from './Avisos.jsx'
import Boletin from './Boletin.jsx'
import Ficha from './Ficha.jsx'

// El mapa (Leaflet) se baja recién al abrir "Dónde viven"
const Zonas = lazy(() => import('./Zonas.jsx'))

// La posición dentro de los boletines vive en el hash, así "atrás" vuelve al
// listado del período elegido en vez de saltar a la pestaña anterior. El
// período es un mes ('2026-09') o una temporada ('2026', el boletín anual):
//   #/jugadores/boletines/<periodo>        listado del período
//   #/jugadores/boletines/<periodo>/<id>   el boletín de un chico, abierto desde el listado
//   #/jugadores/boletin/<id>/<periodo>     el boletín de un chico solo (desde su ficha)
// Un período que no está entre los que ofrece la pantalla (hash viejo o
// escrito a mano) cae al mes actual.
function boletinDeHash() {
  const [seccion, sub, a, b] = leerHash()
  if (seccion !== 'jugadores') return null
  const meses = ultimosMeses(12)
  const validos = [...meses, ...aniosDisponibles(meses)]
  const periodoValido = (p) => (validos.includes(p) ? p : meses[0])
  if (sub === 'boletines') return { solo: false, periodo: periodoValido(a), jugadorId: b || null }
  if (sub === 'boletin' && a) return { solo: true, periodo: periodoValido(b), jugadorId: a }
  return null
}

// "octubre" o "la temporada 2026" (en mayúscula, para encabezar)
const nombreDelPeriodo = (periodo, titulo = false) => (esAnio(periodo)
  ? `${titulo ? 'Temporada' : 'la temporada'} ${periodo}`
  : titulo ? tituloDelMes(periodo) : nombreCortoDelMes(periodo))

// Título de la tarjeta de mensajes pendientes: replegada tiene que decir
// cuántos faltan y de qué boletín
function tituloMensajes(pendientes) {
  const n = pendientes.length
  const cuantos = `${n} ${n === 1 ? 'mensaje' : 'mensajes'}`
  const periodos = [...new Set(pendientes.map((m) => m.periodo))]
  if (periodos.length > 1) return `✍ Te faltan ${cuantos} de boletines`
  return esAnio(periodos[0])
    ? `✍ Te faltan ${cuantos} del boletín anual ${periodos[0]}`
    : `✍ Te faltan ${cuantos} del boletín de ${nombreDelPeriodo(periodos[0])}`
}

// #/jugadores/zonas/<vista>: dónde viven los chicos (mapa, pooles, asistencia)
const enZonas = () => {
  const [seccion, sub] = leerHash()
  return seccion === 'jugadores' && sub === 'zonas'
}

const hashBoletin = (b) => (b.solo
  ? ['jugadores', 'boletin', b.jugadorId, b.periodo]
  : ['jugadores', 'boletines', b.periodo, b.jugadorId])

const VACIO = {
  nombre: '', apellido: '', fecha_nacimiento: '', dni: '', posicion: '',
  puestos: [], puesto_principal: '',
  aptitudes: [], estado: 'activo', tutor_nombre: '', tutor_telefono: '', telefono: '',
  ficha_medica_vigente: false, ficha_medica_vence: '', observaciones: '', barrio: '',
}

// Los promedios de juego y comportamiento, en chico bajo el general
function SubPromedios({ proms, className = '' }) {
  const partes = GRUPOS.filter((g) => g.value !== 'general' && proms[g.value] != null)
  if (!partes.length) return null
  return (
    <div className={`eval-sub ${className}`}>
      {partes.map((g, i) => (
        <span key={g.value} title={`Promedio de ${g.label.toLowerCase()}`}>
          {i > 0 && ' · '}{g.abrev} {proms[g.value]}
        </span>
      ))}
    </div>
  )
}

// Columna de asistencia: manda el total (es por el que se ordena el listado) y
// abajo la apertura por tipo. La de partidos es la real (los que se
// presentaron a jugar ese día).
function Asistencia({ a }) {
  if (!a || a.total == null) return <div className="col-asis mini">—</div>
  const clase = a.total >= 75 ? 'bien' : a.total >= 50 ? 'regular' : 'flojo'
  const detalle = (v, presentes, total) =>
    v == null ? '—' : `${v}% (${presentes}/${total})`
  const pct = (v) => (v == null ? '—' : `${v}%`)
  return (
    <div
      className="col-asis"
      title={'Asistencia total ' + detalle(a.total, a.entrenamientos_presentes + a.partidos_presentes, a.entrenamientos_total + a.partidos_total) +
        '\nEntrenamientos ' + detalle(a.entrenamientos, a.entrenamientos_presentes, a.entrenamientos_total) +
        '\nPartidos (asistencia real) ' + detalle(a.partidos, a.partidos_presentes, a.partidos_total)}
    >
      <b className={`asis-total ${clase}`}>{a.total}%</b>
      <div className="asis-detalle">ent {pct(a.entrenamientos)}</div>
      <div className="asis-detalle">part {pct(a.partidos)}</div>
    </div>
  )
}

// Cuánto falta para el cumpleaños, en criollo
function cuandoCumple(faltan) {
  if (faltan === 0) return '¡hoy! 🎉'
  if (faltan === 1) return 'mañana'
  return `en ${faltan} días`
}

// Cómo viene el proceso de evaluación, para la cabeza de división y el
// administrador: cuánto cargó cada uno de lo que le tocó.
function ProcesoEvaluacion({ p }) {
  const nombre = (s) => [s.nombre, s.apellido].filter(Boolean).join(' ') || s.staff_email
  const tareas = p.a_evaluar + p.a_revisar
  const hechas = p.evaluados + p.revisados
  const pct = tareas ? Math.round((100 * hechas) / tareas) : 0
  const cuando = (iso) => {
    if (!iso) return 'sin cargas todavía'
    const dias = Math.floor((Date.now() - new Date(iso)) / 86400000)
    return dias === 0 ? 'cargó hoy' : dias === 1 ? 'cargó ayer' : `últ. carga hace ${dias} días`
  }
  const diasProceso = Math.max(1, Math.ceil(
    (new Date(p.cerrado_en || Date.now()) - new Date(p.lanzado_en)) / 86400000))
  return (
    <Plegable
      id="proceso"
      clase={`proceso-eval ${p.cerrado_en ? 'cerrado' : ''}`}
      titulo={p.cerrado_en ? '🏁 Evaluación completa' : `📋 Proceso de evaluación · ${pct}%`}
    >
      <p className="mini" style={{ margin: '0 0 8px' }}>
        {p.cerrado_en
          ? `Terminó el ${fechaCorta(p.cerrado_en.slice(0, 10))}, ${diasProceso === 1 ? 'al día' : `a los ${diasProceso} días`} de lanzado.`
          : `Lanzado el ${fechaCorta(p.lanzado_en.slice(0, 10))} por ${p.lanzado_por} · ${p.total} ${p.total === 1 ? 'jugador' : 'jugadores'}.`}
      </p>
      <div className="fila entre mini" style={{ marginBottom: 3 }}>
        <span>Evaluados <b>{p.evaluados} de {p.a_evaluar}</b>{p.a_revisar > 0 && <> · Revisados <b>{p.revisados} de {p.a_revisar}</b></>}</span>
        <b>{pct}%</b>
      </div>
      <div className="barra-avance"><span style={{ width: `${pct}%` }} /></div>
      {p.por_staff.map((s) => {
        const totalS = s.evaluar_total + s.revisar_total
        const hechasS = s.evaluar_hechas + s.revisar_hechas
        const listo = totalS > 0 && hechasS >= totalS
        return (
          <div key={s.staff_email} className="avance-staff">
            <div className="fila entre" style={{ flexWrap: 'nowrap', gap: 8 }}>
              <span className="crece" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                {listo ? '✅ ' : ''}{nombre(s)}
              </span>
              <span className="mini" style={{ whiteSpace: 'nowrap' }}>
                {s.evaluar_total > 0 && <>evaluó <b>{s.evaluar_hechas}/{s.evaluar_total}</b></>}
                {s.evaluar_total > 0 && s.revisar_total > 0 && ' · '}
                {s.revisar_total > 0 && <>revisó <b>{s.revisar_hechas}/{s.revisar_total}</b></>}
              </span>
            </div>
            <div className="barra-avance chica"><span style={{ width: `${totalS ? Math.round((100 * hechasS) / totalS) : 0}%` }} /></div>
            <div className="mini">{listo ? 'terminó lo suyo' : cuando(s.ultima_carga)}</div>
          </div>
        )
      })}
    </Plegable>
  )
}

// Cuánto falta para el alta estimada de una lesión abierta
function estadoAlta(l) {
  const d = l.dias_para_alta
  if (d == null) return { clase: 'inactivo', texto: 'sin fecha de alta' }
  if (d < 0) return { clase: 'lesionado', texto: `alta vencida hace ${-d} ${-d === 1 ? 'día' : 'días'}` }
  if (d === 0) return { clase: 'medica-no', texto: 'vuelve hoy' }
  if (d <= 7) return { clase: 'medica-no', texto: `faltan ${d} ${d === 1 ? 'día' : 'días'}` }
  return { clase: 'activo', texto: `faltan ${d} días` }
}

// Título del recordatorio según lo que haya para revisar: golpes, lesiones o
// las dos cosas mezcladas.
function tituloPendientes(lista) {
  const golpes = lista.filter((l) => l.condicion === 'golpeado').length
  const lesiones = lista.length - golpes
  if (!golpes) return `🚑 ${lesiones === 1 ? 'Un jugador se lesionó' : `${lesiones} jugadores se lesionaron`}`
  if (!lesiones) return `🤕 ${golpes === 1 ? 'Un jugador se golpeó' : `${golpes} jugadores se golpearon`}`
  return `🚑 ${lista.length} golpes y lesiones para revisar`
}

export default function Jugadores({ yo }) {
  const [jugadores, setJugadores] = useState([])
  const [filtro, setFiltro] = useState('activo')
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState(null)
  const [fichaDe, setFichaDe] = useState(null)
  const [importando, setImportando] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [orden, setOrden] = useState({ campo: 'nombre', asc: true })
  const [foto, setFoto] = useState(null)
  const [asign, setAsign] = useState(null)
  // Golpeados y lesionados en un evento que todavía no se revisaron: la lesión
  // hasta que se la carga en la ficha, el golpe por unos días
  const [lesionesPendientes, setLesionesPendientes] = useState([])
  const [lesionados, setLesionados] = useState([])
  // Activos que vienen faltando a varios entrenamientos seguidos
  const [faltadores, setFaltadores] = useState([])
  const [autoEvaluar, setAutoEvaluar] = useState(false)
  const [revisar, setRevisar] = useState(null)
  const [repartiendo, setRepartiendo] = useState(false)
  const [exportando, setExportando] = useState(false)

  // Todas las evaluaciones a una planilla (solo cabeza de división y dueño)
  async function exportar() {
    setExportando(true)
    try {
      const todas = await api('evaluaciones')
      if (!todas.length) alert('Todavía no hay evaluaciones cargadas.')
      else exportarEvaluaciones(todas)
    } catch {
      alert('No se pudieron exportar las evaluaciones. Probá de nuevo.')
    }
    setExportando(false)
  }
  // Boletín mensual o anual: null o la posición que sale del hash (ver boletinDeHash)
  const [boletin, setBoletin] = useState(boletinDeHash)
  // Mensajes del boletín que me tocaron en un reparto y todavía no escribí.
  // Se piden al entrar y cada vez que se vuelve de Boletines, así la tarjeta
  // baja apenas se escribe uno.
  const [mensajesPendientes, setMensajesPendientes] = useState([])
  const enBoletines = !!boletin
  useEffect(() => {
    if (enBoletines) return
    api('boletin/pendientes').then(setMensajesPendientes).catch(() => {})
  }, [enBoletines])
  const [zonas, setZonas] = useState(enZonas)
  useEffect(() => suscribir(() => { setBoletin(boletinDeHash()); setZonas(enZonas()) }), [])

  // Mueve la posición dentro de los boletines. Elegir un chico suma historial
  // (para que "atrás" vuelva al listado); cambiar el período reemplaza la entrada,
  // porque es un filtro del mismo listado y no una vista nueva.
  function moverBoletin(cambios, { reemplazar = false } = {}) {
    const b = { ...boletin, ...cambios }
    if (reemplazar) { reponer(...hashBoletin(b)); setBoletin(b) }
    else irA(...hashBoletin(b))
  }

  // Ampliación de la foto del DNI: se baja el archivo completo recién al tocarla
  async function abrirFoto(j) {
    setFoto({ jugador: j, url: null })
    try {
      const r = await api(`documentos/${j.documento_id}`)
      setFoto({ jugador: j, url: URL.createObjectURL(base64ABlob(r.datos, r.mime)) })
    } catch {
      setFoto(null)
    }
  }
  function cerrarFoto() {
    setFoto((f) => { if (f?.url) URL.revokeObjectURL(f.url); return null })
  }
  useEffect(() => {
    if (!foto) return
    const salir = (e) => { if (e.key === 'Escape') cerrarFoto() }
    document.addEventListener('keydown', salir)
    return () => document.removeEventListener('keydown', salir)
  }, [foto])

  async function cargar() {
    const [lista, asignaciones, lesiones, enSeguimiento, ausencias] = await Promise.all([
      api('jugadores'), api('asignaciones'), api('stats/lesiones-pendientes'),
      api('stats/lesionados'), api('stats/ausencias-seguidas'),
    ])
    setJugadores(lista)
    setAsign(asignaciones)
    setLesionesPendientes(lesiones)
    setLesionados(enSeguimiento)
    setFaltadores(ausencias)
    setCargando(false)
  }
  useEffect(() => { cargar().catch(() => setCargando(false)) }, [])

  async function repartir() {
    if (!confirm(
      `¿Repartir al azar los ${asign.sin_repartir} jugadores que necesitan evaluación ` +
      'entre los entrenadores?\n\nCada uno evalúa a su grupo y después su pareja ' +
      'cruzada revisa ese trabajo, a ciegas. Quedan afuera los managers y los ' +
      'preparadores físicos que no entrenan.'
    )) return
    setRepartiendo(true)
    try {
      const r = await api('asignaciones/repartir', { method: 'POST' })
      alert(`Listo: ${r.asignados} jugadores repartidos entre ${r.evaluadores} entrenadores.` +
        (r.cruzado ? '' : '\n\nHay un solo entrenador cargado, así que esta vuelta no hay revisión cruzada.'))
      await cargar()
    } catch (e) {
      alert(e?.error === 'sin_evaluadores'
        ? 'No hay entrenadores cargados en Staff con un rol que evalúe (cabeza de división, entrenador o PF/entrenador).'
        : 'No se pudo repartir. Probá de nuevo.')
    }
    setRepartiendo(false)
  }

  async function cancelarReparto() {
    if (!confirm('¿Cancelar el reparto y borrar todas las asignaciones pendientes?')) return
    await api('asignaciones', { method: 'DELETE' })
    cargar()
  }

  // Nota final del jugador: promedia las dos miradas cuando hubo revisión
  function promediosDe(j) {
    return promediosResumen(valoresConsolidados({
      valores: j.ultima_evaluacion_valores,
      valores_revisor: j.ultima_evaluacion_revisor,
    }))
  }

  // Saca al jugador del recordatorio de golpes y lesiones sin tocar el
  // registro del evento: para cuando la lesión ya estaba cargada, el golpe
  // quedó en nada o no hace falta seguirlo.
  async function marcarRevisada(l) {
    if (!confirm(
      `¿Sacar a ${l.apellido}, ${l.nombre} del recordatorio?\n\n` +
      'Lo que quedó registrado del evento no se toca.'
    )) return
    await api('stats/lesiones-pendientes', {
      method: 'PUT',
      body: { evento_id: l.evento_id, jugador_id: l.jugador_id, atendida: true },
    })
    cargar()
  }

  function evaluarA(jugadorId) {
    setRevisar(null)
    setAutoEvaluar(true)
    setFichaDe(jugadorId)
  }

  function revisarA(a) {
    setAutoEvaluar(false)
    setRevisar({
      evaluacion_id: a.evaluacion_id,
      quien: [a.evaluo_nombre, a.evaluo_apellido].filter(Boolean).join(' ') || a.evaluo,
    })
    setFichaDe(a.jugador_id)
  }

  const visibles = jugadores.filter((j) => {
    if (filtro !== 'todos' && estadoJugador(j) !== filtro) return false
    const q = busqueda.trim().toLowerCase()
    if (!q) return true
    return `${j.nombre} ${j.apellido} ${j.dni || ''}`.toLowerCase().includes(q)
  })

  const RANGO_ESTADO = { activo: 0, inhabilitado: 1, lesionado: 2, inactivo: 3 }
  const ordenados = [...visibles].sort((a, b) => {
    let cmp = 0
    // Sin asistencia calculada (todavía no hubo eventos) va al final de la
    // lista ascendente, como los que no tienen puesto o evaluación.
    if (orden.campo === 'asistencia') cmp = (a.asistencia?.total ?? 999) - (b.asistencia?.total ?? 999)
    else if (orden.campo === 'puesto') cmp = (etiquetaPuestos(a) || 'zz').localeCompare(etiquetaPuestos(b) || 'zz')
    else if (orden.campo === 'aptitudes') cmp = (a.aptitudes || []).length - (b.aptitudes || []).length
    else if (orden.campo === 'estado') cmp = RANGO_ESTADO[estadoJugador(a)] - RANGO_ESTADO[estadoJugador(b)]
    else if (orden.campo === 'evaluacion') cmp = (a.ultima_evaluacion || '').localeCompare(b.ultima_evaluacion || '')
    const desempate = nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')
    return (orden.asc ? 1 : -1) * (cmp || desempate)
  })

  function encabezado(campo, texto) {
    const activo = orden.campo === campo
    return (
      <button
        className={`orden-btn ${activo ? 'activo' : ''}`}
        onClick={() => setOrden({ campo, asc: activo ? !orden.asc : true })}
      >
        {texto}{activo ? (orden.asc ? ' ▲' : ' ▼') : ''}
      </button>
    )
  }

  if (boletin) {
    return (
      <Boletin
        jugadorId={boletin.solo ? boletin.jugadorId : null}
        periodo={boletin.periodo}
        verDe={boletin.jugadorId}
        yo={yo}
        onPeriodo={(p) => moverBoletin({ periodo: p }, { reemplazar: true })}
        onVer={(id) => moverBoletin({ jugadorId: id })}
        onVolver={() => irA('jugadores')}
      />
    )
  }

  if (zonas) {
    return (
      <Suspense fallback={<div className="vacio">Cargando…</div>}>
        <Zonas yo={yo} base="jugadores" />
      </Suspense>
    )
  }

  if (fichaDe) {
    return (
      <Ficha
        jugadorId={fichaDe}
        yo={yo}
        evaluarAlAbrir={autoEvaluar}
        revisar={revisar}
        onBoletin={() => { setFichaDe(null); irA('jugadores', 'boletin', fichaDe) }}
        onVolver={() => { setFichaDe(null); setAutoEvaluar(false); setRevisar(null); cargar() }}
      />
    )
  }

  const activos = jugadores.filter((j) => j.estado !== 'inactivo')
  const cumples = proximosCumples(activos)
  return (
    <div className="contenido">
      <div className="fila entre">
        <h2>Jugadores ({visibles.length})</h2>
        <div className="fila">
          {yo?.admin && (
            <button className="btn sec" disabled={exportando} onClick={exportar}>
              {exportando ? 'Armando…' : '⬇ Evaluaciones'}
            </button>
          )}
          <button className="btn sec" onClick={() => irA('jugadores', 'boletines')}>📄 Boletines</button>
          <button className="btn sec" onClick={() => irA('jugadores', 'zonas')}>🗺️ Dónde viven</button>
          <button className="btn sec" onClick={() => setImportando(true)}>Importar lista</button>
          <button className="btn" onClick={() => setEditando({ ...VACIO })}>+ Nuevo</button>
        </div>
      </div>

      <AvisosPerdidos />

      {faltadores.length > 0 && (
        <Plegable
          id="faltas"
          clase="aviso-faltas"
          titulo={`⚠️ ${faltadores.length === 1
            ? 'Un jugador viene faltando a los entrenamientos'
            : `${faltadores.length} jugadores vienen faltando a los entrenamientos`}`}
        >
          <p className="mini" style={{ margin: '0 0 8px' }}>
            Activos que faltaron a 3 o más entrenamientos seguidos. Se cuentan
            los entrenamientos con asistencia tomada, sin los suspendidos. Tocá
            el nombre para abrir su ficha.
          </p>
          {faltadores.map((f) => (
            <button
              key={f.jugador_id}
              className="asignado-item"
              onClick={() => setFichaDe(f.jugador_id)}
            >
              <span className="crece">{f.apellido}, {f.nombre}</span>
              <span className="mini">
                <b>{f.faltas} faltas</b> · desde {fechaCompacta(f.desde)} →
              </span>
            </button>
          ))}
        </Plegable>
      )}

      {lesionesPendientes.length > 0 && (
        <Plegable id="lesiones-pendientes" clase="aviso-lesion" titulo={tituloPendientes(lesionesPendientes)}>
          <p className="mini" style={{ margin: '0 0 8px' }}>
            Tocá cada nombre para abrir su ficha: al 🚑 lesionado hay que
            cargarle la lesión para hacerle el seguimiento, y del 🤕 golpeado
            conviene ver cómo sigue (si quedó tocado, se le carga la lesión
            igual). La lesión sale sola al registrarla y el golpe se va solo a
            las dos semanas; si ya lo viste, usá "Ya lo revisé".
          </p>
          {lesionesPendientes.map((l) => (
            <div key={`${l.jugador_id}-${l.evento_id}`} className="fila" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <button className="asignado-item crece" onClick={() => setFichaDe(l.jugador_id)}>
                <span className="crece">
                  {l.condicion === 'golpeado' ? '🤕' : '🚑'} {l.apellido}, {l.nombre}
                </span>
                <span className="mini">
                  {fechaCompacta(l.fecha)}
                  {l.tipo === 'entrenamiento' ? ' · entrenamiento' : ''}
                  {l.rival ? ` vs ${l.rival}` : ''} →
                </span>
              </button>
              <button
                className="btn sec chico"
                title="Sacarlo del recordatorio sin borrar lo del evento"
                onClick={() => marcarRevisada(l)}
              >
                ✓ Ya lo revisé
              </button>
            </div>
          ))}
        </Plegable>
      )}

      {lesionados.length > 0 && (
        <Plegable id="recuperacion" clase="seguimiento-lesiones" titulo={`🤕 En recuperación (${lesionados.length})`}>
          {lesionados.map((l) => {
            const alta = estadoAlta(l)
            return (
              <button key={l.id} className="lesionado-item" onClick={() => setFichaDe(l.jugador_id)}>
                <div className="crece" style={{ minWidth: 0 }}>
                  <div className="fila entre" style={{ flexWrap: 'nowrap', gap: 6 }}>
                    <b style={{ fontSize: '0.88rem' }}>{l.apellido}, {l.nombre}</b>
                    <span className={`badge ${alta.clase}`}>{alta.texto}</span>
                  </div>
                  <div className="mini lesionado-detalle">{l.descripcion}</div>
                  <div className="mini">
                    Desde el {fechaCorta(l.fecha)} · {l.dias_lesionado === 0
                      ? 'hoy'
                      : `hace ${l.dias_lesionado} ${l.dias_lesionado === 1 ? 'día' : 'días'}`}
                  </div>
                </div>
              </button>
            )
          })}
        </Plegable>
      )}

      {asign?.mias?.length > 0 && (
        <Plegable
          id="evaluar"
          clase="aviso-evaluar"
          titulo={`📋 Te toca evaluar a ${asign.mias.length} ${asign.mias.length === 1 ? 'jugador' : 'jugadores'}`}
        >
          <p className="mini" style={{ margin: '0 0 8px' }}>
            Tocá cada nombre para cargar su evaluación. Después tu pareja la revisa.
          </p>
          {asign.mias.map((a) => (
            <button key={a.jugador_id} className="asignado-item" onClick={() => evaluarA(a.jugador_id)}>
              <span className="crece">{a.apellido}, {a.nombre}</span>
              <span className="mini">
                {a.ultima_evaluacion ? `últ. ${fechaCompacta(a.ultima_evaluacion)}` : 'sin evaluar'} →
              </span>
            </button>
          ))}
        </Plegable>
      )}

      {asign?.revisar?.length > 0 && (
        <Plegable
          id="revisar"
          clase="aviso-revisar"
          titulo={`🙈 Te toca revisar ${asign.revisar.length} ${asign.revisar.length === 1 ? 'evaluación' : 'evaluaciones'}`}
        >
          <p className="mini" style={{ margin: '0 0 8px' }}>
            Cargás tu propia mirada sin ver la del primer evaluador. Recién al
            guardar aparecen las dos juntas y se marcan las diferencias.
          </p>
          {asign.revisar.map((a) => (
            <button key={a.jugador_id} className="asignado-item" onClick={() => revisarA(a)}>
              <span className="crece">{a.apellido}, {a.nombre}</span>
              <span className="mini">
                evaluó {[a.evaluo_nombre, a.evaluo_apellido].filter(Boolean).join(' ') || a.evaluo} →
              </span>
            </button>
          ))}
        </Plegable>
      )}

      {mensajesPendientes.length > 0 && (
        <Plegable id="mensajes" clase="aviso-mensajes" titulo={tituloMensajes(mensajesPendientes)}>
          <p className="mini" style={{ margin: '0 0 8px' }}>
            Unas palabras para cada chico en su boletín, firmadas por el staff. Tocá
            un nombre para abrir su hoja y escribirle.
          </p>
          {[...new Set(mensajesPendientes.map((m) => m.periodo))].map((periodo, i, todos) => (
            <div key={periodo}>
              {todos.length > 1 && <div className="mini" style={{ fontWeight: 700, margin: '6px 0 2px' }}>{nombreDelPeriodo(periodo, true)}</div>}
              {mensajesPendientes.filter((m) => m.periodo === periodo).map((m) => (
                <button
                  key={`${periodo}-${m.jugador_id}`}
                  className="asignado-item"
                  onClick={() => irA('jugadores', 'boletines', periodo, m.jugador_id)}
                >
                  <span className="crece">{m.apellido}, {m.nombre}</span>
                  <span className="mini">escribir →</span>
                </button>
              ))}
            </div>
          ))}
        </Plegable>
      )}

      {yo?.admin && asign?.proceso && <ProcesoEvaluacion p={asign.proceso} />}

      {(asign?.sin_repartir > 0 || asign?.por_evaluador?.length > 0) && (
        <Plegable
          id="reparto"
          titulo={`🎲 Reparto de evaluaciones · ${asign.sin_repartir > 0
            ? `${asign.sin_repartir} sin repartir`
            : 'todo repartido'}`}
        >
          {asign.sin_repartir > 0 ? (
            <>
              <p className="mini" style={{ margin: '0 0 8px' }}>
                {asign.sin_repartir} {asign.sin_repartir === 1 ? 'jugador necesita' : 'jugadores necesitan'} evaluación
                (sin evaluar o con la última de hace más de 30 días).
              </p>
              <button className="btn sec" style={{ width: '100%' }} disabled={repartiendo} onClick={repartir}>
                {repartiendo ? 'Repartiendo…' : '🎲 Repartir entre los entrenadores'}
              </button>
            </>
          ) : (
            <p className="mini">
              Todos los jugadores están evaluados o ya repartidos. 🙌
            </p>
          )}
          {asign.por_evaluador.length > 0 && (
            <>
              <div className="mini" style={{ marginTop: 10, fontWeight: 700 }}>
                Pendientes por entrenador (evaluar · revisar)
              </div>
              {asign.por_evaluador.map((e) => (
                <div key={e.staff_email} className="fila entre mini" style={{ marginTop: 3 }}>
                  <span>{[e.nombre, e.apellido].filter(Boolean).join(' ') || e.staff_email}</span>
                  <b>{e.evaluar} · {e.revisar}</b>
                </div>
              ))}
              <button className="btn peligro chico" style={{ marginTop: 10 }} onClick={cancelarReparto}>
                Cancelar reparto
              </button>
            </>
          )}
        </Plegable>
      )}

      {cumples.length > 0 && (
        <Plegable
          id="cumples"
          titulo={`🎂 Cumpleaños de los próximos ${DIAS_CUMPLE} días (${cumples.length})`}
        >
          {cumples.map((c) => (
            <div key={c.jugador.id} className="fila entre cumple-item">
              <span className={c.faltan === 0 ? 'cumple-hoy' : ''}>
                {nombreCompleto(c.jugador)} <span className="mini">(cumple {c.cumple})</span>
              </span>
              <span className="mini">
                {c.fecha.getDate()}/{c.fecha.getMonth() + 1} · {cuandoCumple(c.faltan)}
              </span>
            </div>
          ))}
        </Plegable>
      )}

      <input
        className="crece"
        style={{ border: '1px solid var(--borde)', borderRadius: 10, padding: 10 }}
        placeholder="Buscar por nombre, apellido o DNI…"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
      />

      <div className="fila">
        {[['activo', 'Activos'], ['inhabilitado', 'Inhabilitados'], ['lesionado', 'Lesionados'], ['inactivo', 'Inactivos'], ['todos', 'Todos']].map(([v, l]) => (
          <button key={v} className={`chip ${filtro === v ? 'activo' : ''}`} onClick={() => setFiltro(v)}>
            {l}
          </button>
        ))}
      </div>

      {filtro === 'inhabilitado' && visibles.length > 0 && (
        <button
          className="btn sec"
          onClick={async () => {
            if (!confirm(
              `¿Marcar ficha médica vigente a los ${visibles.length} jugadores inhabilitados?\n\n` +
              'Pasan a estado Activo. Se limpian los vencimientos viejos: cargá el ' +
              'vencimiento real de cada ficha cuando lo tengas, para que la app ' +
              'vuelva a avisar cuando venzan.'
            )) return
            const r = await api('jugadores/fichas-vigentes', { method: 'POST' })
            alert(`Listo: ${r.actualizados} jugadores pasaron a ficha vigente.`)
            cargar()
          }}
        >
          ✓ Marcar ficha médica vigente a los {visibles.length} inhabilitados
        </button>
      )}

      {cargando && <div className="vacio">Cargando…</div>}
      {!cargando && visibles.length === 0 && (
        <div className="vacio">No hay jugadores en esta vista. Agregá el primero con "+ Nuevo".</div>
      )}

      {!cargando && visibles.length > 0 && (
        <div className="fila-jugador tabla-cab">
          {encabezado('nombre', 'Jugador')}
          {encabezado('asistencia', 'Asist.')}
          {encabezado('puesto', 'Puesto')}
          {encabezado('aptitudes', 'Aptitudes')}
          {encabezado('estado', 'Estado')}
          <div className="col-eval">{encabezado('evaluacion', 'Últ. eval.')}</div>
        </div>
      )}

      {ordenados.map((j) => (
        <button key={j.id} className="jugador-item compacto fila-jugador" onClick={() => setFichaDe(j.id)}>
          <div className="fila celda-nombre">
            {j.miniatura ? (
              <img
                className="avatar-foto"
                src={`data:image/jpeg;base64,${j.miniatura}`}
                alt={`DNI de ${nombreCompleto(j)}`}
                title="Tocá para ampliar el DNI"
                onClick={(e) => { e.stopPropagation(); abrirFoto(j) }}
              />
            ) : (
              <div className="avatar">{j.nombre[0]}{j.apellido[0]}</div>
            )}
            <div className="crece" style={{ minWidth: 0 }}>
              <div className="nombre-jugador">{nombreCompleto(j)}</div>
              <div className="eval-fecha-movil">
                {j.ultima_evaluacion ? (
                  <>
                    📋 {fechaCompacta(j.ultima_evaluacion)}
                    {promediosDe(j).general != null && <b> · {promediosDe(j).general}★</b>}
                  </>
                ) : 'Sin evaluar'}
              </div>
              {j.ultima_evaluacion && (
                <SubPromedios proms={promediosDe(j)} className="eval-sub-movil" />
              )}
            </div>
          </div>
          <Asistencia a={j.asistencia} />
          <div className="celda-puesto">
            {tipoJugador(j) && (
              <span className={`badge puesto-${tipoJugador(j).toLowerCase()}`}>
                {tipoJugador(j)}
              </span>
            )}
            {(j.puestos || []).length > 0 && (
              <div className="puestos-detalle" title={etiquetaPuestos(j)}>
                {puestosOrdenados(j).map((pu, i) => (
                  <span key={pu.value}>
                    {i > 0 && ' · '}
                    {pu.value === puestoPrincipal(j)
                      ? <b className="puesto-principal">{pu.abrev}</b>
                      : pu.abrev}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="etiquetas">
            {APTITUDES.filter((a) => (j.aptitudes || []).includes(a.value)).map((a) => (
              <span key={a.value} className="badge aptitud">{a.abrev}</span>
            ))}
          </div>
          <div>
            <span className={`badge ${estadoJugador(j)}`}>{ESTADOS[estadoJugador(j)]}</span>
          </div>
          <div className="col-eval mini">
            {j.ultima_evaluacion ? (
              <>
                <div>{fechaCorta(j.ultima_evaluacion)}</div>
                {promediosDe(j).general != null && (
                  <span className="badge eval-prom">{promediosDe(j).general}★</span>
                )}
                <SubPromedios proms={promediosDe(j)} />
              </>
            ) : '—'}
          </div>
        </button>
      ))}

      {editando && (
        <FormJugador
          inicial={editando}
          onCerrar={() => setEditando(null)}
          onGuardado={() => { setEditando(null); cargar() }}
        />
      )}

      {foto && (
        <div className="lightbox" onClick={cerrarFoto}>
          <button className="lightbox-cerrar" onClick={cerrarFoto} aria-label="Cerrar">✕</button>
          {foto.url ? (
            <img
              src={foto.url}
              alt={`DNI de ${nombreCompleto(foto.jugador)}`}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <div className="lightbox-cargando">Cargando…</div>
          )}
        </div>
      )}

      {importando && (
        <ImportarLista
          onCerrar={() => setImportando(false)}
          onImportado={() => { setImportando(false); cargar() }}
        />
      )}
    </div>
  )
}

function ImportarLista({ onCerrar, onImportado }) {
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  const lineas = texto.split('\n').map(parsearLinea).filter(Boolean)
  const validos = lineas.filter((l) => !l.error)
  const invalidos = lineas.filter((l) => l.error)

  async function importar() {
    if (!validos.length) return
    setGuardando(true)
    setError('')
    try {
      await api('jugadores/lote', { method: 'POST', body: { jugadores: validos } })
      onImportado()
    } catch {
      setError('No se pudo importar. Probá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="fila entre" style={{ marginBottom: 12 }}>
          <h3>Importar lista de jugadores</h3>
          <button className="btn sec chico" onClick={onCerrar}>Cerrar</button>
        </div>
        <p className="mini" style={{ marginBottom: 8 }}>
          <b>Opción 1 (recomendada):</b>{' '}
          <a href="plantilla-jugadores.xlsx" download>⬇ descargá la plantilla de Excel</a>,
          completala y pegá acá las filas copiadas (sin el encabezado): se cargan
          todos los datos de una (tutor, DNI, ficha médica, etc.).<br />
          <b>Opción 2:</b> escribí un jugador por línea: <b>Apellido, Nombre</b> ·{' '}
          <b>Nombre Apellido</b> · con fecha de nacimiento opcional después de punto
          y coma: <b>Pérez, Juan; 12/05/2014</b>
        </p>
        <div className="campo">
          <textarea
            style={{ minHeight: 140 }}
            placeholder={'Pérez, Juan; 12/05/2014\nGómez, Pedro\nLuis Díaz'}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
        {validos.length > 0 && (
          <div className="tarjeta" style={{ marginBottom: 10 }}>
            <b className="mini">Se van a crear {validos.length} jugadores:</b>
            {validos.map((l, i) => (
              <div key={i} className="mini">
                • {l.apellido}, {l.nombre}
                {l.fecha_nacimiento ? ` (nac. ${fechaCorta(l.fecha_nacimiento)})` : ''}
                {l.dni ? ` · DNI ${l.dni}` : ''}
                {l.posicion ? ` · ${l.posicion}` : ''}
                {l.tutor_nombre ? ` · tutor: ${l.tutor_nombre}` : ''}
                {l.ficha_medica_vence ? ` · ficha vence ${fechaCorta(l.ficha_medica_vence)}` : ''}
              </div>
            ))}
          </div>
        )}
        {invalidos.length > 0 && (
          <div className="error" style={{ marginBottom: 10 }}>
            Líneas que no se entienden (corregilas o se omiten): {invalidos.map((l) => `"${l.error}"`).join(', ')}
          </div>
        )}
        {error && <div className="error" style={{ marginBottom: 10 }}>{error}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={!validos.length || guardando} onClick={importar}>
          {guardando ? 'Importando…' : `Importar ${validos.length} jugadores`}
        </button>
      </div>
    </div>
  )
}

function parsearFecha(texto) {
  const t = (texto || '').trim()
  if (!t) return null
  const dmy = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (dmy) {
    const anio = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]
    return `${anio}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  return undefined // formato no reconocido
}

function parsearLinea(linea) {
  const l = linea.replace(/\r$/, '')
  if (!l.trim()) return null

  // Filas copiadas desde Excel: columnas separadas por tabulaciones,
  // en el orden de la plantilla.
  if (l.includes('\t')) {
    const c = l.split('\t').map((s) => s.trim())
    const [apellido, nombre, fnac, dni, posicion, tutor, telefono, vence, obs] = c
    if (/^apellido$/i.test(apellido)) return null // encabezado pegado: se omite
    if (!apellido || !nombre) return { error: l.slice(0, 50) }
    const fecha = parsearFecha(fnac)
    const fichaVence = parsearFecha(vence)
    if (fecha === undefined || fichaVence === undefined) return { error: l.slice(0, 50) }
    return {
      nombre, apellido,
      fecha_nacimiento: fecha,
      dni: dni || null,
      posicion: posicion || null,
      tutor_nombre: tutor || null,
      tutor_telefono: telefono || null,
      ficha_medica_vence: fichaVence,
      observaciones: obs || null,
    }
  }

  // Formato de texto simple
  const [parte, extra] = l.trim().split(';').map((s) => s.trim())
  let nombre, apellido
  if (parte.includes(',')) {
    ;[apellido, nombre] = parte.split(',').map((s) => s.trim())
  } else {
    const t = parte.split(/\s+/)
    nombre = t[0]
    apellido = t.slice(1).join(' ')
  }
  if (!nombre || !apellido) return { error: l.trim() }
  let fecha = null
  if (extra) {
    fecha = parsearFecha(extra)
    if (!fecha) return { error: l.trim() }
  }
  return { nombre, apellido, fecha_nacimiento: fecha }
}

// Barrio o localidad, en texto libre: la app reconoce el lugar (src/lugares.js)
export function CampoBarrio({ campo }) {
  return (
    <div className="campo" style={{ gridColumn: '1 / -1' }}>
      <label>Barrio o localidad donde vive</label>
      <input placeholder="Ej.: country Vilago, B° Norte, Yerba Buena" {...campo('barrio')} />
      <p className="mini" style={{ margin: '4px 0 0' }}>
        Solo el barrio, no la dirección. Es para el mapa, los pooles y la distancia al club.
      </p>
    </div>
  )
}

export function FormJugador({ inicial, onCerrar, onGuardado }) {
  const [f, setF] = useState(inicial)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const esNuevo = !f.id

  function campo(k) {
    return {
      value: f[k] ?? '',
      onChange: (e) => setF({ ...f, [k]: e.target.value }),
    }
  }

  async function guardar(e) {
    e.preventDefault()
    setGuardando(true)
    setError('')
    try {
      if (esNuevo) await api('jugadores', { method: 'POST', body: f })
      else await api(`jugadores/${f.id}`, { method: 'PUT', body: f })
      onGuardado()
    } catch (err) {
      setError('No se pudo guardar. Revisá los datos y probá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="fila entre" style={{ marginBottom: 12 }}>
          <h3>{esNuevo ? 'Nuevo jugador' : 'Editar jugador'}</h3>
          <button type="button" className="btn sec chico" onClick={onCerrar}>Cerrar</button>
        </div>

        <div className="grid2">
          <div className="campo">
            <label>Nombre *</label>
            <input required {...campo('nombre')} />
          </div>
          <div className="campo">
            <label>Apellido *</label>
            <input required {...campo('apellido')} />
          </div>
          <div className="campo">
            <label>Fecha de nacimiento</label>
            <input type="date" {...campo('fecha_nacimiento')} />
          </div>
          <div className="campo">
            <label>DNI</label>
            <input inputMode="numeric" {...campo('dni')} />
          </div>
          <div className="campo" style={{ gridColumn: '1 / -1' }}>
            <label>Puestos (marcá todos los que puede jugar)</label>
            {['forward', 'back'].map((tipo) => (
              <div key={tipo} className="fila" style={{ gap: '4px 14px', marginTop: 4 }}>
                <span className="mini" style={{ width: 68 }}>{tipo === 'forward' ? 'Forwards' : 'Backs'}</span>
                {PUESTOS.filter((pu) => pu.tipo === tipo).map((pu) => (
                  <label key={pu.value} className="fila" style={{ gap: 6, fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      style={{ width: 17, height: 17 }}
                      checked={(f.puestos || []).includes(pu.value)}
                      onChange={(e) => {
                        const actuales = f.puestos || []
                        const puestos = e.target.checked
                          ? [...actuales, pu.value]
                          : actuales.filter((x) => x !== pu.value)
                        setF({
                          ...f,
                          puestos,
                          // Con un solo puesto ese es el principal; al
                          // destildar el principal, se vuelve a elegir.
                          puesto_principal: puestos.length === 1 ? puestos[0]
                            : (puestos.includes(f.puesto_principal) ? f.puesto_principal : ''),
                        })
                      }}
                    />
                    {pu.label}
                  </label>
                ))}
              </div>
            ))}
            {!(f.puestos || []).length && f.posicion && (
              <p className="mini" style={{ margin: '4px 0 0' }}>
                Sin puestos cargados vale la posición genérica anterior: {f.posicion}.
              </p>
            )}
            {(f.puestos || []).length === 1 && (
              <p className="mini" style={{ margin: '6px 0 0' }}>
                Su puesto principal es {PUESTOS.find((pu) => pu.value === f.puestos[0])?.label}.
              </p>
            )}
          </div>

          {(f.puestos || []).length > 1 && (
            <div className="campo" style={{ gridColumn: '1 / -1' }}>
              <label>Puesto principal</label>
              <select {...campo('puesto_principal')}>
                <option value="">Sin definir</option>
                {PUESTOS.filter((pu) => f.puestos.includes(pu.value)).map((pu) => (
                  <option key={pu.value} value={pu.value}>{pu.label}</option>
                ))}
              </select>
              <p className="mini" style={{ margin: '4px 0 0' }}>
                Dónde juega habitualmente. Los demás quedan como puestos alternativos.
              </p>
            </div>
          )}
          <div className="campo" style={{ gridColumn: '1 / -1' }}>
            <label>Aptitudes (marcá todas las que correspondan)</label>
            <div className="fila" style={{ gap: '4px 14px' }}>
              {APTITUDES.map((a) => (
                <label key={a.value} className="fila" style={{ gap: 6, fontWeight: 400 }}>
                  <input
                    type="checkbox"
                    style={{ width: 17, height: 17 }}
                    checked={(f.aptitudes || []).includes(a.value)}
                    onChange={(e) => {
                      const actuales = f.aptitudes || []
                      setF({
                        ...f,
                        aptitudes: e.target.checked
                          ? [...actuales, a.value]
                          : actuales.filter((x) => x !== a.value),
                      })
                    }}
                  />
                  {a.label}
                </label>
              ))}
            </div>
          </div>
          <div className="campo">
            <label>Estado</label>
            <select {...campo('estado')}>
              <option value="activo">Activo</option>
              <option value="lesionado">Lesionado</option>
              <option value="inactivo">Inactivo (baja)</option>
            </select>
          </div>
          <div className="campo">
            <label>Nombre del tutor</label>
            <input {...campo('tutor_nombre')} />
          </div>
          <div className="campo">
            <label>Teléfono del tutor</label>
            <input inputMode="tel" {...campo('tutor_telefono')} />
          </div>
          <div className="campo">
            <label>Celular del chico (si tiene)</label>
            <input inputMode="tel" {...campo('telefono')} />
          </div>
          <CampoBarrio campo={campo} />
        </div>

        <div className="grid2">
          <div className="campo">
            <label className="fila" style={{ flexDirection: 'row', alignItems: 'center', marginTop: 24 }}>
              <input
                type="checkbox"
                style={{ width: 18, height: 18 }}
                checked={!!f.ficha_medica_vigente}
                onChange={(e) => setF({ ...f, ficha_medica_vigente: e.target.checked })}
              />
              Ficha médica vigente
            </label>
          </div>
          <div className="campo">
            <label>Vencimiento ficha médica</label>
            <input type="date" {...campo('ficha_medica_vence')} />
          </div>
        </div>

        <div className="campo">
          <label>Observaciones (salud, alergias, notas)</label>
          <textarea {...campo('observaciones')} />
        </div>

        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={guardando} style={{ width: '100%' }}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </div>
  )
}
