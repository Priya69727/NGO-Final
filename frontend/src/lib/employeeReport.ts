import type { StaffProfile } from '../services/peopleApi';

export function getEmployeeDocuments(employee: StaffProfile) {
  return [
    employee.aadhaarCardUrl ? { name: 'Aadhaar Card', url: employee.aadhaarCardUrl } : null,
    employee.panCardUrl ? { name: 'PAN Card', url: employee.panCardUrl } : null,
    employee.resumeUrl ? { name: 'CV / Resume', url: employee.resumeUrl } : null,
    ...(employee.otherDocuments ?? []).map(document => ({ name: document.name, url: document.url })),
  ].filter((document): document is { name: string; url: string } => document !== null);
}

function escapeHtml(value: unknown) {
  return String(value ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function documentHref(url: string) {
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function fileExtension(name: string, url: string) {
  const namedExtension = name.match(/\.([^.]+)$/)?.[1];
  const path = new URL(url, window.location.origin).pathname;
  const storedExtension = path.split('.').pop();
  return (namedExtension || storedExtension || '').toLowerCase();
}

function blobDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the document.'));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the document.'));
    reader.readAsDataURL(blob);
  });
}

function sanitizeDocumentHtml(value: string) {
  const parsed = new DOMParser().parseFromString(value, 'text/html');
  const allowedTags = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'EM', 'B', 'I', 'U', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BLOCKQUOTE', 'BR']);
  const serialize = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const element = node as Element;
    const children = Array.from(element.childNodes, serialize).join('');
    if (element.tagName === 'IMG') {
      const src = element.getAttribute('src') ?? '';
      return src.startsWith('data:image/') ? `<img src="${escapeHtml(src)}" alt="">` : '';
    }
    if (!allowedTags.has(element.tagName)) return children;
    if (element.tagName === 'BR') return '<br>';
    const tag = element.tagName.toLowerCase();
    return `<${tag}>${children}</${tag}>`;
  };
  return Array.from(parsed.body.childNodes, serialize).join('');
}

async function imageDataUrl(blob: Blob) {
  const src = await blobDataUrl(blob);
  const image = new Image();
  image.src = src;
  await image.decode();
  return src;
}

async function renderPdfPages(blob: Blob) {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loadingTask = pdfjs.getDocument({ data: await blob.arrayBuffer() });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Could not render a PDF page.');
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      pages.push(canvas.toDataURL('image/jpeg', 0.9));
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages;
}

function writeDocumentPreview(previewWindow: Window, name: string, content: string) {
  previewWindow.document.open();
  previewWindow.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(name)}</title>
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; padding: 32px 16px; color: #233044; background: #edf2f4; font: 15px/1.6 "Segoe UI", sans-serif; }
          main { max-width: 900px; min-height: 80vh; margin: 0 auto; padding: 32px; border: 1px solid #dfe6e9; border-radius: 12px; background: white; box-shadow: 0 12px 36px #10203318; }
          header { margin: -32px -32px 24px; padding: 18px 32px; border-bottom: 1px solid #dfe6e9; color: #1c3348; font-size: 13px; font-weight: 700; }
          img { display: block; max-width: 100%; max-height: 90vh; margin: 0 auto 20px; object-fit: contain; }
          pre { white-space: pre-wrap; overflow-wrap: anywhere; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 8px; border: 1px solid #dfe6e9; text-align: left; }
          @media (max-width: 600px) { body { padding: 0; } main { min-height: 100vh; padding: 20px; border: 0; border-radius: 0; } header { margin: -20px -20px 20px; padding: 16px 20px; } }
        </style>
      </head>
      <body><main><header>${escapeHtml(name)}</header>${content}</main></body>
    </html>`);
  previewWindow.document.close();
  previewWindow.focus();
}

export async function openEmployeeDocumentInNewTab(document: { name: string; url: string }) {
  const href = documentHref(document.url);
  if (!href) throw new Error('The saved file link is unavailable.');

  const previewWindow = window.open('', '_blank');
  if (!previewWindow) throw new Error('Allow pop-ups for this site to view the employee document.');
  previewWindow.opener = null;
  writeDocumentPreview(previewWindow, document.name, '<p>Loading document preview…</p>');

  try {
    const response = await fetch(href, { credentials: 'include' });
    if (!response.ok) throw new Error(`The file could not be loaded (HTTP ${response.status}).`);
    const blob = await response.blob();
    const extension = fileExtension(document.name, document.url);
    let content: string;

    if (extension === 'pdf' || blob.type === 'application/pdf') {
      const pages = await renderPdfPages(blob);
      content = pages.map((src, index) => `<img src="${src}" alt="${escapeHtml(document.name)} page ${index + 1}">`).join('');
    } else if (blob.type.startsWith('image/') || /^(png|jpe?g|gif|webp|bmp|tiff?)$/.test(extension)) {
      content = `<img src="${await imageDataUrl(blob)}" alt="${escapeHtml(document.name)}">`;
    } else if (extension === 'docx') {
      const mammoth = (await import('mammoth')).default;
      const converted = await mammoth.convertToHtml(
        { arrayBuffer: await blob.arrayBuffer() },
        { convertImage: mammoth.images.dataUri },
      );
      content = sanitizeDocumentHtml(converted.value) || '<p>No readable content was found in this document.</p>';
    } else if (extension === 'txt' || extension === 'csv') {
      content = `<pre>${escapeHtml(await blob.text())}</pre>`;
    } else {
      content = '<p>This file type cannot be previewed in a browser.</p>';
    }

    writeDocumentPreview(previewWindow, document.name, content);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to preview this document.';
    writeDocumentPreview(previewWindow, document.name, `<p role="alert">${escapeHtml(message)}</p>`);
    throw error;
  }
}

async function documentAppendix(documents: { name: string; url: string }[]) {
  const pages: string[] = [];
  for (const document of documents) {
    const href = documentHref(document.url);
    const extension = fileExtension(document.name, document.url);
    const link = href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">Open original soft copy</a>` : '';
    const header = (pageLabel = 'Attached document') => `
      <header class="attachment-heading">
        <div><span>${escapeHtml(pageLabel)}</span><strong>${escapeHtml(document.name)}</strong></div>
        ${link}
      </header>`;

    try {
      if (!href) throw new Error('The saved file link is unavailable.');
      const response = await fetch(href, { credentials: 'include' });
      if (!response.ok) throw new Error(`The file could not be loaded (HTTP ${response.status}).`);
      const blob = await response.blob();

      if (extension === 'pdf' || blob.type === 'application/pdf') {
        const pdfPages = await renderPdfPages(blob);
        pdfPages.forEach((src, index) => {
          pages.push(`<section class="attachment-page">${header(`Scanned document · page ${index + 1} of ${pdfPages.length}`)}<div class="attachment-image"><img src="${src}" alt="${escapeHtml(document.name)} page ${index + 1}"></div></section>`);
        });
      } else if (blob.type.startsWith('image/') || /^(png|jpe?g|gif|webp|bmp|tiff?)$/.test(extension)) {
        const src = await imageDataUrl(blob);
        pages.push(`<section class="attachment-page">${header('Scanned document')}<div class="attachment-image"><img src="${src}" alt="${escapeHtml(document.name)}"></div></section>`);
      } else if (extension === 'docx') {
        const mammoth = (await import('mammoth')).default;
        const converted = await mammoth.convertToHtml(
          { arrayBuffer: await blob.arrayBuffer() },
          { convertImage: mammoth.images.dataUri },
        );
        pages.push(`<section class="attachment-page attachment-text">${header('Document copy')}<article class="document-content">${sanitizeDocumentHtml(converted.value) || '<p>No readable content was found in this document.</p>'}</article></section>`);
      } else if (extension === 'txt' || extension === 'csv') {
        pages.push(`<section class="attachment-page attachment-text">${header('Document copy')}<pre class="document-plain">${escapeHtml(await blob.text())}</pre></section>`);
      } else {
        pages.push(`<section class="attachment-page">${header('Attached document')}<p class="preview-notice">This file type cannot be rendered as report pages. Use the original soft-copy link above to view it.</p></section>`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The document preview could not be created.';
      pages.push(`<section class="attachment-page">${header('Preview unavailable')}<p class="preview-notice">${escapeHtml(message)} Use the original soft-copy link above to view it.</p></section>`);
    }
  }
  return pages.join('');
}

export async function printEmployeeReport(employee: StaffProfile, departmentName: string) {
  const reportWindow = window.open('', '_blank');
  if (!reportWindow) {
    throw new Error('Allow pop-ups for this site to create the employee PDF report.');
  }

  try {
    const qualifications = Array.isArray(employee.qualifications)
      ? employee.qualifications as Array<{ degree?: string; institution?: string; year?: string }>
      : [];
    const documents = getEmployeeDocuments(employee);
    const appendix = await documentAppendix(documents);
    const field = (label: string, value: unknown) => `
    <div class="field"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>`;
    const documentRows = documents.length
      ? documents.map(document => {
        const href = documentHref(document.url);
        return `<li><span>${escapeHtml(document.name)}</span>${href
          ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(document.name)} · open soft copy</a>`
          : '<small>File link unavailable</small>'}</li>`;
      }).join('')
      : '<li class="empty">No scanned documents are attached to this profile.</li>';
    const logoUrl = new URL('/hope-foundation-logo.png', window.location.origin).href;

    reportWindow.opener = null;
    reportWindow.document.open();
    reportWindow.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Hope Foundation · Employee Report — ${escapeHtml(employee.fullName)}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #233044; font: 10pt/1.5 "Segoe UI", Arial, sans-serif; background: #edf2f4; }
          .sheet { width: 210mm; max-width: 100%; margin: 24px auto; padding: 18mm 17mm; background: white; box-shadow: 0 14px 50px #10203320; }
          .masthead { display: flex; justify-content: space-between; align-items: center; padding-bottom: 18px; border-bottom: 2px solid #1c3348; }
          .brand { display: flex; align-items: center; gap: 12px; color: #1c3348; font-size: 8pt; font-weight: 800; letter-spacing: .12em; }
          .brand-logo { width: 100px; height: 42px; object-fit: contain; }
          .confidential { color: #72808d; font-size: 8pt; text-align: right; text-transform: uppercase; letter-spacing: .1em; }
          .intro { padding: 28px 0 20px; }
          .eyebrow { color: #16877e; font-size: 8pt; font-weight: 800; text-transform: uppercase; letter-spacing: .16em; }
          h1 { margin: 5px 0 2px; color: #17283a; font: 700 27pt/1.15 Georgia, "Times New Roman", serif; letter-spacing: -.025em; }
          .subhead { color: #6a7884; font-size: 10pt; }
          .identity { display: flex; justify-content: space-between; align-items: center; margin: 5px 0 22px; padding: 13px 16px; border-left: 4px solid #16877e; background: #f0f7f6; }
          .identity span { color: #687782; font-size: 8pt; text-transform: uppercase; letter-spacing: .09em; }
          .identity strong { color: #20394c; font-size: 12pt; }
          .status { padding: 4px 10px; border-radius: 20px; background: #e2f1e9; color: #286d4b; font-size: 8pt; font-weight: 700; }
          section { margin-top: 21px; break-inside: avoid; }
          h2 { display: flex; align-items: center; gap: 9px; margin: 0 0 11px; padding-bottom: 7px; color: #1c3348; border-bottom: 1px solid #dfe6e9; font-size: 11pt; }
          h2:before { width: 7px; height: 7px; border-radius: 2px; background: #16877e; content: ""; transform: rotate(45deg); }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 11px 22px; }
          .field span { display: block; color: #7b8892; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .07em; }
          .field strong { display: block; margin-top: 2px; color: #27394b; font-size: 9.5pt; font-weight: 600; overflow-wrap: anywhere; }
          .qualifications { display: grid; gap: 8px; }
          .qualification { padding: 10px 12px; border: 1px solid #e1e8e9; border-radius: 7px; background: #fbfcfc; }
          .qualification strong { display: block; color: #263b4a; }
          .qualification small { color: #74828b; }
          .documents { padding: 0; margin: 0; list-style: none; }
          .documents li { display: flex; justify-content: space-between; gap: 14px; padding: 8px 0; border-bottom: 1px solid #eef1f2; }
          .documents li span { font-weight: 600; }
          .documents a { color: #087c74; text-decoration: none; font-size: 8.5pt; }
          .documents small, .empty { color: #78858d; }
          .attachment-page { min-height: 267mm; margin-top: 20px; padding: 10mm; background: white; break-before: page; break-inside: avoid; }
          .attachment-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid #dfe6e9; }
          .attachment-heading span { display: block; margin-bottom: 4px; color: #16877e; font-size: 7.5pt; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
          .attachment-heading strong { color: #1c3348; font-size: 10pt; overflow-wrap: anywhere; }
          .attachment-heading a { flex: 0 0 auto; color: #087c74; font-size: 8pt; text-decoration: none; }
          .attachment-image { display: flex; align-items: center; justify-content: center; height: 235mm; }
          .attachment-image img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
          .attachment-text { min-height: 0; }
          .document-content { color: #233044; font-size: 9pt; overflow-wrap: anywhere; }
          .document-content p { margin: 0 0 8px; }
          .document-content h1, .document-content h2, .document-content h3 { margin: 14px 0 7px; color: #1c3348; }
          .document-content table { width: 100%; margin: 10px 0; border-collapse: collapse; }
          .document-content th, .document-content td { padding: 5px 7px; border: 1px solid #dfe6e9; text-align: left; }
          .document-content img { max-width: 100%; max-height: 100mm; object-fit: contain; }
          .document-plain { white-space: pre-wrap; overflow-wrap: anywhere; font: 8.5pt/1.5 "Segoe UI", Arial, sans-serif; }
          .preview-notice { padding: 14px; border: 1px solid #dfe6e9; border-radius: 6px; color: #657581; background: #f7faf9; }
          footer { display: flex; justify-content: space-between; margin-top: 30px; padding-top: 9px; border-top: 1px solid #dfe6e9; color: #89949a; font-size: 7.5pt; }
          @media screen { .sheet { min-height: 297mm; } }
          @media print { body { background: white; } .sheet { width: auto; max-width: none; margin: 0; padding: 0; box-shadow: none; } .attachment-page { margin: 0; padding: 0; } .attachment-image { height: 255mm; } a { color: #087c74; } }
        </style>
      </head>
      <body>
        <main class="sheet">
          <header class="masthead">
            <div class="brand"><img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="Hope Foundation"><span>PEOPLE & CULTURE</span></div>
            <div class="confidential">Confidential<br>Personnel record</div>
          </header>
          <div class="intro">
            <div class="eyebrow">Human resources · Employee profile</div>
            <h1>${escapeHtml(employee.fullName)}</h1>
            <div class="subhead">${escapeHtml(employee.jobTitle)} · ${escapeHtml(departmentName)}</div>
          </div>
          <div class="identity">
            <div><span>Employee reference</span><br><strong>${escapeHtml(employee.employeeCode)}</strong></div>
            <span class="status">${escapeHtml(employee.status)}</span>
          </div>
          <section>
            <h2>Personal & contact information</h2>
            <div class="grid">
              ${field('Email address', employee.email)}
              ${field('Phone number', employee.phone)}
              ${field('Date of birth', employee.dateOfBirth)}
              ${field('Gender', employee.gender)}
              ${field('Home address', employee.address)}
              ${field('Emergency contact', employee.emergencyContact)}
            </div>
          </section>
          <section>
            <h2>Employment details</h2>
            <div class="grid">
              ${field('Designation', employee.jobTitle)}
              ${field('Department', departmentName)}
              ${field('Employment type', employee.employmentType)}
              ${field('Joining date', employee.hiredOn)}
              ${field('Monthly salary', employee.salary == null ? 'Not specified' : `₹${Number(employee.salary).toLocaleString('en-IN')}`)}
              ${field('Record status', employee.status)}
            </div>
          </section>
          <section>
            <h2>Qualifications</h2>
            <div class="qualifications">${qualifications.length
              ? qualifications.map(item => `<div class="qualification"><strong>${escapeHtml(item.degree || 'Qualification')}</strong><small>${escapeHtml([item.institution, item.year].filter(Boolean).join(' · ') || 'Details not recorded')}</small></div>`).join('')
              : '<div class="empty">No qualifications recorded.</div>'}</div>
          </section>
          <section>
            <h2>Scanned documents & soft copies</h2>
            <ul class="documents">${documentRows}</ul>
          </section>
          <footer><span>Generated ${escapeHtml(new Date().toLocaleDateString('en-IN', { dateStyle: 'long' }))}</span><span>Internal use only · ${escapeHtml(employee.employeeCode)}</span></footer>
        </main>
        ${appendix ? `<main class="sheet"><header class="masthead"><div class="brand"><img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="Hope Foundation"><span>DOCUMENT APPENDIX</span></div><div class="confidential">Confidential<br>Personnel record</div></header>${appendix}</main>` : ''}
      </body>
    </html>`);
    reportWindow.document.close();
    const images = Array.from(reportWindow.document.images);
    await Promise.all(images.map(image => image.decode().catch(() => undefined)));
    reportWindow.focus();
    reportWindow.print();
  } catch (error) {
    reportWindow.close();
    throw error;
  }
}
