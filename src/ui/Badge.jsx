const TONES = {
  neutral: 'bg-gray-700 text-gray-200',
  set: 'bg-teal-500/10 text-teal-300',
  warn: 'bg-amber-500/10 text-amber-200',
  danger: 'bg-red-500/10 text-red-200',
};

export default function Badge({ tone = 'neutral', className = '', children, ...props }) {
  return (
    <span {...props} className={`rounded px-1.5 py-0.5 text-xs ${TONES[tone]} ${className}`.trim()}>
      {children}
    </span>
  );
}
