const INPUT_CLASS = 'w-full rounded border bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export default function controlClassName({ overridden, invalid, className = '' }) {
  const border = invalid ? 'border-red-500' : overridden ? 'border-teal-500' : 'border-gray-600';
  return `${INPUT_CLASS} ${border} ${className}`.trim();
}
