// Boletín anual: el cierre de la temporada de cada chico. Textos y PDF.
//
// Sigue las reglas del mensual (src/boletin.js), del que toma las piezas de
// dibujo para que las dos hojas se vean iguales: asistencia, rugby jugado y
// tests físicos del año, escrito para el propio jugador. Nunca las
// evaluaciones ni el semáforo del PF. Los números los arma el servidor
// (armarAnual en server/boletin.js). Entra en una carilla A4.

import { nuevoPDF, partirTexto } from './pdf.js'
import {
  COLORES, MARGEN as M, barra, contraElPromedio, evolucion, lista, marco, medallas,
  nombreDelJugador, nombreDelTest, porcentaje, puestosDelJugador, puestosJugados, recortar,
  titulo,
} from './boletin.js'
import { conUnidad, diferencia, progreso } from './tests.js'

const {
  AZUL, AMBAR, AMBAR_FONDO, AMBAR_TEXTO, BLANCO, DORADO, DORADO_FONDO,
  GRIS, LINEA_SUAVE, BORDE, TINTA, VERDE,
} = COLORES

// El mensaje del staff para cada chico: hasta este largo entra siempre en la
// carilla (lo valida también el servidor)
export const LARGO_MENSAJE = 500
export const FIRMA_MENSAJE = 'El staff de la M12'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

// Un período de boletín es un mes ('2026-09') o un año ('2026')
export const esAnio = (periodo) => /^\d{4}$/.test(String(periodo))
export const tituloDelAnio = (anio) => `Temporada ${anio}`
// Años que se pueden pedir: los que tocan los meses que ofrece la pantalla
export const aniosDisponibles = (meses) => [...new Set(meses.map((m) => m.slice(0, 4)))]

const nombreDelMes = (mes) => MESES[Number(mes.slice(5)) - 1]
// "29 de noviembre" — la fecha viene 'YYYY-MM-DD'
export function fechaLarga(fecha) {
  const [, m, d] = fecha.split('-').map(Number)
  return `${d} de ${MESES[m - 1]}`
}
const conY = (items) => (items.length < 2 ? items.join('')
  : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`)

// Mientras la temporada sigue, los números van hasta hoy
export const textoEnCurso = (datos) => (datos.en_curso && datos.hasta_el
  ? `La temporada todavía no terminó: los números van hasta el ${fechaLarga(datos.hasta_el)}.`
  : null)

export const nombreArchivoBoletinAnual = (anio, b = null) =>
  b ? `boletin-anual-${anio}-${b.jugador.apellido}-${b.jugador.nombre}.pdf`
        .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.-]+/g, '-')
    : `boletines-anuales-${anio}.pdf`

// Aclaración de los eventos que no le cuentan por haberlos perdido lesionado
export function textoLesionAnual(b) {
  const perdidos = b.asistencia.excluidos_por_lesion
  if (!perdidos) return null
  const motivos = [...new Set(b.lesiones.map((l) => l.descripcion.toLowerCase()))]
  const que = perdidos === 1 ? 'El evento que te perdiste lesionado no te cuenta'
    : `Los ${perdidos} eventos que te perdiste lesionado no te cuentan`
  const total = b.asistencia.contables + perdidos
  return (motivos.length ? `Este año estuviste afuera por ${conY(motivos)}. ` : '') +
    `${que} como falta: tu porcentaje sale sobre ${b.asistencia.contables} ` +
    `${b.asistencia.contables === 1 ? 'evento' : 'eventos'} y no sobre ${total}.`
}

// Cómo le fue en un test a lo largo del año: de la primera medición a la última
export function evolucionDelTestAnual(t) {
  if (t.mediciones < 2) return { texto: 'una sola medición', tono: 'neutro' }
  const dif = diferencia(t.test, t.ultima.valor, t.primera.valor)
  if (!dif) return { texto: 'igual que al principio', tono: 'neutro' }
  const como = progreso(t.test, t.ultima.valor, t.primera.valor)
  if (!como) return { texto: dif, tono: 'neutro' }
  return como === 'sube'
    ? { texto: `${dif} · mejoraste`, tono: 'bien' }
    : { texto: `${dif} · bajaste`, tono: 'ojo' }
}
export const valorMedicion = (t, m) => (m ? conUnidad(t.test, m.valor) : '—')

// Lo destacado del año en números. Solo lo que tiene: la hoja nunca dice lo
// que no consiguió.
export function filasDelAnio(b) {
  const filas = []
  if (b.mejor_mes) filas.push(['Tu mejor mes', `${nombreDelMes(b.mejor_mes.mes)} · ${b.mejor_mes.total}%`])
  // Cuáles fueron ya lo dice la distinción: acá va solo cuántos
  if (b.meses_perfectos.length) filas.push(['Meses sin faltar', String(b.meses_perfectos.length)])
  if (b.meses_en_podio) filas.push(['Meses en el podio de asistencia', String(b.meses_en_podio)])
  return filas
}

export function filasDeJuegoAnual(b) {
  const j = b.juego
  return [
    ['Partidos jugados', String(j.partidos_jugados)],
    ['Tiempos en cancha', j.tiempos_posibles ? `${j.tiempos_jugados} de ${j.tiempos_posibles}` : String(j.tiempos_jugados)],
    ['Puestos de los que jugaste', puestosJugados(b)],
    ['Jugaste prestado al rival', j.prestado === 0 ? 'ninguna vez'
      : j.prestado === 1 ? '1 vez' : `${j.prestado} veces`],
    ['Veces capitán', String(j.capitanias)],
  ]
}

export function filasDePuntualidadAnual(b) {
  const p = b.puntualidad
  const veces = (n, ninguna) => (n === 0 ? ninguna : n === 1 ? '1 vez' : `${n} veces`)
  return [
    ['Llegadas tarde', veces(p.tarde, 'ninguna')],
    ['Dijiste que ibas al partido y no fuiste', veces(p.falto_avisando, 'ninguna vez')],
    ['Golpes en el año', p.golpes === 0 ? 'ninguno' : String(p.golpes)],
  ]
}

// Cierre de la hoja: sale de los números del año, sin inventar nada
export function mensajeDelAnio(b, division, anio) {
  const a = b.asistencia
  const partes = []
  if (a.total === 100 && a.contables >= 10) partes.push('No faltaste en todo el año.')
  else if (a.total != null && division?.promedio != null && a.total > division.promedio) {
    partes.push('Cerraste el año por encima del promedio de la división.')
  }
  if (b.meses_perfectos.length >= 2) partes.push(`Tuviste ${b.meses_perfectos.length} meses sin faltar.`)
  const mejorados = b.tests
    .filter((t) => evolucionDelTestAnual(t).tono === 'bien')
    .map((t) => nombreDelTest(t).toLowerCase())
  if (mejorados.length) partes.push(`En los tests mejoraste en ${conY(mejorados)}.`)
  if (b.juego.partidos_jugados > 0) {
    const n = b.juego.partidos_jugados
    partes.push(`Jugaste ${n} ${n === 1 ? 'partido' : 'partidos'}.`)
  }
  return [...partes.slice(0, 3), `¡Gracias por la temporada ${anio}! Te esperamos en ${Number(anio) + 1}.`].join(' ')
}

// ---------------------------------------------------------------- PDF ------

export function generarBoletinAnualPDF({ datos, jugadores, generadoPor }) {
  const doc = nuevoPDF({
    titulo: `Boletín anual ${datos.anio}`,
    autor: 'Rugby M12 · Tucumán Lawn Tennis',
  })
  jugadores.forEach((b, i) => {
    if (i) doc.nuevaPagina()
    hojaAnual(doc, b, { datos, generadoPor })
  })
  return new Blob([doc.bytes()], { type: 'application/pdf' })
}

function hojaAnual(doc, b, { datos, generadoPor }) {
  const { anio, division } = datos
  const ancho = doc.ancho - M * 2
  const der = doc.ancho - M
  const media = (ancho - 20) / 2
  const xDer = M + media + 20

  // --- cabecera ---
  doc.rect(0, 0, doc.ancho, 56, AZUL)
  doc.rect(0, 56, doc.ancho, 3, DORADO)
  const kicker = datos.en_curso && datos.hasta_el
    ? `BOLETÍN DEL AÑO · HASTA EL ${fechaLarga(datos.hasta_el).toUpperCase()}`
    : 'BOLETÍN DEL AÑO'
  doc.texto(kicker, M, 12, { tam: 7, negrita: true, color: DORADO })
  doc.texto(tituloDelAnio(anio), M, 23, { tam: 19, negrita: true, color: BLANCO })
  doc.texto('Rugby M12 · Tucumán Lawn Tennis', der, 41, {
    tam: 8.5, color: [207, 220, 245], alinear: 'der',
  })

  let y = 76

  // --- nombre y puestos ---
  doc.texto(nombreDelJugador(b), M, y, { tam: 16, negrita: true, color: TINTA })
  const { principal, otros } = puestosDelJugador(b)
  const etiquetas = [principal, otros.length ? `también: ${otros.join(', ')}` : null]
    .filter(Boolean).join('   ·   ')
  if (etiquetas) doc.texto(etiquetas, der, y + 5, { tam: 8.5, color: GRIS, alinear: 'der' })
  y += 24

  // --- nota de las lesiones ---
  const lesion = textoLesionAnual(b)
  if (lesion) {
    const lineas = partirTexto(lesion, ancho - 16, 8)
    const alto = lineas.length * 10 + 10
    doc.rect(M, y, ancho, alto, AMBAR_FONDO)
    doc.rect(M, y, 2.5, alto, AMBAR)
    lineas.forEach((l, i) => doc.texto(l, M + 10, y + 6 + i * 10, { tam: 8, color: AMBAR_TEXTO }))
    y += alto + 12
  }

  // --- tablero de números ---
  y = titulo(doc, `Tu asistencia en ${anio}`, M, y, ancho)
  const a = b.asistencia
  const cajas = [
    { valor: porcentaje(a.total), rotulo: 'Asistencia del año', detalle: `Fuiste a ${a.presentes} de ${a.contables}` },
    { valor: porcentaje(a.entrenamientos), rotulo: 'Entrenamientos', detalle: `${a.entrenamientos_presentes} de ${a.entrenamientos_contables}` },
    { valor: porcentaje(a.partidos), rotulo: 'Partidos', detalle: `${a.partidos_presentes} de ${a.partidos_contables}` },
    b.puesto_ranking
      ? { valor: `${b.puesto_ranking}.º`, rotulo: 'En la división', detalle: `entre ${b.de_cuantos} jugadores`, destacado: true }
      : { valor: '—', rotulo: 'En la división', detalle: 'sin ranking todavía', destacado: true },
  ]
  const anchoCaja = (ancho - 3 * 7) / 4
  cajas.forEach((c, i) => {
    const x = M + i * (anchoCaja + 7)
    doc.rect(x, y, anchoCaja, 2.5, c.destacado ? DORADO : AZUL)
    marco(doc, x, y, anchoCaja, 44)
    doc.texto(c.valor, x + 8, y + 9, { tam: 19, negrita: true, color: c.destacado ? TINTA : AZUL })
    doc.texto(c.rotulo.toUpperCase(), x + 8, y + 29, { tam: 6.5, negrita: true, color: GRIS })
    doc.texto(c.detalle, x + 8, y + 36, { tam: 7.5, color: GRIS })
  })
  y += 44 + 14

  // --- comparación y lo destacado | el año mes a mes ---
  const yInicio = y
  let yIzq = titulo(doc, 'Vos y el resto de la M12', M, y, media)
  yIzq = barra(doc, M, yIzq, media, `Vos, en ${anio}`, a.total, AZUL, true)
  yIzq = barra(doc, M, yIzq + 6, media, 'Promedio de la división', division.promedio, COLORES.AZUL_PALIDO, false)
  const dif = contraElPromedio(b, division.promedio)
  if (dif) {
    doc.texto(dif, M, yIzq + 10, {
      tam: 8.5, negrita: true, color: a.total >= division.promedio ? VERDE : AMBAR,
    })
    yIzq += 13
  }
  const destacados = filasDelAnio(b)
  if (destacados.length) yIzq = lista(doc, M, yIzq + 12, media, destacados)

  let yDerCol = titulo(doc, 'Tu año mes a mes', xDer, yInicio, media)
  // El mejor mes va en dorado, como el mes del boletín en el mensual
  yDerCol = evolucion(doc, xDer, yDerCol, media, b.evolucion, b.mejor_mes?.mes)
  if (b.mejor_mes) {
    doc.rect(xDer + 140, yDerCol - 9, 7, 7, DORADO)
    doc.texto('Tu mejor mes', xDer + 151, yDerCol - 9, { tam: 7, color: GRIS })
  }
  y = Math.max(yIzq, yDerCol) + 14

  // --- distinciones ---
  if (b.distinciones.length) {
    y = titulo(doc, 'Lo que te ganaste este año', M, y, ancho)
    y = medallas(doc, M, y, ancho, b.distinciones)
    y += 14
  }

  // --- rugby jugado y puntualidad ---
  const yFilas = y
  let yA = titulo(doc, 'Tu rugby del año', M, y, media)
  yA = lista(doc, M, yA, media, filasDeJuegoAnual(b))
  let yB = titulo(doc, 'Puntualidad y avisos', xDer, yFilas, media)
  yB = lista(doc, xDer, yB, media, filasDePuntualidadAnual(b))
  y = Math.max(yA, yB) + 14

  // --- tests físicos del año ---
  if (b.tests.length) {
    y = titulo(doc, 'Tus tests físicos del año', M, y, ancho)
    y = testsDelAnio(doc, M, y, ancho, b.tests)
    y += 14
  }

  const pie = doc.alto - 74
  const libre = pie - 12 - y

  // --- unas palabras del staff y los objetivos ---
  // El mensaje es lo único escrito a mano para él, así que tiene prioridad:
  // primero se le achica la letra (hasta 8,5) para que entren los dos, y si
  // ni así entran, los objetivos ceden su lugar y el mensaje usa el espacio.
  const objetivos = (b.objetivos || []).map((o) => partirTexto(o.texto, ancho - 14, 9))
  const altoObjetivos = objetivos.length
    ? 19 + objetivos.reduce((t, l) => t + l.length * 11 + 5, 0) : 0
  const texto = b.mensaje?.texto
  const anchoMensaje = ancho - 28
  const altoCaja = (t) => partirTexto(texto, anchoMensaje, t).length * (t + 3) + 25
  const altoMensaje = (t) => 19 + altoCaja(t) + 10
  let tam = null
  let conObjetivos = altoObjetivos > 0 && altoObjetivos <= libre
  if (texto) {
    tam = [10, 9.5, 9, 8.5].find((t) => altoMensaje(t) + altoObjetivos <= libre)
    if (tam == null) {
      conObjetivos = false
      tam = [10, 9.5, 9, 8.5, 8, 7.5].find((t) => altoMensaje(t) <= libre) || 7.5
    }
  }

  if (texto) {
    const lineas = partirTexto(texto, anchoMensaje, tam)
    y = titulo(doc, 'Unas palabras del staff', M, y, ancho)
    const alto = altoCaja(tam)
    doc.rect(M, y, ancho, alto, DORADO_FONDO)
    doc.rect(M, y, 3, alto, DORADO)
    marco(doc, M, y, ancho, alto)
    lineas.forEach((l, i) => doc.texto(l, M + 14, y + 8 + i * (tam + 3), { tam, color: TINTA }))
    doc.texto(`— ${FIRMA_MENSAJE}`, M + ancho - 12, y + alto - 14, {
      tam: 8, negrita: true, color: COLORES.DORADO_TEXTO, alinear: 'der',
    })
    y += alto + 10
  }

  // --- para sumar la temporada que viene ---
  if (conObjetivos) {
    y = titulo(doc, `Para sumar en ${Number(anio) + 1}`, M, y, ancho)
    objetivos.forEach((lineas) => {
      doc.rect(M + 1, y + 1, 4, 4, DORADO)
      lineas.forEach((l, i) => doc.texto(l, M + 12, y + i * 11, { tam: 9, color: TINTA }))
      y += lineas.length * 11 + 5
    })
  }

  // --- pie ---
  doc.rect(M, pie, ancho, 1.6, AZUL)
  partirTexto(mensajeDelAnio(b, division, anio), ancho, 9.5).forEach((l, i) => {
    doc.texto(l, M, pie + 10 + i * 12, { tam: 9.5, color: TINTA })
  })
  doc.texto(`Generado el ${new Date().toLocaleDateString('es-AR')}` +
    (generadoPor ? ` por ${generadoPor}` : ''), M, doc.alto - 32, { tam: 7, color: GRIS })
  doc.texto('Rugby M12 · Tucumán Lawn Tennis', der, doc.alto - 32, {
    tam: 7, color: GRIS, alinear: 'der',
  })
}

// Una fila por test medido en el año: la primera, la última, la mejor y cómo
// le fue de punta a punta
function testsDelAnio(doc, x, y, ancho, tests) {
  const cols = [x, x + ancho * 0.27, x + ancho * 0.45, x + ancho * 0.63]
  doc.texto('TEST', cols[0], y, { tam: 6.5, negrita: true, color: GRIS })
  doc.texto('PRIMERA DEL AÑO', cols[1], y, { tam: 6.5, negrita: true, color: GRIS })
  doc.texto('ÚLTIMA', cols[2], y, { tam: 6.5, negrita: true, color: GRIS })
  doc.texto('TU MEJOR MARCA', cols[3], y, { tam: 6.5, negrita: true, color: GRIS })
  doc.texto('CÓMO TE FUE', x + ancho, y, { tam: 6.5, negrita: true, color: GRIS, alinear: 'der' })
  doc.linea(x, y + 9, x + ancho, y + 9, BORDE, 0.6)
  let yf = y + 18
  const celda = (t, m, col, destacar) => {
    if (!m) { doc.texto('—', col, yf, { tam: 8, color: GRIS }); return }
    doc.texto(valorMedicion(t, m), col, yf, { tam: 8.5, negrita: destacar, color: destacar ? AZUL : TINTA })
    doc.texto(fechaCorta(m.fecha), col, yf + 8, { tam: 6.5, color: GRIS })
  }
  for (const t of tests) {
    const { texto, tono } = evolucionDelTestAnual(t)
    doc.texto(recortar(nombreDelTest(t), cols[1] - x - 8, 8), x, yf, { tam: 8, negrita: true, color: TINTA })
    doc.texto(t.mediciones === 1 ? '1 medición' : `${t.mediciones} mediciones`, x, yf + 8, { tam: 6.5, color: GRIS })
    celda(t, t.mediciones > 1 ? t.primera : null, cols[1], false)
    celda(t, t.ultima, cols[2], true)
    if (t.mejor) {
      celda(t, t.mejor, cols[3], false)
    } else {
      doc.texto('—', cols[3], yf, { tam: 8, color: GRIS })
    }
    const color = tono === 'bien' ? VERDE : tono === 'ojo' ? AMBAR : GRIS
    doc.texto(texto, x + ancho, yf, { tam: 8, negrita: true, color, alinear: 'der' })
    yf += 19
    doc.linea(x, yf - 5, x + ancho, yf - 5, LINEA_SUAVE, 0.5)
  }
  return yf - 5
}

// "14/9" — la fecha viene 'YYYY-MM-DD'
function fechaCorta(fecha) {
  const [, m, d] = fecha.split('-').map(Number)
  return `${d}/${m}`
}

