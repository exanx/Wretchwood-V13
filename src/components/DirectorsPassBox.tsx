import React, { useState } from 'react';
import { Film, KeyRound } from 'lucide-react';

interface DirectorsPassBoxProps {
  active: boolean;
  onRedeemCode: (code: string) => boolean;
  onDisable: () => void;
  onReplayLoadingScreens?: () => void;
  compact?: boolean;
}

export const DirectorsPassBox: React.FC<DirectorsPassBoxProps> = ({
  active,
  onRedeemCode,
  onDisable,
  onReplayLoadingScreens,
  compact = false,
}) => {
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    const ok = onRedeemCode(code);
    if (ok) {
      setCode('');
      setFeedback('All Wings, Keys & Breaker Unlocked · Heavy Torch & Unlimited Power');
    } else {
      setFeedback('Invalid Pass Code');
    }
  };

  return (
    <div
      className={`border border-[#242D26] bg-[#0C110D] ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono-osd text-xs text-[#E8FCE5]">
          <KeyRound className="h-3.5 w-3.5 text-[#52c844]" />
          <span>Director’s Pass</span>
        </div>
        <span className={`font-mono-osd text-[11px] ${active ? 'text-[#52c844]' : 'text-[#8E9B90]'}`}>
          {active ? 'ACTIVE' : 'LOCKED'}
        </span>
      </div>

      {active ? (
        <div className="space-y-2.5 pt-0.5">
          <span className="block text-xs text-[#C4D3C6]">
            All wings, keys &amp; breaker unlocked · All facility logs &amp; torch · Unlimited stamina &amp; battery · Wing fast-travel
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onReplayLoadingScreens && (
              <button
                type="button"
                onClick={onReplayLoadingScreens}
                className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#52c844]/70 bg-[#111913] px-3 py-1.5 font-mono-osd text-[11px] text-[#DDFBE0] hover:border-[#52c844] hover:bg-[#52c844] hover:text-black whitespace-nowrap shrink-0"
              >
                <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Play Loading Screens</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDisable();
                setFeedback(null);
              }}
              className="min-h-[36px] border border-[#242D26] bg-[#121814] px-2.5 py-1.5 font-mono-osd text-[11px] text-[#DDFBE0] hover:border-[#E53935] hover:text-white whitespace-nowrap shrink-0"
            >
              Disable
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder="Enter pass code..."
            aria-label="Director's Pass code"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border border-[#242D26] bg-[#060807] px-3 py-1.5 font-mono-osd text-xs text-[#E8FCE5] placeholder:text-[#6B7A6D] focus:border-[#52c844] focus:outline-none"
          />
          <button
            type="submit"
            className="border border-[#242D26] bg-[#121814] px-3 py-1.5 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:bg-[#18201A] whitespace-nowrap shrink-0"
          >
            Apply
          </button>
        </form>
      )}

      {feedback && !active && (
        <p className="font-mono-osd text-[11px] text-[#E53935]">{feedback}</p>
      )}
    </div>
  );
};
