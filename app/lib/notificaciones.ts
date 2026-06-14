// app/lib/notificaciones.ts
// Arma y envía las notificaciones de resultados al grupo de Telegram.

import { SupabaseClient } from '@supabase/supabase-js'
import { enviarMensajeTelegram } from './telegram'
/**
 * Convierte un código ISO de país de 2 letras (ej. "mx") en su emoji
 * de bandera (ej. 🇲🇽). Si el código es inválido, devuelve string vacío.
 */
function codigoIsoAEmoji(iso: string | null | undefined): string {
  if (!iso || iso.length !== 2) return ''
  const base = 0x1f1e6 // Regional Indicator Symbol "A"
  const chars = iso
    .toUpperCase()
    .split('')
    .map((c) => String.fromCodePoint(base + (c.charCodeAt(0) - 65)))
  return chars.join('')
}

/**
 * Notifica el resultado de un partido finalizado al grupo de Telegram.
 * Recibe el cliente admin de Supabase (el mismo del route) y el id del partido.
 *
 * Devuelve true si la notificación se envió correctamente.
 * Si algo falla, loguea y devuelve false (no rompe el sync).
 */
export async function notificarResultadoPartido(
  supabaseAdmin: SupabaseClient,
  partidoId: number
): Promise<boolean> {
  // 1. Traer el partido con los datos de ambos equipos (JOIN por FK)
  const { data: partido, error } = await supabaseAdmin
    .from('partidos')
    .select(`
      id,
      goles_local,
      goles_visitante,
      fase,
      local:equipo_local_id ( nombre, bandera_emoji ),
      visitante:equipo_visitante_id ( nombre, bandera_emoji )
    `)
    .eq('id', partidoId)
    .single()

  if (error || !partido) {
    console.error(`[notif] No se pudo leer el partido ${partidoId}:`, error)
    return false
  }

  // Supabase devuelve las relaciones; las normalizamos a objeto
  const local: any = Array.isArray(partido.local) ? partido.local[0] : partido.local
  const visitante: any = Array.isArray(partido.visitante)
    ? partido.visitante[0]
    : partido.visitante

  if (!local || !visitante) {
    console.error(`[notif] Faltan equipos en el partido ${partidoId}`)
    return false
  }

  // 2. Armar el mensaje (estilo "cartel", sin banderas)
  const golesLocal = partido.goles_local ?? 0
  const golesVisitante = partido.goles_visitante ?? 0

  const texto =
    `⚽━━━━━━━━━━━━━⚽\n` +
    `       🏆 <b>RESULTADO</b> 🏆\n\n` +
    `   <b>${local.nombre}  ${golesLocal} - ${golesVisitante}  ${visitante.nombre}</b>\n\n` +
    `⚽━━━━━━━━━━━━━⚽`

  // 3. Enviar
  return await enviarMensajeTelegram(texto)
}