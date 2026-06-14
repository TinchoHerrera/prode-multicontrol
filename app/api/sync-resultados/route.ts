import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { notificarResultadoPartido } from '@/app/lib/notificaciones'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const FOOTBALL_DATA_API = 'https://api.football-data.org/v4/competitions/2000/matches'

export async function GET() {
  try {
    // 1. Verificar que el modo sea 'api' antes de sincronizar
    const { data: config } = await supabaseAdmin
      .from('configuracion')
      .select('valor')
      .eq('clave', 'modo_resultados')
      .single()

    if (config?.valor !== 'api') {
      return NextResponse.json({
        ok: false,
        mensaje: 'El modo de resultados está en MANUAL. Cambialo a API para sincronizar.',
        modo_actual: config?.valor || 'desconocido',
      })
    }

    // 2. Traer partidos desde Football-Data.org
    const respApi = await fetch(FOOTBALL_DATA_API, {
      headers: { 'X-Auth-Token': process.env.FOOTBALL_DATA_API_KEY! },
    })

    if (!respApi.ok) {
      return NextResponse.json(
        { error: `Football-Data respondió ${respApi.status}` },
        { status: 502 }
      )
    }

    const dataApi = await respApi.json()
    const matchesApi = dataApi.matches || []

    // 3. Traer los partidos de tu base que tienen football_data_id
    const { data: partidos, error: errPartidos } = await supabaseAdmin
      .from('partidos')
      .select('id, football_data_id, goles_local, goles_visitante, estado, notificado_telegram')
      .not('football_data_id', 'is', null)

    if (errPartidos || !partidos) {
      return NextResponse.json({ error: 'No se pudieron leer partidos' }, { status: 500 })
    }

    // Mapa: football_data_id -> partido de tu base
    const fdIdToPartido = new Map<number, typeof partidos[0]>()
    partidos.forEach((p) => fdIdToPartido.set(p.football_data_id, p))

    // 4. Recorrer partidos de la API y actualizar los finalizados
    const resultado = {
      actualizados: 0,
      sin_cambios: 0,
      no_finalizados: 0,
      detalle: [] as { partido_id: number; marcador: string }[],
    }

    for (const m of matchesApi) {
      // Solo procesar partidos finalizados
      if (m.status !== 'FINISHED') {
        resultado.no_finalizados++
        continue
      }

      const partido = fdIdToPartido.get(m.id)
      if (!partido) continue // partido no mapeado (eliminatorias por ahora)

      const golesLocal = m.score?.fullTime?.home
      const golesVisitante = m.score?.fullTime?.away

      if (golesLocal === null || golesVisitante === null) continue

      // Si ya está finalizado con los mismos goles, no hacer nada
      if (
        partido.estado === 'finalizado' &&
        partido.goles_local === golesLocal &&
        partido.goles_visitante === golesVisitante
      ) {
        resultado.sin_cambios++
        continue
      }

      // Actualizar el partido (esto dispara el trigger de scoring)
      const { error: errUpdate } = await supabaseAdmin
        .from('partidos')
        .update({
          goles_local: golesLocal,
          goles_visitante: golesVisitante,
          estado: 'finalizado',
          fuente_resultado: 'api',
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', partido.id)

      if (errUpdate) continue

      resultado.actualizados++
      resultado.detalle.push({
        partido_id: partido.id,
        marcador: `${golesLocal}-${golesVisitante}`,
      })

      // --- Notificación a Telegram (solo si no se notificó antes) ---
      if (!partido.notificado_telegram) {
        const notificado = await notificarResultadoPartido(supabaseAdmin, partido.id)
        if (notificado) {
          await supabaseAdmin
            .from('partidos')
            .update({ notificado_telegram: true })
            .eq('id', partido.id)
        }
      }
    }

    return NextResponse.json({
      ok: true,
      actualizados: resultado.actualizados,
      sin_cambios: resultado.sin_cambios,
      no_finalizados: resultado.no_finalizados,
      detalle: resultado.detalle,
      timestamp: new Date().toISOString(),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error desconocido' }, { status: 500 })
  }
}