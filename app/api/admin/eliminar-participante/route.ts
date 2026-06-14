import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

// Cliente admin (service role) - puede saltarse RLS y borrar de auth.users
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(request: Request) {
  try {
    // 1. Leer el body: a quién se quiere eliminar
    const body = await request.json()
    const usuarioAEliminar: string | undefined = body?.usuario_id

    if (!usuarioAEliminar) {
      return NextResponse.json(
        { ok: false, error: 'Falta el usuario_id a eliminar.' },
        { status: 400 }
      )
    }

    // 2. Verificar que QUIEN PIDE el borrado es admin.
    //    El token de sesión viene en el header Authorization.
    const authHeader = request.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()

    if (!token) {
      return NextResponse.json(
        { ok: false, error: 'No autenticado.' },
        { status: 401 }
      )
    }

    // Resolver quién es el usuario dueño de ese token
    const { data: userData, error: errUser } = await supabaseAdmin.auth.getUser(token)
    if (errUser || !userData?.user) {
      return NextResponse.json(
        { ok: false, error: 'Sesión inválida.' },
        { status: 401 }
      )
    }
    const solicitanteId = userData.user.id

    // Confirmar en la tabla usuarios que el solicitante es admin
    const { data: solicitante, error: errSolic } = await supabaseAdmin
      .from('usuarios')
      .select('id, es_admin')
      .eq('id', solicitanteId)
      .single()

    if (errSolic || !solicitante?.es_admin) {
      return NextResponse.json(
        { ok: false, error: 'No tenés permisos para eliminar participantes.' },
        { status: 403 }
      )
    }

    // 3. Evitar que el admin se borre a sí mismo (seguridad extra)
    if (solicitanteId === usuarioAEliminar) {
      return NextResponse.json(
        { ok: false, error: 'No podés eliminarte a vos mismo.' },
        { status: 400 }
      )
    }

    // 4. Liberar/borrar el código de invitación que usó (opción B: borrarlo)
    //    Buscamos el código que tenga usado_por = usuarioAEliminar
    await supabaseAdmin
      .from('codigos_invitacion')
      .delete()
      .eq('usado_por', usuarioAEliminar)

    // 5. Borrar el usuario de auth.users.
    //    Esto dispara el CASCADE: usuarios -> pagos, predicciones_partidos,
    //    predicciones_grupos, registros_pronosticos, puntajes_partidos, puntajes_grupos
    const { error: errDelete } = await supabaseAdmin.auth.admin.deleteUser(usuarioAEliminar)

    if (errDelete) {
      return NextResponse.json(
        { ok: false, error: `No se pudo eliminar: ${errDelete.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      ok: true,
      mensaje: 'Participante eliminado por completo.',
      usuario_id: usuarioAEliminar,
    })
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || 'Error desconocido' },
      { status: 500 }
    )
  }
}