import { useState } from 'react'
import { parseTradeQuestion } from './trade-question.js'

const examples = [
  'Who supplied to the US in February?',
  'Show prices for HS 29024300 to China in February by week',
  'Show companies in Gujarat',
  'Find company XYZ',
  'Show quantities to China',
]

export default function TradeQuestion({ year = 2026, apply }) {
  const [question, setQuestion] = useState('')
  const result = parseTradeQuestion(question, { year })
  return (
    <section className="trade-question" aria-label="Ask Atlas">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (result.intent) apply(result.intent)
        }}
      >
        <label htmlFor="atlas-question">Ask Atlas</label>
        <div className="trade-question-entry">
          <input
            id="atlas-question"
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Who supplied to the US in February?"
            autoComplete="off"
            spellCheck="false"
          />
          <button type="submit" disabled={!result.intent}>
            Open results
          </button>
        </div>
      </form>
      <p className="trade-question-status" role="status" aria-live="polite">
        {result.intent ? `This will open: ${result.summary}. ${result.guidance}` : result.guidance}
      </p>
      <div className="trade-question-examples" aria-label="Example questions">
        {examples.map((example) => (
          <button key={example} type="button" onClick={() => setQuestion(example)}>
            {example}
          </button>
        ))}
      </div>
    </section>
  )
}
