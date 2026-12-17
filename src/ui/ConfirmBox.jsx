import Button from './Button.jsx';

export default function ConfirmBox({ label, children, confirmText = 'Delete', onConfirm, onCancel, className = '', ...props }) {
  return (
    <div role="alertdialog" aria-label={label} {...props} className={`space-y-2 rounded border border-gray-700 p-2 ${className}`.trim()}>
      <p className="text-xs text-gray-300">{children}</p>
      <div className="flex gap-2">
        <Button variant="danger" size="sm" onClick={onConfirm}>{confirmText}</Button>
        <Button size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
