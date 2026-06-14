// app/lib/telegram.ts
// Helper para enviar mensajes al grupo de Telegram del Prode.

/**
 * Envía un mensaje de texto al grupo de Telegram.
 * Nunca lanza excepción: si falla, devuelve false y loguea el error,
 * para no romper el flujo del sync de resultados.
 */
export async function enviarMensajeTelegram(texto: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID

  if (!token || !chatId) {
    console.error('[telegram] Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID')
    return false
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: texto,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    })

    if (!resp.ok) {
      const errorBody = await resp.text()
      console.error(`[telegram] Error ${resp.status}: ${errorBody}`)
      return false
    }

    return true
  } catch (err) {
    console.error('[telegram] Excepción al enviar:', err)
    return false
  }
}