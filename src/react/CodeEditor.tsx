import { InputArea } from '@cloudflare/kumo/components/input'
import { highlight, languages } from 'prismjs/components/prism-core'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-clike'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-markup'
import 'prismjs/themes/prism-tomorrow.css'
import { useRef } from 'react'
import { RichText } from './RichText'

export function CodeEditor({ label, language, value, onChange }: {
  label: string
  language: 'css' | 'javascript' | 'markup'
  value: string
  onChange: (value: string) => void
}) {
  const backdrop = useRef<HTMLDivElement>(null)
  const numbers = useRef<HTMLDivElement>(null)
  const lines = value.split('\n').length
  const grammar = languages[language]
  const html = grammar ? highlight(value, grammar, language) : value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const layout = 'm-0 box-border w-full whitespace-pre border-0 p-3 font-mono text-sm leading-6 [tab-size:2]'

  return (
    <div className="sg-code-surface relative overflow-hidden bg-[#1e1e1e] text-white">
      <div className="flex justify-between border-b border-white/15 px-3 py-1 font-mono text-xs text-white/70">
        <span>{language === 'markup' ? 'HTML' : language === 'css' ? 'CSS' : 'JavaScript'}</span>
        <span>UTF-8</span>
      </div>
      <div className="relative flex">
        <div ref={numbers} aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 w-14 overflow-hidden whitespace-pre border-r border-white/15 p-3 text-right font-mono text-sm leading-6 text-white/50 select-none">
          {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
        </div>
        <div className="relative ms-14 min-w-0 flex-1">
          <div aria-hidden="true" ref={backdrop} className={`pointer-events-none absolute inset-0 overflow-hidden ${layout}`}>
            <RichText html={`${html}\n`} />
          </div>
          <InputArea aria-label={label} rows={7} wrap="off" spellCheck={false} className={`sg-code-editor relative block resize-y overflow-auto ${layout}`}
            onScroll={(event) => {
              if (numbers.current) { numbers.current.scrollTop = event.currentTarget.scrollTop }
              if (backdrop.current) {
                backdrop.current.scrollTop = event.currentTarget.scrollTop
                backdrop.current.scrollLeft = event.currentTarget.scrollLeft
              }
            }}
            value={value}
            onChange={(event) => { onChange(event.currentTarget.value) }}
          />
        </div>
      </div>
    </div>
  )
}
