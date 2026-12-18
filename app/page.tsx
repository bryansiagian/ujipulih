'use client';

import { useState, type ChangeEvent } from 'react';
import { reportSchema, type Attempt, type Report } from '../src/report.ts';

const verdictLabel = {
  pass: 'Lulus',
  regression: 'Regresi ditemukan',
  inconclusive: 'Perlu investigasi',
};

const statusLabel = {
  restored: 'Berhasil',
  blocked: 'Akses terhenti',
  error: 'Uji gagal',
};

function outcome(attempt: Attempt) {
  return <>
    <span className={`status status-${attempt.status}`}>{statusLabel[attempt.status]}</span>
    <span className="detail">{attempt.detail} <small>{attempt.durationMs} ms</small></span>
  </>;
}

export default function Dashboard() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function showReport(input: unknown) {
    const parsed = reportSchema.safeParse(input);
    if (!parsed.success) throw new Error('Struktur laporan tidak sesuai dengan format UjiPulih.');
    setReport(parsed.data);
    setError('');
  }

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    try {
      if (file.size > 1024 * 1024) throw new Error('Ukuran laporan melebihi 1 MB.');
      showReport(JSON.parse(await file.text()));
    } catch (error) {
      setError(error instanceof SyntaxError ? 'Berkas ini bukan JSON yang valid.' : (error as Error).message);
    }
  }

  async function openExample() {
    setLoading(true);
    try {
      const response = await fetch('/example-report.json');
      if (!response.ok) throw new Error('Contoh laporan tidak tersedia.');
      showReport(await response.json());
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label="UjiPulih, halaman utama">
        <span className="mark" aria-hidden="true">U</span>
        UjiPulih
      </a>
      <a className="repo" href="https://github.com/bryansiagian/ujipulih">Repositori GitHub ↗</a>
    </header>

    <section className="intro">
      <h1>Hasil uji pemulihan</h1>
      <p>Bandingkan jalur pemulihan sebelum dan sesudah perubahan konfigurasi.</p>
      <div className="actions">
        <label className="button primary">
          Buka laporan JSON
          <input aria-label="Buka laporan JSON" type="file" accept="application/json,.json" onChange={openFile} />
        </label>
        <button className="button secondary" onClick={openExample} disabled={loading}>
          {loading ? 'Memuat contoh…' : 'Lihat contoh'}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    {report ? <>
      <section className="summary" aria-live="polite">
        <div className="summary-top">
          <h2>{report.scenario}</h2>
          <span className={`status verdict-${report.verdict}`}>{verdictLabel[report.verdict]}</span>
        </div>
        <p>{report.summary}</p>
        <dl>
          <div><dt>Jalur minimum saat gangguan</dt><dd>{report.minSurvivingPaths}</dd></div>
          <div><dt>Waktu laporan</dt><dd><time dateTime={report.generatedAt}>{new Date(report.generatedAt).toLocaleString('id-ID')}</time></dd></div>
        </dl>
      </section>

      <div className="results">
        {([['Saat SSO mati', 'outage'], ['Saat SSO aktif', 'healthy']] as const).map(([title, phase]) =>
          <section className="panel" key={phase}>
            <h2>{title}</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th scope="col">Jalur</th><th scope="col">Baseline</th><th scope="col">Kandidat</th></tr></thead>
                <tbody>
                  {(['Utama', 'Cadangan'] as const).map((name, index) =>
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{outcome(report.baseline[phase][index])}</td>
                      <td>{outcome(report.candidate[phase][index])}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>
          </section>)}
      </div>
    </> : <section className="empty">
      <h2>Belum ada laporan terbuka</h2>
      <p>Pilih laporan hasil pengujian atau buka contoh untuk melihat bagaimana UjiPulih mendeteksi jalur yang terputus.</p>
    </section>}
  </main>;
}
