// app/api/admin/cronica-partido-manual/route.ts
import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { procesarCronicaPartido } from '@/app/lib/procesar-cronica-partido'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(request: Request) {
  try {
    const { partido_id } = await request.json()

    if (!partido_id) {
      return NextResponse.json({ error: 'Falta partido_id' }, { status: 400 })
    }

    // Resetear el flag para permitir reenvío
    await supabaseAdmin
      .from('partidos')
      .update({ cronica_previa_enviada: false })
      .eq('id', partido_id)

    const resultado = await procesarCronicaPartido(supabaseAdmin, partido_id)

    return NextResponse.json(resultado)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error desconocido' }, { status: 500 })
  }
}