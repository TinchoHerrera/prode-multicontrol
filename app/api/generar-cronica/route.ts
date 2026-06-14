// app/api/generar-cronica/route.ts
// Genera y envía la crónica con humor sobre la tabla del prode.
// Calcula ranking -> compara con posicion_anterior -> Groq -> Telegram -> guarda posiciones.

import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { calcularRanking } from '@/app/lib/ranking'
import { generarCronica, DatoCronica } from '@/app/lib/cronica'
import { enviarMensajeTelegram } from '@/app/lib/telegram'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST() {
  try {
    // 1. Calcular el ranking actual
    const ranking = await calcularRanking(supabaseAdmin)

    if (ranking.length === 0) {
      return NextResponse.json(
        { ok: false, mensaje: 'No hay participantes para rankear.' },
        { status: 400 }
      )
    }

    // 2. Traer las posiciones anteriores guardadas
    const { data: usuariosPos } = await supabaseAdmin
      .from('usuarios')
      .select('id, posicion_anterior')

    const posAnteriorPorId = new Map<string, number | null>()
    ;(usuariosPos || []).forEach((u) => {
      posAnteriorPorId.set(u.id, u.posicion_anterior)
    })

    // 3. Armar los datos para la crónica (apodo + posición + movimiento)
    const datos: DatoCronica[] = ranking.map((fila) => ({
      apodo: fila.apodo,
      posicion: fila.posicion,
      posicion_anterior: posAnteriorPorId.get(fila.usuario_id) ?? null,
      puntos_total: fila.puntos_total,
      partidos_acertados: fila.partidos_acertados,
    }))

    // 4. Generar la crónica con Groq
    const cronica = await generarCronica(datos)

    // 5. Armar la tabla en texto (siempre se manda, falle o no Groq)
    const lineasTabla = ranking
      .map((f) => {
        const medalla =
          f.posicion === 1 ? '🥇' : f.posicion === 2 ? '🥈' : f.posicion === 3 ? '🥉' : `${f.posicion}°`
        return `${medalla} <b>${f.apodo}</b> — ${f.puntos_total} pts`
      })
      .join('\n')

    // 6. Componer el mensaje final
    let mensaje =
      `📊━━━━━━━━━━━━━📊\n` +
      `     🏆 <b>TABLA DEL PRODE</b> 🏆\n` +
      `📊━━━━━━━━━━━━━📊\n\n` +
      `${lineasTabla}\n\n`

    if (cronica) {
      mensaje += `━━━━━━━━━━━━━━━\n📰 <b>LA CRÓNICA</b>\n\n${cronica}`
    } else {
      mensaje += `<i>(La crónica no se pudo generar esta vez, pero la tabla manda.)</i>`
    }

    // 7. Enviar a Telegram
    const enviado = await enviarMensajeTelegram(mensaje)

    if (!enviado) {
      return NextResponse.json(
        { ok: false, mensaje: 'No se pudo enviar el mensaje a Telegram.' },
        { status: 502 }
      )
    }

    // 8. Guardar las posiciones actuales como "anteriores" para la próxima vez
    for (const fila of ranking) {
      await supabaseAdmin
        .from('usuarios')
        .update({ posicion_anterior: fila.posicion })
        .eq('id', fila.usuario_id)
    }

    return NextResponse.json({
      ok: true,
      cronica_generada: !!cronica,
      participantes: ranking.length,
      mensaje: 'Crónica enviada al grupo.',
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Error desconocido' },
      { status: 500 }
    )
  }
}