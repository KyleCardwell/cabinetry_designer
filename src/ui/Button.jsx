const VARIANTS = {
  secondary: 'rounded border border-gray-600 text-gray-200 hover:bg-gray-700',
  primary: 'rounded bg-blue-600 text-white hover:bg-blue-500',
  danger: 'rounded border border-red-700 text-red-200 hover:bg-red-950',
  link: 'text-blue-400 hover:underline',
};

const SIZES = {
  md: 'px-2.5 py-1.5 text-sm',
  sm: 'px-2 py-1 text-xs',
};

export default function Button({ variant = 'secondary', size = 'md', type = 'button', className = '', children, ...props }) {
  const sizeClass = variant === 'link' ? (size === 'sm' ? 'text-xs' : 'text-sm') : SIZES[size];
  return (
    <button
      {...props}
      type={type}
      className={`${VARIANTS[variant]} ${sizeClass} disabled:cursor-not-allowed disabled:opacity-50 ${className}`.trim()}
    >
      {children}
    </button>
  );
}
