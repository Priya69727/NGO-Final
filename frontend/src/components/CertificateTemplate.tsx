const logoUrl = "/hope-foundation-logo.png"

export type CertificateKind = "internship" | "volunteer"

export interface CertificateTemplateProps {
  kind: CertificateKind

  recipientName: string

  department?: string

  startDate?: string

  endDate?: string

  issuedOn?: string

  certificateNumber?: string

  serviceHours?: number
}

const formatDate = (value: string | undefined, fallback: string) => {
  if (!value) return fallback

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) return value

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",

    month: "long",

    year: "numeric",

    timeZone: "UTC",
  }).format(parsed)
}

const copy = {
  internship: {
    heading: "INTERNSHIP",

    description: (props: CertificateTemplateProps) =>
      `has successfully completed an internship in the department of ${props.department || "Social Initiatives"}, from ${formatDate(props.startDate, "the program start")} to ${formatDate(props.endDate, "the program end")}. We appreciate your dedication, teamwork and valuable contribution to our mission.`,
  },

  volunteer: {
    heading: "VOLUNTEER SERVICE",

    description: (props: CertificateTemplateProps) =>
      `has completed volunteer service with Hope Foundation${
        props.serviceHours ? `, contributing ${props.serviceHours} hours` : ""
      }. We appreciate your dedication, teamwork and valuable contribution to our mission.`,
  },
} as const

const certificateStyles = `
  .certificate-page {
    position: relative;
    width: 100%;
    aspect-ratio: 297 / 210;
    overflow: hidden;
    background: #fffdf8;
    color: #265f6b;
    container-type: inline-size;
    font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .certificate-inner {
    position: absolute;
    inset: 3.7% 2.6%;
    overflow: hidden;
    border: 1px solid #d5b56a;
    text-align: center;
  }
  .certificate-inner::before {
    position: absolute;
    inset: 6px;
    border: 1px solid #c99e4d;
    content: '';
    pointer-events: none;
  }
  .certificate-brand {
    position: absolute;
    top: 1.5%;
    right: 0;
    left: 0;
    display: flex;
    height: 20%;
    justify-content: center;
  }
  .certificate-brand img {
    display: block;
    width: 24%;
    height: 100%;
    object-fit: contain;
    mix-blend-mode: multiply;
  }
  .certificate-eyebrow {
    position: absolute;
    top: 20.5%;
    right: 0;
    left: 0;
    color: #966b18;
    font-family: Arial, sans-serif;
    font-size: max(7px, 1.4vw);
    font-size: max(7px, 1.4cqw);
    letter-spacing: 0.46em;
    text-transform: uppercase;
  }
  .certificate-heading {
    position: absolute;
    top: 24.5%;
    right: 0;
    left: 0;
    margin: 0;
    color: #146675;
    font-family: 'Cormorant Garamond', Georgia, serif;
    font-size: max(20px, 5.1vw);
    font-size: max(20px, 5.1cqw);
    font-weight: 500;
    letter-spacing: 0.13em;
    line-height: 1.05;
  }
  .certificate-intro {
    position: absolute;
    top: 34.8%;
    right: 0;
    left: 0;
    margin: 0;
    color: #77736b;
    font-size: max(8px, 1.8vw);
    font-size: max(8px, 1.8cqw);
    font-style: italic;
  }
  .certificate-name {
    position: absolute;
    top: 38.4%;
    left: 22%;
    width: 56%;
    margin: 0;
    padding: 0 0 0.5%;
    border-bottom: 1px solid #c99e4d;
    color: #087f90;
    font-family: 'Great Vibes', 'Segoe Script', 'Brush Script MT', cursive;
    font-size: max(22px, 5.8vw);
    font-size: max(22px, 5.8cqw);
    font-weight: 400;
    line-height: 1.2;
    white-space: nowrap;
  }
  .certificate-description {
    position: absolute;
    top: 54%;
    right: 13%;
    left: 13%;
    margin: 0;
    color: #625f59;
    font-size: max(8px, 1.8vw);
    font-size: max(8px, 1.8cqw);
    line-height: 1.72;
  }
  .certificate-bottom {
    position: absolute;
    right: 9.5%;
    bottom: 13.6%;
    left: 9.5%;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    color: #77736b;
    font-family: Arial, sans-serif;
    font-size: max(7px, 1.3vw);
    font-size: max(7px, 1.3cqw);
    line-height: 1.65;
    text-align: left;
  }
  .certificate-signature {
    width: 22%;
    min-width: 100px;
    color: #168397;
    text-align: center;
  }
  .certificate-signature-line {
    padding-top: 5px;
    border-top: 1px solid #c99e4d;
    font-weight: 700;
    line-height: 1.2;
  }
  .certificate-signature small {
    font-size: 0.9em;
  }
  .certificate-seal {
    position: absolute;
    bottom: 13.6%;
    left: 50%;
    display: grid;
    width: 6%;
    min-width: 32px;
    aspect-ratio: 1;
    transform: translateX(-50%);
    place-items: center;
    border: 2px solid #b98a2b;
    border-radius: 50%;
    background: #f5ebc8;
    color: #82621f;
  }
  .certificate-seal::after {
    position: absolute;
    inset: 5px;
    border: 1px solid #d5b56a;
    border-radius: 50%;
    content: '';
  }
  .certificate-seal svg {
    width: 76%;
    height: 76%;
  }
  .certificate-motto {
    position: absolute;
    right: 0;
    bottom: 4.5%;
    left: 0;
    color: #168397;
    font-size: max(7px, 1.3vw);
    font-size: max(7px, 1.3cqw);
    font-style: italic;
  }
  .certificate-registration {
    display: block;
    margin-top: 4px;
    color: #8f8a80;
    font-family: Arial, sans-serif;
    font-size: max(6px, 1.05vw);
    font-size: max(6px, 1.05cqw);
    font-style: normal;
  }
`

const printStyles = `
  @page { size: A4 landscape; margin: 0; }
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html, body { width: 297mm; height: 210mm; margin: 0; padding: 0; }
  body { background: #fffdf8; }
  .certificate-page {
    width: 297mm;
    height: 210mm;
    aspect-ratio: auto;
  }
`

const escapeHtml = (value: string) =>
  value

    .replace(/&/g, "&amp;")

    .replace(/</g, "&lt;")

    .replace(/>/g, "&gt;")

    .replace(/"/g, "&quot;")

    .replace(/'/g, "&#039;")

const printMarkup = (props: CertificateTemplateProps) => {
  const content = copy[props.kind]

  const description = content.description(props)

  return `<div class="certificate-page" data-certificate aria-label="${content.heading} certificate">
    <div class="certificate-inner">
      <div class="certificate-brand"><img src="${logoUrl}" alt="Hope Foundation" /></div>
      <div class="certificate-eyebrow">Certificate of</div>
      <div class="certificate-heading">${content.heading}</div>
      <p class="certificate-intro">This is to certify that</p>
      <div class="certificate-name">${escapeHtml(props.recipientName || "Your Name Here")}</div>
      <p class="certificate-description">${escapeHtml(description)}</p>
      <div class="certificate-bottom">
        <div>Date of Issue: ${escapeHtml(formatDate(props.issuedOn, "—"))}<br />Place: Talegaon Dabhade</div>
        <div class="certificate-signature">
          <div class="certificate-signature-line">Authorized Signatory</div>
          <small>Hope Foundation</small>
        </div>
      </div>
      <div class="certificate-seal" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></svg>
      </div>
      <div class="certificate-motto">
        Empowering Lives&nbsp; | &nbsp;Spreading Hope&nbsp; | &nbsp;Creating Impact
        <span class="certificate-registration">Reg. No.: Kolhapur/000565/2018 · hopeimpact65@gmail.com${
          props.certificateNumber
            ? ` · ${escapeHtml(props.certificateNumber)}`
            : ""
        }</span>
      </div>
    </div>
  </div>`
}

export function openCertificatePrint(props: CertificateTemplateProps) {
  const popup = window.open("", "_blank", "width=1100,height=800")

  if (!popup) return

  const title = `${copy[props.kind].heading} Certificate - ${props.recipientName}`

  popup.document.open()

  popup.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Great+Vibes&display=swap" rel="stylesheet"><style>${certificateStyles}${printStyles}</style></head><body>${printMarkup(props)}</body></html>`,
  )

  popup.document.close()

  void popup.document.fonts.ready.then(() => {
    if (popup.closed) return

    popup.focus()

    popup.print()
  })
}

export default function CertificateTemplate(props: CertificateTemplateProps) {
  const content = copy[props.kind]

  return (
    <div
      data-certificate
      className="certificate-page"
      aria-label={`${content.heading} certificate preview`}
    >
      <style>{certificateStyles}</style>
      <div className="certificate-inner">
        <div className="certificate-brand">
          <img src={logoUrl} alt="Hope Foundation" />
        </div>
        <div className="certificate-eyebrow">Certificate of</div>
        <div className="certificate-heading">{content.heading}</div>
        <p className="certificate-intro">This is to certify that</p>
        <div className="certificate-name">
          {props.recipientName || "Your Name Here"}
        </div>
        <p className="certificate-description">{content.description(props)}</p>
        <div className="certificate-bottom">
          <div>
            Date of Issue: {formatDate(props.issuedOn, "—")}
            <br />
            Place: Talegaon Dabhade
          </div>
          <div className="certificate-signature">
            <div className="certificate-signature-line">
              Authorized Signatory
            </div>
            <small>Hope Foundation</small>
          </div>
        </div>
        <div className="certificate-seal" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
          </svg>
        </div>
        <div className="certificate-motto">
          Empowering Lives&nbsp; | &nbsp;Spreading Hope&nbsp; | &nbsp;Creating
          Impact
          <span className="certificate-registration">
            Reg. No.: Kolhapur/000565/2018 · hopeimpact65@gmail.com
            {props.certificateNumber ? ` · ${props.certificateNumber}` : ""}
          </span>
        </div>
      </div>
    </div>
  )
}
