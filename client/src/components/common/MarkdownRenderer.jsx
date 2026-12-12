import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ className, children }) {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, '');
  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : '';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!className && !code.includes('\n')) {
    return <code>{children}</code>;
  }

  return (
    <div className="relative group my-3.5 rounded-xl overflow-hidden border border-[var(--border-primary)] bg-[#0b0c10] shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#13151c] border-b border-[var(--border-primary)] text-xs text-zinc-400">
        <span className="font-mono uppercase tracking-wider text-[11px]">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md px-2 py-0.5 text-zinc-400 hover:text-zinc-100 hover:bg-white/5 transition cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="!m-0 !border-0 !rounded-none !bg-transparent">
        <code className={className}>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content, className = '' }) {
  return (
    <div className={`prose-exam ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className: codeClass, children, ...props }) {
            const isBlock = Boolean(codeClass) || String(children).includes('\n');
            if (!isBlock) {
              return <code {...props}>{children}</code>;
            }
            return <CodeBlock className={codeClass}>{children}</CodeBlock>;
          },
          table({ children }) {
            return (
              <div className="my-3.5 w-full overflow-x-auto rounded-xl border border-[var(--border-primary)]">
                <table className="!m-0">{children}</table>
              </div>
            );
          },
        }}
      >
        {content || ''}
      </ReactMarkdown>
    </div>
  );
}
