import controlClassName from './controlClassName.js';

export default function Select({ overridden, invalid, inputRef, className, children, ...props }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      {...props}
      ref={inputRef}
      className={controlClassName({ overridden, invalid, className })}
    >
      {children}
    </select>
  );
}
