// Excel (.xlsx) and PDF (.pdf) report exports for staff & office bearers
// (attendance, daily tasks & report status, and responsibilities).
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
const parseDate = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
};
const fmtDate = s =>
  isDate(s)
    ? parseDate(s).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
const fmtMonth = m =>
  /^\d{4}-\d\d$/.test(m || '')
    ? parseDate(m + '-01').toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      })
    : m;
const hoursOf = a => {
  if (!a?.in || !a?.out) return null;
  const mins = t => {
    const [h, n] = String(t).split(':');
    return Number(h) * 60 + Number(n);
  };
  const h = (mins(a.out) - mins(a.in)) / 60;
  return Number.isFinite(h) ? h : null;
};
const byRank = (a, b) =>
  (Number(a.order) || 999) - (Number(b.order) || 999) ||
  String(a.name || '').localeCompare(String(b.name || ''));

function buildDataset(raw, { period, month, scope, officeLabel, cellNames }) {
  const cellOf = p => (cellNames.includes(p.cell) ? p.cell : officeLabel);
  const allPeople = (raw.staff || []).slice().sort(byRank);
  const people = allPeople.filter(p => {
    const g = cellOf(p);
    if (scope === 'all') return true;
    if (scope === 'office') return g === officeLabel;
    if (scope === 'cells') return g !== officeLabel;
    return g === scope;
  });
  const peopleMap = new Map(people.map(p => [p.id, p]));
  const inPeriod = d => period === 'all' || (d || '').startsWith(month);
  const reportsMap = new Map((raw.reports || []).map(r => [r.id, r]));

  const attendance = (raw.attendance || [])
    .filter(a => (!a.group || a.group === 'staff') && peopleMap.has(a.person) && inPeriod(a.date))
    .sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        String(peopleMap.get(a.person)?.name || '').localeCompare(
          String(peopleMap.get(b.person)?.name || ''),
        ),
    );

  const work = (raw.work || [])
    .filter(w => peopleMap.has(w.person) && inPeriod(w.date))
    .sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        String(peopleMap.get(a.person)?.name || '').localeCompare(
          String(peopleMap.get(b.person)?.name || ''),
        ) ||
        String(a.at || '').localeCompare(String(b.at || '')),
    );

  const responsibilities = (raw.tasks || [])
    .filter(
      t =>
        peopleMap.has(t.staff) &&
        (period === 'all' ||
          inPeriod(t.due) ||
          inPeriod(t.assigned) ||
          inPeriod(t.completed)),
    )
    .sort((a, b) => {
      const n = String(peopleMap.get(a.staff)?.name || '').localeCompare(
        String(peopleMap.get(b.staff)?.name || ''),
      );
      return n || String(a.due || '9').localeCompare(String(b.due || '9'));
    });

  const summary = people.map(p => {
    const att = attendance.filter(a => a.person === p.id);
    const nAtt = k => att.filter(a => a.status === k).length;
    const hrs = att.reduce((sum, a) => sum + Math.max(0, hoursOf(a) || 0), 0);
    const wList = work.filter(w => w.person === p.id);
    const fin = wList.filter(w => reportsMap.get(w.id)?.status === 'Finished').length;
    const notFin = wList.filter(w => reportsMap.get(w.id)?.status === 'Not finished').length;
    const wait = wList.length - fin - notFin;
    const resp = responsibilities.filter(t => t.staff === p.id);
    const rDone = resp.filter(t => t.status === 'Completed').length;
    return {
      name: p.name || '',
      group: cellOf(p),
      role: p.role || (cellOf(p) === officeLabel ? 'Staff' : 'Member'),
      department: p.department || '',
      present: nAtt('Present'),
      onDuty: nAtt('On duty'),
      leave: nAtt('Leave'),
      absent: nAtt('Absent'),
      hours: Number(hrs.toFixed(1)),
      given: wList.length,
      finished: fin,
      notFinished: notFin,
      notReported: wait,
      pct: wList.length ? Math.round((fin / wList.length) * 100) + '%' : '-',
      respOpen: resp.length - rDone,
      respDone: rDone,
    };
  });

  const attRows = attendance.map(a => {
    const p = peopleMap.get(a.person) || {};
    const h = hoursOf(a);
    return {
      date: fmtDate(a.date),
      name: p.name || '',
      group: cellOf(p),
      role: p.role || '',
      status: a.status || 'Not marked',
      inTime: a.in || '',
      outTime: a.out || '',
      hours: h == null ? '' : Number(h.toFixed(1)),
      workDone: a.work || '',
    };
  });

  const workRows = work.map(w => {
    const p = peopleMap.get(w.person) || {};
    const r = reportsMap.get(w.id) || {};
    return {
      date: fmtDate(w.date),
      name: p.name || '',
      group: cellOf(p),
      role: p.role || '',
      task: w.title || '',
      details: w.details || '',
      status: r.status || 'Not reported',
      note: r.note || '',
      by: r.by || '',
    };
  });

  const respRows = responsibilities.map(t => {
    const p = peopleMap.get(t.staff) || {};
    return {
      name: p.name || '',
      group: cellOf(p),
      role: p.role || '',
      title: t.title || '',
      status: t.status || 'Not started',
      priority: t.priority || '',
      assigned: fmtDate(t.assigned),
      due: fmtDate(t.due),
      completed: fmtDate(t.completed),
      remarks: t.remarks || '',
    };
  });

  const totals = {
    people: people.length,
    attendance: attRows.length,
    given: workRows.length,
    finished: workRows.filter(w => w.status === 'Finished').length,
    notFinished: workRows.filter(w => w.status === 'Not finished').length,
    notReported: workRows.filter(w => w.status === 'Not reported').length,
    respTotal: respRows.length,
  };

  const scopeLabel =
    scope === 'all'
      ? 'Office staff & all office bearers'
      : scope === 'office'
        ? officeLabel
        : scope === 'cells'
          ? 'All cell office bearers'
          : scope;
  const periodLabel = period === 'all' ? 'All records' : fmtMonth(month);
  const fileBase = `CIIE ${scope === 'all' ? 'Staff and Office Bearers' : scopeLabel} Report ${period === 'all' ? 'All Dates' : month}`.replace(/[^\w& -]+/g, '').trim();

  return { summary, attRows, workRows, respRows, totals, scopeLabel, periodLabel, fileBase };
}

function fitCols(headers, rows) {
  return headers.map((h, i) => {
    let max = String(h).length;
    for (const r of rows) {
      const len = String(r[i] ?? '').length;
      if (len > max) max = len;
    }
    return { wch: Math.min(46, Math.max(10, max + 2)) };
  });
}

function addSheet(wb, name, headers, rows) {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = fitCols(headers, rows);
  XLSX.utils.book_append_sheet(wb, ws, name);
}

function downloadExcel(ds, saveFile) {
  const wb = XLSX.utils.book_new();
  addSheet(
    wb,
    'Summary',
    [
      'Name',
      'Group',
      'Role',
      'Department',
      'Present',
      'On duty',
      'Leave',
      'Absent',
      'Hours',
      'Daily Tasks Given',
      'Finished',
      'Not Finished',
      'Not Reported',
      'Completion %',
      'Responsibilities Open',
      'Responsibilities Done',
    ],
    ds.summary.map(r => [
      r.name,
      r.group,
      r.role,
      r.department,
      r.present,
      r.onDuty,
      r.leave,
      r.absent,
      r.hours,
      r.given,
      r.finished,
      r.notFinished,
      r.notReported,
      r.pct,
      r.respOpen,
      r.respDone,
    ]),
  );

  addSheet(
    wb,
    'Attendance',
    ['Date', 'Name', 'Group', 'Role', 'Status', 'In', 'Out', 'Hours', 'Work Done'],
    ds.attRows.map(r => [
      r.date,
      r.name,
      r.group,
      r.role,
      r.status,
      r.inTime,
      r.outTime,
      r.hours,
      r.workDone,
    ]),
  );

  addSheet(
    wb,
    'Daily Tasks',
    ['Date', 'Name', 'Group', 'Role', 'Task', 'Details', 'Status', 'Report Note', 'Reported By'],
    ds.workRows.map(r => [
      r.date,
      r.name,
      r.group,
      r.role,
      r.task,
      r.details,
      r.status,
      r.note,
      r.by,
    ]),
  );

  addSheet(
    wb,
    'Responsibilities',
    ['Name', 'Group', 'Role', 'Responsibility', 'Status', 'Priority', 'Assigned', 'Due', 'Completed', 'Remarks'],
    ds.respRows.map(r => [
      r.name,
      r.group,
      r.role,
      r.title,
      r.status,
      r.priority,
      r.assigned,
      r.due,
      r.completed,
      r.remarks,
    ]),
  );

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveFile({
    filename: ds.fileBase + '.xlsx',
    data: out,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function downloadPDF(ds, saveFile) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const margin = 32;
  const generated = new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top header banner matching app charcoal theme
  doc.setFillColor(22, 20, 18);
  doc.rect(0, 0, pw, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('CII&E Monitoring — Attendance & Task Status Report', margin, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(207, 201, 192);
  doc.text(
    `PSG College of Arts & Science  |  ${ds.scopeLabel}  |  ${ds.periodLabel}`,
    margin,
    50,
  );
  doc.text(`Generated: ${generated}`, pw - margin, 50, { align: 'right' });

  // KPI strip
  const stats = [
    ['People', ds.totals.people],
    ['Attendance Entries', ds.totals.attendance],
    ['Daily Tasks Given', ds.totals.given],
    ['Finished', ds.totals.finished],
    ['Not Finished', ds.totals.notFinished],
    ['Not Reported', ds.totals.notReported],
  ];
  const boxGap = 10;
  const boxW = (pw - margin * 2 - boxGap * (stats.length - 1)) / stats.length;
  let y = 84;
  stats.forEach(([label, val], i) => {
    const x = margin + i * (boxW + boxGap);
    doc.setFillColor(246, 244, 241);
    doc.setDrawColor(224, 219, 211);
    doc.roundedRect(x, y, boxW, 42, 6, 6, 'FD');
    doc.setTextColor(i === 4 && val > 0 ? 200 : 22, i === 4 && val > 0 ? 55 : 20, i === 4 && val > 0 ? 30 : 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(String(val), x + 10, y + 20);
    doc.setTextColor(95, 90, 83);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(label, x + 10, y + 34);
  });

  y += 62;
  const sectionTitle = (title, startY) => {
    if (startY > ph - 100) {
      doc.addPage();
      startY = 44;
    }
    doc.setTextColor(22, 20, 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(title, margin, startY);
    return startY + 8;
  };

  const baseTableOpts = {
    margin: { left: margin, right: margin, bottom: 36 },
    styles: {
      fontSize: 8.5,
      cellPadding: 4.5,
      textColor: [22, 20, 18],
      lineColor: [224, 219, 211],
      lineWidth: 0.4,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [22, 20, 18],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 246, 243],
    },
    didParseCell: hook => {
      if (hook.section !== 'body') return;
      const v = String(hook.cell.raw || '');
      if (v === 'Not finished' || v === 'Absent' || v === 'Blocked') {
        hook.cell.styles.textColor = [200, 55, 30];
        hook.cell.styles.fontStyle = 'bold';
      } else if (v === 'Finished' || v === 'Present' || v === 'Completed') {
        hook.cell.styles.textColor = [28, 118, 66];
        hook.cell.styles.fontStyle = 'bold';
      } else if (v === 'Not reported' || v === 'Leave' || v === 'On duty') {
        hook.cell.styles.textColor = [148, 92, 18];
      }
    },
  };

  // 1. Summary table
  y = sectionTitle('1. Summary by Person (Attendance & Task Status)', y);
  autoTable(doc, {
    ...baseTableOpts,
    startY: y,
    head: [[
      'Name',
      'Group',
      'Role',
      'Pres.',
      'OD',
      'Leave',
      'Abs.',
      'Hours',
      'Given',
      'Done',
      'Not done',
      'Pending',
      '%',
      'Resp. Open/Done',
    ]],
    body: ds.summary.length
      ? ds.summary.map(r => [
          r.name,
          r.group,
          r.role,
          r.present,
          r.onDuty,
          r.leave,
          r.absent,
          r.hours,
          r.given,
          r.finished,
          r.notFinished,
          r.notReported,
          r.pct,
          `${r.respOpen} / ${r.respDone}`,
        ])
      : [['No staff or office bearers found for this selection.', '', '', '', '', '', '', '', '', '', '', '', '', '']],
  });

  // 2. Attendance log
  y = sectionTitle('2. Attendance Log', (doc.lastAutoTable?.finalY || y) + 22);
  autoTable(doc, {
    ...baseTableOpts,
    startY: y,
    head: [['Date', 'Name', 'Group', 'Role', 'Status', 'In', 'Out', 'Hours', 'Work Done']],
    body: ds.attRows.length
      ? ds.attRows.map(r => [
          r.date,
          r.name,
          r.group,
          r.role,
          r.status,
          r.inTime,
          r.outTime,
          r.hours,
          r.workDone,
        ])
      : [['No attendance records for this period.', '', '', '', '', '', '', '', '']],
  });

  // 3. Daily tasks & reports
  y = sectionTitle('3. Daily Tasks & Report Status', (doc.lastAutoTable?.finalY || y) + 22);
  autoTable(doc, {
    ...baseTableOpts,
    startY: y,
    head: [['Date', 'Name', 'Group', 'Task', 'Status', 'Report Note', 'By']],
    body: ds.workRows.length
      ? ds.workRows.map(r => [
          r.date,
          r.name,
          r.group,
          r.task + (r.details ? ` (${r.details})` : ''),
          r.status,
          r.note,
          r.by,
        ])
      : [['No daily tasks for this period.', '', '', '', '', '', '']],
  });

  // 4. Responsibilities
  if (ds.respRows.length) {
    y = sectionTitle('4. Ongoing Responsibilities', (doc.lastAutoTable?.finalY || y) + 22);
    autoTable(doc, {
      ...baseTableOpts,
      startY: y,
      head: [['Name', 'Group', 'Responsibility', 'Status', 'Priority', 'Due', 'Completed', 'Remarks']],
      body: ds.respRows.map(r => [
        r.name,
        r.group,
        r.title,
        r.status,
        r.priority,
        r.due,
        r.completed,
        r.remarks,
      ]),
    });
  }

  // Page footer numbers
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 114, 106);
    doc.text('CII&E Monitoring · PSG College of Arts & Science', margin, ph - 14);
    doc.text(`Page ${i} of ${pages}`, pw - margin, ph - 14, { align: 'right' });
  }

  const out = doc.output('arraybuffer');
  saveFile({
    filename: ds.fileBase + '.pdf',
    data: out,
    type: 'application/pdf',
  });
}

async function fetchAllCollections(db) {
  const names = ['staff', 'attendance', 'work', 'reports', 'tasks'];
  const entries = await Promise.all(
    names.map(async name => {
      const docs = await db.collection(name).getAll();
      return [name, docs.map(d => ({ ...d.data(), id: d.id }))];
    }),
  );
  return Object.fromEntries(entries);
}

export function openExportDialog(
  dlg,
  { db, defaultMonth, defaultScope = 'all', defaultFormat = 'xlsx', officeLabel, cellNames, saveFile, toast },
) {
  const scopeOptions = [
    ['all', 'Office staff & all office bearers'],
    ['office', officeLabel + ' only'],
    ['cells', 'All cell office bearers only'],
    ...cellNames.map(c => [c, c]),
  ];
  dlg.innerHTML = `<form novalidate>
    <h2>Download Excel or PDF report</h2>
    <p class="soft" style="margin-top:6px">Includes attendance summary, daily attendance log, daily tasks &amp; report status, and ongoing responsibilities.</p>
    <div class="f">
      <label class="w">People to include
        <select id="ex-scope">${scopeOptions
          .map(
            ([val, label]) =>
              `<option value="${val.replace(/"/g, '&quot;')}" ${val === defaultScope ? 'selected' : ''}>${label}</option>`,
          )
          .join('')}</select>
      </label>
      <label>Period
        <select id="ex-period">
          <option value="month" selected>Selected month</option>
          <option value="all">All dates (full backup)</option>
        </select>
      </label>
      <label id="ex-month-wrap">Month
        <input id="ex-month" type="month" value="${defaultMonth}">
      </label>
    </div>
    <p class="err" role="alert"></p>
    <div class="row end">
      <button type="button" data-fmt="xlsx" class="${defaultFormat === 'xlsx' ? 'go' : ''}">Excel (.xlsx)</button>
      <button type="button" data-fmt="pdf" class="${defaultFormat === 'pdf' ? 'go' : ''}">PDF (.pdf)</button>
      <button type="button" data-x>Cancel</button>
    </div>
  </form>`;

  const form = dlg.querySelector('form');
  const periodSel = form.querySelector('#ex-period');
  const monthWrap = form.querySelector('#ex-month-wrap');
  const errEl = form.querySelector('.err');
  const fmtBtns = form.querySelectorAll('[data-fmt]');

  const syncMonth = () => {
    monthWrap.hidden = periodSel.value === 'all';
  };
  syncMonth();
  periodSel.onchange = syncMonth;
  form.querySelector('[data-x]').onclick = () => dlg.close();
  form.onsubmit = e => e.preventDefault();

  fmtBtns.forEach(btn => {
    btn.onclick = async () => {
      const fmt = btn.dataset.fmt;
      const period = periodSel.value;
      const month = form.querySelector('#ex-month').value || defaultMonth;
      const scope = form.querySelector('#ex-scope').value;
      errEl.textContent = '';
      fmtBtns.forEach(b => (b.disabled = true));
      const orig = btn.textContent;
      btn.textContent = 'Preparing…';
      try {
        const raw = await fetchAllCollections(db);
        const ds = buildDataset(raw, {
          period,
          month,
          scope,
          officeLabel,
          cellNames,
        });
        if (!ds.summary.length) {
          errEl.textContent = 'No staff or office bearers found for this selection.';
          return;
        }
        if (fmt === 'xlsx') downloadExcel(ds, saveFile);
        else downloadPDF(ds, saveFile);
        dlg.close();
        toast(`${fmt === 'xlsx' ? 'Excel' : 'PDF'} report downloaded.`);
      } catch (e) {
        console.error(e);
        errEl.textContent = 'Could not create the report. Check your connection and try again.';
      } finally {
        fmtBtns.forEach(b => (b.disabled = false));
        btn.textContent = orig;
      }
    };
  });

  dlg.showModal();
}
