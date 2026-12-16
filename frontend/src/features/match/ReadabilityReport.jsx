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
          <span>checks found</span>
        </div>
      </div>
      <ul className="readability-list">
        {report.findings.map((finding) => (
          <li className="readability-item" key={finding.id}>
            <div className="readability-item-heading">
              <h3>{finding.title}</h3>
              <span className={'readability-status ' + (finding.status === 'found' ? 'readability-found' : 'readability-review')}>
                {finding.status === 'found' ? 'Found' : 'Review'}
              </span>
            </div>
            <p>{finding.detail}</p>
            {finding.status !== 'found' && <p className="readability-suggestion">{finding.suggestion}</p>}
          </li>
        ))}
      </ul>
      <p className="report-disclaimer">These text checks cannot inspect original page layout, images, tables, or a specific employer’s ATS. They do not predict screening results.</p>
    </section>
  )
}
