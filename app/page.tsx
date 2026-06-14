'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from './lib/supabase'

export default function Home() {
  const router = useRouter()

  useEffect(() => {
    const redirigir = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        router.replace('/dashboard')
      } else {
        router.replace('/login')
      }
    }
    redirigir()
  }, [router])

  return (
    <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
      <div className="text-center">
        <p className="text-sm tracking-[0.3em] text-yellow-500 mb-2">★ PRODE WORLD CUP ★</p>
        <h1 className="text-5xl font-medium tracking-wider">MULTICONTROL</h1>
        <p className="text-xs text-yellow-500 opacity-70 tracking-[0.2em] mt-2">EDICIÓN 2026</p>
        <p className="mt-12 text-zinc-400 text-sm">Cargando...</p>
      </div>
    </main>
  )
}