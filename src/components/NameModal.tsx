import React, { useEffect, useState } from 'react';
import { Dices, X } from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  generateRandomPlayerName,
  PLAYER_NAME_MAX_LEN,
  sanitizePlayerNameInput,
  validatePlayerName,
} from '../game/playerProfile';

export const NameModal: React.FC<{
  currentName: string;
  onSave: (newName: string) => void;
  onClose: () => void;
}> = ({ currentName, onSave, onClose }) => {
  const [draft, setDraft] = useState(currentName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const check = validatePlayerName(draft);
    if (!check.valid) {
      soundEngine.playSfx('MENU_MOVE');
      setError(check.error ?? 'Invalid name.');
      return;
    }
    soundEngine.playSfx('MENU_CLICK');
    onSave(check.cleaned);
  };

  const handleRandom = () => {
    soundEngine.playSfx('MENU_MOVE');
    setDraft(generateRandomPlayerName());
    setError(null);
  };

  return (
    <div
      className="absolute inset-0 z-50 bg-[#07080E]/88 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pixel-panel max-w-md w-full p-5 sm:p-6 bg-[#111424] border-3 border-[#FF87A6] shadow-[0_8px_0_#090A10]">
        <div className="flex items-center justify-between border-b-2 border-[#2C3147] pb-2.5">
          <h2 className="font-pixel text-sm sm:text-base text-[#D0FA49]">PLAYER NAME</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="pixel-btn bg-[#23273B] text-white p-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between text-[10px] font-pixel text-[#94A3B8]">
          <span>CURRENT:</span>
          <span className="text-[#18DAEB] truncate max-w-[210px]">{currentName}</span>
        </div>

        <form onSubmit={handleSave} className="mt-3">
          <input
            type="text"
            value={draft}
            maxLength={PLAYER_NAME_MAX_LEN}
            autoFocus
            onChange={(e) => {
              setDraft(sanitizePlayerNameInput(e.target.value));
              setError(null);
            }}
            placeholder="ENTER NAME..."
            className="w-full bg-[#090A12] border-2 border-[#A293FF] focus:border-[#D0FA49] outline-none px-3 py-2.5 font-pixel text-xs sm:text-sm text-white tracking-wide"
          />
          <div className="mt-1.5 flex items-center justify-between font-silk text-[10px] text-[#94A3B8]">
            <span>Letters, numbers &amp; spaces only</span>
            <span className="tabular-nums">
              {draft.length}/{PLAYER_NAME_MAX_LEN}
            </span>
          </div>

          {error && (
            <div className="mt-2 bg-[#3B1826] border border-[#EF4444] px-2.5 py-1.5 font-pixel text-[9px] text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="mt-4 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleRandom}
              className="pixel-btn bg-[#18DAEB] text-[#090A10] px-3.5 py-2 font-pixel text-[10px] flex items-center gap-1.5 cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" />
              RANDOM
            </button>
            <button
              type="submit"
              className="pixel-btn bg-[#D0FA49] text-[#090A10] px-5 py-2 font-pixel text-[10px] cursor-pointer"
            >
              SAVE
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
