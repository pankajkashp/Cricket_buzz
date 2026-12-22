import { Download } from 'lucide-react';
import { useInstall } from '../lib/install';

/** Shown only while the browser can install the app. */
export function InstallButton() {
  const event = useInstall((s) => s.event);
  if (!event) return null;
  function install() {
    void event!.prompt();
    useInstall.setState({ event: null }); // the event works only once
  }
  return (
    <button type="button" onClick={install} className="button button-quiet">
      <Download size={18} aria-hidden />
      Install the app
    </button>
  );
}
