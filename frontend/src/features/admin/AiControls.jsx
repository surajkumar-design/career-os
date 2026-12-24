import { adminService } from './adminService'

const fields = [
  ['starts', 'Interview starts per user', 1, 10000],
  ['requests', 'Requests per user', 1, 100000],
  ['input_rate', 'Input USD per million tokens', 0, 100000],
  ['output_rate', 'Output USD per million tokens', 0, 100000],
  ['budget', 'Daily budget across all users (USD)', 0, 1000000],
]

export default function AiControls({ settings, run, saving }) {
  const controls = settings?.find(row => row.setting_key === 'ai_controls')?.value
  if (!controls) return <p>Apply the AI controls migration to configure daily limits.</p>

  function save(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = Object.fromEntries(fields.map(([key]) => [key, Number(form.get(key))]))
    run(async () => {
      if ((values.budget || values.input_rate || values.output_rate) && !(values.input_rate && values.output_rate)) {
        throw new Error('Enter both token rates to estimate costs or set a budget.')
      }
      await adminService.updateSettings({ ai_controls: values })
    }, 'Daily AI controls saved.')
  }

  return <form className="admin-record ai-controls" onSubmit={save} key={JSON.stringify(controls)}>
    <div><strong>Daily mock interview limits</strong>
      <p>Resets at midnight UTC. One full interview uses six requests. Failed attempts count.</p></div>
    <div className="ai-fields">{fields.map(([key, name, min, max]) =>
      <label key={key}>{name}<input required name={key} type="number" min={min} max={max}
        step={min ? 1 : 'any'} defaultValue={controls[key]} /></label>)}</div>
    <p>Use the rates for your configured model. Zero rates disable estimates. A zero budget disables the spending cap. Changes apply to future requests.</p>
    <button className="admin-button" disabled={saving}>Save daily controls</button>
  </form>
}
