import controlClassName from './controlClassName.js';

export default function Input({ overridden, invalid, inputRef, className, ...props }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      {...props}
      ref={inputRef}
      className={controlClassName({ overridden, invalid, className })}
    />
  );
}
