import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ev, Family } from './types';
import { ageDays } from './reminders';

const esc = (x: unknown) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
import { fmtPct, METRICS, percentileOf } from './growth';
import { dayTotals } from './records';

const DAY = 86400000;

export function summary(evs: Ev[], days = 7, birth?: string) {
  // a 4-day-old baby's "daily average" must divide by 4, not 7
  if (birth) days = Math.max(1, Math.min(days, ageDays(birth) + 1));
  const since = Date.now() - days * DAY;
  const r = evs.filter((e) => new Date(e.started_at).getTime() >= since);
  const sum = (f: (e: Ev) => boolean) => r.filter(f).reduce((a, e) => a + (e.ml ?? 0), 0);
  const sleepMs = r.filter((e) => e.type === 'sleep' && e.ended_at).reduce((a, e) => a + new Date(e.ended_at!).getTime() - new Date(e.started_at).getTime(), 0);
  const per = (n: number) => (n / days).toFixed(1);
  return {
    feedsPerDay: per(r.filter((e) => e.type === 'feed').length),
    mlPerDay: { formula: Math.round(sum((e) => e.type === 'feed' && e.subtype === 'formula') / days), ebm: Math.round(sum((e) => e.type === 'feed' && e.subtype === 'ebm') / days), combo: Math.round(sum((e) => e.type === 'feed' && e.subtype === 'combo') / days) },
    nursingPerDay: per(r.filter((e) => e.type === 'feed' && e.subtype === 'nursing').length),
    sleepHPerDay: (sleepMs / 3600000 / days).toFixed(1),
    wetPerDay: per(r.filter((e) => e.type === 'diaper' && e.subtype !== 'dirty').length),
    dirtyPerDay: per(r.filter((e) => e.type === 'diaper' && e.subtype !== 'wet').length),
    supplements: [...new Set(r.filter((e) => e.type === 'supplement' && ['Vitamin D drops', 'Probiotic', 'Baby meds'].includes(e.subtype ?? '')).map((e) => e.subtype))],
    temps: r.filter((e) => e.type === 'temp').slice(0, 5).map((e) => `${e.data?.c} °C (${new Date(e.started_at).toLocaleString()})`),
  };
}

export function doctorHtml(f: Family, evs: Ev[]) {
  const s = summary(evs, 7, f.baby_birth);
  const growth = evs.filter((e) => e.type === 'growth').slice(0, 6);
  const sex = f.baby_sex;
  const rows = growth.map((g) => {
    const d = ageDays(f.baby_birth, new Date(g.started_at).getTime());
    const cell = (m: (typeof METRICS)[number]) => {
      const v = g.data?.[m.field];
      return v ? `${v} ${m.unit}${sex ? ` <small>(${fmtPct(percentileOf(m.k, Number(v), sex, d))})</small>` : ''}` : '—';
    };
    return `<tr><td>${new Date(g.started_at).toLocaleDateString()}</td>${METRICS.map((m) => `<td>${cell(m)}</td>`).join('')}</tr>`;
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body{font-family:-apple-system,Helvetica,Arial;color:#333;padding:24px} h1{margin:0;font-size:22px} .sub{color:#888}
  table{border-collapse:collapse;width:100%;margin:8px 0 18px} td,th{border:1px solid #ddd;padding:6px 8px;text-align:left;font-size:13px} th{background:#f6f1e8}
  </style></head><body>
  <h1>${esc(f.baby_name)} — Doctor Visit Summary</h1>
  <div class="sub">Born ${f.baby_birth} · ${ageDays(f.baby_birth)} days old · Generated ${new Date().toLocaleString()} by Kobbi</div>
  <h3>Growth (WHO percentiles)</h3>
  <table><tr><th>Date</th><th>Weight</th><th>Length</th><th>Head</th></tr>${rows || '<tr><td colspan=4>No measurements logged</td></tr>'}</table>
  <h3>Last ${Math.max(1, Math.min(7, ageDays(f.baby_birth) + 1))} days — daily averages</h3>
  <table>
  <tr><td>Feeds</td><td>${s.feedsPerDay} / day (nursing ${s.nursingPerDay})</td></tr>
  <tr><td>Bottle volume</td><td>Formula ${s.mlPerDay.formula} ml · Breast milk ${s.mlPerDay.ebm} ml · Combo ${s.mlPerDay.combo} ml per day</td></tr>
  <tr><td>Sleep</td><td>${s.sleepHPerDay} h / day (logged)</td></tr>
  <tr><td>Diapers</td><td>${s.wetPerDay} wet · ${s.dirtyPerDay} dirty per day</td></tr>
  <tr><td>Supplements / meds</td><td>${esc(s.supplements.join(', ')) || '—'}</td></tr>
  <tr><td>Temperatures</td><td>${s.temps.join('<br>') || '—'}</td></tr>
  </table>
  <p class="sub">Parent-logged data from the Kobbi app. Not a medical record.</p>
  </body></html>`;
}

export async function shareDoctorPdf(f: Family, evs: Ev[]) {
  const html = doctorHtml(f, evs);
  if (Platform.OS === 'web') return Print.printAsync({ html });
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Doctor Visit Summary' });
}

export function shortCareText(f: Family, evs: Ev[]) {
  const s = summary(evs, 1, f.baby_birth);
  return `${f.baby_name}, ${ageDays(f.baby_birth)} days old — last 24h: ${s.feedsPerDay} feeds, ${s.wetPerDay} wet / ${s.dirtyPerDay} dirty diapers, ${s.sleepHPerDay} h sleep logged.${s.temps.length ? ` Temps: ${s.temps.join('; ')}` : ''} (from Kobbi)`;
}

export interface ReportOpts { care: boolean; growth: boolean; symptoms: boolean; development: boolean; output: boolean; questions: string }

/** Parent-prepared visit summary with only the categories the parent selected. */
export function reportHtml(f: Family, evs: Ev[], days: number, o: ReportOpts) {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  const inRange = evs.filter((e) => new Date(e.started_at) >= start);
  const dayRows = Array.from({ length: days }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)).map((d) => {
    const t = dayTotals(evs, d);
    const today = d.toDateString() === end.toDateString();
    return `<tr><td>${d.toLocaleDateString()}${today ? ' <small>(in progress)</small>' : ''}</td><td>${t.feeds}</td><td>${t.bottle} ml</td><td>${t.nursing}</td><td>${t.pumped} ml</td><td>${t.diapers}</td><td>${(t.sleepMs / 3600000).toFixed(1)} h</td></tr>`;
  }).join('');
  const sex = f.baby_sex;
  const growth = evs.filter((e) => e.type === 'growth').slice(0, 8).map((g) => {
    const d = ageDays(f.baby_birth, new Date(g.started_at).getTime());
    const cell = (m: (typeof METRICS)[number]) => {
      const v = g.data?.[m.field];
      return v ? `${v} ${m.unit}${sex ? ` <small>(WHO ${fmtPct(percentileOf(m.k, Number(v), sex, d))})</small>` : ''}` : '—';
    };
    return `<tr><td>${new Date(g.started_at).toLocaleDateString()}</td>${METRICS.map((m) => `<td>${cell(m)}</td>`).join('')}</tr>`;
  }).join('');
  const sym = inRange.filter((e) => e.type === 'temp' || e.type === 'supplement' || e.type === 'note').map((e) =>
    `<tr><td>${new Date(e.started_at).toLocaleString()}</td><td>${e.type === 'temp' ? `Temperature ${esc(e.data?.c)} °C (${esc(e.data?.method ?? '')})` : e.type === 'supplement' ? `${esc(e.subtype)}${e.data?.amount ? ` · ${esc(e.data.amount)}` : ''}` : esc(e.note)}</td></tr>`).join('');
  const dev = evs.filter((e) => e.type === 'milestone').slice(0, 12).map((e) => `<tr><td>${new Date(e.started_at).toLocaleDateString()}</td><td>${esc(e.subtype)}${e.note ? ` — ${esc(e.note)}` : ''}</td></tr>`).join('');
  const out = inRange.filter((e) => e.type === 'diaper' && (e.data?.urine || e.data?.stoolColor || e.data?.texture)).map((e) =>
    `<tr><td>${new Date(e.started_at).toLocaleString()}</td><td>${esc([e.data?.urine && `Urine: ${e.data.urine}`, e.data?.stoolColor && `Stool: ${e.data.stoolColor}`, e.data?.texture, e.data?.frothy && 'frothy'].filter(Boolean).join(' · '))}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body{font-family:-apple-system,Helvetica,Arial;color:#333;padding:24px} h1{margin:0;font-size:22px} .sub{color:#888}
  table{border-collapse:collapse;width:100%;margin:8px 0 18px} td,th{border:1px solid #ddd;padding:6px 8px;text-align:left;font-size:12px} th{background:#f6f1e8}
  </style></head><body>
  <h1>${esc(f.baby_name)} — Parent visit summary</h1>
  <div class="sub">Born ${f.baby_birth} · ${ageDays(f.baby_birth)} days old · ${start.toLocaleDateString()}–${end.toLocaleDateString()} · Prepared by the family with Kobbi</div>
  <p class="sub">Parent-recorded information, not a medical record. The last day may be incomplete. A blank day means nothing was recorded.</p>
  ${o.care ? `<h3>Feeding, diapers and sleep</h3><table><tr><th>Day</th><th>Feeds</th><th>Bottle</th><th>Nursing</th><th>Pumped</th><th>Diapers</th><th>Sleep</th></tr>${dayRows}</table>` : ''}
  ${o.growth ? `<h3>Growth</h3><table><tr><th>Date</th><th>Weight</th><th>Length</th><th>Head</th></tr>${growth || '<tr><td colspan=4>No measurements</td></tr>'}</table>` : ''}
  ${o.symptoms ? `<h3>Symptoms and medicines</h3><table>${sym || '<tr><td>None recorded</td></tr>'}</table>` : ''}
  ${o.output ? `<h3>Urine and stool observations</h3><table>${out || '<tr><td>None recorded</td></tr>'}</table>` : ''}
  ${o.development ? `<h3>Development (parent observations)</h3><table>${dev || '<tr><td>None recorded</td></tr>'}</table>` : ''}
  ${o.questions.trim() ? `<h3>Questions</h3><p>${esc(o.questions).replace(/\n/g, '<br>')}</p>` : ''}
  </body></html>`;
}
