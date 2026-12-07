export function printPeopleTableReport(
  title: string,
  rows: Record<string, string | number>[],
) {
  const reportWindow = window.open('', '_blank');
  if (!reportWindow) {
    throw new Error('Allow pop-ups for this site to create the PDF report.');
  }

  const escapeHtml = (value: unknown) => String(value ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const columns = rows.length ? Object.keys(rows[0]) : [];
  const table = columns.length
    ? `<table><thead><tr>${columns.map(column => `<th>${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${rows
      .map(row => `<tr>${columns.map(column => `<td>${escapeHtml(row[column])}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`
    : '<p class="empty">No records were available for this report.</p>';
  const generated = new Date().toLocaleDateString('en-IN', { dateStyle: 'long' });
  const logoUrl = new URL('/hope-foundation-logo.png', window.location.origin).href;

  reportWindow.opener = null;
  reportWindow.document.open();
  reportWindow.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Hope Foundation · ${escapeHtml(title)}</title>
        <style>
          @page { size: A4 landscape; margin: 14mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #233044; font: 9pt/1.45 "Segoe UI", Arial, sans-serif; background: #edf2f4; }
          main { width: 297mm; max-width: 100%; min-height: 210mm; margin: 24px auto; padding: 16mm; background: #fff; box-shadow: 0 14px 50px #10203320; }
          header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 14px; border-bottom: 2px solid #1c3348; }
          .brand { display: flex; align-items: center; gap: 12px; color: #1c3348; font-size: 8pt; font-weight: 800; letter-spacing: .12em; }
          .brand-logo { width: 96px; height: 38px; object-fit: contain; }
          .meta { color: #71808b; font-size: 8pt; text-align: right; }
          h1 { margin: 22px 0 4px; color: #17283a; font: 700 24pt/1.2 Georgia, "Times New Roman", serif; }
          .summary { margin: 0 0 18px; color: #6a7884; }
          .count { color: #16877e; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; font-size: 8pt; }
          thead { display: table-header-group; }
          th { padding: 8px 9px; color: #fff; background: #1c3348; text-align: left; font-size: 7pt; letter-spacing: .04em; text-transform: uppercase; }
          td { padding: 7px 9px; border-bottom: 1px solid #e6ecee; vertical-align: top; overflow-wrap: anywhere; }
          tr:nth-child(even) td { background: #f5f8f8; }
          tr { break-inside: avoid; }
          .empty { padding: 18px; color: #74828b; background: #f5f8f8; }
          footer { display: flex; justify-content: space-between; margin-top: 24px; padding-top: 8px; border-top: 1px solid #dfe6e9; color: #89949a; font-size: 7pt; }
          @media print { body { background: #fff; } main { width: auto; max-width: none; min-height: 0; margin: 0; padding: 0; box-shadow: none; } }
        </style>
      </head>
      <body><main>
        <header><div class="brand"><img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="Hope Foundation"><span>PEOPLE & CULTURE</span></div><div class="meta">CONFIDENTIAL<br>Generated ${escapeHtml(generated)}</div></header>
        <h1>${escapeHtml(title)}</h1>
        <p class="summary"><span class="count">${rows.length}</span> records · Internal use only</p>
        ${table}
        <footer><span>Hope Foundation · People Management</span><span>Generated ${escapeHtml(generated)}</span></footer>
      </main></body>
    </html>`);
  reportWindow.document.close();
  reportWindow.focus();
  window.setTimeout(() => reportWindow.print(), 350);
}
