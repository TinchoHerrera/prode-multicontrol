// app/api/cron/cronicas-previas/route.ts
import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { procesarCronicaPartido } from '@/app/lib/procesar-cronica-partido'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const ahora = new Date()
    // fecha_hora en DB está en hora Argentina (UTC-3), no en UTC.
    // Compensamos: sumamos 3hs para que la comparación sea correcta.
    const offsetMs = 3 * 60 * 60 * 1000
    const desde = new Date(ahora.getTime() + 45 * 60 * 1000 + offsetMs)
    const hasta = new Date(ahora.getTime() + 75 * 60 * 1000 + offsetMs)

    const { data: partidos, error } = await supabaseAdmin
      .from('partidos')
      .select('id, fecha_hora')
      .eq('cronica_previa_enviada', false)
      .eq('estado', 'programado')
      .gte('fecha_hora', desde.toISOString())
      .lte('fecha_hora', hasta.toISOString())

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    if (!partidos || partidos.length === 0) {
      return NextResponse.json({ ok: true, mensaje: 'No hay partidos en la ventana de 1hs.', procesados: 0 })
    }

    const resultados = []
    for (const partido of partidos) {
      const resultado = await procesarCronicaPartido(supabaseAdmin, partido.id)
      resultados.push({ id: partido.id, ...resultado })
    }

    return NextResponse.json({ ok: true, procesados: partidos.length, resultados })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error desconocido' }, { status: 500 })
  }
}