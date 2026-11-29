import type { Bindings } from '../env.js'

const TO = 'info@masomonow.com'
// Automated sender: confirmations to students and alerts to the team both come from here
const FROM = 'Masomo Now <no-reply@masomonow.com>'
// Same number as PRIMARY_WHATSAPP in src/lib/contact.ts
const WHATSAPP_URL = 'https://wa.me/250793412612'

export type Lang = 'en' | 'fr'

type EmailEnv = Pick<Bindings, 'RESEND_API_KEY'>

// Resend's REST API via fetch. No API key → emails are skipped.
async function send(env: EmailEnv, message: { to: string; subject: string; html: string }) {
  if (!env.RESEND_API_KEY) return
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, ...message }),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// Form input goes into HTML emails, so escape it
const esc = (v: string | null | undefined) =>
  (v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

const tag = (lang: Lang) => (lang === 'fr' ? '[FR]' : '[EN]')

const link = (href: string, text: string) => `<a href="${href}" style="color:#2563eb">${text}</a>`
const waLink = (text: string) => link(WHATSAPP_URL, text)

const EAT = 'Africa/Nairobi'
const CAT = 'Africa/Kigali'

function fmtTime(d: Date, lang: Lang, timeZone: string) {
  return d.toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'en-US', { hour: 'numeric', minute: '2-digit', timeZone })
}
function fmtDate(d: Date, lang: Lang, timeZone: string, style: 'full' | 'long') {
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { dateStyle: style, timeZone })
}

// "Monday, December 7, 2026 at 2:00 PM EAT (Nairobi) / 1:00 PM CAT (Kigali)"
// "lundi 7 décembre 2026 à 13:00 CAT (Kigali) / 14:00 EAT (Nairobi)"
function bothZones(d: Date, lang: Lang) {
  if (lang === 'fr') {
    return `${fmtDate(d, 'fr', CAT, 'full')} à ${fmtTime(d, 'fr', CAT)} CAT (Kigali) / ${fmtTime(d, 'fr', EAT)} EAT (Nairobi)`
  }
  return `${fmtDate(d, 'en', EAT, 'full')} at ${fmtTime(d, 'en', EAT)} EAT (Nairobi) / ${fmtTime(d, 'en', CAT)} CAT (Kigali)`
}

// Pathway Finder answers are stored in English; show them in French in French emails
const FR_FIELD: Record<string, string> = {
  'Technical / Trades': 'Techniques / Métiers',
  'Business & Management': 'Commerce et gestion',
  'University / Academic': 'Université / Études académiques',
  'Not sure yet': 'Pas encore décidé',
}
const FR_TIMELINE: Record<string, string> = {
  'As soon as possible': 'Dès que possible',
  'Within the next year': 'Dans l’année à venir',
  'Just exploring': 'Je me renseigne',
}

// ── Layout ───────────────────────────────────────────────────────────────────

const P = 'color:#374151;font-size:14px;line-height:1.6'

function layout(heading: string, body: string, footer = 'Masomo Now · masomonow.com') {
  return `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
        <div style="background:#0B2545;padding:20px 24px;border-radius:8px 8px 0 0">
          <span style="color:#F5C842;font-weight:800;font-size:14px;letter-spacing:1px">MASOMO NOW</span>
          <p style="color:white;margin:6px 0 0;font-size:18px;font-weight:600">${heading}</p>
        </div>
        <div style="border:1px solid #e5e7eb;border-top:none;padding:24px;border-radius:0 0 8px 8px">
          ${body}
        </div>
        <p style="color:#9ca3af;font-size:12px;margin-top:16px;text-align:center">${footer}</p>
      </div>
    `
}

function studentEmail(lang: Lang, heading: string, body: string) {
  const signOff = lang === 'fr' ? 'Cordialement,<br/>L’équipe Masomo Now' : 'Warm regards,<br/>The Masomo Now team'
  const noReply = lang === 'fr'
    ? `Ceci est un message automatique envoyé depuis masomonow.com — merci de ne pas y répondre. Pour toute question, écrivez à ${link('mailto:info@masomonow.com', 'info@masomonow.com')} ou ${waLink('contactez-nous sur WhatsApp')}.`
    : `This is an automated message from masomonow.com — please do not reply. For questions, write to ${link('mailto:info@masomonow.com', 'info@masomonow.com')} or ${waLink('reach us on WhatsApp')}.`
  return layout(heading, `
          ${body}
          <p style="${P}">${signOff}</p>
          <p style="color:#9ca3af;font-size:12px;border-top:1px solid #f3f4f6;padding-top:12px;margin-top:20px">${noReply}</p>`)
}

const bullets = (items: string[]) =>
  `<ul style="${P};padding-left:20px;margin:12px 0">${items.map((i) => `<li style="margin:6px 0">${i}</li>`).join('')}</ul>`
const numbered = (items: string[]) =>
  `<ol style="${P};padding-left:20px;margin:12px 0">${items.map((i) => `<li style="margin:6px 0">${i}</li>`).join('')}</ol>`

function teamRows(rows: Array<[string, string | null | undefined, boolean?]>) {
  return `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows
    .map(([label, value, strong], i) => {
      const border = i === 0 ? '' : 'border-top:1px solid #f3f4f6;'
      const style = strong ? 'font-weight:600;color:#0B2545' : 'color:#374151'
      return `<tr><td style="padding:8px 0;color:#6b7280;width:150px;vertical-align:top;${border}">${label}</td><td style="padding:8px 0;${border}${style}">${value || '—'}</td></tr>`
    })
    .join('')}</table>`
}

const dashboardButton = `
          <div style="margin-top:20px">
            <a href="https://masomonow.com/admin/leads" style="background:#0B2545;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600">
              View in Dashboard →
            </a>
          </div>`

const TEAM_FOOTER = 'Masomo Now · info@masomonow.com'

// ── Student emails ───────────────────────────────────────────────────────────

// 1. After the inquiry form
export async function sendInquiryConfirmationEmail(env: EmailEnv, lang: Lang, lead: {
  name: string
  email: string
  destinationInterest: string
}) {
  const name = esc(firstName(lead.name))
  const dest = esc(lead.destinationInterest)

  if (lang === 'fr') {
    await send(env, {
      to: lead.email,
      subject: `Nous avons bien reçu votre demande pour ${lead.destinationInterest} — Masomo Now`,
      html: studentEmail('fr', 'Votre demande est entre de bonnes mains', `
          <p style="${P}">Bonjour ${name},</p>
          <p style="${P}">Merci d’avoir contacté Masomo Now. Nous confirmons la réception de votre demande concernant vos projets d’études vers ${dest}. Un conseiller spécialisé examine actuellement votre profil.</p>
          <p style="${P};font-weight:600;color:#0B2545;margin-bottom:0">Les prochaines étapes :</p>
          ${bullets([
            '<strong>Analyse de votre profil :</strong> Un conseiller étudie votre message et vos objectifs académiques.',
            '<strong>Prise de contact personnalisée :</strong> Nous vous répondrons sous 1 jour ouvrable avec des recommandations adaptées sur les admissions, les frais de scolarité et les démarches de visa.',
          ])}
          <p style="${P}">Si vous avez une question urgente ou souhaitez partager vos relevés de notes dès maintenant, ${waLink('contactez-nous directement sur WhatsApp')}.</p>`),
    })
    return
  }

  await send(env, {
    to: lead.email,
    subject: `We received your ${lead.destinationInterest} study inquiry — Masomo Now`,
    html: studentEmail('en', 'Your inquiry is in good hands', `
          <p style="${P}">Hi ${name},</p>
          <p style="${P}">Thank you for reaching out to Masomo Now. We have received your inquiry regarding studying in ${dest}, and a dedicated education counselor has been assigned to review your profile.</p>
          <p style="${P};font-weight:600;color:#0B2545;margin-bottom:0">What happens next:</p>
          ${bullets([
            '<strong>Profile Review:</strong> A counselor is reviewing your message and study goals.',
            '<strong>Personal Follow-Up:</strong> Expect a message or call from us within 1 business day with tailored advice on admissions, tuition budgets, and visa pathways.',
          ])}
          <p style="${P}">If you have an urgent question or want to share your academic transcripts early, ${waLink('message us on WhatsApp')} or ${link('mailto:info@masomonow.com', 'email us directly')}.</p>`),
  })
}

// 2. After the Pathway Finder
export async function sendPathwayConfirmationEmail(env: EmailEnv, lang: Lang, submission: {
  name: string
  email: string
  destinationInterest: string
  fieldOfInterest: string
  timeline: string
  matches: string[]
}) {
  const name = esc(firstName(submission.name))
  const dest = esc(submission.destinationInterest)
  const matches = esc(submission.matches.length > 0 ? submission.matches.join(', ') : submission.destinationInterest)

  if (lang === 'fr') {
    await send(env, {
      to: submission.email,
      subject: `Vos résultats Pathway Finder pour ${submission.destinationInterest} — Masomo Now`,
      html: studentEmail('fr', 'Votre parcours d’études personnalisé est prêt', `
          <p style="${P}">Bonjour ${name},</p>
          <p style="${P}">Merci d’avoir complété le Pathway Finder de Masomo Now. Voici le récapitulatif des résultats correspondant à votre profil, votre budget et votre calendrier :</p>
          ${bullets([
            `<strong>Destination souhaitée :</strong> ${dest}`,
            `<strong>Domaine d’études :</strong> ${esc(FR_FIELD[submission.fieldOfInterest] ?? submission.fieldOfInterest)}`,
            `<strong>Rentrée visée :</strong> ${esc(FR_TIMELINE[submission.timeline] ?? submission.timeline)}`,
            `<strong>Établissements / Parcours recommandés :</strong> ${matches}`,
          ])}
          <p style="${P}">Un conseiller en admission vérifie actuellement les conditions d’éligibilité et les options financières pour ces établissements. Nous vous contacterons sous 1 jour ouvrable pour planifier vos démarches.</p>
          <p style="${P}">Vous souhaitez discuter de ces résultats dès maintenant ? ${waLink('Contactez notre équipe sur WhatsApp')}.</p>`),
    })
    return
  }

  await send(env, {
    to: submission.email,
    subject: `Your ${submission.destinationInterest} Pathway Finder results — Masomo Now`,
    html: studentEmail('en', 'Your personalized study pathway is ready', `
          <p style="${P}">Hi ${name},</p>
          <p style="${P}">Thank you for completing the Masomo Now Pathway Finder. Based on your academic goals, budget, and timeline, here is a copy of your matched profile:</p>
          ${bullets([
            `<strong>Preferred Destination:</strong> ${dest}`,
            `<strong>Field of Study:</strong> ${esc(submission.fieldOfInterest)}`,
            `<strong>Target Intake:</strong> ${esc(submission.timeline)}`,
            `<strong>Matched Pathway / Institutions:</strong> ${matches}`,
          ])}
          <p style="${P}">One of our admissions counselors is reviewing your 6 quiz responses to verify entry requirements and tuition or scholarship options for these institutions. We will contact you within 1 business day to walk you through your next steps.</p>
          <p style="${P}">Want to discuss your matches right away? ${waLink('Reach out to our counseling desk on WhatsApp')}.</p>`),
  })
}

// 3. After booking a consultation
export async function sendAppointmentConfirmationEmail(env: EmailEnv, lang: Lang, appointment: {
  name: string
  email: string
  phone: string
  destinationInterest: string
  scheduledAt: Date
}) {
  const name = esc(firstName(appointment.name))
  const when = bothZones(appointment.scheduledAt, lang)

  if (lang === 'fr') {
    await send(env, {
      to: appointment.email,
      subject: `Confirmé : Votre consultation Masomo Now du ${fmtDate(appointment.scheduledAt, 'fr', CAT, 'long')}`,
      html: studentEmail('fr', 'Votre consultation gratuite est confirmée', `
          <p style="${P}">Bonjour ${name},</p>
          <p style="${P}">Votre entretien individuel avec un conseiller Masomo Now est officiellement réservé. Voici les détails de votre rendez-vous :</p>
          ${bullets([
            `<strong>Date et heure :</strong> ${when}`,
            `<strong>Destination ciblée :</strong> ${esc(appointment.destinationInterest)}`,
            `<strong>Numéro appelé :</strong> ${esc(appointment.phone)}`,
          ])}
          <p style="${P};font-weight:600;color:#0B2545;margin-bottom:0">Comment bien préparer cet appel de 20 minutes :</p>
          ${numbered([
            'Gardez vos relevés de notes à portée de main (Baccalauréat, diplômes ou bulletins récents).',
            'Estimez votre budget annuel (scolarité et frais de subsistance).',
            'Invitez un parent ou un garant à participer à l’appel s’il finance votre projet d’études.',
          ])}
          <p style="${P}">Notre conseiller vous appellera à l’heure prévue. En cas d’empêchement, merci de nous prévenir au moins 2 heures à l’avance.</p>`),
    })
    return
  }

  await send(env, {
    to: appointment.email,
    subject: `Confirmed: Your Masomo Now consultation on ${fmtDate(appointment.scheduledAt, 'en', EAT, 'long')}`,
    html: studentEmail('en', 'Your free consultation is confirmed', `
          <p style="${P}">Hi ${name},</p>
          <p style="${P}">Your 1-on-1 study abroad consultation with Masomo Now is officially booked. Here are your details:</p>
          ${bullets([
            `<strong>Date &amp; Time:</strong> ${when}`,
            `<strong>Destination:</strong> ${esc(appointment.destinationInterest)}`,
            `<strong>Phone Number We Will Call:</strong> ${esc(appointment.phone)}`,
          ])}
          <p style="${P};font-weight:600;color:#0B2545;margin-bottom:0">How to prepare for your 20-minute call:</p>
          ${numbered([
            'Have your academic results handy (high school certificate/KCSE/diploma or university transcripts).',
            'Know your estimated annual tuition &amp; living budget (or if you are seeking partial scholarships).',
            'Invite a parent or sponsor to join the call if they are helping fund your studies.',
          ])}
          <p style="${P}">One of our counselors will call you at the number you provided around this time. If you need to reschedule, reach out at least 2 hours beforehand.</p>`),
  })
}

// ── Team alerts (info@masomonow.com) ─────────────────────────────────────────

export async function sendNewLeadEmail(env: EmailEnv, lang: Lang, lead: {
  name: string
  email: string
  phone: string
  country?: string | null
  destinationInterest: string
  message?: string | null
}) {
  await send(env, {
    to: TO,
    subject: `New inquiry ${tag(lang)} from ${lead.name}`,
    html: layout('New Student Inquiry', `
          ${teamRows([
            ['Name', esc(lead.name), true],
            ['Email', link(`mailto:${esc(lead.email)}`, esc(lead.email))],
            ['Phone', esc(lead.phone)],
            ['Country', esc(lead.country)],
            ['Destination', esc(lead.destinationInterest), true],
            ['Language', lang === 'fr' ? 'French' : 'English'],
            ...(lead.message ? [['Message', esc(lead.message)] as [string, string]] : []),
          ])}
          ${dashboardButton}`, TEAM_FOOTER),
  })
}

export async function sendNewPathwayResultEmail(env: EmailEnv, lang: Lang, lead: {
  name: string
  email: string
  phone: string
  country?: string | null
  destinationInterest: string
  matches: string[]
  quizAnswers: {
    homeCountry: string
    languagePreference: string
    studyGoal: string
    fieldOfInterest: string
    budget: string
    timeline: string
  }
}) {
  const q = lead.quizAnswers
  await send(env, {
    to: TO,
    subject: `New Pathway Finder match ${tag(lang)} — ${lead.name}`,
    html: layout('New Pathway Finder Match', `
          ${teamRows([
            ['Name', esc(lead.name), true],
            ['Email', link(`mailto:${esc(lead.email)}`, esc(lead.email))],
            ['Phone', esc(lead.phone)],
            ['Country', esc(lead.country)],
            ['Matched Pathway', esc(lead.destinationInterest), true],
            ['Matched Schools', esc(lead.matches.join(', '))],
            ['Home Country', esc(q.homeCountry)],
            ['Language Preference', esc(q.languagePreference)],
            ['Study Goal', esc(q.studyGoal)],
            ['Field of Interest', esc(q.fieldOfInterest)],
            ['Budget', esc(q.budget)],
            ['Timeline', esc(q.timeline)],
          ])}
          ${dashboardButton}`, TEAM_FOOTER),
  })
}

export async function sendNewAppointmentEmail(env: EmailEnv, lang: Lang, appointment: {
  name: string
  email: string
  phone: string
  country?: string | null
  destinationInterest: string
  scheduledAt: Date
  notes?: string | null
}) {
  await send(env, {
    to: TO,
    subject: `New consultation booked ${tag(lang)} — ${appointment.name}`,
    html: layout('New Consultation Booking', `
          ${teamRows([
            ['Name', esc(appointment.name), true],
            ['Email', link(`mailto:${esc(appointment.email)}`, esc(appointment.email))],
            ['Phone', esc(appointment.phone)],
            ['Country', esc(appointment.country)],
            ['Destination', esc(appointment.destinationInterest), true],
            ['Requested time', bothZones(appointment.scheduledAt, 'en'), true],
            ['Language', lang === 'fr' ? 'French' : 'English'],
            ...(appointment.notes ? [['Notes', esc(appointment.notes)] as [string, string]] : []),
          ])}
          ${dashboardButton}`, TEAM_FOOTER),
  })
}

export async function sendDailyDigestEmail(env: EmailEnv, data: {
  since: Date
  until: Date
  leads: Array<{ id: number; name: string; destinationInterest: string; status: string; createdAt: Date }>
  appointments: Array<{ id: number; scheduledAt: Date; destination: string | null; lead: { name: string } | null }>
}) {
  const dateLabel = data.until.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: EAT })
  const cell = 'padding:8px 0;border-top:1px solid #f3f4f6'
  const th = 'text-align:left;padding:6px 0;color:#9ca3af;font-size:11px;text-transform:uppercase'

  const leadsRows = data.leads.map((l) => `
    <tr>
      <td style="${cell};font-weight:600;color:#0B2545">${esc(l.name)}</td>
      <td style="${cell};color:#374151">${esc(l.destinationInterest)}</td>
      <td style="${cell};color:#374151">${esc(l.status)}</td>
      <td style="${cell};color:#6b7280">${l.createdAt.toLocaleDateString('en-US', { timeZone: EAT })}</td>
    </tr>`).join('')

  const appointmentsRows = data.appointments.map((a) => `
    <tr>
      <td style="${cell};font-weight:600;color:#0B2545">${esc(a.lead?.name ?? 'Unknown')}</td>
      <td style="${cell};color:#374151">${esc(a.destination ?? '—')}</td>
      <td style="${cell};color:#6b7280">${a.scheduledAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: EAT })} EAT</td>
    </tr>`).join('')

  await send(env, {
    to: TO,
    subject: `Daily digest — ${data.leads.length} new lead${data.leads.length === 1 ? '' : 's'}, ${data.appointments.length} new booking${data.appointments.length === 1 ? '' : 's'} (${dateLabel})`,
    html: layout(`Daily Digest — ${dateLabel}`, `
          ${data.leads.length > 0 ? `
            <h3 style="color:#0B2545;font-size:14px;margin:0 0 8px">New Leads (${data.leads.length})</h3>
            <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px">
              <tr><th style="${th}">Name</th><th style="${th}">Destination</th><th style="${th}">Status</th><th style="${th}">Submitted</th></tr>
              ${leadsRows}
            </table>
          ` : ''}
          ${data.appointments.length > 0 ? `
            <h3 style="color:#0B2545;font-size:14px;margin:0 0 8px">New Consultations (${data.appointments.length})</h3>
            <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px">
              <tr><th style="${th}">Name</th><th style="${th}">Destination</th><th style="${th}">Scheduled For</th></tr>
              ${appointmentsRows}
            </table>
          ` : ''}
          ${dashboardButton}`, TEAM_FOOTER),
  })
}
