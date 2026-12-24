export default function ReadabilityReport({ report }) {
  return (
    <section className="readability-report" aria-labelledby="readability-title">
      <div className="readability-heading">
        <div>
          <p className="form-kicker">Resume text review</p>
          <h2 id="readability-title">Readability checks</h2>
          <p>Practical checks for common resume sections and easy-to-scan content.</p>
        </div>
        <div className="readability-count">
          <strong>{report.passed_checks} of {report.total_checks}</strong>
          <span>passed · {report.total_checks - report.passed_checks} to review</span>
        </div>
      </div>
      <ul className="readability-list">
        {[...report.findings].sort((a, b) => Number(a.status === 'found') - Number(b.status === 'found')).map((finding) => (
          <li className="readability-item" key={finding.id}>
            <div className="readability-item-heading">
              <h3>{finding.title}</h3>
              <span className={'readability-status ' + (finding.status === 'found' ? 'readability-found' : 'readability-review')}>
                {finding.status === 'found' ? 'Passed' : 'Needs review'}
              </span>
            </div>
            <p>{finding.detail}</p>
            {finding.status !== 'found' && <>
              {finding.excerpt && <p className="readability-evidence"><strong>Line {finding.line_number}</strong> “{finding.excerpt}”</p>}
              <p className="readability-suggestion"><strong>How to fix it</strong> {finding.suggestion}</p>
              {finding.example && <p className="readability-example"><strong>Example</strong>{finding.example}</p>}
            </>}
          </li>
        ))}
      </ul>
      <p className="report-disclaimer">These text checks cannot inspect original page layout, images, tables, or a specific employer’s ATS. They do not predict screening results.</p>
    </section>
  )
}
