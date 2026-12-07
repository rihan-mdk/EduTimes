import { YIT_LOGO_BASE64 } from '../assets/yitLogoBase64.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MERGED_PERIOD_TIMES = {
  '1_2': '09:00 - 10:50',
  '3_4': '11:10 - 13:00',
  '5_6': '13:50 - 15:30',
  '6_7': '14:40 - 16:15',
  '5_7': '13:50 - 16:15',
};

function computeLabMerges(getLabEntryAt) {
  const mergeMap = new Map();
  const skipPeriods = new Set();

  const sameLab = (e1, e2) => {
    if (!e1 || !e2) return false;
    const id1 = e1.subject_id || e1.id;
    const id2 = e2.subject_id || e2.id;
    if (id1 && id2 && String(id1) === String(id2)) return true;
    return Boolean(e1.subject_code && e1.subject_code === e2.subject_code);
  };

  const e1 = getLabEntryAt(1);
  const e2 = getLabEntryAt(2);
  if (sameLab(e1, e2)) {
    mergeMap.set(1, { span: 2, timeRange: MERGED_PERIOD_TIMES['1_2'] });
    skipPeriods.add(2);
  }

  const e3 = getLabEntryAt(3);
  const e4 = getLabEntryAt(4);
  if (sameLab(e3, e4)) {
    mergeMap.set(3, { span: 2, timeRange: MERGED_PERIOD_TIMES['3_4'] });
    skipPeriods.add(4);
  }

  const e5 = getLabEntryAt(5);
  const e6 = getLabEntryAt(6);
  const e7 = getLabEntryAt(7);

  if (sameLab(e5, e6) && sameLab(e6, e7)) {
    mergeMap.set(5, { span: 3, timeRange: MERGED_PERIOD_TIMES['5_7'] });
    skipPeriods.add(6);
    skipPeriods.add(7);
  } else if (sameLab(e5, e6)) {
    mergeMap.set(5, { span: 2, timeRange: MERGED_PERIOD_TIMES['5_6'] });
    skipPeriods.add(6);
  } else if (sameLab(e6, e7)) {
    mergeMap.set(6, { span: 2, timeRange: MERGED_PERIOD_TIMES['6_7'] });
    skipPeriods.add(7);
  }

  return { mergeMap, skipPeriods };
}

/**
 * Exports a semester timetable in the official Yenepoya Institute of Technology
 * landscape Word (.doc) format.
 */
export function exportTimetableToWord({
  currentSemester,
  departmentName,
  departmentCode,
  academicYear,
  wefDate = '01.09.2026',
  timetableEntries = [],
  subjects = [],
}) {
  const semNum = currentSemester?.number || '';
  const deptName = departmentName || 'Department';
  const deptCode = departmentCode || 'DEPT';
  const semType = ((currentSemester?.number || 1) % 2 === 1) ? 'ODD' : 'EVEN';
  const classRoom = currentSemester?.class_room || 'LLH-04';
  const advisor = currentSemester?.class_advisor || '—';
  const mentors = currentSemester?.mentors || '—';

  const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII' };
  const romanSemester = ROMAN[semNum] || (semNum ? `${semNum}th` : 'III');

  const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const gridMap = new Map();
  timetableEntries.forEach((entry) => {
    const key = `${entry.day}_${entry.period_number}`;
    if (!gridMap.has(key)) gridMap.set(key, []);
    gridMap.get(key).push(entry);
  });

  const getSlotText = (day, p) => {
    const entries = gridMap.get(`${day}_${p}`) || [];
    if (entries.length === 0) return '';
    return entries
      .map(e => esc(e.subject_code || ''))
      .filter(Boolean)
      .join(' / ');
  };

  const thStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:3pt 2pt;background-color:#f2f2f2;font-family:"Times New Roman",serif;font-size:8pt;font-weight:bold;text-align:center;line-height:1.1;';
  const tdStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:3pt 2pt;font-family:"Times New Roman",serif;font-size:9.5pt;font-weight:bold;text-align:center;line-height:1.1;';
  const tdBreakStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:2pt 1pt;font-family:"Times New Roman",serif;font-size:7.5pt;font-weight:bold;text-align:center;background-color:#f9f9f9;width:22pt;line-height:1.1;';
  const tdDayStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:3pt 4pt;font-family:"Times New Roman",serif;font-size:9pt;font-weight:bold;text-align:center;background-color:#f4f4f4;line-height:1.1;';
  const legHeadStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:3pt 5pt;background-color:#f2f2f2;font-family:"Times New Roman",serif;font-size:9pt;font-weight:bold;line-height:1.1;';
  const legTdStyle = 'border:1.0pt solid #000000;mso-border-alt:solid #000000 1.0pt;padding:2.5pt 5pt;font-family:"Times New Roman",serif;font-size:8.5pt;line-height:1.15;';

  let dayRowsHtml = '';
  DAYS.forEach((day) => {
    const getMergeableSlot = (p) => {
      const es = gridMap.get(`${day}_${p}`) || [];
      if (es.length !== 1) return null;
      const e = es[0];
      const sub = subjects.find(s => String(s.id) === String(e.subject_id));
      const isLab = Boolean(e.is_lab || e.session_type === 'lab' || sub?.is_lab);
      const isBlock = Boolean((sub && (Number(sub.block_session_count) > 0 || Number(sub.block_session_hours) > 1)) || e.session_type === 'block');
      if (isLab || isBlock) return { ...e, is_lab: isLab, is_block: isBlock };
      return null;
    };
    const { mergeMap, skipPeriods } = computeLabMerges(getMergeableSlot);

    let cells = `<td style="${tdDayStyle}">${esc(day.toUpperCase())}</td>`;
    const addedMerged = new Set();

    const renderCell = (p) => {
      if (skipPeriods.has(p)) return '';
      const mergeInfo = mergeMap.get(p);
      if (mergeInfo && !addedMerged.has(p)) {
        addedMerged.add(p);
        const items = gridMap.get(`${day}_${p}`) || [];
        const e = items[0];
        const content = esc(e?.subject_code || '');
        return `<td colspan="${mergeInfo.span}" style="${tdStyle}">${content}</td>`;
      }
      if (mergeInfo) return '';
      return `<td style="${tdStyle}">${getSlotText(day, p)}</td>`;
    };

    cells += renderCell(1);
    cells += renderCell(2);
    cells += `<td style="${tdBreakStyle}">TEA<br/>BREAK</td>`;
    cells += renderCell(3);
    cells += renderCell(4);
    cells += `<td style="${tdBreakStyle}">LUNCH<br/>BREAK</td>`;
    cells += renderCell(5);
    cells += renderCell(6);
    cells += renderCell(7);

    dayRowsHtml += `<tr style="page-break-inside:avoid;mso-height-rule:exactly;height:22pt;">${cells}</tr>`;
  });

  const seen = new Set();
  const legendEntries = timetableEntries
    .filter(e => {
      if (!e.subject_code || seen.has(e.subject_code)) return false;
      seen.add(e.subject_code);
      return true;
    })
    .sort((a, b) => (a.subject_code || '').localeCompare(b.subject_code || ''));

  let legendRowsHtml = '';
  legendEntries.forEach(e => {
    const sub = subjects.find(s => String(s.id) === String(e.subject_id)) || {};
    const facName = e.faculty_name || sub.faculty_name || '—';
    const facCode = e.faculty_code || sub.faculty_code || '';
    legendRowsHtml += `<tr style="page-break-inside:avoid;mso-height-rule:exactly;">
      <td style="${legTdStyle};text-align:center;font-weight:bold;">${esc(e.subject_code || sub.subject_code || '')}</td>
      <td style="${legTdStyle};text-align:left;font-weight:normal;">${esc(e.subject_name || sub.name || '')}</td>
      <td style="${legTdStyle};text-align:left;font-weight:normal;">${esc(facName)}${facCode ? ` [${esc(facCode)}]` : ''}</td>
    </tr>`;
  });
  if (!legendRowsHtml) {
    legendRowsHtml = `<tr style="page-break-inside:avoid;"><td style="${legTdStyle}" colspan="3">No subjects assigned</td></tr>`;
  }

  const timeHeaderCells = `
    <th style="${thStyle};width:10%;">
      Day &nbsp; Time &rarr;<br/><span style="font-size:7pt;">&darr;</span>
    </th>
    <th style="${thStyle}">9:00AM<br/>To<br/>09:55PM</th>
    <th style="${thStyle}">9:55AM<br/>To<br/>10:50AM</th>
    <th style="${thStyle};background-color:#f9f9f9;width:22pt;">TEA<br/>BREAK</th>
    <th style="${thStyle}">11:10AM<br/>To<br/>12:05PM</th>
    <th style="${thStyle}">12:05PM<br/>To<br/>01:00PM</th>
    <th style="${thStyle};background-color:#f9f9f9;width:22pt;">LUNCH<br/>BREAK</th>
    <th style="${thStyle}">01:50PM<br/>To<br/>02:40PM</th>
    <th style="${thStyle}">02:40PM<br/>To<br/>03:30PM</th>
    <th style="${thStyle}">03:30PM<br/>To<br/>4:15PM</th>
  `;

  const todayStr = new Date().toLocaleDateString('en-GB');

  const htmlContent = `
<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
<meta charset='utf-8'>
<title>Timetable - ${esc(deptCode)} Semester ${semNum} AY ${esc(academicYear)}</title>
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:DoNotOptimizeForBrowser/>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
  @page Section1 {
    size: 841.9pt 595.3pt;
    mso-page-orientation: landscape;
    margin: 20.0pt 25.0pt 20.0pt 25.0pt;
    mso-header-margin: 12.0pt;
    mso-footer-margin: 12.0pt;
  }
  div.Section1 {
    page: Section1;
  }
  * {
    margin: 0;
    padding: 0;
    mso-margin-top-alt: 0pt;
    mso-margin-bottom-alt: 0pt;
    mso-para-margin: 0pt;
    mso-para-margin-top: 0pt;
    mso-para-margin-bottom: 0pt;
  }
  p, div, span, td, th {
    margin: 0;
    padding: 0;
    mso-margin-top-alt: 0pt;
    mso-margin-bottom-alt: 0pt;
    mso-para-margin: 0pt;
    mso-para-margin-top: 0pt;
    mso-para-margin-bottom: 0pt;
  }
  body {
    font-family: "Times New Roman", Times, serif;
    font-size: 9.5pt;
    color: #000000;
    margin: 0;
    padding: 0;
  }
  table {
    page-break-inside: avoid;
    mso-table-lspace: 0pt;
    mso-table-rspace: 0pt;
  }
  tr {
    page-break-inside: avoid;
    page-break-after: auto;
  }
  table.mso-table {
    width: 100%;
    border-collapse: collapse;
    border: 1.5pt solid #000000;
    mso-border-alt: solid #000000 1.5pt;
  }
  table.mso-table th, table.mso-table td {
    border: 1.0pt solid #000000;
    mso-border-alt: solid #000000 1.0pt;
  }
</style>
</head>
<body>
<div class="Section1">

<!-- 1. Institutional Header with Official Logo (Left) and Centered Institution Info -->
<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:none;margin-bottom:5pt;">
  <tr>
    <td style="width:75px;vertical-align:middle;text-align:left;border:none;padding:0;">
      <img src="${YIT_LOGO_BASE64}" width="68" height="68" alt="YIT Logo" style="width:68px;height:68px;display:block;" />
    </td>
    <td style="vertical-align:middle;text-align:center;border:none;padding:0 8px;">
      <div style="font-size:15.5pt;font-weight:bold;font-family:'Times New Roman',serif;letter-spacing:0.02em;text-transform:uppercase;line-height:1.15;margin:0;">
        YENEPOYA INSTITUTE OF TECHNOLOGY
      </div>
      <div style="font-size:8.5pt;font-family:'Times New Roman',serif;margin:1.5pt 0 0 0;">
        NH-13, Thodar, Moodbidri - 574225
      </div>
      <div style="font-size:10.5pt;font-weight:bold;font-family:'Times New Roman',serif;margin:2pt 0 0 0;">
        Department of ${esc(deptName)}
      </div>
      <div style="font-size:10.5pt;font-weight:bold;font-family:'Times New Roman',serif;text-transform:uppercase;margin:2pt 0 0 0;">
        TIME TABLE - ${semType} SEMESTER (AY ${esc(academicYear)})
      </div>
    </td>
    <td style="width:75px;border:none;padding:0;"></td>
  </tr>
</table>

<!-- 2. Seamless Unified Institutional Table (Class Info + Grid + Legend + Advisor) -->
<table border="1" cellspacing="0" cellpadding="0" class="mso-table" style="margin-bottom:0;border-bottom:none;">
  <tr style="page-break-inside:avoid;height:20pt;">
    <td style="width:33%;border:1.0pt solid #000;mso-border-alt:solid #000 1.0pt;padding:3.5pt 6pt;font-weight:bold;text-align:left;font-size:10pt;">
      CLASS: ${esc(romanSemester)} SEMESTER
    </td>
    <td style="width:34%;border:1.0pt solid #000;mso-border-alt:solid #000 1.0pt;padding:3.5pt 6pt;font-weight:bold;text-align:center;font-size:10pt;">
      CLASS ROOM: ${esc(classRoom)}
    </td>
    <td style="width:33%;border:1.0pt solid #000;mso-border-alt:solid #000 1.0pt;padding:3.5pt 6pt;font-weight:bold;text-align:right;font-size:10pt;">
      W.E.F: ${esc(wefDate)}
    </td>
  </tr>
</table>

<table border="1" cellspacing="0" cellpadding="0" class="mso-table" style="margin-top:0;margin-bottom:0;border-top:none;border-bottom:none;">
  <thead>
    <tr style="page-break-inside:avoid;">${timeHeaderCells}</tr>
  </thead>
  <tbody>
    ${dayRowsHtml}
  </tbody>
</table>

<table border="1" cellspacing="0" cellpadding="0" class="mso-table" style="margin-top:0;margin-bottom:0;border-top:none;border-bottom:none;">
  <thead>
    <tr style="page-break-inside:avoid;">
      <th style="${legHeadStyle};width:14%;text-align:center;">Subject Code</th>
      <th style="${legHeadStyle};width:43%;text-align:left;">Subject</th>
      <th style="${legHeadStyle};width:43%;text-align:left;">Faculty</th>
    </tr>
  </thead>
  <tbody>
    ${legendRowsHtml}
  </tbody>
</table>

<table border="1" cellspacing="0" cellpadding="0" class="mso-table" style="margin-top:0;margin-bottom:0;border-top:none;">
  <tr style="page-break-inside:avoid;height:20pt;">
    <td style="width:50%;border:1.0pt solid #000;mso-border-alt:solid #000 1.0pt;padding:3.5pt 8pt;font-size:9.5pt;">
      <strong>Class Advisor:</strong> ${esc(advisor)}
    </td>
    <td style="width:50%;border:1.0pt solid #000;mso-border-alt:solid #000 1.0pt;padding:3.5pt 8pt;font-size:9.5pt;">
      <strong>Mentors:</strong> ${esc(mentors)}
    </td>
  </tr>
</table>

<!-- 3. Official Signatures Section -->
<table cellspacing="0" cellpadding="0" style="width:100%;margin-top:42pt;border-collapse:collapse;border:none;page-break-inside:avoid;">
  <tr style="page-break-inside:avoid;">
    <td style="width:33%;text-align:center;vertical-align:top;border:none;padding:0 8pt;">
      <div style="border-top:1.0pt solid #000;mso-border-top-alt:solid #000 1.0pt;display:inline-block;min-width:140pt;padding-top:3pt;font-weight:bold;font-size:9.5pt;font-family:'Times New Roman',serif;">
        Time Table Co-ordinator
      </div>
    </td>
    <td style="width:34%;text-align:center;vertical-align:top;border:none;padding:0 8pt;">
      <div style="border-top:1.0pt solid #000;mso-border-top-alt:solid #000 1.0pt;display:inline-block;min-width:140pt;padding-top:3pt;font-weight:bold;font-size:9.5pt;font-family:'Times New Roman',serif;">
        HOD
      </div>
    </td>
    <td style="width:33%;text-align:center;vertical-align:top;border:none;padding:0 8pt;">
      <div style="border-top:1.0pt solid #000;mso-border-top-alt:solid #000 1.0pt;display:inline-block;min-width:140pt;padding-top:3pt;font-weight:bold;font-size:9.5pt;font-family:'Times New Roman',serif;">
        Principal
      </div>
    </td>
  </tr>
</table>

<p style="font-size:7pt;color:#777777;text-align:right;margin-top:8pt;margin-bottom:0;font-family:'Times New Roman',serif;">Generated on ${todayStr}</p>

</div>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + htmlContent], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Timetable_${deptCode}_Sem_${semNum || 'View'}_${academicYear}.doc`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
