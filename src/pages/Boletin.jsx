import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { compartirArchivo } from '../pdf.js'
import {
  anteriorDelTest, contraElPromedio, diaCorto, evolucionDelTest, generarBoletinPDF,
  mensajeDelMes, mesCorto, mesSiguiente, nombreArchivoBoletin, nombreCortoDelMes,
  nombreDelJugador, nombreDelTest, puestosDelJugador, puestosJugados, textoLesion, tituloDelMes,
  ultimosMeses, valorDelTest,
} from '../boletin.js'
import {
  FIRMA_MENSAJE, LARGO_MENSAJE, aniosDisponibles, esAnio, evolucionDelTestAnual,
  filasDeJuegoAnual, filasDelAnio, filasDePuntualidadAnual, generarBoletinAnualPDF,
  mensajeDelAnio, nombreArchivoBoletinAnual, textoEnCurso, textoLesionAnual, tituloDelAnio,
  valorMedicion,
} from '../boletinAnual.js'

// Boletín de desempeño, escrito para el propio jugador. Asistencia, rugby
// jugado y tests físicos: nunca muestra nada de las evaluaciones. El período
// es un mes ('2026-09') o la temporada entera ('2026', el boletín anual).
// La posición (período y chico elegido) la maneja Jugadores desde el hash:
// acá llega por props y se pide cambiarla con onPeriodo / onVer.
export default function Boletin({ jugadorId = null, periodo, verDe = null, yo, onPeriodo, onVer, onVolver }) {
  const meses = ultimosMeses(12)
  const anios = aniosDisponibles(meses)
  const anual = esAnio(periodo)
  const [datos, setDatos] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [compartiendo, setCompartiendo] = useState('')
  // Hay un mensaje del staff escrito y sin guardar: el PDF saldría sin él
  const [mensajeSinGuardar, setMensajeSinGuardar] = useState(false)
  // Filtro del listado: solo los chicos que me tocan y todavía no tienen mensaje
  const [soloMios, setSoloMios] = useState(false)

  // `silencioso` refresca sin el cartel de "Armando…", que desmontaría la
  // pantalla (lo usa el reparto, para que no se pierda su aviso)
  async function cargar({ silencioso = false } = {}) {
    if (!silencioso) setCargando(true)
    setError('')
    try {
      const clave = anual ? `anio=${periodo}` : `mes=${periodo}`
      setDatos(await api(jugadorId ? `boletin/${jugadorId}?${clave}` : `boletin?${clave}`))
    } catch {
      setError('No se pudo armar el boletín. Probá de nuevo.')
    }
    setCargando(false)
  }
  useEffect(() => { setDatos(null); cargar() }, [periodo, jugadorId])
  useEffect(() => { setMensajeSinGuardar(false) }, [periodo, verDe])

  // El mensaje guardado se suma a los datos en memoria, así el PDF ya lo lleva
  function mensajeGuardado(jugadorIdDelMensaje, mensaje) {
    setDatos((d) => ({
      ...d,
      jugadores: d.jugadores.map((x) => (x.jugador.id === jugadorIdDelMensaje ? { ...x, mensaje } : x)),
    }))
  }

  async function compartir(b = null) {
    const lista = b ? [b] : datos.jugadores
    if (!lista.length) return
    setCompartiendo(b ? b.jugador.id : 'todos')
    try {
      const generadoPor = yo?.nombre || yo?.email
      if (datos.tipo === 'anual') {
        await compartirArchivo(
          generarBoletinAnualPDF({ datos, jugadores: lista, generadoPor }),
          nombreArchivoBoletinAnual(datos.anio, b),
          b ? `Boletín anual de ${nombreDelJugador(b)} · ${tituloDelAnio(datos.anio)}`
            : `Boletines anuales · ${tituloDelAnio(datos.anio)}`)
      } else {
        await compartirArchivo(
          generarBoletinPDF({ mes: datos.mes, division: datos.division, jugadores: lista, generadoPor }),
          nombreArchivoBoletin(datos.mes, b),
          b ? `Boletín de ${nombreDelJugador(b)} · ${tituloDelMes(datos.mes)}`
            : `Boletines de ${tituloDelMes(datos.mes)}`)
      }
    } catch {
      setError('No se pudo generar el PDF.')
    }
    setCompartiendo('')
  }

  // Los datos que llegan son los del período pedido (al cambiar de período se
  // vacían): así una hoja anual nunca se dibuja con datos de un mes
  const listos = datos && (anual ? datos.tipo === 'anual' : datos.tipo !== 'anual')
  const titulo = anual ? `la ${tituloDelAnio(periodo).toLowerCase()}` : tituloDelMes(periodo).toLowerCase()
  const elegido = listos && (datos.jugadores.find((b) => b.jugador.id === verDe) ||
    (jugadorId ? datos.jugadores[0] : null))

  return (
    <div className="contenido">
      <div className="fila entre">
        <button className="btn sec chico" onClick={onVolver}>← Volver</button>
        <select
          value={periodo}
          onChange={(e) => onPeriodo(e.target.value)}
          style={{ border: '1px solid var(--borde)', borderRadius: 10, padding: '6px 8px' }}
        >
          <optgroup label="Boletín anual">
            {anios.map((a) => <option key={a} value={a}>{tituloDelAnio(a)}</option>)}
          </optgroup>
          <optgroup label="Boletín del mes">
            {meses.map((m) => <option key={m} value={m}>{tituloDelMes(m)}</option>)}
          </optgroup>
        </select>
      </div>

      {(cargando || (datos && !listos)) && <div className="vacio">Armando el boletín…</div>}
      {error && <div className="error">{error}</div>}

      {!cargando && listos && !datos.jugadores.length && (
        <div className="vacio">No hay jugadores activos para este período.</div>
      )}

      {!cargando && listos && datos.division.eventos === 0 && (
        <div className="vacio">
          En {titulo} no hubo eventos con asistencia tomada, así que todavía no
          hay nada para contar.
        </div>
      )}

      {!cargando && listos && datos.division.eventos > 0 && !elegido && (
        <>
          <div className="tarjeta">
            <h3>{anual ? `Boletines anuales · ${tituloDelAnio(periodo)}` : `Boletines de ${titulo}`}</h3>
            <p className="mini" style={{ margin: '4px 0 8px' }}>
              {anual
                ? `${datos.division.entrenamientos} entrenamientos y ${datos.division.partidos} partidos con asistencia tomada`
                : `${datos.division.eventos} eventos con asistencia tomada`} ·
              promedio de la división {datos.division.promedio}% ·
              {' '}{datos.jugadores.length} jugadores.
              {!anual && !datos.division.hay_ranking && ' Mes con pocos eventos: sale sin ranking ni distinciones.'}
              {anual && textoEnCurso(datos) && ` ${textoEnCurso(datos)}`}
              {` Con mensaje del staff: ${datos.jugadores.filter((b) => b.mensaje).length} de ${datos.jugadores.length}.`}
            </p>
            <button
              className="btn"
              style={{ width: '100%' }}
              disabled={compartiendo === 'todos'}
              onClick={() => compartir()}
            >
              {compartiendo === 'todos' ? 'Armando el PDF…' : '📄 Un PDF con todos (una hoja cada uno)'}
            </button>
          </div>

          <RepartoMensajes
            jugadores={datos.jugadores}
            periodo={periodo}
            yo={yo}
            soloMios={soloMios}
            onSoloMios={setSoloMios}
            onRepartido={() => cargar({ silencioso: true })}
          />

          {datos.jugadores
            .filter((b) => !soloMios || (b.encargado?.email === yo?.email && !b.mensaje))
            .map((b) => (
            <button key={b.jugador.id} className="jugador-item" onClick={() => onVer(b.jugador.id)}>
              <div className="avatar">{b.jugador.nombre[0]}{b.jugador.apellido[0]}</div>
              <div className="crece">
                <div style={{ fontWeight: 600 }}>{b.jugador.apellido}, {b.jugador.nombre}</div>
                <div className="mini">
                  {b.asistencia.total == null ? 'sin eventos' : `${b.asistencia.total}% de asistencia`}
                  {b.puesto_ranking ? ` · ${b.puesto_ranking}.º de ${b.de_cuantos}` : ''}
                  {b.distinciones.length ? ` · ${b.distinciones.length} ${b.distinciones.length === 1 ? 'distinción' : 'distinciones'}` : ''}
                  {b.mensaje ? ' · ✍ con mensaje'
                    : b.encargado?.email === yo?.email ? ' · sin mensaje · te toca a vos'
                      : b.encargado ? ` · sin mensaje · le toca a ${primerNombre(b.encargado.nombre)}`
                        : ' · sin mensaje'}
                </div>
              </div>
              <span className="mini">→</span>
            </button>
          ))}
        </>
      )}

      {!cargando && elegido && (
        <>
          {!jugadorId && (
            <button className="btn sec chico" onClick={() => onVer(null)}>
              ← Todos los jugadores
            </button>
          )}
          {datos.tipo === 'anual'
            ? <HojaAnual b={elegido} datos={datos} />
            : <Hoja b={elegido} mes={datos.mes} division={datos.division} />}
          <EditorMensaje
            key={`${periodo}-${elegido.jugador.id}`}
            b={elegido}
            yo={yo}
            periodo={periodo}
            onCambio={setMensajeSinGuardar}
            onGuardado={(m) => mensajeGuardado(elegido.jugador.id, m)}
          />
          <button
            className="btn"
            style={{ width: '100%' }}
            disabled={compartiendo === elegido.jugador.id || mensajeSinGuardar}
            onClick={() => compartir(elegido)}
          >
            {compartiendo === elegido.jugador.id ? 'Armando el PDF…'
              : mensajeSinGuardar ? 'Guardá el mensaje para compartir el PDF' : '📤 Compartir el PDF'}
          </button>
        </>
      )}
    </div>
  )
}

// La hoja tal como sale impresa, para revisarla antes de compartirla
function Hoja({ b, mes, division }) {
  const a = b.asistencia
  const { principal, otros } = puestosDelJugador(b)
  const lesion = textoLesion(b)
  const diferencia = contraElPromedio(b, division.promedio)
  const arriba = a.total != null && division.promedio != null && a.total >= division.promedio

  return (
    <div className="tarjeta hoja-boletin">
      <div className="boletin-cabecera">
        <div>
          <div className="boletin-kicker">Boletín del mes</div>
          <h2>{tituloDelMes(mes)}</h2>
        </div>
        <div className="mini">Rugby M12 · Tucumán Lawn Tennis</div>
      </div>

      <div className="fila entre" style={{ marginTop: 12 }}>
        <h3 style={{ fontSize: '1.15rem' }}>{nombreDelJugador(b)}</h3>
        <span className="mini">
          {[principal, otros.length ? `también: ${otros.join(', ')}` : null].filter(Boolean).join(' · ')}
        </span>
      </div>

      {lesion && <div className="boletin-nota">{lesion}</div>}

      <div className="stat-grid" style={{ marginTop: 12 }}>
        <div className="stat">
          <div className="valor">{a.total == null ? '—' : `${a.total}%`}</div>
          <div className="etiqueta">Asistencia total</div>
          <div className="mini">{a.presentes} de {a.contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{a.entrenamientos == null ? '—' : `${a.entrenamientos}%`}</div>
          <div className="etiqueta">Entrenamientos</div>
          <div className="mini">{a.entrenamientos_presentes} de {a.entrenamientos_contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{a.partidos == null ? '—' : `${a.partidos}%`}</div>
          <div className="etiqueta">Partidos</div>
          <div className="mini">{a.partidos_presentes} de {a.partidos_contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{b.puesto_ranking ? `${b.puesto_ranking}.º` : '—'}</div>
          <div className="etiqueta">En la división</div>
          <div className="mini">entre {b.de_cuantos} jugadores</div>
        </div>
      </div>

      <h4 className="boletin-titulo">Vos y el resto de la M12</h4>
      <Barra rotulo="Vos" valor={a.total} propia />
      <Barra rotulo="Promedio de la división" valor={division.promedio} />
      {diferencia && (
        <div className="mini" style={{ marginTop: 4, fontWeight: 700, color: arriba ? 'var(--ok)' : 'var(--warn)' }}>
          {diferencia}
        </div>
      )}
      {b.anio.total != null && (
        <div className="mini" style={{ marginTop: 4 }}>
          En el año: vos <b>{b.anio.total}%</b>, la división {b.anio.promedio_division}%
          {b.anio.puesto ? <> · vas <b>{b.anio.puesto}.º de {b.anio.de_cuantos}</b></> : null}
        </div>
      )}

      <h4 className="boletin-titulo">Cómo venís mes a mes</h4>
      <div className="boletin-meses">
        {b.evolucion.map((m) => (
          <div key={m.mes} className={`boletin-mes ${m.mes === mes ? 'actual' : ''}`}>
            <span className="pct">{m.jugador == null ? '—' : `${m.jugador}%`}</span>
            <span className="par">
              <span className="vos" style={{ height: `${(m.jugador || 0) * 0.46}px` }} />
              <span className="division" style={{ height: `${(m.division || 0) * 0.46}px` }} />
            </span>
            <span className="nombre">{mesCorto(m.mes)}</span>
          </div>
        ))}
      </div>

      {b.distinciones.length > 0 && (
        <>
          <h4 className="boletin-titulo">Lo que te ganaste</h4>
          <div className="boletin-medallas">
            {b.distinciones.map((d) => (
              <div key={d.tipo} className="boletin-medalla">
                <span className="marca">{d.marca}</span>
                <span className="texto"><b>{d.titulo}</b><small>{d.detalle}</small></span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="boletin-dos">
        <div>
          <h4 className="boletin-titulo">Tu rugby de este mes</h4>
          <Lista filas={[
            ['Partidos jugados', b.juego.partidos_jugados],
            ['Tiempos en cancha', b.juego.tiempos_posibles
              ? `${b.juego.tiempos_jugados} de ${b.juego.tiempos_posibles}`
              : b.juego.tiempos_jugados],
            ['Puestos de los que jugaste', puestosJugados(b).join(' · ') || '—'],
            ['Prestado al rival', b.juego.prestado === 0 ? 'ninguna vez'
              : b.juego.prestado === 1 ? '1 vez' : `${b.juego.prestado} veces`],
            ['Capitán en el año', b.juego.capitanias_anio],
          ]} />
        </div>
        <div>
          <h4 className="boletin-titulo">Puntualidad y avisos</h4>
          <Lista filas={[
            ['Llegadas tarde', b.puntualidad.tarde.length
              ? `${b.puntualidad.tarde.length} · ${b.puntualidad.tarde.map(diaCorto).join(' · ')}` : 'ninguna'],
            ['Dijiste que ibas al partido y no fuiste', b.puntualidad.falto_avisando.length
              ? `${b.puntualidad.falto_avisando.length} · ${b.puntualidad.falto_avisando.map((f) => diaCorto(f.fecha)).join(' · ')}`
              : 'ninguna vez'],
            ['Golpes en el mes', b.puntualidad.golpes.length
              ? `${b.puntualidad.golpes.length} · ${b.puntualidad.golpes.map((g) => diaCorto(g.fecha)).join(' · ')}`
              : 'ninguno'],
          ]} />
        </div>
      </div>

      {b.tests?.length > 0 && (
        <>
          <h4 className="boletin-titulo">Tus tests físicos</h4>
          <div className="boletin-tests">
            {b.tests.map((t) => {
              const { texto, tono } = evolucionDelTest(t)
              return (
                <div key={t.test} className="boletin-test">
                  <span className="nombre">{nombreDelTest(t)}<small>{diaCorto(t.fecha)}</small></span>
                  <span className="valor">{valorDelTest(t)}</span>
                  <span className="antes">
                    {t.anterior
                      ? <>antes {anteriorDelTest(t)}<small>{diaCorto(t.anterior.fecha)}</small></>
                      : <small>sin medición anterior</small>}
                  </span>
                  <span className={`cambio ${tono}`}>
                    {texto}
                    {t.record && <small className="record">★ Tu mejor marca hasta ahora</small>}
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )}

      <h4 className="boletin-titulo">Día por día</h4>
      <div className="boletin-agenda">
        {b.dias.map((d) => (
          <div key={d.fecha + d.tipo} className="boletin-dia">
            <span className="fecha">{diaCorto(d.fecha)}</span>
            <span className="crece" style={{ minWidth: 0 }}>
              {d.tipo === 'partido' ? `Partido${d.rival ? ` vs ${d.rival}` : ''}` : 'Entrenamiento'}
              {apuntesDelDia(d) && <div className="apunte">{apuntesDelDia(d)}</div>}
            </span>
            <span className={`marca ${d.excluido ? 'lesion' : d.presente ? 'fue' : 'falto'}`}>
              {d.excluido ? 'Lesión' : d.presente ? 'Sí' : 'No'}
            </span>
          </div>
        ))}
      </div>

      <MensajeDelStaff b={b} />

      {b.objetivos?.length > 0 && (
        <>
          <h4 className="boletin-titulo">Para sumar en {nombreCortoDelMes(mesSiguiente(mes))}</h4>
          <ul className="boletin-objetivos">
            {b.objetivos.map((o) => <li key={o.clave}>{o.texto}</li>)}
          </ul>
        </>
      )}

      <div className="boletin-pie">{mensajeDelMes(b, division)}</div>
    </div>
  )
}

// La hoja anual tal como sale impresa (src/boletinAnual.js dibuja el PDF)
function HojaAnual({ b, datos }) {
  const { anio, division } = datos
  const a = b.asistencia
  const { principal, otros } = puestosDelJugador(b)
  const lesion = textoLesionAnual(b)
  const enCurso = textoEnCurso(datos)
  const diferencia = contraElPromedio(b, division.promedio)
  const arriba = a.total != null && division.promedio != null && a.total >= division.promedio
  const destacados = filasDelAnio(b)
  const conPuestos = (filas) => filas.map(([r, v]) => [r, Array.isArray(v) ? (v.join(' · ') || '—') : v])

  return (
    <div className="tarjeta hoja-boletin">
      <div className="boletin-cabecera">
        <div>
          <div className="boletin-kicker">Boletín del año</div>
          <h2>{tituloDelAnio(anio)}</h2>
        </div>
        <div className="mini">Rugby M12 · Tucumán Lawn Tennis</div>
      </div>

      <div className="fila entre" style={{ marginTop: 12 }}>
        <h3 style={{ fontSize: '1.15rem' }}>{nombreDelJugador(b)}</h3>
        <span className="mini">
          {[principal, otros.length ? `también: ${otros.join(', ')}` : null].filter(Boolean).join(' · ')}
        </span>
      </div>

      {enCurso && <div className="mini" style={{ marginTop: 4 }}>{enCurso}</div>}
      {lesion && <div className="boletin-nota">{lesion}</div>}

      <div className="stat-grid" style={{ marginTop: 12 }}>
        <div className="stat">
          <div className="valor">{a.total == null ? '—' : `${a.total}%`}</div>
          <div className="etiqueta">Asistencia del año</div>
          <div className="mini">{a.presentes} de {a.contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{a.entrenamientos == null ? '—' : `${a.entrenamientos}%`}</div>
          <div className="etiqueta">Entrenamientos</div>
          <div className="mini">{a.entrenamientos_presentes} de {a.entrenamientos_contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{a.partidos == null ? '—' : `${a.partidos}%`}</div>
          <div className="etiqueta">Partidos</div>
          <div className="mini">{a.partidos_presentes} de {a.partidos_contables}</div>
        </div>
        <div className="stat">
          <div className="valor">{b.puesto_ranking ? `${b.puesto_ranking}.º` : '—'}</div>
          <div className="etiqueta">En la división</div>
          <div className="mini">entre {b.de_cuantos} jugadores</div>
        </div>
      </div>

      <h4 className="boletin-titulo">Vos y el resto de la M12</h4>
      <Barra rotulo="Vos" valor={a.total} propia />
      <Barra rotulo="Promedio de la división" valor={division.promedio} />
      {diferencia && (
        <div className="mini" style={{ marginTop: 4, fontWeight: 700, color: arriba ? 'var(--ok)' : 'var(--warn)' }}>
          {diferencia}
        </div>
      )}
      {destacados.length > 0 && <div style={{ marginTop: 8 }}><Lista filas={destacados} /></div>}

      <h4 className="boletin-titulo">Tu año mes a mes</h4>
      <div className="boletin-meses doce">
        {b.evolucion.map((m) => (
          <div key={m.mes} className={`boletin-mes ${m.mes === b.mejor_mes?.mes ? 'actual' : ''}`}>
            <span className="pct">{m.jugador == null ? '—' : `${m.jugador}%`}</span>
            <span className="par">
              <span className="vos" style={{ height: `${(m.jugador || 0) * 0.46}px` }} />
              <span className="division" style={{ height: `${(m.division || 0) * 0.46}px` }} />
            </span>
            <span className="nombre">{mesCorto(m.mes)}</span>
          </div>
        ))}
      </div>
      {b.mejor_mes && <div className="mini" style={{ marginTop: 4 }}>En dorado, tu mejor mes.</div>}

      {b.distinciones.length > 0 && (
        <>
          <h4 className="boletin-titulo">Lo que te ganaste este año</h4>
          <div className="boletin-medallas">
            {b.distinciones.map((d) => (
              <div key={d.tipo} className="boletin-medalla">
                <span className="marca">{d.marca}</span>
                <span className="texto"><b>{d.titulo}</b><small>{d.detalle}</small></span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="boletin-dos">
        <div>
          <h4 className="boletin-titulo">Tu rugby del año</h4>
          <Lista filas={conPuestos(filasDeJuegoAnual(b))} />
        </div>
        <div>
          <h4 className="boletin-titulo">Puntualidad y avisos</h4>
          <Lista filas={filasDePuntualidadAnual(b)} />
        </div>
      </div>

      {b.tests.length > 0 && (
        <>
          <h4 className="boletin-titulo">Tus tests físicos del año</h4>
          <div className="boletin-tests">
            {b.tests.map((t) => {
              const { texto, tono } = evolucionDelTestAnual(t)
              const partes = [
                t.mediciones > 1 && `primera ${valorMedicion(t, t.primera)} (${diaCorto(t.primera.fecha)})`,
                `${t.mediciones > 1 ? 'última' : 'medición'} ${valorMedicion(t, t.ultima)} (${diaCorto(t.ultima.fecha)})`,
                t.mejor && t.mediciones > 1 && `tu mejor marca ${valorMedicion(t, t.mejor)}`,
              ].filter(Boolean)
              return (
                <div key={t.test} className="boletin-test anual">
                  <span className="nombre">
                    {nombreDelTest(t)}
                    <small>{t.mediciones === 1 ? '1 medición' : `${t.mediciones} mediciones`}</small>
                  </span>
                  <span className={`cambio ${tono}`}>{texto}</span>
                  <span className="detalle">{partes.join(' · ')}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      <MensajeDelStaff b={b} />

      {b.objetivos?.length > 0 && (
        <>
          <h4 className="boletin-titulo">Para sumar en {Number(anio) + 1}</h4>
          <ul className="boletin-objetivos">
            {b.objetivos.map((o) => <li key={o.clave}>{o.texto}</li>)}
          </ul>
        </>
      )}

      <div className="boletin-pie">{mensajeDelAnio(b, division, anio)}</div>
    </div>
  )
}

const primerNombre = (nombre) => String(nombre || '').split(/[ @]/)[0]

// El reparto de los mensajes del período: cómo va cada uno (a la vista de
// todo el staff) y, para la cabeza de división y el dueño, el botón para
// repartir eligiendo quiénes participan. Es una guía: escribir sigue abierto
// a todos, y un chico con mensaje cuenta como hecho lo haya escrito quien sea.
function RepartoMensajes({ jugadores, periodo, yo, soloMios, onSoloMios, onRepartido }) {
  const [abierto, setAbierto] = useState(false)
  const [candidatos, setCandidatos] = useState(null)
  const [elegidos, setElegidos] = useState(new Set())
  const [soloSinMensaje, setSoloSinMensaje] = useState(true)
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')

  // Avance de cada uno: los que le tocan y cuántos ya tienen mensaje
  const porStaff = new Map()
  for (const b of jugadores) {
    if (!b.encargado) continue
    const s = porStaff.get(b.encargado.email) || { ...b.encargado, total: 0, hechos: 0 }
    s.total++
    if (b.mensaje) s.hechos++
    porStaff.set(b.encargado.email, s)
  }
  const avance = [...porStaff.values()].sort((a, b) => a.nombre.localeCompare(b.nombre))
  const mio = porStaff.get(yo?.email)
  const aRepartir = jugadores.filter((b) => !soloSinMensaje || !b.mensaje).length

  async function abrir() {
    setAbierto(true)
    setAviso('')
    setError('')
    if (candidatos) return
    try {
      const lista = await api('boletin/reparto')
      setCandidatos(lista)
      setElegidos(new Set(lista.map((c) => c.email)))
    } catch {
      setError('No se pudo traer la lista del staff.')
    }
  }
  function alternar(email) {
    setElegidos((actual) => {
      const nuevo = new Set(actual)
      if (nuevo.has(email)) nuevo.delete(email)
      else nuevo.add(email)
      return nuevo
    })
  }
  async function repartir() {
    setTrabajando(true)
    setError('')
    try {
      const r = await api('boletin/reparto', {
        method: 'POST',
        body: { periodo, staff: [...elegidos], solo_sin_mensaje: soloSinMensaje },
      })
      setAbierto(false)
      setAviso(r.asignados
        ? `Listo: ${r.asignados} ${r.asignados === 1 ? 'chico repartido' : 'chicos repartidos'} entre ${Object.keys(r.por_staff).length}. A cada uno le llega un aviso al celular.`
        : 'No había chicos para repartir.')
      await onRepartido()
    } catch {
      setError('No se pudo repartir. Probá de nuevo.')
    }
    setTrabajando(false)
  }
  async function cancelar() {
    if (!confirm('¿Cancelar el reparto de este período? Los mensajes ya escritos quedan.')) return
    setTrabajando(true)
    try {
      await api(`boletin/reparto?periodo=${periodo}`, { method: 'DELETE' })
      setAviso('Reparto cancelado.')
      onSoloMios(false)
      await onRepartido()
    } catch {
      setError('No se pudo cancelar el reparto.')
    }
    setTrabajando(false)
  }

  if (!avance.length && !yo?.admin) return null
  const nombre = (c) => [c.nombre, c.apellido].filter(Boolean).join(' ') || c.email
  const cada = elegidos.size ? Math.floor(aRepartir / elegidos.size) : 0
  const resto = elegidos.size ? aRepartir % elegidos.size : 0

  return (
    <div className="tarjeta">
      <div className="fila entre">
        <h3>✍ Mensajes del staff</h3>
        {yo?.admin && !abierto && (
          <button className="btn sec chico" disabled={trabajando} onClick={abrir}>
            {avance.length ? 'Volver a repartir' : 'Repartir los mensajes'}
          </button>
        )}
      </div>

      {avance.length > 0 && (
        <>
          <div className="reparto-avance">
            {avance.map((s) => (
              <span key={s.email} className={`reparto-quien ${s.email === yo?.email ? 'yo' : ''} ${s.hechos === s.total ? 'listo' : ''}`}>
                {primerNombre(s.nombre)} <b>{s.hechos}/{s.total}</b>
              </span>
            ))}
          </div>
          {mio && (
            <label className="mini fila" style={{ gap: 6, marginTop: 8 }}>
              <input type="checkbox" checked={soloMios} onChange={(e) => onSoloMios(e.target.checked)} />
              {mio.hechos === mio.total
                ? `Ya escribiste los ${mio.total} que te tocaron. ¡Gracias!`
                : `Te tocan ${mio.total} · te faltan ${mio.total - mio.hechos}. Ver solo los míos que faltan`}
            </label>
          )}
        </>
      )}
      {!avance.length && !abierto && (
        <p className="mini" style={{ marginTop: 4 }}>
          Repartí entre el staff quién le escribe unas palabras a cada chico.
        </p>
      )}

      {abierto && (
        <div style={{ marginTop: 8 }}>
          <p className="mini">Elegí quiénes participan. A cada uno le tocan los mismos chicos, al azar.</p>
          {!candidatos && !error && <div className="mini">Cargando el staff…</div>}
          {candidatos?.map((c) => (
            <label key={c.email} className="fila" style={{ gap: 8, padding: '4px 0' }}>
              <input type="checkbox" checked={elegidos.has(c.email)} onChange={() => alternar(c.email)} />
              <span className="crece">{nombre(c)}</span>
              <span className="mini">{c.rol || ''}</span>
            </label>
          ))}
          <label className="mini fila" style={{ gap: 6, marginTop: 6 }}>
            <input type="checkbox" checked={soloSinMensaje} onChange={(e) => setSoloSinMensaje(e.target.checked)} />
            Solo los chicos que todavía no tienen mensaje
          </label>
          <p className="mini" style={{ marginTop: 6 }}>
            {!elegidos.size ? 'Elegí al menos a uno.'
              : !aRepartir ? 'No queda ningún chico para repartir.'
                : `Se reparten ${aRepartir} ${aRepartir === 1 ? 'chico' : 'chicos'} entre ${elegidos.size}: ` +
                  (resto ? `${cada} o ${cada + 1} cada uno.` : `${cada} cada uno.`)}
            {avance.length > 0 && ' Los que ya estaban repartidos y entran ahora cambian de encargado.'}
          </p>
          <div className="fila" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn chico" disabled={trabajando || !elegidos.size || !aRepartir} onClick={repartir}>
              {trabajando ? 'Repartiendo…' : 'Repartir'}
            </button>
            <button className="btn sec chico" disabled={trabajando} onClick={() => setAbierto(false)}>Cerrar</button>
            {avance.length > 0 && (
              <button className="btn sec chico" disabled={trabajando} onClick={cancelar} style={{ marginLeft: 'auto' }}>
                Cancelar el reparto
              </button>
            )}
          </div>
        </div>
      )}
      {aviso && <div className="mini" style={{ marginTop: 8, fontWeight: 600 }}>{aviso}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  )
}

// El mensaje del staff tal como sale en la hoja (mensual y anual)
function MensajeDelStaff({ b }) {
  if (!b.mensaje?.texto) return null
  return (
    <>
      <h4 className="boletin-titulo">Unas palabras del staff</h4>
      <div className="boletin-mensaje">
        {b.mensaje.texto}
        <div className="firma">— {FIRMA_MENSAJE}</div>
      </div>
    </>
  )
}

// Donde el staff escribe el mensaje para el chico, en el boletín del mes o en
// el anual. Lo ve y lo escribe cualquiera del staff completo; queda quién lo
// editó por última vez.
function EditorMensaje({ b, yo, periodo, onCambio, onGuardado }) {
  const guardado = b.mensaje?.texto || ''
  const [texto, setTexto] = useState(guardado)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambiado = texto.trim() !== guardado
  useEffect(() => { onCambio(cambiado) }, [cambiado])

  async function guardar() {
    setGuardando(true)
    setError('')
    try {
      const r = await api(`boletin/${b.jugador.id}/mensaje`, { method: 'PUT', body: { periodo, texto } })
      setTexto(r.mensaje?.texto || '')
      onGuardado(r.mensaje)
    } catch {
      setError('No se pudo guardar el mensaje. Probá de nuevo.')
    }
    setGuardando(false)
  }

  const edicion = b.mensaje?.actualizado_en
    ? new Date(b.mensaje.actualizado_en).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })
    : null
  return (
    <div className="tarjeta">
      <h3>Mensaje del staff para {b.jugador.nombre}</h3>
      <p className="mini" style={{ margin: '4px 0 8px' }}>
        {esAnio(periodo)
          ? 'Unas palabras de cierre de la temporada: sale en su boletín anual'
          : `Unas palabras para él: sale en su boletín de ${tituloDelMes(periodo).toLowerCase()}`},
        firmado por "{FIRMA_MENSAJE}". Lo lee el propio chico.
        {b.encargado && !b.mensaje && (
          <b>{b.encargado.email === yo?.email ? ' Te toca a vos.' : ` Le toca a ${b.encargado.nombre}.`}</b>
        )}
      </p>
      <textarea
        value={texto}
        maxLength={LARGO_MENSAJE}
        rows={5}
        placeholder={esAnio(periodo)
          ? `Ej.: ${b.jugador.nombre}, este año creciste mucho en el contacto y nunca bajaste los brazos. ¡Seguí así!`
          : `Ej.: ${b.jugador.nombre}, este mes se notó tu esfuerzo en los entrenamientos. ¡Vamos por más!`}
        onChange={(e) => setTexto(e.target.value)}
        style={{ width: '100%', border: '1px solid var(--borde)', borderRadius: 10, padding: 8, font: 'inherit', resize: 'vertical' }}
      />
      <div className="fila entre" style={{ marginTop: 6 }}>
        <span className="mini">
          {texto.length} / {LARGO_MENSAJE}
          {edicion && !cambiado && ` · última edición: ${b.mensaje.autor}, ${edicion}`}
          {cambiado && ' · sin guardar'}
        </span>
        <button className="btn chico" disabled={!cambiado || guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : texto.trim() || !guardado ? 'Guardar mensaje' : 'Borrar mensaje'}
        </button>
      </div>
      {error && <div className="error">{error}</div>}
    </div>
  )
}

function apuntesDelDia(d) {
  const apuntes = []
  if (d.tarde) apuntes.push('llegaste tarde')
  if (d.falto_avisando) apuntes.push('habías avisado que ibas')
  if (d.capitan) apuntes.push('capitán')
  if (d.tiempos) apuntes.push(`${d.tiempos} ${d.tiempos === 1 ? 'tiempo' : 'tiempos'}`)
  return apuntes.join(' · ')
}

function Barra({ rotulo, valor, propia = false }) {
  return (
    <div className="boletin-barra">
      <span className={propia ? 'quien propia' : 'quien'}>{rotulo}</span>
      <span className="pista">
        <span className={propia ? 'relleno' : 'relleno suave'} style={{ width: `${valor || 0}%` }} />
      </span>
      <span className="cifra">{valor == null ? '—' : `${valor}%`}</span>
    </div>
  )
}

function Lista({ filas }) {
  return (
    <div className="boletin-lista">
      {filas.map(([rotulo, valor]) => (
        <div key={rotulo}>
          <span className="rot">{rotulo}</span>
          <span className="val">{valor}</span>
        </div>
      ))}
    </div>
  )
}
