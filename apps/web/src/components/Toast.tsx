import { useToast } from '../store/toast';

export function Toast() {
  const text = useToast((s) => s.text);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-36 z-30 flex justify-center px-4 lg:bottom-6 lg:top-auto">
      {text && <p className="pop-in rounded-card bg-text px-4 py-3 font-semibold text-bg">{text}</p>}
    </div>
  );
}
