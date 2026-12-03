import type { H3Event } from 'h3'

export function emailConfigured(event: H3Event) {
  const config = useRuntimeConfig(event)
  return !!(config.resendApiKey && config.emailFrom)
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => entities[c]!)

interface Mail {
  to: string
  subject: string
  heading: string
  lines: string[]
  action: { label: string; url: string }
  idempotencyKey?: string
}

/** Sends through Resend's HTTP API. Resolves to false when email is off or delivery fails. */
export async function sendEmail(event: H3Event, mail: Mail) {
  if (!emailConfigured(event)) return false
  const config = useRuntimeConfig(event)
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;color:#1c1e20"><h2 style="font-size:18px">${escapeHtml(mail.heading)}</h2>${mail.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(mail.action.url)}" style="display:inline-block;background:#17705f;color:#fff;padding:9px 14px;border-radius:8px;text-decoration:none">${escapeHtml(mail.action.label)}</a></p><p style="color:#747b80;font-size:12px">StackBoard</p></div>`
  try {
    await $fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        ...(mail.idempotencyKey && { 'Idempotency-Key': mail.idempotencyKey }),
      },
      body: {
        from: config.emailFrom,
        to: mail.to,
        subject: mail.subject,
        html,
        text: [mail.heading, ...mail.lines, mail.action.url].join('\n\n'),
      },
      timeout: 8000,
    })
    return true
  } catch {
    // The response may echo recipient details, so only the fact of failure is logged.
    console.error('Email delivery failed')
    return false
  }
}

/** Links in email must come from configuration, never from a request header an attacker controls. */
export function appUrl(event: H3Event) {
  const configured = String(useRuntimeConfig(event).public.appUrl ?? '').replace(/\/+$/, '')
  if (configured) return configured
  if (import.meta.dev) return getRequestURL(event).origin
  throw createError({ statusCode: 500, statusMessage: 'NUXT_PUBLIC_APP_URL is not set on the server' })
}
