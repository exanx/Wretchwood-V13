import React, { useEffect } from 'react';
import { Keyboard, Smartphone, X } from 'lucide-react';

interface ControlsModalProps {
  onClose: () => void;
}

interface BindingRow {
  keys: string;
  action: string;
}

const MOVEMENT_BINDINGS: BindingRow[] = [
  { keys: 'W A S D / Arrows', action: 'Walk & strafe' },
  { keys: 'Mouse', action: 'Look & aim camcorder' },
  { keys: 'Shift', action: 'Sprint (uses stamina)' },
  { keys: 'C / Ctrl', action: 'Toggle crouch' },
  { keys: 'Esc', action: 'Pause menu & release cursor' },
];

const INVESTIGATION_BINDINGS: BindingRow[] = [
  { keys: 'E', action: 'Interact, unlock doors, read notes, hide' },
  { keys: 'F', action: 'Toggle camcorder halogen lamp' },
  { keys: 'N', action: 'Toggle Night Vision IR optics' },
  { keys: 'L', action: 'Toggle emergency lighter (no battery drain)' },
  { keys: 'Z', action: 'Toggle optical zoom' },
  { keys: 'R', action: 'Load spare battery cell' },
  { keys: 'Q', action: 'Toggle Heavy Torch (when found)' },
  { keys: 'X / Left Click', action: 'Equip or raise Crucifix ward' },
  { keys: 'J / Tab', action: 'Open 3D Diary, Tasks & Evidence' },
];

export const ControlsModal: React.FC<ControlsModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#040506]/92 p-3 sm:p-5 text-[#E8E6E1]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-modal-title"
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto vhs-scroll border border-[#242D26] bg-[#090B0E] p-5 sm:p-7 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#1A211C] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-mono-osd text-[11px] uppercase tracking-[0.24em] text-[#52c844]">
              <Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Field Equipment Manual</span>
            </div>
            <h2
              id="controls-modal-title"
              className="font-display text-2xl font-semibold text-white sm:text-3xl"
            >
              Controls &amp; Camcorder Bindings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border border-[#242D26] bg-[#0E1210] text-[#9BA6B2] transition-colors hover:border-[#52c844] hover:text-white shrink-0"
            aria-label="Close controls"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <section className="space-y-3">
            <h3 className="font-mono-osd text-[11px] uppercase tracking-[0.2em] text-[#9BA6B2]">
              Movement &amp; Survival
            </h3>
            <div className="divide-y divide-[#171E19] border border-[#1E2620] bg-[#060807]">
              {MOVEMENT_BINDINGS.map((row) => (
                <div
                  key={row.keys}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <span className="text-[#D1D5DB]">{row.action}</span>
                  <kbd className="font-mono-osd shrink-0 border border-[#2B352D] bg-[#0E1310] px-2 py-0.5 text-[11px] text-[#B8F2B0]">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>

            <div className="border border-[#1E2620] bg-[#060807] p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-mono-osd text-[11px] uppercase tracking-[0.18em] text-[#9BA6B2]">
                <Smartphone className="h-3.5 w-3.5 text-[#52c844]" aria-hidden="true" />
                <span>Touch Devices</span>
              </div>
              <p className="text-xs leading-relaxed text-[#9BA6B2]">
                Use the left thumbstick to walk or push full tilt to sprint, drag on the right screen to look, pinch to zoom, and tap right-rail buttons to interact, switch optics, or open your diary.
              </p>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="font-mono-osd text-[11px] uppercase tracking-[0.2em] text-[#9BA6B2]">
              Camcorder &amp; Investigation
            </h3>
            <div className="divide-y divide-[#171E19] border border-[#1E2620] bg-[#060807]">
              {INVESTIGATION_BINDINGS.map((row) => (
                <div
                  key={row.keys}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <span className="text-[#D1D5DB]">{row.action}</span>
                  <kbd className="font-mono-osd shrink-0 border border-[#2B352D] bg-[#0E1310] px-2 py-0.5 text-[11px] text-[#B8F2B0]">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[#1A211C] pt-4">
          <span className="font-mono-osd text-[11px] text-[#6E7A70]">
            Press Esc anytime to close
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] border border-[#52c844] bg-[#52c844]/15 px-5 py-2 font-mono-osd text-xs font-semibold uppercase tracking-[0.14em] text-[#D8F9D4] transition-colors hover:bg-[#52c844] hover:text-black whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
