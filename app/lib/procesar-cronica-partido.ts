// app/lib/procesar-cronica-partido.ts
import { SupabaseClient } from '@supabase/supabase-js'
import { generarCronicaPartido, DatoCronicaPartido } from './cronica-partido'
import { enviarMensajeTelegram } from './telegram'

interface EquipoData {
  nombre: string
  bandera_emoji: string
}

function isoAEmoji(codigo: string): string {
  if (!codigo || codigo.length !== 2) return ''
  return codigo
    .toUpperCase()
    .split('')
    .map((c) => String.fromCodePoint(c.charCodeAt(0) + 127397))
    .join('')
}

export async function procesarCronicaPartido(
  supabase: SupabaseClient,
  partidoId: number
): Promise<{ ok: boolean; mensaje: string }> {

  const { data: partido, error: errorPartido } = await supabase
    .from('partidos')
    .select('id, numero, fecha_hora, cronica_previa_enviada, equipo_local_id, equipo_visitante_id')
    .eq('id', partidoId)
    .single()

  if (errorPartido || !partido) {
    return { ok: false, mensaje: `Partido ${partidoId} no encontrado.` }
  }

  if (partido.cronica_previa_enviada) {
    return { ok: false, mensaje: `El partido ${partidoId} ya tiene crónica previa enviada.` }
  }

  const { data: equipoLocal } = await supabase
    .from('equipos')
    .select('nombre, bandera_emoji')
    .eq('id', partido.equipo_local_id)
    .single()

  const { data: equipoVisitante } = await supabase
    .from('equipos')
    .select('nombre, bandera_emoji')
    .eq('id', partido.equipo_visitante_id)
    .single()

  if (!equipoLocal || !equipoVisitante) {
    return { ok: false, mensaje: `No se encontraron los equipos del partido ${partidoId}.` }
  }

  const local = equipoLocal as EquipoData
  const visitante = equipoVisitante as EquipoData

  const { data: predicciones, error: errorPred } = await supabase
    .from('predicciones_partidos')
    .select('goles_local, goles_visitante, usuario_id')
    .eq('partido_id', partidoId)

  if (errorPred || !predicciones || predicciones.length === 0) {
    return { ok: false, mensaje: `No hay pronósticos cargados para el partido ${partidoId}.` }
  }

  // Traer usuarios
  const userIds = predicciones.map((p: any) => p.usuario_id)
  const { data: usuarios } = await supabase
    .from('usuarios')
    .select('id, nombre')
    .in('id', userIds)

  const nombrePorId = new Map<string, string>()
  ;(usuarios || []).forEach((u: any) => nombrePorId.set(u.id, u.nombre))

  // Traer apodos de la DB
  const { data: apodosDB } = await supabase
    .from('apodos_participantes')
    .select('usuario_id, apodo')
    .in('usuario_id', userIds)

  const apodosPorUsuario = new Map<string, string[]>()
  ;(apodosDB || []).forEach((a: any) => {
    if (!apodosPorUsuario.has(a.usuario_id)) {
      apodosPorUsuario.set(a.usuario_id, [])
    }
    apodosPorUsuario.get(a.usuario_id)!.push(a.apodo)
  })

  const banderaLocal = isoAEmoji(local.bandera_emoji)
  const banderaVisitante = isoAEmoji(visitante.bandera_emoji)

  const datos: DatoCronicaPartido = {
    equipo_local: local.nombre,
    equipo_visitante: visitante.nombre,
    bandera_local: banderaLocal,
    bandera_visitante: banderaVisitante,
    pronosticos: predicciones.map((p: any) => {
      const nombre = nombrePorId.get(p.usuario_id) ?? 'Anónimo'
      const apodos = apodosPorUsuario.get(p.usuario_id) || [nombre]
      return {
        apodo: nombre,
        apodos_alternativos: apodos,
        goles_local: p.goles_local,
        goles_visitante: p.goles_visitante,
      }
    }),
  }

  const cronica = await generarCronicaPartido(datos)

  let mensaje =
    `⚽━━━━━━━━━━━━━⚽\n` +
    `  ${banderaLocal} <b>${local.nombre.toUpperCase()} vs ${visitante.nombre.toUpperCase()}</b> ${banderaVisitante}\n` +
    `⚽━━━━━━━━━━━━━⚽\n\n` +
    `📋 <b>LOS PRONÓSTICOS</b>\n\n`

  datos.pronosticos.forEach((p: any) => {
    const apodoMostrar = p.apodos_alternativos[0] || p.apodo
    mensaje += `• <b>${apodoMostrar}</b>: ${p.goles_local}-${p.goles_visitante}\n`
  })

  if (cronica) {
    mensaje += `\n━━━━━━━━━━━━━━━\n📰 <b>LA PREVIA</b>\n\n${cronica}`
  } else {
    mensaje += `\n<i>(La crónica previa no se pudo generar, pero ahí están los pronósticos.)</i>`
  }

  const enviado = await enviarMensajeTelegram(mensaje)

  if (!enviado) {
    return { ok: false, mensaje: 'No se pudo enviar el mensaje a Telegram.' }
  }

  await supabase
    .from('partidos')
    .update({ cronica_previa_enviada: true })
    .eq('id', partidoId)

  return {
    ok: true,
    mensaje: `Crónica previa enviada para ${local.nombre} vs ${visitante.nombre}.`,
  }
}